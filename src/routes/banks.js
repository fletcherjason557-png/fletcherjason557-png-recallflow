const express = require('express');
const multer = require('multer');
const XLSX = require('xlsx');
const { getDb, runTransaction } = require('../db/database');
const { requireTeacher } = require('../middleware/auth');

const router = express.Router();
router.use(requireTeacher);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(csv|xlsx|xls)$/i;
    if (allowed.test(file.originalname || '')) {
      cb(null, true);
    } else {
      cb(new Error('Only .csv, .xlsx, and .xls files are supported.'));
    }
  },
});

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function detectColumnMapping(headers) {
  const lower = headers.map((h) => String(h || '').trim().toLowerCase());
  const find = (patterns, fallbackIdx = -1) => {
    for (const pat of patterns) {
      const idx = lower.findIndex((h) => pat.test(h));
      if (idx !== -1) return headers[idx];
    }
    return fallbackIdx >= 0 && headers[fallbackIdx] ? headers[fallbackIdx] : '';
  };

  return {
    topic: find([/^topic$/, /topic|unit|module|section|category|theme/], headers.length >= 3 ? 0 : -1),
    question: find([/^question$/, /^q$/, /question|prompt|term|front/], headers.length >= 3 ? 1 : 0),
    answer: find([/^answer$/, /^a$/, /answer|mark\s*scheme|response|definition|back/], headers.length >= 3 ? 2 : 1),
    hint: find([/^hint$/, /hint|clue|explanation|note|scaffold/], -1),
  };
}

// Downloadable CSV / Excel template
router.get('/template/:format', (req, res) => {
  const format = String(req.params.format || 'xlsx').toLowerCase();
  const sampleRows = [
    ['Topic', 'Question', 'Answer', 'Hint'],
    ['Cell Structure', 'What is the function of ribosomes?', 'Site of protein synthesis', 'Produces polypeptides'],
    ['Transport in Cells', 'Define diffusion.', 'Net movement of particles from high to low concentration', 'Passive process'],
    ['Enzymes', 'What happens to an enzyme at too high a temperature?', 'It denatures — the active site changes shape so the substrate no longer fits', 'Avoid saying it dies'],
  ];

  if (format === 'csv') {
    const csv = sampleRows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="recallflow-question-template.csv"');
    return res.send(csv);
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 22 }, { wch: 48 }, { wch: 52 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Questions');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="recallflow-question-template.xlsx"');
  res.send(buf);
});

// Upload & parse CSV / Excel for interactive preview + column mapping
router.post('/upload/preview', (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'File upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a CSV or Excel file to upload.' });
    }

    try {
      const workbook = XLSX.read(req.file.buffer, { type: 'buffer', codepage: 65001 });
      const sheetNames = workbook.SheetNames || [];
      if (!sheetNames.length) {
        return res.status(400).json({ error: 'No sheets found in uploaded file.' });
      }

      const requestedSheet = req.body?.sheetName;
      const activeSheet = sheetNames.includes(requestedSheet) ? requestedSheet : sheetNames[0];
      const sheet = workbook.Sheets[activeSheet];
      const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

      // Remove leading empty rows
      const nonEmpty = matrix.filter((row) => Array.isArray(row) && row.some((c) => String(c).trim() !== ''));
      if (nonEmpty.length < 2) {
        return res.status(400).json({ error: 'File must contain a header row and at least one question row.' });
      }

      const headers = nonEmpty[0].map((h, i) => String(h || '').trim() || `Column ${i + 1}`);
      const rows = nonEmpty.slice(1).map((row) => {
        const obj = {};
        headers.forEach((h, idx) => {
          obj[h] = String(row[idx] ?? '').trim();
        });
        return obj;
      });

      const suggestedMapping = detectColumnMapping(headers);
      const suggestedTitle = (req.file.originalname || 'Uploaded Bank')
        .replace(/\.(csv|xlsx|xls)$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();

      res.json({
        fileName: req.file.originalname,
        sheetNames,
        activeSheet,
        headers,
        suggestedMapping,
        suggestedTitle,
        totalRows: rows.length,
        rows,
      });
    } catch (parseErr) {
      res.status(400).json({ error: `Could not parse spreadsheet: ${parseErr.message}` });
    }
  });
});

