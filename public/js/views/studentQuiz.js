import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, pctColor, icons } from '../utils.js';
import { mountFlashcards } from './flashcards.js';

export async function renderStudentQuiz(container, { params }) {
  const code = params.code;
  const draftKey = `rf_quiz_draft_${code.toUpperCase()}`;
  document.title = `Quiz ${code} — RecallFlow`;

  container.innerHTML = `
    <div class="student-shell">
      <header class="student-topbar">
        <div class="brand-logo" id="sq-home"><span class="brand-icon on-dark">R</span><span class="brand-word" style="color:#fff;">Recall<span>Flow</span></span></div>
        <span class="code-pill">${esc(code)}</span>
      </header>
      <div class="student-container"><div class="card"><p>Loading quiz…</p></div></div>
    </div>
  `;

  try {
    const data = await api.get(`/api/public/quiz/${encodeURIComponent(code)}`);
    const { quiz, questions, roster, revisionCards } = data;
    document.title = `${quiz.title} — RecallFlow`;

    let phase = 'intro'; // 'intro' | 'revise' | 'take' | 'self-mark' | 'done' | 'revise-missed'
    let studentName = '';
    let studentId = null;
    let answers = {};
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || '{}');
      if (saved.answers) answers = saved.answers;
      if (saved.studentName) studentName = saved.studentName;
    } catch (_) {}

    let submissionId = null;
    let markingItems = [];
    let selfMarks = {}; // answer_id -> 1 | 0
    let finalResult = null;

    const saveDraft = () => {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ studentName, answers }));
      } catch (_) {}
    };

    const draw = () => {
      const shellStart = `
        <div class="student-shell">
          <header class="student-topbar">
            <div class="brand-logo" id="sq-home">
              <span class="brand-icon on-dark">R</span>
              <span class="brand-word" style="color:#fff;">Recall<span>Flow</span></span>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
              ${studentName ? `<span style="font-size:13.5px; opacity:0.88;">${esc(studentName)}</span>` : ''}
              <span class="badge" style="background:rgba(255,255,255,0.16); color:#fff;">${esc(quiz.share_code)}</span>
            </div>
          </header>
          <main class="student-container">
      `;
      const shellEnd = `</main></div>`;

      // 1. INTRO / NAME SELECTION
      if (phase === 'intro') {
        container.innerHTML =
          shellStart +
          `
            <div class="card" style="max-width:600px; margin:14px auto; padding:28px 30px;">
              <div style="display:flex; gap:6px; margin-bottom:10px; flex-wrap:wrap;">
                <span class="badge badge-sapphire">${esc(quiz.subject || 'Retrieval Quiz')}</span>
                ${quiz.class_name ? `<span class="badge badge-muted">${esc(quiz.class_name)}</span>` : ''}
                <span class="badge badge-coral">${questions.length} Questions</span>
              </div>
              <h1 class="page-title" style="font-size:27px; margin-bottom:6px;">${esc(quiz.title)}</h1>
              <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:20px;">
                Set by ${esc(quiz.teacher_name)}${quiz.school ? ` · ${esc(quiz.school)}` : ''}.
                ${quiz.allow_self_mark ? 'After submitting, you will self-mark your answers against the mark scheme.' : ''}
              </p>

              <form id="sq-start-form">
                ${
                  roster.length > 0
                    ? `
                      <div class="form-group">
                        <label class="form-label" for="sq-roster-select">Select Your Name from Class Roster</label>
                        <select class="select" id="sq-roster-select">
                          <option value="">— Choose your name —</option>
                          ${roster
                            .map(
                              (s) =>
                                `<option value="${s.id}" ${s.name === studentName ? 'selected' : ''}>${esc(s.name)}</option>`
                            )
                            .join('')}
                          <option value="__other__">My name isn't listed (type manually)</option>
                        </select>
                      </div>
                      <div class="form-group" id="sq-manual-name-wrap" style="display:none;">
                        <label class="form-label" for="sq-manual-name">Your Full Name</label>
                        <input class="input" id="sq-manual-name" value="${esc(studentName)}" placeholder="First and Last name">
                      </div>
                    `
                    : `
                      <div class="form-group">
                        <label class="form-label" for="sq-manual-name">Your Full Name</label>
                        <input class="input" id="sq-manual-name" value="${esc(studentName)}" placeholder="e.g. Amara Okafor" required>
                      </div>
                    `
                }

                <div style="display:flex; gap:10px; margin-top:18px; flex-wrap:wrap;">
                  <button type="submit" class="btn btn-primary btn-lg" style="flex:1;">Start Retrieval Quiz →</button>
                  ${
                    quiz.allow_revise && revisionCards.length > 0
                      ? `<button type="button" class="btn btn-coral-soft btn-lg" id="sq-revise-first">${icons.cards} Revise First</button>`
                      : ''
                  }
                </div>
              </form>
            </div>
          ` +
          shellEnd;

        document.getElementById('sq-home')?.addEventListener('click', () => navigate('/'));

        const rosterSel = document.getElementById('sq-roster-select');
        const manualWrap = document.getElementById('sq-manual-name-wrap');
        rosterSel?.addEventListener('change', () => {
          if (manualWrap) manualWrap.style.display = rosterSel.value === '__other__' ? 'flex' : 'none';
        });

        const resolveName = () => {
          if (rosterSel && rosterSel.value && rosterSel.value !== '__other__') {
            const match = roster.find((r) => String(r.id) === rosterSel.value);
            if (match) {
              studentId = match.id;
              studentName = match.name;
              return true;
            }
          }
          const manual = document.getElementById('sq-manual-name')?.value?.trim();
          if (manual) {
            studentId = null;
            studentName = manual;
            return true;
          }
          toast('Please select or enter your name first.', 'error');
          return false;
        };

        document.getElementById('sq-start-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          if (!resolveName()) return;
          saveDraft();
          phase = 'take';
          draw();
        });

        document.getElementById('sq-revise-first')?.addEventListener('click', () => {
          phase = 'revise';
          draw();
        });
        return;
      }

      // 2. OPTIONAL FLASHCARD WARM-UP
      if (phase === 'revise') {
        container.innerHTML =
          shellStart +
          `
            <div style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center;">
              <h2 class="serif" style="font-size:22px;">Flashcard Warm-Up</h2>
              <button class="btn btn-coral" id="sq-ready-for-quiz">I'm Ready — Start Quiz →</button>
            </div>
            <div id="sq-revise-mount"></div>
          ` +
          shellEnd;

        document.getElementById('sq-home')?.addEventListener('click', () => navigate('/'));
        document.getElementById('sq-ready-for-quiz')?.addEventListener('click', () => {
          phase = 'intro';
          draw();
        });
        mountFlashcards(document.getElementById('sq-revise-mount'), {
          title: `${quiz.title} — Warm-Up Cards`,
          cards: revisionCards,
          onExit: () => {
            phase = 'intro';
            draw();
          },
        });
        return;
      }

      // 3. ANSWERING QUESTIONS
      if (phase === 'take') {
        const answeredCount = questions.filter((q) => String(answers[q.id] || '').trim().length > 0).length;
        const pct = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;

        container.innerHTML =
          shellStart +
          `
            <div class="card" style="margin-bottom:18px; position:sticky; top:10px; z-index:10;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px;">
                <div>
                  <div style="font-weight:700; color:var(--sapphire-950);">${esc(quiz.title)}</div>
                  <div style="font-size:13px; color:var(--ink-secondary);">${answeredCount} of ${questions.length} answered · Auto-saved</div>
                </div>
                <button class="btn btn-coral" id="sq-submit-btn">Submit Answers →</button>
              </div>
              <div class="progress-track"><div class="progress-fill coral" style="width:${pct}%;"></div></div>
            </div>

            <form id="sq-answers-form">
              ${questions
                .map(
                  (q, idx) => `
                  <article class="student-question-card">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                      <span class="badge badge-sapphire">${esc(q.topic)}</span>
                      <span class="mono" style="font-size:12.5px; color:var(--ink-muted);">Question ${idx + 1} of ${questions.length}</span>
                    </div>
                    <label for="ans-${q.id}" style="display:block; font-weight:700; font-size:17px; color:var(--sapphire-950); margin-bottom:12px;">
                      ${esc(q.question_text)}
                    </label>
                    <textarea class="textarea" id="ans-${q.id}" data-q-id="${q.id}" rows="3" placeholder="Type your answer from memory…">${esc(answers[q.id] || '')}</textarea>
                    ${q.hint ? `<div style="margin-top:6px; font-size:12.5px; color:var(--ink-muted);">Hint: ${esc(q.hint)}</div>` : ''}
                  </article>
                `
                )
                .join('')}

              <div style="text-align:right; margin-top:18px;">
                <button type="submit" class="btn btn-coral btn-lg">Submit Answers${quiz.allow_self_mark ? ' & Begin Self-Marking →' : ' →'}</button>
              </div>
            </form>
          ` +
          shellEnd;

        document.getElementById('sq-home')?.addEventListener('click', () => navigate('/'));
        container.querySelectorAll('[data-q-id]').forEach((ta) => {
          ta.addEventListener('input', () => {
            answers[ta.dataset.qId] = ta.value;
            saveDraft();
            const count = questions.filter((q) => String(answers[q.id] || '').trim().length > 0).length;
            const fill = container.querySelector('.progress-fill');
            if (fill) fill.style.width = `${Math.round((count / questions.length) * 100)}%`;
          });
        });

        const handleSubmit = async () => {
          const blankCount = questions.filter((q) => !String(answers[q.id] || '').trim()).length;
          if (blankCount > 0 && !confirm(`You left ${blankCount} question(s) blank. Submit anyway?`)) {
            return;
          }
          try {
            const res = await api.post(`/api/public/quiz/${encodeURIComponent(code)}/submit`, {
              student_name: studentName,
              student_id: studentId,
              answers,
            });
            localStorage.removeItem(draftKey);
            submissionId = res.submissionId;
            markingItems = res.items || [];
            selfMarks = {};

            if (res.allow_self_mark) {
              phase = 'self-mark';
              window.scrollTo({ top: 0, behavior: 'smooth' });
              draw();
            } else {
              finalResult = {
                student_name: studentName,
                score: null,
                total: res.total_questions,
                teacherOnly: true,
                results: markingItems.map((m) => ({ ...m, self_mark: null })),
              };
              phase = 'done';
              draw();
            }
          } catch (err) {
            toast(err.message, 'error');
          }
        };

        document.getElementById('sq-submit-btn')?.addEventListener('click', handleSubmit);
        document.getElementById('sq-answers-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          handleSubmit();
        });
        return;
      }

      // 4. SELF-MARKING PHASE
      if (phase === 'self-mark') {
        const markedCount = Object.keys(selfMarks).length;
        const allMarked = markedCount === markingItems.length;

        container.innerHTML =
          shellStart +
          `
            <div class="card" style="margin-bottom:20px; border-left:4px solid var(--sapphire-700);">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                <div>
                  <span class="badge badge-coral" style="margin-bottom:6px;">Step 2 · Self-Marking</span>
                  <h1 class="page-title" style="font-size:25px;">Mark Your Own Answers Honestly</h1>
                  <p style="font-size:14px; color:var(--ink-secondary); margin-top:4px;">
                    Compare your response against the model mark scheme. Your teacher will moderate your marking before finalising class feedback.
                  </p>
                </div>
                <div class="badge badge-sapphire" style="font-size:13.5px; padding:7px 12px;">
                  ${markedCount} / ${markingItems.length} marked
                </div>
              </div>
            </div>

            ${markingItems
              .map((item, idx) => {
                const chosen = selfMarks[item.answer_id];
                const simPct = Math.round((item.similarity_score || 0) * 100);
                const hintBadge =
                  simPct >= 70
                    ? `<span class="badge badge-green">Strong match (${simPct}%)</span>`
                    : simPct >= 40
                      ? `<span class="badge badge-amber">Partial overlap — check key terms</span>`
                      : `<span class="badge badge-muted">Check mark scheme carefully</span>`;
                return `
                  <article class="student-question-card">
                    <div style="display:flex; justify-content:space-between; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:8px;">
                      <span class="badge badge-sapphire">${esc(item.topic)}</span>
                      ${hintBadge}
                    </div>
                    <div style="font-weight:700; font-size:16.5px; color:var(--sapphire-950);">
                      Q${idx + 1}. ${esc(item.question_text)}
                    </div>

                    <div class="self-mark-compare">
                      <div class="compare-box">
                        <div class="compare-box-label">Your Answer</div>
                        <div style="color:${item.student_answer ? 'var(--ink)' : 'var(--ink-muted)'}; font-style:${item.student_answer ? 'normal' : 'italic'};">
                          ${esc(item.student_answer || '(No answer entered)')}
                        </div>
                      </div>
                      <div class="compare-box model">
                        <div class="compare-box-label" style="color:var(--sapphire-800);">Model Mark Scheme</div>
                        <div style="font-weight:600; color:var(--sapphire-950);">${esc(item.model_answer)}</div>
                      </div>
                    </div>

                    <div class="mark-toggle-group">
                      <button type="button" class="mark-choice yes ${chosen === 1 ? 'active' : ''}" data-sm-id="${item.answer_id}" data-sm-val="1">
                        ✓ Correct
                      </button>
                      <button type="button" class="mark-choice no ${chosen === 0 ? 'active' : ''}" data-sm-id="${item.answer_id}" data-sm-val="0">
                        ✗ Incorrect / Not Quite
                      </button>
                    </div>
                  </article>
                `;
              })
              .join('')}

            <div class="card" style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
              <span style="font-size:14px; color:var(--ink-secondary);">
                ${allMarked ? 'All questions marked! Ready to finish.' : `Mark the remaining ${markingItems.length - markedCount} question(s) to finish.`}
              </span>
              <button class="btn btn-coral btn-lg" id="sq-finish-self-mark" ${allMarked ? '' : 'disabled'}>
                Finish & Submit Marks
              </button>
            </div>
          ` +
          shellEnd;

        document.getElementById('sq-home')?.addEventListener('click', () => navigate('/'));
        container.querySelectorAll('[data-sm-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selfMarks[Number(btn.dataset.smId)] = Number(btn.dataset.smVal);
            draw();
          });
        });

        document.getElementById('sq-finish-self-mark')?.addEventListener('click', async () => {
          try {
            const res = await api.post(
              `/api/public/quiz/${encodeURIComponent(code)}/submissions/${submissionId}/self-mark`,
              { marks: selfMarks }
            );
            finalResult = res;
            phase = 'done';
            window.scrollTo({ top: 0, behavior: 'smooth' });
            draw();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
        return;
      }

      // 5. REVISE MISSED QUESTIONS AS FLASHCARDS
      if (phase === 'revise-missed') {
        const missed = (finalResult?.results || []).filter((r) => r.self_mark === 0);
        container.innerHTML =
          shellStart +
          `
            <div style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center;">
              <h2 class="serif" style="font-size:22px;">Practice Your Missed Questions</h2>
              <button class="btn btn-secondary" id="sq-back-results">← Back to Summary</button>
            </div>
            <div id="sq-missed-mount"></div>
          ` +
          shellEnd;

        document.getElementById('sq-home')?.addEventListener('click', () => navigate('/'));
        document.getElementById('sq-back-results')?.addEventListener('click', () => {
          phase = 'done';
          draw();
        });
        mountFlashcards(document.getElementById('sq-missed-mount'), {
          title: 'Missed Quiz Questions',
          cards: missed,
          onExit: () => {
            phase = 'done';
            draw();
          },
        });
        return;
      }

      // 6. COMPLETION SUMMARY
      const missedCount = (finalResult?.results || []).filter((r) => r.self_mark === 0).length;
      const pct = finalResult?.pct ?? 0;

      container.innerHTML =
        shellStart +
        `
          <div class="card" style="text-align:center; padding:34px 28px; margin-bottom:20px;">
            <span class="badge badge-green" style="margin-bottom:10px;">Submission Recorded</span>
            <h1 class="page-title" style="font-size:30px; margin-bottom:6px;">Well done, ${esc(finalResult.student_name)}!</h1>
            ${
              finalResult.teacherOnly
                ? `<p style="color:var(--ink-secondary); margin-bottom:18px;">Your ${finalResult.total} answers have been sent to ${esc(quiz.teacher_name)} for marking.</p>`
                : `
                  <p style="color:var(--ink-secondary); margin-bottom:18px;">
                    Your self-marked score has been sent to ${esc(quiz.teacher_name)} for moderation.
                  </p>
                  <div style="display:inline-flex; align-items:baseline; gap:10px; padding:14px 28px; border-radius:16px; background:var(--sapphire-50); border:1px solid var(--sapphire-200); margin-bottom:20px;">
                    <span class="serif" style="font-size:44px; font-weight:700; color:var(--sapphire-950);">${finalResult.score}/${finalResult.total}</span>
                    <span class="badge badge-${pctColor(pct)}" style="font-size:15px; padding:5px 12px;">${pct}%</span>
                  </div>
                `
            }
            <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
              ${
                missedCount > 0
                  ? `<button class="btn btn-coral btn-lg" id="sq-practice-missed">${icons.cards} Practice ${missedCount} Missed Card${missedCount === 1 ? '' : 's'}</button>`
                  : ''
              }
              <button class="btn btn-secondary btn-lg" id="sq-done-home">Back to RecallFlow Home</button>
            </div>
          </div>

          ${
            !finalResult.teacherOnly
              ? `<div style="display:flex; flex-direction:column; gap:10px;">
                  ${finalResult.results
                    .map(
                      (r, i) => `
                      <div class="card" style="padding:14px 18px; border-left:4px solid ${r.self_mark ? 'var(--green-600)' : 'var(--coral-600)'};">
                        <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:6px;">
                          <strong>Q${i + 1}. ${esc(r.question_text)}</strong>
                          <span class="badge ${r.self_mark ? 'badge-green' : 'badge-coral'}">${r.self_mark ? '✓ Correct' : '✗ Review'}</span>
                        </div>
                        <div style="font-size:13.5px; color:var(--ink-secondary);">
                          <strong>Your answer:</strong> ${esc(r.student_answer || '(Blank)')}<br>
                          <strong style="color:var(--sapphire-900);">Model answer:</strong> ${esc(r.model_answer)}
                        </div>
                      </div>
                    `
                    )
                    .join('')}
                </div>`
              : ''
          }
        ` +
        shellEnd;

      document.getElementById('sq-home')?.addEventListener('click', () => navigate('/'));
      document.getElementById('sq-done-home')?.addEventListener('click', () => navigate('/'));
      document.getElementById('sq-practice-missed')?.addEventListener('click', () => {
        phase = 'revise-missed';
        draw();
      });
    };

    draw();
  } catch (err) {
    container.innerHTML = `
      <div class="student-shell">
        <header class="student-topbar">
          <div class="brand-logo" id="sq-err-home"><span class="brand-icon on-dark">R</span><span class="brand-word" style="color:#fff;">Recall<span>Flow</span></span></div>
        </header>
        <div class="student-container">
          <div class="card empty-state">
            <h3>Quiz Unavailable</h3>
            <p>${esc(err.message)}</p>
            <button class="btn btn-primary" id="sq-err-back">Back to RecallFlow</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('sq-err-home')?.addEventListener('click', () => navigate('/'));
    document.getElementById('sq-err-back')?.addEventListener('click', () => navigate('/'));
  }
}
