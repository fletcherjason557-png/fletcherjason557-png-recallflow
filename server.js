const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const compression = require('compression');

const { getDb, closeDb, getDatabasePath } = require('./src/db/database');
const { seedIfEmpty } = require('./src/db/seed');
const { attachTeacher } = require('./src/middleware/auth');

const authRoutes = require('./src/routes/auth');
const dashboardRoutes = require('./src/routes/dashboard');
const classesRoutes = require('./src/routes/classes');
const banksRoutes = require('./src/routes/banks');
const whiteboardRoutes = require('./src/routes/whiteboard');
const { teacherStudyPackRouter, publicStudyPackRouter } = require('./src/routes/studyPacks');
const { teacherQuizRouter, publicQuizRouter } = require('./src/routes/quizzes');

function createApp() {
  // Initialize SQLite schema and seed demo data on fresh DB
  getDb();
  if (process.env.SKIP_SEED !== 'true') {
    seedIfEmpty();
  }

  const app = express();
  app.set('trust proxy', 1);

  // Lightweight security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(compression());
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(attachTeacher);

  // Health check for Render / Railway / Docker
  app.get('/api/health', (_req, res) => {
    try {
      const db = getDb();
      db.prepare('SELECT 1 AS ok').get();
      res.json({
        status: 'ok',
        app: 'RecallFlow',
        node: process.version,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ status: 'error', error: err.message });
    }
  });

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/classes', classesRoutes);
  app.use('/api/banks', banksRoutes);
  app.use('/api/whiteboard', whiteboardRoutes);
  app.use('/api/study-packs', teacherStudyPackRouter);
  app.use('/api/public/study', publicStudyPackRouter);
  app.use('/api/quizzes', teacherQuizRouter);
  app.use('/api/public/quiz', publicQuizRouter);

  // Unknown API route returns JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Static frontend assets
  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir, { index: false }));

  // SPA fallback
  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  // Global error handler
  app.use((err, _req, res, _next) => {
    console.error('[RecallFlow Error]', err);
    res.status(err.status || 500).json({
      error: err.message || 'Internal server error',
    });
  });

  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const app = createApp();

  const server = app.listen(PORT, HOST, () => {
    console.log(`RecallFlow listening on http://${HOST}:${PORT}`);
    console.log(`SQLite database: ${getDatabasePath()}`);
  });

  const shutdown = () => {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = { createApp };
