const express = require('express');
const { getDb, runTransaction } = require('../db/database');
const { requireTeacher, generateShareCode } = require('../middleware/auth');
const { calculateSimilarity, shouldFlagDiscrepancy } = require('../utils/similarity');

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// =========================================================================
// TEACHER QUIZ ROUTES (/api/quizzes)
// =========================================================================
const teacherRouter = express.Router();
teacherRouter.use(requireTeacher);

teacherRouter.get('/', (req, res) => {
  const db = getDb();
  const quizzes = db
    .prepare(
      `SELECT q.*,
              b.title AS bank_title, b.subject,
              c.name AS class_name,
              (SELECT COUNT(*) FROM students st WHERE st.class_id = q.class_id) AS class_size,
              (SELECT COUNT(*) FROM quiz_questions qq WHERE qq.quiz_id = q.id) AS question_count,
              (SELECT COUNT(*) FROM quiz_submissions qs WHERE qs.quiz_id = q.id) AS submission_count,
              (SELECT COUNT(*) FROM quiz_submissions qs WHERE qs.quiz_id = q.id AND qs.moderation_status = 'pending') AS pending_count,
              (SELECT COUNT(*) FROM submission_answers sa
                 JOIN quiz_submissions qs ON qs.id = sa.submission_id
                 WHERE qs.quiz_id = q.id AND sa.is_flagged = 1 AND sa.teacher_mark IS NULL) AS flagged_count,
              (SELECT ROUND(AVG(CASE WHEN qs.total_questions > 0 THEN qs.moderated_score * 100.0 / qs.total_questions ELSE 0 END), 1)
                 FROM quiz_submissions qs WHERE qs.quiz_id = q.id) AS avg_score
       FROM quizzes q
       JOIN question_banks b ON b.id = q.bank_id
       LEFT JOIN classes c ON c.id = q.class_id
       WHERE q.teacher_id = ?
       ORDER BY q.created_at DESC`
    )
    .all(req.teacher.id);

  res.json({
    quizzes: quizzes.map((q) => ({
      ...q,
      topics: (() => {
        try {
          return JSON.parse(q.topics_json || '[]');
        } catch (_) {
          return [];
        }
      })(),
    })),
  });
});

teacherRouter.post('/', (req, res) => {
  const db = getDb();
  const {
    title,
    bank_id,
    class_id = null,
    topics = [],
    question_ids = [],
    question_count = 8,
    allow_self_mark = true,
    allow_revise = true,
    due_date = '',
  } = req.body || {};

  const cleanTitle = String(title || '').trim();
  if (!cleanTitle || !bank_id) {
    return res.status(400).json({ error: 'Quiz title and Question Bank are required.' });
  }

  const bank = db
    .prepare('SELECT id FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(Number(bank_id), req.teacher.id);
  if (!bank) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  let pool = db
    .prepare('SELECT id, topic, question, answer, hint FROM questions WHERE bank_id = ? ORDER BY id ASC')
    .all(bank.id);

  if (!pool.length) {
    return res.status(400).json({ error: 'This question bank has no questions yet.' });
  }

  let chosen = [];
  if (Array.isArray(question_ids) && question_ids.length > 0) {
    const idSet = new Set(question_ids.map(Number));
    chosen = pool.filter((q) => idSet.has(q.id));
  } else {
    if (Array.isArray(topics) && topics.length > 0) {
      const topicSet = new Set(topics);
      pool = pool.filter((q) => topicSet.has(q.topic));
    }
    if (!pool.length) {
      return res.status(400).json({ error: 'No questions match the selected topics.' });
    }
    // Fisher-Yates shuffle
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const limit = Math.max(1, Math.min(30, Number(question_count) || 8));
    chosen = shuffled.slice(0, limit);
  }

  if (!chosen.length) {
    return res.status(400).json({ error: 'Please select at least one question.' });
  }

  let shareCode = generateShareCode('RF', 4);
  while (db.prepare('SELECT id FROM quizzes WHERE share_code = ?').get(shareCode)) {
    shareCode = generateShareCode('RF', 4);
  }

  const usedTopics = Array.from(new Set(chosen.map((q) => q.topic)));
  let quizId;

  runTransaction(db, () => {
    const r = db
      .prepare(
        `INSERT INTO quizzes
         (teacher_id, bank_id, class_id, title, share_code, topics_json, allow_self_mark, allow_revise, is_locked, due_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        req.teacher.id,
        bank.id,
        class_id ? Number(class_id) : null,
        cleanTitle,
        shareCode,
        JSON.stringify(usedTopics),
        allow_self_mark ? 1 : 0,
        allow_revise ? 1 : 0,
        String(due_date || '').trim()
      );
    quizId = Number(r.lastInsertRowid);

    const insertQQ = db.prepare(
      `INSERT INTO quiz_questions (quiz_id, question_id, position, topic, question_text, model_answer, hint)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    chosen.forEach((q, idx) => {
      insertQQ.run(quizId, q.id, idx + 1, q.topic, q.question, q.answer, q.hint || '');
    });
  });

  const created = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quizId);
  res.status(201).json({
    quiz: { ...created, topics: usedTopics, question_count: chosen.length },
  });
});

teacherRouter.patch('/:id/lock', (req, res) => {
  const db = getDb();
  const quiz = db
    .prepare('SELECT id, is_locked FROM quizzes WHERE id = ? AND teacher_id = ?')
    .get(Number(req.params.id), req.teacher.id);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }
  const nextLock = quiz.is_locked ? 0 : 1;
  db.prepare('UPDATE quizzes SET is_locked = ? WHERE id = ?').run(nextLock, quiz.id);
  res.json({ id: quiz.id, is_locked: nextLock });
});

