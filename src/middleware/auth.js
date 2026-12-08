const crypto = require('node:crypto');
const { getDb } = require('../db/database');

const COOKIE_NAME = 'rf_session';
const SESSION_TTL_DAYS = 14;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function createSession(teacherId) {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token, teacher_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    teacherId,
    expires
  );
  return { token, expires };
}

function deleteSession(token) {
  if (!token) return;
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.ALLOW_INSECURE_COOKIE !== 'true',
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

function attachTeacher(req, _res, next) {
  let token = req.cookies?.[COOKIE_NAME];
  if (!token) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
  }
  if (!token) {
    req.teacher = null;
    return next();
  }
  const db = getDb();
  const row = db
    .prepare(
      `SELECT t.id, t.name, t.email, t.school, s.expires_at
       FROM sessions s
       JOIN teachers t ON t.id = s.teacher_id
       WHERE s.token = ?`
    )
    .get(token);

  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    if (row) deleteSession(token);
    req.teacher = null;
    return next();
  }

  req.teacher = {
    id: row.id,
    name: row.name,
    email: row.email,
    school: row.school,
  };
  req.sessionToken = token;
  next();
}

function requireTeacher(req, res, next) {
  if (!req.teacher) {
    return res.status(401).json({ error: 'Authentication required. Please sign in as a teacher.' });
  }
  next();
}

function generateShareCode(prefix = 'RF', length = 4) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let body = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    body += chars[bytes[i] % chars.length];
  }
  return `${prefix}-${body}`;
}

module.exports = {
  COOKIE_NAME,
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  setSessionCookie,
  clearSessionCookie,
  attachTeacher,
  requireTeacher,
  generateShareCode,
};
