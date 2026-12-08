const express = require('express');
const { getDb } = require('../db/database');
const {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  setSessionCookie,
  clearSessionCookie,
} = require('../middleware/auth');

const router = express.Router();

router.get('/me', (req, res) => {
  res.json({ teacher: req.teacher || null });
});

router.post('/register', (req, res) => {
  const { name, email, school = '', password } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanSchool = String(school || '').trim();

  if (!cleanName || !cleanEmail || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM teachers WHERE email = ?').get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passHash = hashPassword(password);
  const result = db
    .prepare('INSERT INTO teachers (name, email, school, password_hash) VALUES (?, ?, ?, ?)')
    .run(cleanName, cleanEmail, cleanSchool, passHash);
  const teacherId = Number(result.lastInsertRowid);

  const session = createSession(teacherId);
  setSessionCookie(res, session.token);

  res.status(201).json({
    teacher: { id: teacherId, name: cleanName, email: cleanEmail, school: cleanSchool },
    token: session.token,
  });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();

  if (!cleanEmail || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const db = getDb();
  const teacher = db
    .prepare('SELECT id, name, email, school, password_hash FROM teachers WHERE email = ?')
    .get(cleanEmail);

  if (!teacher || !verifyPassword(password, teacher.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const session = createSession(teacher.id);
  setSessionCookie(res, session.token);

  res.json({
    teacher: {
      id: teacher.id,
      name: teacher.name,
      email: teacher.email,
      school: teacher.school,
    },
    token: session.token,
  });
});

router.post('/demo', (_req, res) => {
  const db = getDb();
  const demo = db
    .prepare('SELECT id, name, email, school FROM teachers WHERE email = ?')
    .get('ms.clarke@recallflow.edu');

  if (!demo) {
    return res.status(404).json({ error: 'Demo account is not initialized.' });
  }

  const session = createSession(demo.id);
  setSessionCookie(res, session.token);

  res.json({ teacher: demo, token: session.token });
});

router.post('/logout', (req, res) => {
  if (req.sessionToken) {
    deleteSession(req.sessionToken);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

module.exports = router;