// Commit mapped rows into a new or existing question bank
router.post('/upload/commit', (req, res) => {
  const db = getDb();
  const {
    mode = 'new',
    bank_id = null,
    title = '',
    subject = '',
    description = '',
    mapping = {},
    rows = [],
  } = req.body || {};

  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: 'No question rows provided to import.' });
  }
  if (!mapping.question || !mapping.answer) {
    return res.status(400).json({ error: 'Both Question and Answer columns must be mapped.' });
  }

  let targetBankId = null;
  if (mode === 'existing') {
    const existing = db
      .prepare('SELECT id FROM question_banks WHERE id = ? AND teacher_id = ?')
      .get(Number(bank_id), req.teacher.id);
    if (!existing) {
      return res.status(404).json({ error: 'Target question bank not found.' });
    }
    targetBankId = existing.id;
  } else {
    if (!String(title).trim()) {
      return res.status(400).json({ error: 'Please enter a title for the new question bank.' });
    }
  }

  const validItems = [];
  let skipped = 0;

  for (const row of rows) {
    const question = String(row[mapping.question] ?? '').trim();
    const answer = String(row[mapping.answer] ?? '').trim();
    const topic = mapping.topic ? String(row[mapping.topic] ?? '').trim() || 'General' : 'General';
    const hint = mapping.hint ? String(row[mapping.hint] ?? '').trim() : '';

    if (!question || !answer) {
      skipped++;
      continue;
    }
    validItems.push({ topic, question, answer, hint });
  }

  if (!validItems.length) {
    return res.status(400).json({ error: 'No valid rows found (every row requires both a Question and Answer).' });
  }

  runTransaction(db, () => {
    if (mode !== 'existing') {
      const r = db
        .prepare('INSERT INTO question_banks (teacher_id, title, subject, description) VALUES (?, ?, ?, ?)')
        .run(req.teacher.id, String(title).trim(), String(subject).trim(), String(description).trim());
      targetBankId = Number(r.lastInsertRowid);
    } else {
      db.prepare("UPDATE question_banks SET updated_at = datetime('now') WHERE id = ?").run(targetBankId);
    }

    const insertQ = db.prepare(
      'INSERT INTO questions (bank_id, topic, question, answer, hint) VALUES (?, ?, ?, ?, ?)'
    );
    for (const item of validItems) {
      insertQ.run(targetBankId, item.topic, item.question, item.answer, item.hint);
    }
  });

  const bank = db.prepare('SELECT * FROM question_banks WHERE id = ?').get(targetBankId);
  res.status(201).json({
    bank,
    imported: validItems.length,
    skipped,
  });
});

// List teacher's question banks with topic breakdown
router.get('/', (req, res) => {
  const db = getDb();
  const banks = db
    .prepare(
      `SELECT b.*,
              (SELECT COUNT(*) FROM questions q WHERE q.bank_id = b.id) AS question_count,
              (SELECT COUNT(DISTINCT q.topic) FROM questions q WHERE q.bank_id = b.id) AS topic_count
       FROM question_banks b
       WHERE b.teacher_id = ?
       ORDER BY b.updated_at DESC, b.id DESC`
    )
    .all(req.teacher.id);

  const topicRows = db
    .prepare(
      `SELECT q.bank_id, q.topic, COUNT(*) AS count
       FROM questions q
       JOIN question_banks b ON b.id = q.bank_id
       WHERE b.teacher_id = ?
       GROUP BY q.bank_id, q.topic
       ORDER BY q.topic ASC`
    )
    .all(req.teacher.id);

  const topicsByBank = {};
  for (const row of topicRows) {
    if (!topicsByBank[row.bank_id]) topicsByBank[row.bank_id] = [];
    topicsByBank[row.bank_id].push({ topic: row.topic, count: row.count });
  }

  res.json({
    banks: banks.map((b) => ({
      ...b,
      topics: topicsByBank[b.id] || [],
    })),
  });
});

router.post('/', (req, res) => {
  const { title, subject = '', description = '' } = req.body || {};
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    return res.status(400).json({ error: 'Question bank title is required.' });
  }

  const db = getDb();
  const r = db
    .prepare('INSERT INTO question_banks (teacher_id, title, subject, description) VALUES (?, ?, ?, ?)')
    .run(req.teacher.id, cleanTitle, String(subject).trim(), String(description).trim());

  const bank = db.prepare('SELECT * FROM question_banks WHERE id = ?').get(Number(r.lastInsertRowid));
  res.status(201).json({ bank: { ...bank, question_count: 0, topic_count: 0, topics: [] } });
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const bank = db
    .prepare('SELECT * FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(Number(req.params.id), req.teacher.id);

  if (!bank) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  const questions = db
    .prepare('SELECT * FROM questions WHERE bank_id = ? ORDER BY topic ASC, id ASC')
    .all(bank.id);

  const topicMap = new Map();
  for (const q of questions) {
    topicMap.set(q.topic, (topicMap.get(q.topic) || 0) + 1);
  }
  const topics = Array.from(topicMap.entries()).map(([topic, count]) => ({ topic, count }));

  res.json({ bank, topics, questions });
});