teacherRouter.delete('/:id', (req, res) => {
  const db = getDb();
  const r = db
    .prepare('DELETE FROM quizzes WHERE id = ? AND teacher_id = ?')
    .run(Number(req.params.id), req.teacher.id);
  if (!r.changes) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }
  res.json({ ok: true });
});

// =========================================================================
// MARKING MODERATION (/api/quizzes/:id/moderation)
// =========================================================================
teacherRouter.get('/:id/moderation', (req, res) => {
  const db = getDb();
  const quiz = db
    .prepare(
      `SELECT q.*, b.title AS bank_title, b.subject, c.name AS class_name
       FROM quizzes q
       JOIN question_banks b ON b.id = q.bank_id
       LEFT JOIN classes c ON c.id = q.class_id
       WHERE q.id = ? AND q.teacher_id = ?`
    )
    .get(Number(req.params.id), req.teacher.id);

  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const questions = db
    .prepare('SELECT * FROM quiz_questions WHERE quiz_id = ? ORDER BY position ASC')
    .all(quiz.id);

  const submissions = db
    .prepare(
      `SELECT * FROM quiz_submissions
       WHERE quiz_id = ?
       ORDER BY moderation_status ASC, submitted_at DESC`
    )
    .all(quiz.id);

  const answers = db
    .prepare(
      `SELECT sa.*
       FROM submission_answers sa
       JOIN quiz_submissions qs ON qs.id = sa.submission_id
       WHERE qs.quiz_id = ?`
    )
    .all(quiz.id);

  const answersBySub = {};
  for (const a of answers) {
    if (!answersBySub[a.submission_id]) answersBySub[a.submission_id] = [];
    answersBySub[a.submission_id].push(a);
  }

  const enrichedSubs = submissions.map((s) => ({
    ...s,
    answers: answersBySub[s.id] || [],
  }));

  const flaggedCount = answers.filter((a) => a.is_flagged === 1 && a.teacher_mark === null).length;
  const pendingCount = submissions.filter((s) => s.moderation_status === 'pending').length;

  res.json({
    quiz,
    questions,
    submissions: enrichedSubs,
    summary: {
      totalSubmissions: submissions.length,
      pendingSubmissions: pendingCount,
      moderatedSubmissions: submissions.length - pendingCount,
      flaggedAnswers: flaggedCount,
    },
  });
});

