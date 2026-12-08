const express = require('express');
const { getDb } = require('../db/database');
const { requireTeacher } = require('../middleware/auth');

const router = express.Router();
router.use(requireTeacher);

router.get('/', (req, res) => {
  const db = getDb();
  const teacherId = req.teacher.id;

  const bankCount = db
    .prepare('SELECT COUNT(*) AS count FROM question_banks WHERE teacher_id = ?')
    .get(teacherId).count;

  const questionCount = db
    .prepare(
      `SELECT COUNT(*) AS count FROM questions q
       JOIN question_banks b ON b.id = q.bank_id
       WHERE b.teacher_id = ?`
    )
    .get(teacherId).count;

  const classCount = db
    .prepare('SELECT COUNT(*) AS count FROM classes WHERE teacher_id = ?')
    .get(teacherId).count;

  const studentCount = db
    .prepare(
      `SELECT COUNT(*) AS count FROM students s
       JOIN classes c ON c.id = s.class_id
       WHERE c.teacher_id = ?`
    )
    .get(teacherId).count;

  const studyPackCount = db
    .prepare('SELECT COUNT(*) AS count FROM study_packs WHERE teacher_id = ?')
    .get(teacherId).count;

  const pendingModeration = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM quiz_submissions s
       JOIN quizzes q ON q.id = s.quiz_id
       WHERE q.teacher_id = ? AND s.moderation_status = 'pending'`
    )
    .get(teacherId).count;

  const flaggedAnswers = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM submission_answers a
       JOIN quiz_submissions s ON s.id = a.submission_id
       JOIN quizzes q ON q.id = s.quiz_id
       WHERE q.teacher_id = ? AND a.is_flagged = 1 AND a.teacher_mark IS NULL`
    )
    .get(teacherId).count;

  const quizzes = db
    .prepare(
      `SELECT q.id, q.title, q.share_code, q.is_locked, q.due_date, q.created_at,
              b.title AS bank_title, b.subject,
              c.name AS class_name,
              (SELECT COUNT(*) FROM students st WHERE st.class_id = q.class_id) AS class_size,
              (SELECT COUNT(*) FROM quiz_questions qq WHERE qq.quiz_id = q.id) AS question_count,
              (SELECT COUNT(*) FROM quiz_submissions qs WHERE qs.quiz_id = q.id) AS submission_count,
              (SELECT COUNT(*) FROM quiz_submissions qs WHERE qs.quiz_id = q.id AND qs.moderation_status = 'pending') AS pending_count,
              (SELECT COUNT(*) FROM submission_answers sa
                 JOIN quiz_submissions qs ON qs.id = sa.submission_id
                 WHERE qs.quiz_id = q.id AND sa.is_flagged = 1 AND sa.teacher_mark IS NULL) AS flagged_count,
              (SELECT ROUND(AVG(CASE WHEN qs.total_questions > 0 THEN (qs.moderated_score * 100.0 / qs.total_questions) ELSE 0 END), 1)
                 FROM quiz_submissions qs WHERE qs.quiz_id = q.id) AS avg_score
       FROM quizzes q
       JOIN question_banks b ON b.id = q.bank_id
       LEFT JOIN classes c ON c.id = q.class_id
       WHERE q.teacher_id = ?
       ORDER BY q.created_at DESC
       LIMIT 8`
    )
    .all(teacherId);

  const studyPacks = db
    .prepare(
      `SELECT sp.id, sp.title, sp.share_code, sp.view_count, sp.created_at,
              b.title AS bank_title, b.subject, c.name AS class_name
       FROM study_packs sp
       JOIN question_banks b ON b.id = sp.bank_id
       LEFT JOIN classes c ON c.id = sp.class_id
       WHERE sp.teacher_id = ?
       ORDER BY sp.created_at DESC
       LIMIT 5`
    )
    .all(teacherId);

  const avgRecallRow = db
    .prepare(
      `SELECT ROUND(AVG(CASE WHEN qs.total_questions > 0 THEN (qs.moderated_score * 100.0 / qs.total_questions) ELSE NULL END), 1) AS avg_recall
       FROM quiz_submissions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE q.teacher_id = ?`
    )
    .get(teacherId);

  res.json({
    stats: {
      bankCount,
      questionCount,
      classCount,
      studentCount,
      studyPackCount,
      quizCount: quizzes.length,
      pendingModeration,
      flaggedAnswers,
      avgRecall: avgRecallRow?.avg_recall ?? null,
    },
    recentQuizzes: quizzes,
    recentStudyPacks: studyPacks,
  });
});

module.exports = router;
