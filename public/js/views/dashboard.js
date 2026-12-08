import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, copyText, pctColor, formatDate, icons } from '../utils.js';

export async function renderDashboard(container, { teacher }) {
  document.title = 'Teacher Dashboard — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Loading your classroom overview…</p></div>`;

  try {
    const data = await api.get('/api/dashboard');
    const { stats, recentQuizzes, recentStudyPacks } = data;

    container.innerHTML = `
      <header class="page-header">
        <div>
          <h1 class="page-title">Welcome back, ${esc(teacher.name)}</h1>
          <p class="page-subtitle">${esc(teacher.school || 'RecallFlow Teacher Workspace')} · Retrieval practice overview</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-coral" id="dash-wb-btn">${icons.whiteboard} Launch Whiteboard</button>
          <button class="btn btn-primary" id="dash-quiz-btn">${icons.plus} New Quiz</button>
          <button class="btn btn-secondary" id="dash-upload-btn">${icons.upload} Upload CSV / Excel</button>
        </div>
      </header>

      <section class="grid-4" style="margin-bottom:24px;">
        <div class="stat-card">
          <span class="stat-label">Pending Moderation</span>
          <span class="stat-value ${stats.pendingModeration > 0 ? 'coral' : ''}">${stats.pendingModeration}</span>
          <span class="stat-meta">${stats.flaggedAnswers} flagged self-mark${stats.flaggedAnswers === 1 ? '' : 's'} to inspect</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Average Recall</span>
          <span class="stat-value green">${stats.avgRecall !== null ? `${Math.round(stats.avgRecall)}%` : '—'}</span>
          <span class="stat-meta">Across moderated & self-marked quizzes</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Question Banks</span>
          <span class="stat-value">${stats.bankCount}</span>
          <span class="stat-meta">${stats.questionCount} retrieval questions ready</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Classes & Study Packs</span>
          <span class="stat-value">${stats.classCount}</span>
          <span class="stat-meta">${stats.studentCount} students · ${stats.studyPackCount} study pack${stats.studyPackCount === 1 ? '' : 's'}</span>
        </div>
      </section>

      <div class="grid-2" style="grid-template-columns: 1.55fr 1fr; align-items:start;">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Recent Quizzes & Moderation Queue</h2>
            <button class="btn btn-ghost btn-sm" id="dash-all-quizzes">View all →</button>
          </div>

          ${
            recentQuizzes.length === 0
              ? `<div class="empty-state">
                   <h3>No quizzes assigned yet</h3>
                   <p>Create your first retrieval quiz from a question bank and share the code with your class.</p>
                   <button class="btn btn-primary" id="dash-empty-quiz">Create Quiz</button>
                 </div>`
              : `<div style="display:flex; flex-direction:column; gap:12px;">
                  ${recentQuizzes
                    .map((q) => {
                      const avg = q.avg_score !== null ? Math.round(q.avg_score) : null;
                      return `
                        <div style="border:1px solid var(--border); border-radius:12px; padding:14px 16px; background:var(--surface-subtle);">
                          <div style="display:flex; justify-content:space-between; gap:10px; align-items:flex-start; flex-wrap:wrap;">
                            <div>
                              <div style="font-weight:700; color:var(--sapphire-950); font-size:15px;">${esc(q.title)}</div>
                              <div style="font-size:13px; color:var(--ink-secondary); margin-top:2px;">
                                ${esc(q.class_name || 'Open class')} · ${q.question_count} questions · ${q.submission_count}${q.class_size ? `/${q.class_size}` : ''} submitted
                              </div>
                            </div>
                            <button class="code-pill" data-copy-quiz="${esc(q.share_code)}" title="Copy student quiz link">
                              ${esc(q.share_code)} ${icons.copy}
                            </button>
                          </div>

                          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:12px; flex-wrap:wrap;">
                            <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                              ${
                                avg !== null
                                  ? `<span class="badge badge-${pctColor(avg)}">Avg ${avg}%</span>`
                                  : `<span class="badge badge-muted">No submissions yet</span>`
                              }
                              ${
                                q.pending_count > 0
                                  ? `<span class="badge badge-coral">${q.pending_count} to moderate</span>`
                                  : q.submission_count > 0
                                    ? `<span class="badge badge-green">All moderated</span>`
                                    : ''
                              }
                              ${
                                q.flagged_count > 0
                                  ? `<span class="badge badge-amber">${q.flagged_count} flagged</span>`
                                  : ''
                              }
                            </div>
                            <div style="display:flex; gap:6px;">
                              <button class="btn btn-secondary btn-sm" data-open-mod="${q.id}">Moderate</button>
                              <button class="btn btn-soft btn-sm" data-open-wcf="${q.id}">Whole Class Feedback</button>
                            </div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </section>

        <div style="display:flex; flex-direction:column; gap:18px;">
          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Classroom Quick Launch</h2>
            </div>
            <div style="display:flex; flex-direction:column; gap:10px;">
              <button class="btn btn-primary" id="ql-whiteboard" style="justify-content:flex-start;">
                ${icons.whiteboard} Project Do-Now Starter (Whiteboard Mode)
              </button>
              <button class="btn btn-secondary" id="ql-banks" style="justify-content:flex-start;">
                ${icons.banks} Manage Question Banks & Import Excel
              </button>
              <button class="btn btn-secondary" id="ql-studypacks" style="justify-content:flex-start;">
                ${icons.studyPacks} Create Shareable Study Pack
              </button>
              <button class="btn btn-secondary" id="ql-classes" style="justify-content:flex-start;">
                ${icons.classes} Manage Classes & Student Rosters
              </button>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Active Study Packs</h2>
              <button class="btn btn-ghost btn-sm" id="dash-all-packs">Manage →</button>
            </div>
            ${
              recentStudyPacks.length === 0
                ? `<p style="font-size:13.5px; color:var(--ink-secondary);">No study packs created yet.</p>`
                : `<div style="display:flex; flex-direction:column; gap:10px;">
                    ${recentStudyPacks
                      .map(
                        (sp) => `
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid var(--border); border-radius:10px;">
                          <div style="min-width:0;">
                            <div style="font-weight:600; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(sp.title)}</div>
                            <div style="font-size:12px; color:var(--ink-muted);">${sp.view_count} student views · ${formatDate(sp.created_at)}</div>
                          </div>
                          <button class="btn btn-soft btn-sm mono" data-open-study="${esc(sp.share_code)}">${esc(sp.share_code)}</button>
                        </div>
                      `
                      )
                      .join('')}
                  </div>`
            }
          </section>
        </div>
      </div>
    `;

    document.getElementById('dash-wb-btn')?.addEventListener('click', () => navigate('/whiteboard'));
    document.getElementById('ql-whiteboard')?.addEventListener('click', () => navigate('/whiteboard'));
    document.getElementById('dash-quiz-btn')?.addEventListener('click', () => navigate('/quizzes?new=1'));
    document.getElementById('dash-empty-quiz')?.addEventListener('click', () => navigate('/quizzes?new=1'));
    document.getElementById('dash-upload-btn')?.addEventListener('click', () => navigate('/banks?upload=1'));
    document.getElementById('ql-banks')?.addEventListener('click', () => navigate('/banks'));
    document.getElementById('ql-studypacks')?.addEventListener('click', () => navigate('/study-packs'));
    document.getElementById('ql-classes')?.addEventListener('click', () => navigate('/classes'));
    document.getElementById('dash-all-quizzes')?.addEventListener('click', () => navigate('/quizzes'));
    document.getElementById('dash-all-packs')?.addEventListener('click', () => navigate('/study-packs'));

    container.querySelectorAll('[data-open-mod]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(`/quizzes/${btn.dataset.openMod}/moderate`));
    });
    container.querySelectorAll('[data-open-wcf]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(`/quizzes/${btn.dataset.openWcf}/feedback`));
    });
    container.querySelectorAll('[data-open-study]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(`/study/${btn.dataset.openStudy}`));
    });
    container.querySelectorAll('[data-copy-quiz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.copyQuiz;
        copyText(`${window.location.origin}/quiz/${code}`, `Copied quiz link (${code})`);
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="card"><p style="color:var(--red-700)">${esc(err.message)}</p></div>`;
  }
}