teacherRouter.patch('/:id/moderation/answers/:answerId', (req, res) => {
  const db = getDb();
  const quizId = Number(req.params.id);
  const answerId = Number(req.params.answerId);
  const quiz = db
    .prepare('SELECT id FROM quizzes WHERE id = ? AND teacher_id = ?')
    .get(quizId, req.teacher.id);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const ans = db
    .prepare(
      `SELECT sa.*, qs.quiz_id
       FROM submission_answers sa
       JOIN quiz_submissions qs ON qs.id = sa.submission_id
       WHERE sa.id = ? AND qs.quiz_id = ?`
    )
    .get(answerId, quizId);

  if (!ans) {
    return res.status(404).json({ error: 'Answer record not found.' });
  }

  const { teacher_mark, teacher_comment } = req.body || {};
  const nextMark = teacher_mark === 1 || teacher_mark === true ? 1 : 0;
  const nextComment =
    teacher_comment !== undefined ? String(teacher_comment).trim() : ans.teacher_comment;

  let updatedSubmission;
  runTransaction(db, () => {
    db.prepare(
      `UPDATE submission_answers
       SET teacher_mark = ?, final_mark = ?, is_flagged = 0, teacher_comment = ?
       WHERE id = ?`
    ).run(nextMark, nextMark, nextComment, answerId);

    const scoreRow = db
      .prepare('SELECT COALESCE(SUM(final_mark), 0) AS score FROM submission_answers WHERE submission_id = ?')
      .get(ans.submission_id);

    db.prepare('UPDATE quiz_submissions SET moderated_score = ? WHERE id = ?').run(
      scoreRow.score,
      ans.submission_id
    );
    updatedSubmission = db.prepare('SELECT * FROM quiz_submissions WHERE id = ?').get(ans.submission_id);
  });

  const updatedAnswer = db.prepare('SELECT * FROM submission_answers WHERE id = ?').get(answerId);
  res.json({ answer: updatedAnswer, submission: updatedSubmission });
});

teacherRouter.post('/:id/moderation/submissions/:submissionId/approve', (req, res) => {
  const db = getDb();
  const quizId = Number(req.params.id);
  const submissionId = Number(req.params.submissionId);
  const quiz = db
    .prepare('SELECT id FROM quizzes WHERE id = ? AND teacher_id = ?')
    .get(quizId, req.teacher.id);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const sub = db
    .prepare('SELECT * FROM quiz_submissions WHERE id = ? AND quiz_id = ?')
    .get(submissionId, quizId);
  if (!sub) {
    return res.status(404).json({ error: 'Submission not found.' });
  }

  const { teacher_note } = req.body || {};

  runTransaction(db, () => {
    // Clear remaining flags on this submission and stamp teacher_mark where unset
    db.prepare(
      `UPDATE submission_answers
       SET teacher_mark = COALESCE(teacher_mark, final_mark), is_flagged = 0
       WHERE submission_id = ?`
    ).run(submissionId);

    const scoreRow = db
      .prepare('SELECT COALESCE(SUM(final_mark), 0) AS score FROM submission_answers WHERE submission_id = ?')
      .get(submissionId);

    db.prepare(
      `UPDATE quiz_submissions
       SET moderated_score = ?,
           moderation_status = 'moderated',
           teacher_note = COALESCE(?, teacher_note),
           moderated_at = datetime('now')
       WHERE id = ?`
    ).run(scoreRow.score, teacher_note !== undefined ? String(teacher_note).trim() : null, submissionId);
  });

  const updated = db.prepare('SELECT * FROM quiz_submissions WHERE id = ?').get(submissionId);
  res.json({ submission: updated });
});

teacherRouter.post('/:id/moderation/approve-all', (req, res) => {
  const db = getDb();
  const quizId = Number(req.params.id);
  const quiz = db
    .prepare('SELECT id FROM quizzes WHERE id = ? AND teacher_id = ?')
    .get(quizId, req.teacher.id);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const { include_flagged = false } = req.body || {};

  const pendingSubs = db
    .prepare("SELECT id FROM quiz_submissions WHERE quiz_id = ? AND moderation_status = 'pending'")
    .all(quizId);

  let approvedCount = 0;

  runTransaction(db, () => {
    for (const sub of pendingSubs) {
      if (!include_flagged) {
        const flagged = db
          .prepare('SELECT COUNT(*) AS count FROM submission_answers WHERE submission_id = ? AND is_flagged = 1 AND teacher_mark IS NULL')
          .get(sub.id).count;
        if (flagged > 0) continue;
      }

      db.prepare(
        `UPDATE submission_answers
         SET teacher_mark = COALESCE(teacher_mark, final_mark), is_flagged = 0
         WHERE submission_id = ?`
      ).run(sub.id);

      const scoreRow = db
        .prepare('SELECT COALESCE(SUM(final_mark), 0) AS score FROM submission_answers WHERE submission_id = ?')
        .get(sub.id);

      db.prepare(
        `UPDATE quiz_submissions
         SET moderated_score = ?, moderation_status = 'moderated', moderated_at = datetime('now')
         WHERE id = ?`
      ).run(scoreRow.score, sub.id);
      approvedCount++;
    }
  });

  res.json({ ok: true, approvedCount });
});

