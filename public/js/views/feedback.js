import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, pctColor, icons } from '../utils.js';

export async function renderWholeClassFeedback(container, { params }) {
  const quizId = Number(params.id);
  document.title = 'Whole Class Feedback — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Synthesising Whole Class Feedback…</p></div>`;

  let data = null;

  const openPresentationSlide = () => {
    const { quiz, summary, reteachPriorities, notes } = data;
    const host = document.createElement('div');
    host.id = 'wcf-slide-portal';
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.zIndex = '90';
    host.style.overflowY = 'auto';
    document.body.appendChild(host);

    const exit = () => {
      host.remove();
      document.removeEventListener('keydown', onEsc);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') exit();
    };
    document.addEventListener('keydown', onEsc);

    host.innerHTML = `
      <div class="wcf-slide">
        <div class="wcf-slide-inner">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:24px; flex-wrap:wrap; gap:12px;">
            <div>
              <div style="font-size:12.5px; text-transform:uppercase; letter-spacing:0.12em; color:var(--coral-500); font-weight:700;">
                Whole Class Feedback · Classroom Display (Anonymised)
              </div>
              <h1 class="serif" style="color:#fff; font-size:34px; margin-top:4px;">${esc(quiz.title)}</h1>
              <p style="color:rgba(244,246,253,0.75); margin-top:4px;">
                ${esc(quiz.class_name || '')} · Class Average: <strong style="color:#fff;">${summary.avgScorePct}%</strong> · Mastery (≥80%): <strong style="color:#5BE0A8;">${summary.masteryRatePct}%</strong>
              </p>
            </div>
            <div style="display:flex; gap:8px;">
              <button class="wb-btn" id="wcf-slide-fs">⛶ Fullscreen</button>
              <button class="wb-btn primary" id="wcf-slide-exit">Exit Slide (Esc)</button>
            </div>
          </div>

          <div class="grid-2" style="gap:20px; margin-bottom:20px;">
            <div class="wcf-slide-card" style="border-left:4px solid #48D19A;">
              <h2 class="serif" style="color:#5BE0A8; font-size:22px; margin-bottom:10px;">Strengths & Praise</h2>
              <p style="font-size:16.5px; line-height:1.6; white-space:pre-line;">
                ${esc(notes.praise_notes || 'Great effort completing this retrieval quiz!')}
              </p>
              ${
                notes.shoutouts
                  ? `<div style="margin-top:14px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.14);">
                       <div style="font-size:12px; text-transform:uppercase; letter-spacing:0.08em; color:#FFB49D; font-weight:700; margin-bottom:4px;">Shout-Outs</div>
                       <p style="font-size:16px; font-weight:600; color:#fff;">${esc(notes.shoutouts)}</p>
                     </div>`
                  : ''
              }
            </div>

            <div class="wcf-slide-card" style="border-left:4px solid var(--coral-500);">
              <h2 class="serif" style="color:#FFB49D; font-size:22px; margin-bottom:10px;">Our Next Steps / Reteach</h2>
              <p style="font-size:16.5px; line-height:1.6; white-space:pre-line;">
                ${esc(notes.reteach_actions || 'Review the common misconceptions below and add green-pen corrections in your book.')}
              </p>
            </div>
          </div>

          <div class="wcf-slide-card">
            <h2 class="serif" style="color:#fff; font-size:23px; margin-bottom:14px;">Top Misconceptions to Fix Together</h2>
            ${
              reteachPriorities.length === 0
                ? `<p style="font-size:17px; color:#5BE0A8;">Every question scored 75%+ across the class — outstanding retention!</p>`
                : `<div class="${reteachPriorities.length === 1 ? '' : 'grid-2'}" style="gap:16px;">
                    ${reteachPriorities
                      .map(
                        (q) => `
                        <div style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.12); border-radius:12px; padding:16px 18px;">
                          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:6px;">
                            <span class="badge" style="background:rgba(255,255,255,0.16); color:#fff;">${esc(q.topic)}</span>
                            <span class="badge" style="background:var(--coral-600); color:#fff;">${q.accuracyPct}% correct</span>
                          </div>
                          <div style="font-size:17px; font-weight:700; color:#fff; margin-bottom:10px;">${esc(q.question_text)}</div>
                          ${
                            q.commonWrongAnswers.length > 0
                              ? `<div style="font-size:14px; color:#FFC2B0; margin-bottom:8px;">
                                   <strong>Common traps:</strong> ${q.commonWrongAnswers.map((w) => `"${esc(w.text)}"`).join(' · ')}
                                 </div>`
                              : ''
                          }
                          <div style="font-size:15px; color:#DDF8EC; background:rgba(29,130,89,0.25); padding:9px 12px; border-radius:8px;">
                            <strong>Model Answer:</strong> ${esc(q.model_answer)}
                          </div>
                        </div>
                      `
                      )
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      </div>
    `;

    document.getElementById('wcf-slide-exit')?.addEventListener('click', exit);
    document.getElementById('wcf-slide-fs')?.addEventListener('click', () => {
      if (!document.fullscreenElement) host.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    });
  };

  const draw = () => {
    const { quiz, summary, questionStats, topicBreakdown, reteachPriorities, studentBands, notSubmitted, notes } = data;

    container.innerHTML = `
      <div class="breadcrumb no-print">
        <a href="/quizzes" id="wcf-back-quizzes">Quizzes</a> / <span>Whole Class Feedback</span>
      </div>
      <header class="page-header">
        <div>
          <h1 class="page-title">Whole Class Feedback</h1>
          <p class="page-subtitle">${esc(quiz.title)} · ${esc(quiz.class_name || 'Open class')} · ${summary.moderatedCount}/${summary.submissionCount} moderated</p>
        </div>
        <div class="header-actions no-print">
          <button class="btn btn-coral" id="wcf-present-btn">${icons.whiteboard} Project Classroom Slide</button>
          <button class="btn btn-secondary" id="wcf-mod-btn">Moderate Marks</button>
          <a class="btn btn-secondary" href="/api/quizzes/${quizId}/feedback/export">Export CSV</a>
          <button class="btn btn-ghost" id="wcf-print-btn">Print Sheet</button>
        </div>
      </header>

      <section class="grid-4" style="margin-bottom:22px;">
        <div class="stat-card">
          <span class="stat-label">Class Average</span>
          <span class="stat-value ${pctColor(summary.avgScorePct)}">${summary.avgScorePct}%</span>
          <span class="stat-meta">Across ${summary.submissionCount} submissions</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Mastery Rate (≥80%)</span>
          <span class="stat-value green">${summary.masteryRatePct}%</span>
          <span class="stat-meta">${studentBands.green.length} secure student${studentBands.green.length === 1 ? '' : 's'}</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Participation</span>
          <span class="stat-value">${summary.participationPct !== null ? `${summary.participationPct}%` : summary.submissionCount}</span>
          <span class="stat-meta">${summary.classSize ? `${summary.submissionCount} of ${summary.classSize} roster` : 'Open participation'}</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Reteach Priorities</span>
          <span class="stat-value ${reteachPriorities.length > 0 ? 'coral' : 'green'}">${reteachPriorities.length}</span>
          <span class="stat-meta">Questions scoring under 75%</span>
        </div>
      </section>

      <!-- Topic Mastery Bars -->
      <section class="card" style="margin-bottom:20px;">
        <h2 class="card-title" style="margin-bottom:14px;">Topic Mastery Breakdown</h2>
        <div class="grid-2" style="gap:14px;">
          ${topicBreakdown
            .map(
              (t) => `
              <div>
                <div style="display:flex; justify-content:space-between; font-size:13.5px; font-weight:600; margin-bottom:5px;">
                  <span>${esc(t.topic)} <span style="font-weight:400; color:var(--ink-muted);">(${t.questionCount} Q${t.questionCount === 1 ? '' : 's'})</span></span>
                  <span class="mono">${t.accuracyPct}%</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${pctColor(t.accuracyPct)}" style="width:${t.accuracyPct}%;"></div>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </section>

      <!-- Question Difficulty & Misconceptions Heatmap -->
      <section class="card" style="margin-bottom:20px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Question Analysis & Common Misconceptions</h2>
            <p style="font-size:13px; color:var(--ink-secondary); margin-top:2px;">Sorted from lowest class accuracy to highest so you can target reteach time immediately.</p>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:95px;">Accuracy</th>
                <th>Question & Model Answer</th>
                <th style="width:320px;">Common Incorrect Responses</th>
              </tr>
            </thead>
            <tbody>
              ${questionStats
                .map(
                  (q) => `
                  <tr>
                    <td>
                      <span class="badge badge-${pctColor(q.accuracyPct)}" style="font-size:13.5px; padding:5px 10px;">${q.accuracyPct}%</span>
                      <div style="font-size:12px; color:var(--ink-muted); margin-top:4px;">${q.correct}/${q.total}</div>
                    </td>
                    <td>
                      <span class="badge badge-sapphire" style="margin-bottom:5px;">Q${q.position} · ${esc(q.topic)}</span>
                      <div style="font-weight:700; color:var(--sapphire-950);">${esc(q.question_text)}</div>
                      <div style="font-size:13px; color:var(--green-700); margin-top:4px;"><strong>Model:</strong> ${esc(q.model_answer)}</div>
                    </td>
                    <td>
                      ${
                        q.commonWrongAnswers.length === 0
                          ? `<span style="color:var(--green-700); font-size:13px;">No errors recorded</span>`
                          : `<ul style="margin:0; padding-left:16px; font-size:13px; color:var(--ink-secondary); display:flex; flex-direction:column; gap:4px;">
                              ${q.commonWrongAnswers
                                .map((w) => `<li>"${esc(w.text)}" ${w.count > 1 ? `<strong style="color:var(--coral-700);">(×${w.count})</strong>` : ''}</li>`)
                                .join('')}
                            </ul>`
                      }
                    </td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>

      <!-- RAG Student Matrix -->
      <section style="margin-bottom:20px;">
        <h2 class="card-title" style="margin-bottom:12px;">Student RAG Mastery Matrix</h2>
        <div class="rag-grid">
          <div class="rag-col">
            <div class="rag-head green">
              <span>Secure (≥80%)</span>
              <span>${studentBands.green.length}</span>
            </div>
            <div class="rag-list">
              ${
                studentBands.green.length === 0
                  ? `<span style="font-size:13px; color:var(--ink-muted);">None yet</span>`
                  : studentBands.green
                      .map(
                        (s) =>
                          `<div class="rag-student"><span>${esc(s.student_name)}</span><strong class="mono" style="color:var(--green-700);">${s.score}/${s.total} (${s.pct}%)</strong></div>`
                      )
                      .join('')
              }
            </div>
          </div>

          <div class="rag-col">
            <div class="rag-head amber">
              <span>Developing (50–79%)</span>
              <span>${studentBands.amber.length}</span>
            </div>
            <div class="rag-list">
              ${
                studentBands.amber.length === 0
                  ? `<span style="font-size:13px; color:var(--ink-muted);">None</span>`
                  : studentBands.amber
                      .map(
                        (s) =>
                          `<div class="rag-student"><span>${esc(s.student_name)}</span><strong class="mono" style="color:var(--amber-700);">${s.score}/${s.total} (${s.pct}%)</strong></div>`
                      )
                      .join('')
              }
            </div>
          </div>

          <div class="rag-col">
            <div class="rag-head red">
              <span>Support Needed (&lt;50%)</span>
              <span>${studentBands.red.length}</span>
            </div>
            <div class="rag-list">
              ${
                studentBands.red.length === 0
                  ? `<span style="font-size:13px; color:var(--ink-muted);">None</span>`
                  : studentBands.red
                      .map(
                        (s) =>
                          `<div class="rag-student"><span>${esc(s.student_name)}</span><strong class="mono" style="color:var(--red-700);">${s.score}/${s.total} (${s.pct}%)</strong></div>`
                      )
                      .join('')
              }
            </div>
          </div>
        </div>

        ${
          notSubmitted.length > 0
            ? `<div class="card" style="margin-top:12px; padding:12px 16px; display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                 <span class="badge badge-muted">Not Yet Submitted (${notSubmitted.length})</span>
                 <span style="font-size:13.5px; color:var(--ink-secondary);">${notSubmitted.map(esc).join(', ')}</span>
               </div>`
            : ''
        }
      </section>

      <!-- Editable Teacher Whole Class Feedback Sheet -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Whole Class Feedback Notes & Reteach Plan</h2>
            <p style="font-size:13px; color:var(--ink-secondary); margin-top:2px;">Saved directly to SQLite and displayed on your anonymised Classroom Presentation Slide.</p>
          </div>
          <button class="btn btn-primary btn-sm no-print" id="wcf-save-notes">Save WCF Notes</button>
        </div>

        <form id="wcf-notes-form" class="grid-2">
          <div class="form-group">
            <label class="form-label" for="wcf-praise">Strengths & Praise</label>
            <textarea class="textarea" id="wcf-praise" rows="4" placeholder="What did the class recall well?">${esc(notes.praise_notes || '')}</textarea>
          </div>
          <div class="form-group">
            <label class="form-label" for="wcf-shoutouts">Student Shout-Outs</label>
            <textarea class="textarea" id="wcf-shoutouts" rows="4" placeholder="Students who showed strong accuracy, effort, or improvement…">${esc(notes.shoutouts || '')}</textarea>
          </div>
          <div class="form-group">
            <label class="form-label" for="wcf-misconceptions">Key Misconceptions Noted</label>
            <textarea class="textarea" id="wcf-misconceptions" rows="4" placeholder="Common errors or vocabulary slips to clarify…">${esc(notes.misconception_notes || '')}</textarea>
          </div>
          <div class="form-group">
            <label class="form-label" for="wcf-actions">Next Lesson Reteach Actions</label>
            <textarea class="textarea" id="wcf-actions" rows="4" placeholder="Specific follow-up Do Now, hinge question, or modelling plan…">${esc(notes.reteach_actions || '')}</textarea>
          </div>
        </form>
      </section>
    `;

    document.getElementById('wcf-back-quizzes')?.addEventListener('click', (e) => {
      e.preventDefault();
      navigate('/quizzes');
    });
    document.getElementById('wcf-mod-btn')?.addEventListener('click', () => navigate(`/quizzes/${quizId}/moderate`));
    document.getElementById('wcf-print-btn')?.addEventListener('click', () => window.print());
    document.getElementById('wcf-present-btn')?.addEventListener('click', openPresentationSlide);

    document.getElementById('wcf-save-notes')?.addEventListener('click', async () => {
      try {
        const res = await api.put(`/api/quizzes/${quizId}/feedback/notes`, {
          praise_notes: document.getElementById('wcf-praise').value,
          shoutouts: document.getElementById('wcf-shoutouts').value,
          misconception_notes: document.getElementById('wcf-misconceptions').value,
          reteach_actions: document.getElementById('wcf-actions').value,
        });
        data.notes = res.notes;
        toast('Whole Class Feedback notes saved', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  };

  try {
    data = await api.get(`/api/quizzes/${quizId}/feedback`);
    document.title = `WCF: ${data.quiz.title} — RecallFlow`;
    draw();
  } catch (err) {
    container.innerHTML = `<div class="card"><p style="color:var(--red-700)">${esc(err.message)}</p></div>`;
  }
}
