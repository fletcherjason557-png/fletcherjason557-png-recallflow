const express = require('express');
const { getDb } = require('../db/database');
const { requireTeacher, generateShareCode } = require('../middleware/auth');

const teacherRouter = express.Router();
teacherRouter.use(requireTeacher);

teacherRouter.get('/', (req, res) => {
  const db = getDb();
  const packs = db
    .prepare(
      `SELECT sp.*, b.title AS bank_title, b.subject, c.name AS class_name
       FROM study_packs sp
       JOIN question_banks b ON b.id = sp.bank_id
       LEFT JOIN classes c ON c.id = sp.class_id
       WHERE sp.teacher_id = ?
       ORDER BY sp.created_at DESC`
    )
    .all(req.teacher.id);

  const enriched = packs.map((p) => {
    let topics = [];
    try {
      topics = JSON.parse(p.topics_json || '[]');
    } catch (_) {
      topics = [];
    }

    let questionCount = 0;
    if (topics.length > 0) {
      const placeholders = topics.map(() => '?').join(',');
      questionCount = db
        .prepare(`SELECT COUNT(*) AS count FROM questions WHERE bank_id = ? AND topic IN (${placeholders})`)
        .get(p.bank_id, ...topics).count;
    } else {
      questionCount = db.prepare('SELECT COUNT(*) AS count FROM questions WHERE bank_id = ?').get(p.bank_id).count;
    }

    return { ...p, topics, question_count: questionCount };
  });

  res.json({ studyPacks: enriched });
});

teacherRouter.post('/', (req, res) => {
  const db = getDb();
  const { title, bank_id, class_id = null, topics = [], instructions = '' } = req.body || {};
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle || !bank_id) {
    return res.status(400).json({ error: 'Title and Question Bank are required.' });
  }

  const bank = db
    .prepare('SELECT id, subject FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(Number(bank_id), req.teacher.id);
  if (!bank) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  const prefix = (bank.subject || 'SP').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'SP';
  let shareCode = generateShareCode(prefix, 3);
  while (db.prepare('SELECT id FROM study_packs WHERE share_code = ?').get(shareCode)) {
    shareCode = generateShareCode(prefix, 4);
  }

  const r = db
    .prepare(
      `INSERT INTO study_packs (teacher_id, bank_id, class_id, title, share_code, topics_json, instructions)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.teacher.id,
      bank.id,
      class_id ? Number(class_id) : null,
      cleanTitle,
      shareCode,
      JSON.stringify(Array.isArray(topics) ? topics : []),
      String(instructions || '').trim()
    );

  const created = db.prepare('SELECT * FROM study_packs WHERE id = ?').get(Number(r.lastInsertRowid));
  res.status(201).json({ studyPack: { ...created, topics: Array.isArray(topics) ? topics : [] } });
});

teacherRouter.patch('/:id/toggle', (req, res) => {
  const db = getDb();
  const pack = db
    .prepare('SELECT id, is_active FROM study_packs WHERE id = ? AND teacher_id = ?')
    .get(Number(req.params.id), req.teacher.id);
  if (!pack) {
    return res.status(404).json({ error: 'Study pack not found.' });
  }

  const nextState = pack.is_active ? 0 : 1;
  db.prepare('UPDATE study_packs SET is_active = ? WHERE id = ?').run(nextState, pack.id);
  res.json({ id: pack.id, is_active: nextState });
});

teacherRouter.delete('/:id', (req, res) => {
  const db = getDb();
  const r = db
    .prepare('DELETE FROM study_packs WHERE id = ? AND teacher_id = ?')
    .run(Number(req.params.id), req.teacher.id);
  if (!r.changes) {
    return res.status(404).json({ error: 'Study pack not found.' });
  }
  res.json({ ok: true });
});

// Public student study pack endpoint
const publicRouter = express.Router();

publicRouter.get('/:code', (req, res) => {
  const db = getDb();
  const code = String(req.params.code || '').trim().toUpperCase();
  const pack = db
    .prepare(
      `SELECT sp.*, b.title AS bank_title, b.subject, t.name AS teacher_name, t.school, c.name AS class_name
       FROM study_packs sp
       JOIN question_banks b ON b.id = sp.bank_id
       JOIN teachers t ON t.id = sp.teacher_id
       LEFT JOIN classes c ON c.id = sp.class_id
       WHERE UPPER(sp.share_code) = ?`
    )
    .get(code);

  if (!pack) {
    return res.status(404).json({ error: `No Study Pack found with code "${code}". Check the code with your teacher.` });
  }
  if (!pack.is_active) {
    return res.status(403).json({ error: 'This Study Pack is currently paused by your teacher.' });
  }

  db.prepare('UPDATE study_packs SET view_count = view_count + 1 WHERE id = ?').run(pack.id);

  let selectedTopics = [];
  try {
    selectedTopics = JSON.parse(pack.topics_json || '[]');
  } catch (_) {
    selectedTopics = [];
  }

  let questions = db
    .prepare('SELECT id, topic, question, answer, hint FROM questions WHERE bank_id = ? ORDER BY topic ASC, id ASC')
    .all(pack.bank_id);

  if (selectedTopics.length > 0) {
    const allowed = new Set(selectedTopics);
    questions = questions.filter((q) => allowed.has(q.topic));
  }

  const topics = Array.from(new Set(questions.map((q) => q.topic)));

  res.json({
    studyPack: {
      id: pack.id,
      title: pack.title,
      share_code: pack.share_code,
      bank_title: pack.bank_title,
      subject: pack.subject,
      teacher_name: pack.teacher_name,
      school: pack.school,
      class_name: pack.class_name,
      instructions: pack.instructions,
      view_count: pack.view_count + 1,
      topics,
    },
    questions,
  });
});

module.exports = {
  teacherStudyPackRouter: teacherRouter,
  publicStudyPackRouter: publicRouter,
};