// =========================================================================
// WHOLE CLASS FEEDBACK (/api/quizzes/:id/feedback)
// =========================================================================
teacherRouter.get('/:id/feedback', (req, res) => {
  const db = getDb();
  const quiz = db
    .prepare(
      `SELECT q.*, b.title AS bank_title, b.subject, c.name AS class_name
       FROM quizzes q
       JOIN question_banks b ON b.id = q.bank_id
       LEFT JOIN classes c ON c.id = q.class_id
       WHERE q.id = ? AND q.teacher_id = ?`
    )
    .get(Number(req.params.id), req.teacher.id);

  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const questions = db
    .prepare('SELECT * FROM quiz_questions WHERE quiz_id = ? ORDER BY position ASC')
    .all(quiz.id);

  const submissions = db
    .prepare('SELECT * FROM quiz_submissions WHERE quiz_id = ? ORDER BY moderated_score DESC, student_name ASC')
    .all(quiz.id);

  const answers = db
    .prepare(
      `SELECT sa.*, qs.student_name
       FROM submission_answers sa
       JOIN quiz_submissions qs ON qs.id = sa.submission_id
       WHERE qs.quiz_id = ?`
    )
    .all(quiz.id);

  const roster = quiz.class_id
    ? db
        .prepare('SELECT id, first_name, last_name FROM students WHERE class_id = ? ORDER BY last_name ASC, first_name ASC')
        .all(quiz.class_id)
    : [];

  const submittedStudentIds = new Set(submissions.map((s) => s.student_id).filter(Boolean));
  const submittedNamesLower = new Set(submissions.map((s) => s.student_name.trim().toLowerCase()));

  const notSubmitted = roster
    .filter((st) => {
      const full = `${st.first_name} ${st.last_name}`.trim().toLowerCase();
      return !submittedStudentIds.has(st.id) && !submittedNamesLower.has(full);
    })
    .map((st) => `${st.first_name} ${st.last_name}`.trim());

  // Per-question accuracy + common wrong answers (anonymized for classroom projection!)
  const questionStats = questions.map((q) => {
    const qAnswers = answers.filter((a) => a.quiz_question_id === q.id);
    const total = qAnswers.length;
    const correct = qAnswers.filter((a) => a.final_mark === 1).length;
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

    // Collect distinct wrong answers
    const wrongFreq = new Map();
    for (const a of qAnswers) {
      if (a.final_mark === 0) {
        const text = (a.student_answer || '').trim() || '(No answer given)';
        const key = text.toLowerCase();
        const prev = wrongFreq.get(key) || { text, count: 0 };
        prev.count++;
        wrongFreq.set(key, prev);
      }
    }
    const commonWrongAnswers = Array.from(wrongFreq.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    return {
      id: q.id,
      position: q.position,
      topic: q.topic,
      question_text: q.question_text,
      model_answer: q.model_answer,
      total,
      correct,
      incorrect: total - correct,
      accuracyPct: pct,
      commonWrongAnswers,
    };
  });

  // Topic breakdown
  const topicAgg = new Map();
  for (const qs of questionStats) {
    const cur = topicAgg.get(qs.topic) || { topic: qs.topic, correct: 0, total: 0, questionCount: 0 };
    cur.correct += qs.correct;
    cur.total += qs.total;
    cur.questionCount++;
    topicAgg.set(qs.topic, cur);
  }
  const topicBreakdown = Array.from(topicAgg.values()).map((t) => ({
    ...t,
    accuracyPct: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0,
  }));

  // RAG student bands
  const studentBands = { green: [], amber: [], red: [] };
  let totalPctSum = 0;
  for (const sub of submissions) {
    const pct = sub.total_questions > 0 ? Math.round((sub.moderated_score / sub.total_questions) * 100) : 0;
    totalPctSum += pct;
    const item = {
      id: sub.id,
      student_name: sub.student_name,
      score: sub.moderated_score,
      self_mark_score: sub.self_mark_score,
      total: sub.total_questions,
      pct,
      moderation_status: sub.moderation_status,
    };
    if (pct >= 80) studentBands.green.push(item);
    else if (pct >= 50) studentBands.amber.push(item);
    else studentBands.red.push(item);
  }

  const avgScorePct = submissions.length > 0 ? Math.round(totalPctSum / submissions.length) : 0;
  const masteryRatePct =
    submissions.length > 0 ? Math.round((studentBands.green.length / submissions.length) * 100) : 0;
  const moderatedCount = submissions.filter((s) => s.moderation_status === 'moderated').length;

  const hardestQuestions = [...questionStats].sort((a, b) => a.accuracyPct - b.accuracyPct);
  const reteachPriorities = hardestQuestions.filter((q) => q.total > 0 && q.accuracyPct < 75).slice(0, 4);

  const notes = db.prepare('SELECT * FROM wcf_notes WHERE quiz_id = ?').get(quiz.id) || {
    quiz_id: quiz.id,
    praise_notes: '',
    misconception_notes: '',
    reteach_actions: '',
    shoutouts: '',
  };

  res.json({
    quiz,
    summary: {
      submissionCount: submissions.length,
      classSize: roster.length,
      participationPct: roster.length > 0 ? Math.min(100, Math.round((submissions.length / roster.length) * 100)) : null,
      avgScorePct,
      masteryRatePct,
      moderatedCount,
      questionCount: questions.length,
    },
    questionStats: hardestQuestions,
    topicBreakdown,
    reteachPriorities,
    studentBands,
    notSubmitted,
    notes,
  });
});

teacherRouter.put('/:id/feedback/notes', (req, res) => {
  const db = getDb();
  const quizId = Number(req.params.id);
  const quiz = db
    .prepare('SELECT id FROM quizzes WHERE id = ? AND teacher_id = ?')
    .get(quizId, req.teacher.id);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const { praise_notes = '', misconception_notes = '', reteach_actions = '', shoutouts = '' } = req.body || {};

  db.prepare(
    `INSERT INTO wcf_notes (quiz_id, praise_notes, misconception_notes, reteach_actions, shoutouts, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(quiz_id) DO UPDATE SET
       praise_notes = excluded.praise_notes,
       misconception_notes = excluded.misconception_notes,
       reteach_actions = excluded.reteach_actions,
       shoutouts = excluded.shoutouts,
       updated_at = datetime('now')`
  ).run(
    quizId,
    String(praise_notes).trim(),
    String(misconception_notes).trim(),
    String(reteach_actions).trim(),
    String(shoutouts).trim()
  );

  const saved = db.prepare('SELECT * FROM wcf_notes WHERE quiz_id = ?').get(quizId);
  res.json({ notes: saved });
});

teacherRouter.get('/:id/feedback/export', (req, res) => {
  const db = getDb();
  const quiz = db
    .prepare('SELECT * FROM quizzes WHERE id = ? AND teacher_id = ?')
    .get(Number(req.params.id), req.teacher.id);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const questions = db
    .prepare('SELECT * FROM quiz_questions WHERE quiz_id = ? ORDER BY position ASC')
    .all(quiz.id);
  const submissions = db
    .prepare('SELECT * FROM quiz_submissions WHERE quiz_id = ? ORDER BY student_name ASC')
    .all(quiz.id);
  const answers = db
    .prepare(
      `SELECT sa.* FROM submission_answers sa
       JOIN quiz_submissions qs ON qs.id = sa.submission_id
       WHERE qs.quiz_id = ?`
    )
    .all(quiz.id);

  const ansMap = new Map();
  for (const a of answers) {
    ansMap.set(`${a.submission_id}:${a.quiz_question_id}`, a);
  }

  const header = [
    'Student Name',
    'Moderated Score',
    'Self-Mark Score',
    'Total Questions',
    'Percentage',
    'Moderation Status',
    ...questions.map((q) => `Q${q.position} (${q.topic})`),
  ];

  const rows = submissions.map((s) => {
    const pct = s.total_questions > 0 ? `${Math.round((s.moderated_score / s.total_questions) * 100)}%` : '0%';
    return [
      s.student_name,
      s.moderated_score,
      s.self_mark_score,
      s.total_questions,
      pct,
      s.moderation_status,
      ...questions.map((q) => {
        const a = ansMap.get(`${s.id}:${q.id}`);
        if (!a) return '';
        return `${a.final_mark ? '✓' : '✗'} ${a.student_answer}`;
      }),
    ];
  });

  const csv = [header, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const safeName = quiz.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quiz-feedback';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}-results.csv"`);
  res.send(csv);
});

// =========================================================================
// PUBLIC STUDENT QUIZ ROUTES (/api/public/quiz)
// =========================================================================
const publicRouter = express.Router();

publicRouter.get('/:code', (req, res) => {
  const db = getDb();
  const code = String(req.params.code || '').trim().toUpperCase();
  const quiz = db
    .prepare(
      `SELECT q.*, b.title AS bank_title, b.subject, t.name AS teacher_name, t.school, c.name AS class_name
       FROM quizzes q
       JOIN question_banks b ON b.id = q.bank_id
       JOIN teachers t ON t.id = q.teacher_id
       LEFT JOIN classes c ON c.id = q.class_id
       WHERE UPPER(q.share_code) = ?`
    )
    .get(code);

  if (!quiz) {
    return res.status(404).json({ error: `No Quiz found with code "${code}". Double-check the code with your teacher.` });
  }
  if (quiz.is_locked) {
    return res.status(403).json({ error: 'This quiz has been closed by your teacher and is no longer accepting submissions.' });
  }

  // Deliberately omit model_answer before submission so students retrieve from memory!
  const questions = db
    .prepare('SELECT id, position, topic, question_text, hint FROM quiz_questions WHERE quiz_id = ? ORDER BY position ASC')
    .all(quiz.id);

  // If allow_revise is enabled, also fetch revision flashcards for the quiz topics (from the bank)
  let revisionCards = [];
  if (quiz.allow_revise) {
    let topics = [];
    try {
      topics = JSON.parse(quiz.topics_json || '[]');
    } catch (_) {
      topics = [];
    }
    const bankQs = db
      .prepare('SELECT id, topic, question, answer, hint FROM questions WHERE bank_id = ? ORDER BY topic ASC, id ASC')
      .all(quiz.bank_id);
    revisionCards = topics.length > 0 ? bankQs.filter((q) => topics.includes(q.topic)) : bankQs;
  }

  const roster = quiz.class_id
    ? db
        .prepare('SELECT id, first_name, last_name FROM students WHERE class_id = ? ORDER BY first_name ASC, last_name ASC')
        .all(quiz.class_id)
        .map((s) => ({ id: s.id, name: `${s.first_name} ${s.last_name}`.trim() }))
    : [];

  res.json({
    quiz: {
      id: quiz.id,
      title: quiz.title,
      share_code: quiz.share_code,
      bank_title: quiz.bank_title,
      subject: quiz.subject,
      teacher_name: quiz.teacher_name,
      school: quiz.school,
      class_name: quiz.class_name,
      allow_self_mark: Boolean(quiz.allow_self_mark),
      allow_revise: Boolean(quiz.allow_revise),
      due_date: quiz.due_date,
    },
    questions,
    roster,
    revisionCards,
  });
});

publicRouter.post('/:code/submit', (req, res) => {
  const db = getDb();
  const code = String(req.params.code || '').trim().toUpperCase();
  const quiz = db.prepare('SELECT * FROM quizzes WHERE UPPER(share_code) = ?').get(code);

  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }
  if (quiz.is_locked) {
    return res.status(403).json({ error: 'This quiz is closed.' });
  }

  const { student_name, student_id = null, answers = {} } = req.body || {};
  const cleanName = String(student_name || '').trim();
  if (!cleanName) {
    return res.status(400).json({ error: 'Please enter or select your name.' });
  }

  const questions = db
    .prepare('SELECT * FROM quiz_questions WHERE quiz_id = ? ORDER BY position ASC')
    .all(quiz.id);

  // Match to class roster if student_id not explicitly chosen
  let matchedStudentId = student_id ? Number(student_id) : null;
  if (!matchedStudentId && quiz.class_id) {
    const roster = db
      .prepare('SELECT id, first_name, last_name FROM students WHERE class_id = ?')
      .all(quiz.class_id);
    const found = roster.find(
      (s) => `${s.first_name} ${s.last_name}`.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (found) matchedStudentId = found.id;
  }

  let submissionId;
  const markingItems = [];

  runTransaction(db, () => {
    const subRes = db
      .prepare(
        `INSERT INTO quiz_submissions
         (quiz_id, student_id, student_name, total_questions, moderation_status)
         VALUES (?, ?, ?, ?, 'pending')`
      )
      .run(quiz.id, matchedStudentId, cleanName, questions.length);
    submissionId = Number(subRes.lastInsertRowid);

    const insertAns = db.prepare(
      `INSERT INTO submission_answers
       (submission_id, quiz_question_id, student_answer, similarity_score, self_mark, final_mark, is_flagged)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    let autoCorrectCount = 0;
    for (const q of questions) {
      const studentAns = String(answers[q.id] ?? answers[String(q.id)] ?? '').trim();
      const sim = calculateSimilarity(studentAns, q.model_answer);
      const suggestedCorrect = sim >= 0.65 ? 1 : 0;

      // If self-marking is disabled by teacher, auto-estimate initial mark for teacher moderation
      const initialFinal = quiz.allow_self_mark ? 0 : suggestedCorrect;
      if (!quiz.allow_self_mark && initialFinal === 1) autoCorrectCount++;

      const ansRes = insertAns.run(
        submissionId,
        q.id,
        studentAns,
        sim,
        quiz.allow_self_mark ? null : suggestedCorrect,
        initialFinal,
        0
      );

      markingItems.push({
        answer_id: Number(ansRes.lastInsertRowid),
        quiz_question_id: q.id,
        position: q.position,
        topic: q.topic,
        question_text: q.question_text,
        model_answer: q.model_answer,
        student_answer: studentAns,
        similarity_score: sim,
        suggested_mark: suggestedCorrect,
      });
    }

    if (!quiz.allow_self_mark) {
      db.prepare(
        'UPDATE quiz_submissions SET self_mark_score = ?, moderated_score = ? WHERE id = ?'
      ).run(autoCorrectCount, autoCorrectCount, submissionId);
    }
  });

  res.status(201).json({
    submissionId,
    allow_self_mark: Boolean(quiz.allow_self_mark),
    student_name: cleanName,
    total_questions: questions.length,
    items: markingItems,
  });
});

publicRouter.post('/:code/submissions/:submissionId/self-mark', (req, res) => {
  const db = getDb();
  const code = String(req.params.code || '').trim().toUpperCase();
  const submissionId = Number(req.params.submissionId);
  const quiz = db.prepare('SELECT id FROM quizzes WHERE UPPER(share_code) = ?').get(code);
  if (!quiz) {
    return res.status(404).json({ error: 'Quiz not found.' });
  }

  const sub = db
    .prepare('SELECT * FROM quiz_submissions WHERE id = ? AND quiz_id = ?')
    .get(submissionId, quiz.id);
  if (!sub) {
    return res.status(404).json({ error: 'Submission not found.' });
  }

  const { marks = {} } = req.body || {};
  const existingAnswers = db
    .prepare(
      `SELECT sa.*, qq.question_text, qq.model_answer, qq.topic, qq.position
       FROM submission_answers sa
       JOIN quiz_questions qq ON qq.id = sa.quiz_question_id
       WHERE sa.submission_id = ?
       ORDER BY qq.position ASC`
    )
    .all(submissionId);

  let selfScore = 0;
  const results = [];

  runTransaction(db, () => {
    const updateAns = db.prepare(
      `UPDATE submission_answers
       SET self_mark = ?, final_mark = ?, is_flagged = ?
       WHERE id = ?`
    );

    for (const ans of existingAnswers) {
      const raw = marks[ans.id] ?? marks[String(ans.id)] ?? marks[ans.quiz_question_id] ?? marks[String(ans.quiz_question_id)];
      const selfMark = raw === 1 || raw === true || raw === '1' ? 1 : 0;
      const flagged = shouldFlagDiscrepancy(ans.student_answer, selfMark, ans.similarity_score);

      updateAns.run(selfMark, selfMark, flagged, ans.id);
      selfScore += selfMark;

      results.push({
        answer_id: ans.id,
        position: ans.position,
        topic: ans.topic,
        question_text: ans.question_text,
        model_answer: ans.model_answer,
        student_answer: ans.student_answer,
        self_mark: selfMark,
      });
    }

    db.prepare(
      `UPDATE quiz_submissions
       SET self_mark_score = ?,
           moderated_score = ?,
           self_marked_at = datetime('now')
       WHERE id = ?`
    ).run(selfScore, selfScore, submissionId);
  });

  res.json({
    submissionId,
    student_name: sub.student_name,
    score: selfScore,
    total: existingAnswers.length,
    pct: existingAnswers.length > 0 ? Math.round((selfScore / existingAnswers.length) * 100) : 0,
    results,
  });
});

module.exports = {
  teacherQuizRouter: teacherRouter,
  publicQuizRouter: publicRouter,
};