router.put('/:id', (req, res) => {
  const db = getDb();
  const bankId = Number(req.params.id);
  const existing = db
    .prepare('SELECT id FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(bankId, req.teacher.id);

  if (!existing) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  const { title, subject = '', description = '' } = req.body || {};
  if (!String(title || '').trim()) {
    return res.status(400).json({ error: 'Title is required.' });
  }

  db.prepare(
    `UPDATE question_banks
     SET title = ?, subject = ?, description = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(String(title).trim(), String(subject).trim(), String(description).trim(), bankId);

  const updated = db.prepare('SELECT * FROM question_banks WHERE id = ?').get(bankId);
  res.json({ bank: updated });
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  const r = db
    .prepare('DELETE FROM question_banks WHERE id = ? AND teacher_id = ?')
    .run(Number(req.params.id), req.teacher.id);
  if (!r.changes) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }
  res.json({ ok: true });
});

// Export a question bank as CSV
router.get('/:id/export', (req, res) => {
  const db = getDb();
  const bank = db
    .prepare('SELECT * FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(Number(req.params.id), req.teacher.id);
  if (!bank) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  const questions = db
    .prepare('SELECT topic, question, answer, hint FROM questions WHERE bank_id = ? ORDER BY topic ASC, id ASC')
    .all(bank.id);

  const lines = [
    ['Topic', 'Question', 'Answer', 'Hint'].join(','),
    ...questions.map((q) => [q.topic, q.question, q.answer, q.hint].map(escapeCsvCell).join(',')),
  ];

  const safeFile = bank.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'question-bank';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}.csv"`);
  res.send(lines.join('\r\n'));
});

// Question CRUD within a bank
router.post('/:id/questions', (req, res) => {
  const db = getDb();
  const bankId = Number(req.params.id);
  const bank = db
    .prepare('SELECT id FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(bankId, req.teacher.id);
  if (!bank) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  const { topic = 'General', question, answer, hint = '' } = req.body || {};
  if (!String(question || '').trim() || !String(answer || '').trim()) {
    return res.status(400).json({ error: 'Both question and answer are required.' });
  }

  const r = db
    .prepare('INSERT INTO questions (bank_id, topic, question, answer, hint) VALUES (?, ?, ?, ?, ?)')
    .run(
      bankId,
      String(topic || 'General').trim() || 'General',
      String(question).trim(),
      String(answer).trim(),
      String(hint || '').trim()
    );

  db.prepare("UPDATE question_banks SET updated_at = datetime('now') WHERE id = ?").run(bankId);
  const created = db.prepare('SELECT * FROM questions WHERE id = ?').get(Number(r.lastInsertRowid));
  res.status(201).json({ question: created });
});

router.put('/:id/questions/:questionId', (req, res) => {
  const db = getDb();
  const bankId = Number(req.params.id);
  const questionId = Number(req.params.questionId);
  const bank = db
    .prepare('SELECT id FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(bankId, req.teacher.id);
  if (!bank) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  const { topic = 'General', question, answer, hint = '' } = req.body || {};
  if (!String(question || '').trim() || !String(answer || '').trim()) {
    return res.status(400).json({ error: 'Both question and answer are required.' });
  }

  const r = db
    .prepare(
      `UPDATE questions SET topic = ?, question = ?, answer = ?, hint = ?
       WHERE id = ? AND bank_id = ?`
    )
    .run(
      String(topic || 'General').trim() || 'General',
      String(question).trim(),
      String(answer).trim(),
      String(hint || '').trim(),
      questionId,
      bankId
    );

  if (!r.changes) {
    return res.status(404).json({ error: 'Question not found.' });
  }

  db.prepare("UPDATE question_banks SET updated_at = datetime('now') WHERE id = ?").run(bankId);
  const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
  res.json({ question: updated });
});

router.delete('/:id/questions/:questionId', (req, res) => {
  const db = getDb();
  const bankId = Number(req.params.id);
  const questionId = Number(req.params.questionId);
  const bank = db
    .prepare('SELECT id FROM question_banks WHERE id = ? AND teacher_id = ?')
    .get(bankId, req.teacher.id);
  if (!bank) {
    return res.status(404).json({ error: 'Question bank not found.' });
  }

  db.prepare('DELETE FROM questions WHERE id = ? AND bank_id = ?').run(questionId, bankId);
  db.prepare("UPDATE question_banks SET updated_at = datetime('now') WHERE id = ?").run(bankId);
  res.json({ ok: true });
});

module.exports = router;
