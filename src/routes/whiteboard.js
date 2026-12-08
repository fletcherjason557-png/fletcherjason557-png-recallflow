const express = require('express');
const { getDb } = require('../db/database');
const { requireTeacher } = require('../middleware/auth');

const router = express.Router();
router.use(requireTeacher);

router.post('/generate', (req, res) => {
  const db = getDb();
  const { bank_id, topics = [], count = 5, shuffle = true, class_id = null } = req.body || {};

  const bank = db
    .prepare('SELECT * FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(Number(bank_id), req.teacher.id);

  if (!bank) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  let allQuestions = db
    .prepare('SELECT id, topic, question, answer, hint FROM questions WHERE bank_id = ? ORDER BY id ASC')
    .all(bank.id);

  if (Array.isArray(topics) && topics.length > 0) {
    const topicSet = new Set(topics);
    allQuestions = allQuestions.filter((q) => topicSet.has(q.topic));
  }

  if (shuffle) {
    for (let i = allQuestions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allQuestions[i], allQuestions[j]] = [allQuestions[j], allQuestions[i]];
    }
  }

  const limit = Math.max(1, Math.min(20, Number(count) || 5));
  const selected = allQuestions.slice(0, limit);

  let students = [];
  if (class_id) {
    const cls = db
      .prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?')
      .get(Number(class_id), req.teacher.id);
    if (cls) {
      students = db
        .prepare('SELECT id, first_name, last_name FROM students WHERE class_id = ? ORDER BY first_name ASC')
        .all(cls.id)
        .map((s) => `${s.first_name} ${s.last_name}`.trim());
    }
  }

  res.json({
    bank: { id: bank.id, title: bank.title, subject: bank.subject },
    totalAvailable: allQuestions.length,
    questions: selected,
    students,
  });
});

module.exports = router;
