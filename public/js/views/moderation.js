import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, pctColor, icons } from '../utils.js';

export async function renderModeration(container, { params }) {
  const quizId = Number(params.id);
  document.title = 'Marking Moderation — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Loading submissions for moderation…</p></div>`;

  let data = null;
  let viewMode = 'by-question'; // 'by-question' | 'by-student' | 'flagged-only'
  let activeQuestionId = null;
  let activeSubmissionId = null;

  const load = async () => {
    data = await api.get(`/api/quizzes/${quizId}/moderation`);
    document.title = `Moderate: ${data.quiz.title} — RecallFlow`;
    if (!activeQuestionId && data.questions.length) {
      // Auto-select first question with flagged answers if any, otherwise Q1
      const flaggedQ = data.questions.find((q) =>
        data.submissions.some((s) =>
          s.answers.some((a) => a.quiz_question_id === q.id && a.is_flagged === 1 && a.teacher_mark === null)
        )
      );
      activeQuestionId = (flaggedQ || data.questions[0]).id;
    }
    if (!activeSubmissionId && data.submissions.length) {
      activeSubmissionId = data.submissions[0].id;
    }
    draw();
  };

  const overrideMark = async (answerId, nextMark, comment) => {
    try {
      await api.patch(`/api/quizzes/${quizId}/moderation/answers/${answerId}`, {
        teacher_mark: nextMark,
        ...(comment !== undefined ? { teacher_comment: comment } : {}),
      });
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const approveSubmission = async (submissionId) => {
    try {
      await api.post(`/api/quizzes/${quizId}/moderation/submissions/${submissionId}/approve`, {});
      toast('Submission marked as moderated', 'success');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const approveBulk = async (includeFlagged) => {
    try {
      const res = await api.post(`/api/quizzes/${quizId}/moderation/approve-all`, {
        include_flagged: includeFlagged,
      });
      toast(`Approved ${res.approvedCount} submission${res.approvedCount === 1 ? '' : 's'}`, 'success');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const renderAnswerRow = (studentName, sub, ans, questionObj) => {
    const isFlagged = ans.is_flagged === 1 && ans.teacher_mark === null;
    const overridden = ans.teacher_mark !== null && ans.self_mark !== null && ans.teacher_mark !== ans.self_mark;
    const simPct = Math.round((ans.similarity_score || 0) * 100);

    return `
      <div class="mod-row ${isFlagged ? 'flagged' : ''}">
        <div>
          <div style="font-weight:700; color:var(--sapphire-950);">${esc(studentName)}</div>
          <div style="font-size:12px; color:var(--ink-muted); margin-top:2px;">
            Self-mark: <strong>${ans.self_mark === 1 ? '✓ Correct' : ans.self_mark === 0 ? '✗ Wrong' : '—'}</strong>
          </div>
          ${
            isFlagged
              ? `<span class="badge badge-amber" style="margin-top:5px;">⚠ Discrepancy (${simPct}% match)</span>`
              : overridden
                ? `<span class="badge badge-coral" style="margin-top:5px;">Teacher Overridden</span>`
                : ans.teacher_mark !== null
                  ? `<span class="badge badge-green" style="margin-top:5px;">Verified</span>`
                  : ''
          }
        </div>

        <div>
          ${
            questionObj
              ? `<div style="font-size:12.5px; color:var(--ink-muted); margin-bottom:3px;">Q${questionObj.position}: ${esc(questionObj.question_text)}</div>`
              : ''
          }
          <div style="font-size:14.5px; color:${ans.student_answer ? 'var(--ink)' : 'var(--ink-muted)'}; font-style:${ans.student_answer ? 'normal' : 'italic'};">
            ${esc(ans.student_answer || '(No answer entered)')}
          </div>
          ${
            questionObj
              ? `<div style="font-size:12.5px; color:var(--sapphire-800); margin-top:4px;"><strong>Model:</strong> ${esc(questionObj.model_answer)}</div>`
              : ''
          }
          ${
            ans.teacher_comment
              ? `<div style="font-size:12.5px; color:var(--coral-700); margin-top:4px;">Note: ${esc(ans.teacher_comment)}</div>`
              : ''
          }
        </div>

        <div style="display:flex; flex-direction:column; align-items:flex-end; gap:6px;">
          <div class="mod-pill-btns" role="group" aria-label="Override mark">
            <button type="button" class="${ans.final_mark === 1 ? 'active-yes' : ''}" data-set-mark="${ans.id}" data-val="1">✓ Correct</button>
            <button type="button" class="${ans.final_mark === 0 ? 'active-no' : ''}" data-set-mark="${ans.id}" data-val="0">✗ Wrong</button>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" style="font-size:12px;" data-comment-ans="${ans.id}">
            ${ans.teacher_comment ? 'Edit note' : '+ Add note'}
          </button>
        </div>
      </div>
    `;
  };

  const draw = () => {
    const { quiz, questions, submissions, summary } = data;
    const qMap = new Map(questions.map((q) => [q.id, q]));

    // Build list of all flagged answers across submissions
    const flaggedEntries = [];
    for (const s of submissions) {
      for (const a of s.answers) {
        if (a.is_flagged === 1 && a.teacher_mark === null) {
          flaggedEntries.push({ sub: s, ans: a, q: qMap.get(a.quiz_question_id) });
        }
      }
    }

    container.innerHTML = `
      <div class="breadcrumb">
        <a href="/quizzes" id="mod-back-quizzes">Quizzes</a> / <span>Marking Moderation</span>
      </div>
      <header class="page-header">
        <div>
          <h1 class="page-title">Marking Moderation</h1>
          <p class="page-subtitle">${esc(quiz.title)} · ${esc(quiz.class_name || 'Open class')} · Code <span class="mono">${esc(quiz.share_code)}</span></p>
        </div>
        <div class="header-actions">
          ${
            summary.pendingSubmissions > 0
              ? `<button class="btn btn-secondary" id="mod-approve-unflagged">Accept Unflagged</button>
                 <button class="btn btn-green" id="mod-approve-all">Approve All (${summary.pendingSubmissions})</button>`
              : `<span class="badge badge-green" style="padding:8px 13px; font-size:13px;">✓ All Submissions Moderated</span>`
          }
          <button class="btn btn-coral" id="mod-go-wcf">${icons.chart} Whole Class Feedback →</button>
        </div>
      </header>

      <section class="grid-4" style="margin-bottom:20px;">
        <div class="stat-card">
          <span class="stat-label">Submissions</span>
          <span class="stat-value">${summary.totalSubmissions}</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Moderated</span>
          <span class="stat-value green">${summary.moderatedSubmissions}/${summary.totalSubmissions}</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Pending Review</span>
          <span class="stat-value ${summary.pendingSubmissions > 0 ? 'coral' : ''}">${summary.pendingSubmissions}</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">Flagged Self-Marks</span>
          <span class="stat-value" style="color:${summary.flaggedAnswers > 0 ? 'var(--amber-600)' : 'var(--green-600)'};">${summary.flaggedAnswers}</span>
        </div>
      </section>

      ${
        submissions.length === 0
          ? `<div class="card empty-state">
               <h3>No student submissions yet</h3>
               <p>Share quiz code <strong class="mono">${esc(quiz.share_code)}</strong> with your class. Once students submit & self-mark, their answers will appear here for rapid moderation.</p>
               <button class="btn btn-primary" id="mod-preview-quiz">Preview Student Quiz</button>
             </div>`
          : `
            <div style="display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap;">
              <button class="btn ${viewMode === 'by-question' ? 'btn-primary' : 'btn-secondary'}" data-mod-mode="by-question">Question-by-Question (Fastest)</button>
              <button class="btn ${viewMode === 'flagged-only' ? 'btn-coral' : 'btn-secondary'}" data-mod-mode="flagged-only">Flagged Discrepancies (${flaggedEntries.length})</button>
              <button class="btn ${viewMode === 'by-student' ? 'btn-primary' : 'btn-secondary'}" data-mod-mode="by-student">Student-by-Student (${submissions.length})</button>
            </div>

            ${
              viewMode === 'flagged-only'
                ? `<section class="card" style="padding:0; overflow:hidden;">
                    <div style="padding:16px 20px; border-bottom:1px solid var(--border); background:var(--surface-subtle);">
                      <h2 class="card-title">Auto-Flagged Self-Marking Discrepancies</h2>
                      <p style="font-size:13px; color:var(--ink-secondary); margin-top:2px;">
                        Answers where a student's self-mark strongly disagreed with the model mark scheme (either over-generous or overly harsh).
                      </p>
                    </div>
                    ${
                      flaggedEntries.length === 0
                        ? `<div class="empty-state"><h3>Zero flagged discrepancies remaining!</h3><p>All suspicious self-marks have been checked and resolved.</p></div>`
                        : flaggedEntries.map((item) => renderAnswerRow(item.sub.student_name, item.sub, item.ans, item.q)).join('')
                    }
                  </section>`
                : viewMode === 'by-question'
                  ? (() => {
                      const activeQ = qMap.get(activeQuestionId) || questions[0];
                      const rows = submissions
                        .map((s) => ({
                          sub: s,
                          ans: s.answers.find((a) => a.quiz_question_id === activeQ.id),
                        }))
                        .filter((r) => r.ans)
                        .sort((a, b) => (b.ans.is_flagged - a.ans.is_flagged) || (a.ans.final_mark - b.ans.final_mark));

                      const correctCount = rows.filter((r) => r.ans.final_mark === 1).length;
                      const pct = rows.length ? Math.round((correctCount / rows.length) * 100) : 0;

                      return `
                        <div class="grid-2" style="grid-template-columns: 290px minmax(0, 1fr); align-items:start;">
                          <aside style="display:flex; flex-direction:column; gap:8px;">
                            ${questions
                              .map((q) => {
                                const qFlagged = submissions.filter((s) =>
                                  s.answers.some((a) => a.quiz_question_id === q.id && a.is_flagged === 1 && a.teacher_mark === null)
                                ).length;
                                const isSel = q.id === activeQ.id;
                                return `
                                  <button class="card" data-sel-q="${q.id}" style="text-align:left; padding:12px 14px; border-color:${isSel ? 'var(--sapphire-700)' : 'var(--border)'}; background:${isSel ? 'var(--sapphire-50)' : 'var(--surface)'};">
                                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                                      <span class="mono" style="font-size:12px; font-weight:700; color:var(--sapphire-800);">Q${q.position}</span>
                                      ${qFlagged > 0 ? `<span class="badge badge-amber">${qFlagged} flagged</span>` : ''}
                                    </div>
                                    <div style="font-size:13.5px; font-weight:600; color:var(--ink); display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">
                                      ${esc(q.question_text)}
                                    </div>
                                  </button>
                                `;
                              })
                              .join('')}
                          </aside>

                          <section class="card" style="padding:0; overflow:hidden;">
                            <div style="padding:18px 20px; border-bottom:1px solid var(--border); background:var(--sapphire-50);">
                              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                                <span class="badge badge-sapphire">${esc(activeQ.topic)}</span>
                                <span class="badge badge-${pctColor(pct)}">${correctCount}/${rows.length} correct (${pct}%)</span>
                              </div>
                              <h2 style="font-size:18px; font-weight:700; color:var(--sapphire-950);">Q${activeQ.position}. ${esc(activeQ.question_text)}</h2>
                              <p style="font-size:14px; color:var(--sapphire-900); margin-top:8px;">
                                <strong>Model Mark Scheme:</strong> ${esc(activeQ.model_answer)}
                              </p>
                            </div>
                            <div>
                              ${rows.map((r) => renderAnswerRow(r.sub.student_name, r.sub, r.ans, null)).join('')}
                            </div>
                          </section>
                        </div>
                      `;
                    })()
                  : (() => {
                      const activeSub = submissions.find((s) => s.id === activeSubmissionId) || submissions[0];
                      const pct = activeSub.total_questions
                        ? Math.round((activeSub.moderated_score / activeSub.total_questions) * 100)
                        : 0;

                      return `
                        <div class="grid-2" style="grid-template-columns: 280px minmax(0, 1fr); align-items:start;">
                          <aside style="display:flex; flex-direction:column; gap:8px;">
                            ${submissions
                              .map((s) => {
                                const spct = s.total_questions ? Math.round((s.moderated_score / s.total_questions) * 100) : 0;
                                const isSel = s.id === activeSub.id;
                                return `
                                  <button class="card" data-sel-sub="${s.id}" style="text-align:left; padding:12px 14px; border-color:${isSel ? 'var(--sapphire-700)' : 'var(--border)'}; background:${isSel ? 'var(--sapphire-50)' : 'var(--surface)'};">
                                    <div style="display:flex; justify-content:space-between; align-items:center;">
                                      <strong style="color:var(--sapphire-950);">${esc(s.student_name)}</strong>
                                      <span class="badge badge-${pctColor(spct)}">${s.moderated_score}/${s.total_questions}</span>
                                    </div>
                                    <div style="margin-top:5px; font-size:12px; color:var(--ink-muted);">
                                      ${s.moderation_status === 'moderated' ? '✓ Moderated' : '● Pending moderation'}
                                    </div>
                                  </button>
                                `;
                              })
                              .join('')}
                          </aside>

                          <section class="card" style="padding:0; overflow:hidden;">
                            <div style="padding:18px 20px; border-bottom:1px solid var(--border); background:var(--surface-subtle); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                              <div>
                                <h2 style="font-size:20px; font-weight:700;">${esc(activeSub.student_name)}</h2>
                                <div style="font-size:13.5px; color:var(--ink-secondary); margin-top:2px;">
                                  Self-mark: <strong>${activeSub.self_mark_score}/${activeSub.total_questions}</strong> ·
                                  Moderated: <strong style="color:var(--sapphire-900);">${activeSub.moderated_score}/${activeSub.total_questions} (${pct}%)</strong>
                                </div>
                              </div>
                              ${
                                activeSub.moderation_status === 'moderated'
                                  ? `<span class="badge badge-green">✓ Moderated</span>`
                                  : `<button class="btn btn-green btn-sm" id="mod-approve-one">Approve & Mark Moderated</button>`
                              }
                            </div>
                            <div>
                              ${questions
                                .map((q) => {
                                  const a = activeSub.answers.find((item) => item.quiz_question_id === q.id);
                                  return a ? renderAnswerRow(`Q${q.position}`, activeSub, a, q) : '';
                                })
                                .join('')}
                            </div>
                          </section>
                        </div>
                      `;
                    })()
            }
          `
      }
    `;

    document.getElementById('mod-back-quizzes')?.addEventListener('click', (e) => {
      e.preventDefault();
      navigate('/quizzes');
    });
    document.getElementById('mod-go-wcf')?.addEventListener('click', () => navigate(`/quizzes/${quizId}/feedback`));
    document.getElementById('mod-preview-quiz')?.addEventListener('click', () => navigate(`/quiz/${quiz.share_code}`));
    document.getElementById('mod-approve-unflagged')?.addEventListener('click', () => approveBulk(false));
    document.getElementById('mod-approve-all')?.addEventListener('click', () => approveBulk(true));
    document.getElementById('mod-approve-one')?.addEventListener('click', () => approveSubmission(activeSubmissionId));

    container.querySelectorAll('[data-mod-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewMode = btn.dataset.modMode;
        draw();
      });
    });
    container.querySelectorAll('[data-sel-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeQuestionId = Number(btn.dataset.selQ);
        draw();
      });
    });
    container.querySelectorAll('[data-sel-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubmissionId = Number(btn.dataset.selSub);
        draw();
      });
    });
    container.querySelectorAll('[data-set-mark]').forEach((btn) => {
      btn.addEventListener('click', () => {
        overrideMark(Number(btn.dataset.setMark), Number(btn.dataset.val));
      });
    });
    container.querySelectorAll('[data-comment-ans]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ansId = Number(btn.dataset.commentAns);
        const existingAns = data.submissions.flatMap((s) => s.answers).find((a) => a.id === ansId);
        const note = prompt('Add teacher comment for this answer:', existingAns?.teacher_comment || '');
        if (note !== null) {
          overrideMark(ansId, existingAns.final_mark, note);
        }
      });
    });
  };

  try {
    await load();
  } catch (err) {
    container.innerHTML = `<div class="card"><p style="color:var(--red-700)">${esc(err.message)}</p></div>`;
  }
}
