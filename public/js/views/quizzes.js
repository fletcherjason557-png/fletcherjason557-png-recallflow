import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, openModal, copyText, pctColor, formatDate, icons } from '../utils.js';

export async function renderQuizzes(container) {
  document.title = 'Quizzes — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Loading quizzes…</p></div>`;

  let quizzes = [];
  let banks = [];
  let classes = [];

  const load = async () => {
    const [qRes, bRes, cRes] = await Promise.all([
      api.get('/api/quizzes'),
      api.get('/api/banks'),
      api.get('/api/classes'),
    ]);
    quizzes = qRes.quizzes || [];
    banks = bRes.banks || [];
    classes = cRes.classes || [];
    draw();
  };

  const openCreateQuizModal = () => {
    if (!banks.length) {
      return toast('Create or upload a Question Bank before creating a Quiz.', 'error');
    }

    let selectedBankId = banks[0].id;
    let selectedTopics = new Set();
    let pickMode = 'auto'; // 'auto' | 'manual'
    let bankQuestionsCache = [];
    let manuallySelectedIds = new Set();

    openModal({
      title: 'Create Retrieval Quiz',
      large: true,
      bodyHtml: `<div id="quiz-wizard-root"></div>`,
      onMount({ close }) {
        const loadBankQuestions = async (bankId) => {
          const detail = await api.get(`/api/banks/${bankId}`);
          bankQuestionsCache = detail.questions || [];
          manuallySelectedIds = new Set(bankQuestionsCache.slice(0, 6).map((q) => q.id));
        };

        const renderWizard = async (refetchBank = false) => {
          if (refetchBank) await loadBankQuestions(selectedBankId);
          const bank = banks.find((b) => b.id === Number(selectedBankId));
          const topics = bank?.topics || [];
          const root = document.getElementById('quiz-wizard-root');
          if (!root) return;

          const curTitle = document.getElementById('qz-title')?.value || `${bank?.title || ''} — Retrieval Check`;
          const curCount = document.getElementById('qz-count')?.value || '8';
          const curDue = document.getElementById('qz-due')?.value || '';

          root.innerHTML = `
            <form id="qz-form">
              <div class="form-group">
                <label class="form-label" for="qz-title">Quiz Title</label>
                <input class="input" id="qz-title" value="${esc(curTitle)}" required>
              </div>

              <div class="grid-2">
                <div class="form-group">
                  <label class="form-label" for="qz-bank">Question Bank</label>
                  <select class="select" id="qz-bank">
                    ${banks.map((b) => `<option value="${b.id}" ${b.id === Number(selectedBankId) ? 'selected' : ''}>${esc(b.title)} (${b.question_count} Qs)</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="qz-class">Assign to Class</label>
                  <select class="select" id="qz-class">
                    <option value="">Open (any student name)</option>
                    ${classes.map((c) => `<option value="${c.id}">${esc(c.name)} (${c.student_count} students)</option>`).join('')}
                  </select>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">Question Selection Mode</label>
                <div style="display:flex; gap:8px;">
                  <button type="button" class="btn btn-sm ${pickMode === 'auto' ? 'btn-primary' : 'btn-secondary'}" id="qz-mode-auto">Auto-Pick by Topic</button>
                  <button type="button" class="btn btn-sm ${pickMode === 'manual' ? 'btn-primary' : 'btn-secondary'}" id="qz-mode-manual">Hand-Pick Specific Questions (${manuallySelectedIds.size})</button>
                </div>
              </div>

              ${
                pickMode === 'auto'
                  ? `
                    <div class="form-group">
                      <label class="form-label">Topics <span style="font-weight:400; color:var(--ink-muted);">(leave unselected for mixed retrieval across all topics)</span></label>
                      <div class="topic-pills">
                        ${topics
                          .map(
                            (t) =>
                              `<button type="button" class="topic-chip ${selectedTopics.has(t.topic) ? 'selected' : ''}" data-qz-topic="${esc(t.topic)}">${esc(t.topic)} (${t.count})</button>`
                          )
                          .join('')}
                      </div>
                    </div>
                    <div class="grid-2">
                      <div class="form-group">
                        <label class="form-label" for="qz-count">Number of Questions</label>
                        <input class="input" id="qz-count" type="number" min="1" max="30" value="${esc(curCount)}">
                      </div>
                      <div class="form-group">
                        <label class="form-label" for="qz-due">Due Date (optional)</label>
                        <input class="input" id="qz-due" type="date" value="${esc(curDue)}">
                      </div>
                    </div>
                  `
                  : `
                    <div class="form-group">
                      <label class="form-label">Select Questions (${manuallySelectedIds.size} selected)</label>
                      <div style="max-height:220px; overflow-y:auto; border:1px solid var(--border); border-radius:10px; padding:10px; display:flex; flex-direction:column; gap:8px;">
                        ${bankQuestionsCache
                          .map(
                            (q) => `
                            <label class="checkbox-row" style="align-items:flex-start; padding:6px; border-radius:8px; background:var(--surface-subtle);">
                              <input type="checkbox" data-manual-q="${q.id}" ${manuallySelectedIds.has(q.id) ? 'checked' : ''} style="margin-top:3px;">
                              <div>
                                <span class="badge badge-sapphire" style="margin-right:6px;">${esc(q.topic)}</span>
                                <span style="font-weight:500;">${esc(q.question)}</span>
                              </div>
                            </label>
                          `
                          )
                          .join('')}
                      </div>
                    </div>
                    <div class="form-group">
                      <label class="form-label" for="qz-due">Due Date (optional)</label>
                      <input class="input" id="qz-due" type="date" value="${esc(curDue)}">
                    </div>
                  `
              }

              <div style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:12px; padding:12px 14px; margin-bottom:16px; display:flex; flex-direction:column; gap:8px;">
                <label class="checkbox-row">
                  <input type="checkbox" id="qz-self-mark" checked>
                  <span><strong>Enable Student Self-Marking</strong> — students compare their answers against the mark scheme after submitting</span>
                </label>
                <label class="checkbox-row">
                  <input type="checkbox" id="qz-revise" checked>
                  <span><strong>Allow Flashcard Warm-Up</strong> — students can revise topics with flashcards before starting</span>
                </label>
              </div>

              <button type="submit" class="btn btn-coral btn-lg" style="width:100%;">Create Quiz & Generate Student Link</button>
            </form>
          `;

          document.getElementById('qz-bank')?.addEventListener('change', (e) => {
            selectedBankId = Number(e.target.value);
            selectedTopics = new Set();
            renderWizard(true);
          });
          document.getElementById('qz-mode-auto')?.addEventListener('click', () => {
            pickMode = 'auto';
            renderWizard(false);
          });
          document.getElementById('qz-mode-manual')?.addEventListener('click', () => {
            pickMode = 'manual';
            renderWizard(bankQuestionsCache.length === 0);
          });
          root.querySelectorAll('[data-qz-topic]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const t = btn.dataset.qzTopic;
              if (selectedTopics.has(t)) selectedTopics.delete(t);
              else selectedTopics.add(t);
              renderWizard(false);
            });
          });
          root.querySelectorAll('[data-manual-q]').forEach((cb) => {
            cb.addEventListener('change', () => {
              const id = Number(cb.dataset.manualQ);
              if (cb.checked) manuallySelectedIds.add(id);
              else manuallySelectedIds.delete(id);
            });
          });

          document.getElementById('qz-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const payload = {
              title: document.getElementById('qz-title').value,
              bank_id: Number(selectedBankId),
              class_id: document.getElementById('qz-class').value || null,
              allow_self_mark: document.getElementById('qz-self-mark').checked,
              allow_revise: document.getElementById('qz-revise').checked,
              due_date: document.getElementById('qz-due')?.value || '',
            };
            if (pickMode === 'manual') {
              payload.question_ids = Array.from(manuallySelectedIds);
            } else {
              payload.topics = Array.from(selectedTopics);
              payload.question_count = Number(document.getElementById('qz-count')?.value) || 8;
            }
            try {
              const res = await api.post('/api/quizzes', payload);
              close();
              toast(`Quiz created! Share code: ${res.quiz.share_code}`, 'success');
              await load();
            } catch (err) {
              toast(err.message, 'error');
            }
          });
        };

        renderWizard(true);
      },
    });
  };

  const draw = () => {
    container.innerHTML = `
      <header class="page-header">
        <div>
          <h1 class="page-title">Retrieval Quizzes</h1>
          <p class="page-subtitle">Assign self-marking quizzes, moderate student marks, and launch Whole Class Feedback.</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-coral" id="btn-new-quiz">${icons.plus} New Quiz</button>
        </div>
      </header>

      ${
        quizzes.length === 0
          ? `<div class="card empty-state">
               <h3>No quizzes created yet</h3>
               <p>Select a Question Bank and generate a shareable student quiz link in seconds.</p>
               <button class="btn btn-coral" id="empty-new-quiz">${icons.plus} Create First Quiz</button>
             </div>`
          : `<div style="display:flex; flex-direction:column; gap:14px;">
              ${quizzes
                .map((q) => {
                  const avg = q.avg_score !== null ? Math.round(q.avg_score) : null;
                  return `
                    <article class="card">
                      <div style="display:flex; justify-content:space-between; gap:14px; align-items:flex-start; flex-wrap:wrap;">
                        <div>
                          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:6px;">
                            <span class="badge ${q.is_locked ? 'badge-muted' : 'badge-green'}">${q.is_locked ? 'Closed' : 'Open'}</span>
                            ${q.class_name ? `<span class="badge badge-sapphire">${esc(q.class_name)}</span>` : ''}
                            ${q.allow_self_mark ? `<span class="badge badge-muted">Self-Marking On</span>` : ''}
                            ${q.due_date ? `<span class="badge badge-muted">Due ${esc(q.due_date)}</span>` : ''}
                          </div>
                          <h2 style="font-size:19px; font-weight:700; color:var(--sapphire-950);">${esc(q.title)}</h2>
                          <p style="font-size:13.5px; color:var(--ink-secondary); margin-top:3px;">
                            ${esc(q.bank_title)} · ${q.question_count} questions · Created ${formatDate(q.created_at)}
                          </p>
                        </div>

                        <div style="display:flex; gap:8px; align-items:center;">
                          <button class="code-pill" data-copy-q="${esc(q.share_code)}" title="Copy student link">
                            ${esc(q.share_code)} ${icons.copy}
                          </button>
                          <button class="btn btn-ghost btn-sm" data-open-student-q="${esc(q.share_code)}">Preview Student View ↗</button>
                        </div>
                      </div>

                      <div style="margin-top:16px; padding-top:14px; border-top:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
                        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
                          <span style="font-size:13.5px; font-weight:600; color:var(--ink);">
                            ${q.submission_count}${q.class_size ? ` / ${q.class_size}` : ''} submitted
                          </span>
                          ${avg !== null ? `<span class="badge badge-${pctColor(avg)}">Class Avg ${avg}%</span>` : ''}
                          ${q.pending_count > 0 ? `<span class="badge badge-coral">${q.pending_count} pending moderation</span>` : ''}
                          ${q.flagged_count > 0 ? `<span class="badge badge-amber">${q.flagged_count} flagged answer${q.flagged_count === 1 ? '' : 's'}</span>` : ''}
                        </div>

                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                          <button class="btn btn-primary btn-sm" data-mod-q="${q.id}">Marking Moderation</button>
                          <button class="btn btn-coral-soft btn-sm" data-wcf-q="${q.id}">${icons.chart} Whole Class Feedback</button>
                          <button class="btn btn-secondary btn-sm" data-lock-q="${q.id}">${q.is_locked ? 'Re-open' : 'Close Quiz'}</button>
                          <button class="btn btn-ghost btn-sm" style="color:var(--red-700);" data-del-q="${q.id}">Delete</button>
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>`
      }
    `;

    document.getElementById('btn-new-quiz')?.addEventListener('click', openCreateQuizModal);
    document.getElementById('empty-new-quiz')?.addEventListener('click', openCreateQuizModal);

    container.querySelectorAll('[data-copy-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.copyQ;
        copyText(`${window.location.origin}/quiz/${code}`, `Copied student quiz link (${code})`);
      });
    });
    container.querySelectorAll('[data-open-student-q]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(`/quiz/${btn.dataset.openStudentQ}`));
    });
    container.querySelectorAll('[data-mod-q]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(`/quizzes/${btn.dataset.modQ}/moderate`));
    });
    container.querySelectorAll('[data-wcf-q]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(`/quizzes/${btn.dataset.wcfQ}/feedback`));
    });
    container.querySelectorAll('[data-lock-q]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.patch(`/api/quizzes/${btn.dataset.lockQ}/lock`);
          await load();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
    container.querySelectorAll('[data-del-q]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this quiz and all student submissions?')) return;
        try {
          await api.delete(`/api/quizzes/${btn.dataset.delQ}`);
          toast('Quiz deleted', 'info');
          await load();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  };

  try {
    await load();
    if (new URLSearchParams(window.location.search).get('new') === '1') {
      openCreateQuizModal();
    }
  } catch (err) {
    container.innerHTML = `<div class="card"><p style="color:var(--red-700)">${esc(err.message)}</p></div>`;
  }
}
