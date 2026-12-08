const express = require('express');
const { getDb, runTransaction } = require('../db/database');
const { requireTeacher } = require('../middleware/auth');

const router = express.Router();
router.use(requireTeacher);

router.get('/', (req, res) => {
  const db = getDb();
  const classes = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id) AS student_count,
              (SELECT COUNT(*) FROM quizzes q WHERE q.class_id = c.id) AS quiz_count
       FROM classes c
       WHERE c.teacher_id = ?
       ORDER BY c.created_at DESC`
    )
    .all(req.teacher.id);

  res.json({ classes });
});

router.post('/', (req, res) => {
  const { name, subject = '', year_group = '' } = req.body || {};
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    return res.status(400).json({ error: 'Class name is required.' });
  }

  const db = getDb();
  const r = db
    .prepare('INSERT INTO classes (teacher_id, name, subject, year_group) VALUES (?, ?, ?, ?)')
    .run(req.teacher.id, cleanName, String(subject).trim(), String(year_group).trim());

  const created = db.prepare('SELECT * FROM classes WHERE id = ?').get(Number(r.lastInsertRowid));
  res.status(201).json({ class: { ...created, student_count: 0, quiz_count: 0 } });
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const cls = db
    .prepare('SELECT * FROM classes WHERE id = ? AND teacher_id = ?')
    .get(Number(req.params.id), req.teacher.id);

  if (!cls) {
    return res.status(404).json({ error: 'Class not found.' });
  }

  const students = db
    .prepare(
      `SELECT s.*,
              (SELECT COUNT(*) FROM quiz_submissions qs WHERE qs.student_id = s.id) AS quizzes_taken,
              (SELECT ROUND(AVG(CASE WHEN qs.total_questions > 0 THEN qs.moderated_score * 100.0 / qs.total_questions ELSE NULL END), 1)
                 FROM quiz_submissions qs WHERE qs.student_id = s.id) AS avg_score
       FROM students s
       WHERE s.class_id = ?
       ORDER BY s.last_name ASC, s.first_name ASC`
    )
    .all(cls.id);

  res.json({ class: cls, students });
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  const r = db
    .prepare('DELETE FROM classes WHERE id = ? AND teacher_id = ?')
    .run(Number(req.params.id), req.teacher.id);

  if (!r.changes) {
    return res.status(404).json({ error: 'Class not found.' });
  }
  res.json({ ok: true });
});

router.post('/:id/students', (req, res) => {
  const db = getDb();
  const classId = Number(req.params.id);
  const cls = db
    .prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?')
    .get(classId, req.teacher.id);

  if (!cls) {
    return res.status(404).json({ error: 'Class not found.' });
  }

  const { first_name, last_name, bulk_text } = req.body || {};

  // Bulk paste support: "First Last" or "Last, First" per line
  if (typeof bulk_text === 'string' && bulk_text.trim()) {
    const lines = bulk_text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const added = [];
    const insert = db.prepare('INSERT INTO students (class_id, first_name, last_name) VALUES (?, ?, ?)');

    runTransaction(db, () => {
      for (const line of lines) {
        let first = '';
        let last = '';
        if (line.includes(',')) {
          const [l, f] = line.split(',').map((s) => s.trim());
          first = f || '';
          last = l || '';
        } else {
          const parts = line.split(/\s+/);
          first = parts[0] || '';
          last = parts.slice(1).join(' ') || '';
        }
        if (first) {
          const r = insert.run(classId, first, last);
          added.push({ id: Number(r.lastInsertRowid), class_id: classId, first_name: first, last_name: last });
        }
      }
    });

    return res.status(201).json({ added, count: added.length });
  }

  const cleanFirst = String(first_name || '').trim();
  const cleanLast = String(last_name || '').trim();
  if (!cleanFirst) {
    return res.status(400).json({ error: 'Student first name is required.' });
  }

  const r = db
    .prepare('INSERT INTO students (class_id, first_name, last_name) VALUES (?, ?, ?)')
    .run(classId, cleanFirst, cleanLast);

  res.status(201).json({
    student: {
      id: Number(r.lastInsertRowid),
      class_id: classId,
      first_name: cleanFirst,
      last_name: cleanLast,
      quizzes_taken: 0,
      avg_score: null,
    },
  });
});

router.delete('/:id/students/:studentId', (req, res) => {
  const db = getDb();
  const classId = Number(req.params.id);
  const studentId = Number(req.params.studentId);
  const cls = db
    .prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?')
    .get(classId, req.teacher.id);

  if (!cls) {
    return res.status(404).json({ error: 'Class not found.' });
  }

  db.prepare('DELETE FROM students WHERE id = ? AND class_id = ?').run(studentId, classId);
  res.json({ ok: true });
});

module.exports = router;
