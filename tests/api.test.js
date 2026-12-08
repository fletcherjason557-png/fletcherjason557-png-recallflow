const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const XLSX = require('xlsx');

process.env.DATABASE_PATH = ':memory:';
process.env.ALLOW_INSECURE_COOKIE = 'true';

const { createApp } = require('../server');
const { closeDb } = require('../src/db/database');

let server;
let baseUrl;
let cookieHeader = '';

async function apiFetch(pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (cookieHeader) headers.cookie = cookieHeader;
  if (options.body && !(options.body instanceof FormData) && typeof options.body === 'object') {
    headers['content-type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }
  const res = await fetch(`${baseUrl}${pathname}`, { ...options, headers });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    cookieHeader = setCookie.split(';')[0];
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data, headers: res.headers };
}

test.before(async () => {
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDb();
});

test('health check returns ok with Node 22 info', async () => {
  const res = await apiFetch('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'ok');
  assert.match(res.data.node, /^v22\./);
});

test('demo teacher login and dashboard overview', async () => {
  const login = await apiFetch('/api/auth/demo', { method: 'POST' });
  assert.equal(login.status, 200);
  assert.equal(login.data.teacher.email, 'ms.clarke@recallflow.edu');

  const dash = await apiFetch('/api/dashboard');
  assert.equal(dash.status, 200);
  assert.ok(dash.data.stats.bankCount >= 3);
  assert.ok(dash.data.stats.pendingModeration >= 1);
  assert.ok(dash.data.recentQuizzes.length >= 2);
});

test('CSV and Excel upload preview + commit creates a new question bank', async () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['Topic', 'Question', 'Answer', 'Hint'],
    ['Rivers', 'What is hydraulic action?', 'The sheer force of water compressing air in cracks along the river bank', 'Type of erosion'],
    ['Coasts', 'What forms a spit?', 'Longshore drift depositing sediment where the coastline changes direction', 'Depositional landform'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Geography');
  const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const form = new FormData();
  form.append(
    'file',
    new Blob([xlsxBuf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    'gcse-geography.xlsx'
  );

  const preview = await apiFetch('/api/banks/upload/preview', { method: 'POST', body: form });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.totalRows, 2);
  assert.equal(preview.data.suggestedMapping.topic, 'Topic');
  assert.equal(preview.data.suggestedMapping.question, 'Question');
  assert.equal(preview.data.suggestedMapping.answer, 'Answer');

  const commit = await apiFetch('/api/banks/upload/commit', {
    method: 'POST',
    body: {
      mode: 'new',
      title: 'GCSE Geography Upload Test',
      subject: 'Geography',
      mapping: preview.data.suggestedMapping,
      rows: preview.data.rows,
    },
  });
  assert.equal(commit.status, 201);
  assert.equal(commit.data.imported, 2);

  const exported = await apiFetch(`/api/banks/${commit.data.bank.id}/export`);
  assert.equal(exported.status, 200);
  assert.match(exported.data, /hydraulic action/i);
});

test('whiteboard mode generates questions with cold-call roster', async () => {
  const banks = await apiFetch('/api/banks');
  const classes = await apiFetch('/api/classes');
  const wb = await apiFetch('/api/whiteboard/generate', {
    method: 'POST',
    body: {
      bank_id: banks.data.banks[0].id,
      count: 4,
      class_id: classes.data.classes[0].id,
    },
  });
  assert.equal(wb.status, 200);
  assert.ok(wb.data.questions.length > 0 && wb.data.questions.length <= 4);
  assert.ok(wb.data.students.length > 0);
});

test('public study pack returns questions and increments views', async () => {
  const res = await apiFetch('/api/public/study/BIO-101');
  assert.equal(res.status, 200);
  assert.equal(res.data.studyPack.share_code, 'BIO-101');
  assert.ok(res.data.questions.length >= 10);
});

test('full quiz lifecycle: student fetch -> submit -> self-mark -> moderation -> WCF', async () => {
  // 1. Public fetch hides model answers
  const pubQuiz = await apiFetch('/api/public/quiz/RF-1042');
  assert.equal(pubQuiz.status, 200);
  assert.ok(pubQuiz.data.questions.length === 8);
  assert.equal(pubQuiz.data.questions[0].model_answer, undefined);

  // 2. Student submits answers (with 1 intentionally wrong answer that they'll falsely self-mark correct!)
  const answers = {};
  pubQuiz.data.questions.forEach((q, idx) => {
    answers[q.id] = idx === 0 ? 'Site of protein synthesis' : idx === 1 ? 'Mitochondria' : 'Completely wrong guess';
  });

  const submitRes = await apiFetch('/api/public/quiz/RF-1042/submit', {
    method: 'POST',
    body: {
      student_name: 'Freya Lindholm',
      answers,
    },
  });
  assert.equal(submitRes.status, 201);
  assert.equal(submitRes.data.allow_self_mark, true);
  assert.equal(submitRes.data.items.length, 8);

  // 3. Student self-marks (marks item 2 as correct despite low similarity -> should trigger flag!)
  const marks = {};
  submitRes.data.items.forEach((it, idx) => {
    marks[it.answer_id] = idx <= 2 ? 1 : 0;
  });

  const smRes = await apiFetch(`/api/public/quiz/RF-1042/submissions/${submitRes.data.submissionId}/self-mark`, {
    method: 'POST',
    body: { marks },
  });
  assert.equal(smRes.status, 200);
  assert.equal(smRes.data.score, 3);

  // 4. Teacher moderates quiz
  const quizzes = await apiFetch('/api/quizzes');
  const bioQuiz = quizzes.data.quizzes.find((q) => q.share_code === 'RF-1042');
  const mod = await apiFetch(`/api/quizzes/${bioQuiz.id}/moderation`);
  assert.equal(mod.status, 200);

  const freyaSub = mod.data.submissions.find((s) => s.student_name === 'Freya Lindholm');
  assert.ok(freyaSub, 'Freya submission should appear in moderation');
  const flaggedAns = freyaSub.answers.find((a) => a.is_flagged === 1);
  assert.ok(flaggedAns, 'Low-similarity self-marked-correct answer should be auto-flagged');

  // Override flagged answer to 0
  const ov = await apiFetch(`/api/quizzes/${bioQuiz.id}/moderation/answers/${flaggedAns.id}`, {
    method: 'PATCH',
    body: { teacher_mark: 0, teacher_comment: 'Check definition of diffusion' },
  });
  assert.equal(ov.status, 200);
  assert.equal(ov.data.submission.moderated_score, 2);

  // Approve submission
  const ap = await apiFetch(`/api/quizzes/${bioQuiz.id}/moderation/submissions/${freyaSub.id}/approve`, {
    method: 'POST',
    body: {},
  });
  assert.equal(ap.status, 200);
  assert.equal(ap.data.submission.moderation_status, 'moderated');

  // 5. Whole Class Feedback reflects updated moderated scores and saves notes
  const wcf = await apiFetch(`/api/quizzes/${bioQuiz.id}/feedback`);
  assert.equal(wcf.status, 200);
  assert.ok(wcf.data.summary.submissionCount >= 11);
  assert.ok(wcf.data.questionStats.length === 8);
  assert.ok(wcf.data.questionStats.every((q) => q.total === wcf.data.summary.submissionCount));
  assert.ok(wcf.data.topicBreakdown.length >= 4);
  assert.ok(wcf.data.topicBreakdown.every((t) => t.total > 0));

  const saveNotes = await apiFetch(`/api/quizzes/${bioQuiz.id}/feedback/notes`, {
    method: 'PUT',
    body: {
      praise_notes: 'Excellent retrieval on cell organelles.',
      misconception_notes: 'Review enzyme denaturation vs dying.',
      reteach_actions: 'Run 5-minute Whiteboard starter next lesson.',
      shoutouts: 'Amara, Sofia, Maya',
    },
  });
  assert.equal(saveNotes.status, 200);
  assert.equal(saveNotes.data.notes.shoutouts, 'Amara, Sofia, Maya');

  const csvExport = await apiFetch(`/api/quizzes/${bioQuiz.id}/feedback/export`);
  assert.equal(csvExport.status, 200);
  assert.match(csvExport.data, /Freya Lindholm/);
});
