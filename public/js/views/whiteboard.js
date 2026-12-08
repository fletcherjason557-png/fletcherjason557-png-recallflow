import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, icons } from '../utils.js';

export async function renderWhiteboard(container) {
  document.title = 'Whiteboard Mode — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Loading Whiteboard setup…</p></div>`;

  let banks = [];
  let classes = [];
  let selectedBankId = null;
  let selectedClassId = '';
  let selectedTopics = new Set();
  let questionCount = 5;
  let timerMinutes = 5;

  // Live projection state
  let projecting = false;
  let questions = [];
  let students = [];
  let revealed = new Set();
  let showTopics = true;
  let lightTheme = false;
  let fontSize = 'md'; // sm | md | lg | xl
  let coldCallStudent = null;
  let remainingSec = 300;
  let timerRunning = false;
  let timerInterval = null;

  const stopTimer = () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    timerRunning = false;
  };

  const formatTimer = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const generateAndProject = async () => {
    if (!selectedBankId) return toast('Select a question bank first', 'error');
    try {
      const res = await api.post('/api/whiteboard/generate', {
        bank_id: Number(selectedBankId),
        topics: Array.from(selectedTopics),
        count: questionCount,
        shuffle: true,
        class_id: selectedClassId ? Number(selectedClassId) : null,
      });
      if (!res.questions.length) {
        return toast('No questions match your selected topics.', 'error');
      }
      questions = res.questions;
      students = res.students || [];
      revealed = new Set();
      coldCallStudent = null;
      stopTimer();
      remainingSec = timerMinutes > 0 ? timerMinutes * 60 : 0;
      projecting = true;
      drawProjection();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const onKeyDown = (e) => {
    if (!projecting) return;
    if (!document.body.contains(container)) {
      stopTimer();
      document.removeEventListener('keydown', onKeyDown);
      return;
    }
    if (e.key === 'Escape') {
      stopTimer();
      projecting = false;
      drawSetup();
    } else if (e.key.toLowerCase() === 'r') {
      if (revealed.size === questions.length) revealed.clear();
      else questions.forEach((q) => revealed.add(q.id));
      drawProjection();
    } else if (e.key.toLowerCase() === 'n') {
      generateAndProject();
    } else if (e.code === 'Space' && timerMinutes > 0) {
      e.preventDefault();
      toggleTimer();
    }
  };
  document.addEventListener('keydown', onKeyDown);

  const toggleTimer = () => {
    if (timerRunning) {
      stopTimer();
      drawProjection();
      return;
    }
    if (remainingSec <= 0) remainingSec = Math.max(60, timerMinutes * 60);
    timerRunning = true;
    timerInterval = setInterval(() => {
      if (remainingSec > 0) {
        remainingSec--;
        const el = document.getElementById('wb-timer-readout');
        if (el) {
          el.textContent = formatTimer(remainingSec);
          el.classList.toggle('urgent', remainingSec <= 30);
        }
      } else {
        stopTimer();
        toast("Time's up! Ready to reveal answers.", 'info');
        drawProjection();
      }
    }, 1000);
    drawProjection();
  };

  const drawProjection = () => {
    const bank = banks.find((b) => b.id === Number(selectedBankId));
    const allRevealed = questions.length > 0 && revealed.size === questions.length;
    const sizes = ['sm', 'md', 'lg', 'xl'];

    // Render full-bleed stage directly in #app or container
    const host = document.getElementById('wb-fullscreen-portal') || (() => {
      const div = document.createElement('div');
      div.id = 'wb-fullscreen-portal';
      div.style.position = 'fixed';
      div.style.inset = '0';
      div.style.zIndex = '80';
      div.style.overflowY = 'auto';
      document.body.appendChild(div);
      return div;
    })();

    host.innerHTML = `
      <div class="wb-stage ${lightTheme ? 'wb-light' : ''} wb-size-${fontSize}">
        <div class="wb-toolbar">
          <div class="wb-controls">
            <button class="wb-btn" id="wb-exit-btn">← Exit Setup</button>
            <button class="wb-btn" id="wb-new-set">↻ New Set (N)</button>
            <button class="wb-btn primary" id="wb-toggle-all">
              ${allRevealed ? 'Hide All Answers (R)' : 'Reveal All Answers (R)'}
            </button>
            ${
              students.length > 0
                ? `<button class="wb-btn" id="wb-cold-call">🎯 Cold-Call Student</button>`
                : ''
            }
          </div>

          <div class="wb-controls">
            ${
              timerMinutes > 0
                ? `
                  <span class="wb-timer ${remainingSec <= 30 && remainingSec > 0 ? 'urgent' : ''}" id="wb-timer-readout">${formatTimer(remainingSec)}</span>
                  <button class="wb-btn" id="wb-timer-toggle">${timerRunning ? 'Pause' : 'Start Timer'}</button>
                  <button class="wb-btn" id="wb-timer-reset">Reset</button>
                `
                : ''
            }
            <button class="wb-btn" id="wb-font-dec" title="Smaller text">A-</button>
            <button class="wb-btn" id="wb-font-inc" title="Larger text">A+</button>
            <button class="wb-btn" id="wb-topics-toggle">${showTopics ? 'Hide Topics' : 'Show Topics'}</button>
            <button class="wb-btn" id="wb-theme-toggle">${lightTheme ? 'Sapphire Dark' : 'Warm Light'}</button>
            <button class="wb-btn" id="wb-fullscreen-btn">⛶ Fullscreen</button>
          </div>
        </div>

        <div class="wb-content">
          <div class="wb-header-bar">
            <div>
              <div style="font-size:13px; text-transform:uppercase; letter-spacing:0.1em; color:var(--coral-500); font-weight:700; margin-bottom:4px;">
                RecallFlow · Do Now Retrieval
              </div>
              <h1 class="wb-title">${esc(bank?.title || 'Whiteboard Retrieval')}</h1>
            </div>
            <div style="font-size:14px; opacity:0.75;">
              Answer in full sentences in your book · ${revealed.size}/${questions.length} revealed
            </div>
          </div>

          ${
            coldCallStudent
              ? `
                <div class="cold-call-banner">
                  <span>Cold-Call Selected: <strong>${esc(coldCallStudent)}</strong></span>
                  <div style="display:flex; gap:8px;">
                    <button class="wb-btn" id="wb-cc-again">Pick Another</button>
                    <button class="wb-btn" id="wb-cc-clear">Dismiss</button>
                  </div>
                </div>
              `
              : ''
          }

          <div class="wb-list">
            ${questions
              .map((q, idx) => {
                const isOpen = revealed.has(q.id);
                return `
                  <div class="wb-row">
                    <div class="wb-num">${idx + 1}</div>
                    <div>
                      ${
                        showTopics
                          ? `<div style="margin-bottom:6px;">
                               <span class="badge ${lightTheme ? 'badge-sapphire' : ''}" style="${lightTheme ? '' : 'background:rgba(255,255,255,0.13); color:#D8E2FF;'}">${esc(q.topic)}</span>
                             </div>`
                          : ''
                      }
                      <div class="wb-q-text">${esc(q.question)}</div>
                      ${
                        isOpen
                          ? `<div class="wb-answer-box"><strong>Answer:</strong> ${esc(q.answer)}</div>`
                          : ''
                      }
                    </div>
                    <div>
                      <button class="wb-btn" data-wb-reveal="${q.id}">
                        ${isOpen ? 'Hide' : 'Reveal'}
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;

    const exitProjection = () => {
      stopTimer();
      projecting = false;
      host.remove();
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      drawSetup();
    };

    document.getElementById('wb-exit-btn')?.addEventListener('click', exitProjection);
    document.getElementById('wb-new-set')?.addEventListener('click', generateAndProject);
    document.getElementById('wb-toggle-all')?.addEventListener('click', () => {
      if (allRevealed) revealed.clear();
      else questions.forEach((q) => revealed.add(q.id));
      drawProjection();
    });
    document.getElementById('wb-timer-toggle')?.addEventListener('click', toggleTimer);
    document.getElementById('wb-timer-reset')?.addEventListener('click', () => {
      stopTimer();
      remainingSec = timerMinutes * 60;
      drawProjection();
    });
    document.getElementById('wb-font-dec')?.addEventListener('click', () => {
      const i = sizes.indexOf(fontSize);
      if (i > 0) fontSize = sizes[i - 1];
      drawProjection();
    });
    document.getElementById('wb-font-inc')?.addEventListener('click', () => {
      const i = sizes.indexOf(fontSize);
      if (i < sizes.length - 1) fontSize = sizes[i + 1];
      drawProjection();
    });
    document.getElementById('wb-topics-toggle')?.addEventListener('click', () => {
      showTopics = !showTopics;
      drawProjection();
    });
    document.getElementById('wb-theme-toggle')?.addEventListener('click', () => {
      lightTheme = !lightTheme;
      drawProjection();
    });
    document.getElementById('wb-fullscreen-btn')?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        host.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    const pickStudent = () => {
      if (!students.length) return;
      const pool = students.length > 1 ? students.filter((s) => s !== coldCallStudent) : students;
      coldCallStudent = pool[Math.floor(Math.random() * pool.length)];
      drawProjection();
    };
    document.getElementById('wb-cold-call')?.addEventListener('click', pickStudent);
    document.getElementById('wb-cc-again')?.addEventListener('click', pickStudent);
    document.getElementById('wb-cc-clear')?.addEventListener('click', () => {
      coldCallStudent = null;
      drawProjection();
    });

    host.querySelectorAll('[data-wb-reveal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.wbReveal);
        if (revealed.has(id)) revealed.delete(id);
        else revealed.add(id);
        drawProjection();
      });
    });
  };

  const drawSetup = () => {
    const activeBank = banks.find((b) => b.id === Number(selectedBankId));
    const bankTopics = activeBank?.topics || [];

    container.innerHTML = `
      <header class="page-header">
        <div>
          <h1 class="page-title">Whiteboard Mode</h1>
          <p class="page-subtitle">Project high-contrast Do-Now retrieval starters with countdown timer, one-click answer reveal, and cold-call student picker.</p>
        </div>
      </header>

      ${
        banks.length === 0
          ? `<div class="card empty-state">
               <h3>No Question Banks available</h3>
               <p>Create or upload a Question Bank first to launch Whiteboard Mode.</p>
               <button class="btn btn-primary" id="wb-go-banks">Go to Question Banks</button>
             </div>`
          : `<div class="grid-2" style="grid-template-columns: 1.35fr 0.85fr; align-items:start;">
              <section class="card">
                <h2 class="card-title" style="margin-bottom:16px;">Configure Do-Now Starter</h2>

                <div class="form-group">
                  <label class="form-label" for="wb-bank-select">Question Bank</label>
                  <select class="select" id="wb-bank-select">
                    ${banks
                      .map(
                        (b) =>
                          `<option value="${b.id}" ${b.id === Number(selectedBankId) ? 'selected' : ''}>${esc(b.title)} (${b.question_count} Qs)</option>`
                      )
                      .join('')}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label">Filter by Topics <span style="font-weight:400; color:var(--ink-muted);">(leave unselected to draw from all topics)</span></label>
                  <div class="topic-pills" style="margin-top:4px;">
                    ${bankTopics
                      .map(
                        (t) =>
                          `<button type="button" class="topic-chip ${selectedTopics.has(t.topic) ? 'selected' : ''}" data-wb-topic="${esc(t.topic)}">
                             ${esc(t.topic)} (${t.count})
                           </button>`
                      )
                      .join('')}
                  </div>
                </div>

                <div class="grid-3" style="margin-top:16px;">
                  <div class="form-group">
                    <label class="form-label" for="wb-count">Number of Questions</label>
                    <select class="select" id="wb-count">
                      ${[3, 4, 5, 6, 8, 10, 12]
                        .map((n) => `<option value="${n}" ${n === questionCount ? 'selected' : ''}>${n} Questions</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="wb-timer-min">Countdown Timer</label>
                    <select class="select" id="wb-timer-min">
                      <option value="0" ${timerMinutes === 0 ? 'selected' : ''}>No Timer</option>
                      ${[2, 3, 5, 8, 10, 15]
                        .map((m) => `<option value="${m}" ${m === timerMinutes ? 'selected' : ''}>${m} Minutes</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="wb-class">Class (for Cold-Call)</label>
                    <select class="select" id="wb-class">
                      <option value="">None</option>
                      ${classes
                        .map(
                          (c) =>
                            `<option value="${c.id}" ${String(c.id) === String(selectedClassId) ? 'selected' : ''}>${esc(c.name)}</option>`
                        )
                        .join('')}
                    </select>
                  </div>
                </div>

                <div style="margin-top:14px;">
                  <button class="btn btn-coral btn-lg" id="wb-launch-btn" style="width:100%;">
                    ${icons.whiteboard} Project Whiteboard Starter
                  </button>
                </div>
              </section>

              <aside class="card" style="background:var(--sapphire-900); color:#E7ECFA; border:none;">
                <h2 class="serif" style="color:#fff; font-size:21px; margin-bottom:10px;">Projection Shortcuts</h2>
                <p style="font-size:13.5px; color:rgba(231,236,250,0.78); margin-bottom:16px;">
                  Designed for classroom projectors and interactive whiteboards with zero visual clutter.
                </p>
                <div style="display:flex; flex-direction:column; gap:10px; font-size:13.5px;">
                  <div style="display:flex; justify-content:space-between; padding-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.12);">
                    <span>Start / Pause Timer</span><kbd class="mono" style="background:rgba(255,255,255,0.14); padding:2px 8px; border-radius:6px;">Space</kbd>
                  </div>
                  <div style="display:flex; justify-content:space-between; padding-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.12);">
                    <span>Reveal / Hide All Answers</span><kbd class="mono" style="background:rgba(255,255,255,0.14); padding:2px 8px; border-radius:6px;">R</kbd>
                  </div>
                  <div style="display:flex; justify-content:space-between; padding-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.12);">
                    <span>Shuffle New Question Set</span><kbd class="mono" style="background:rgba(255,255,255,0.14); padding:2px 8px; border-radius:6px;">N</kbd>
                  </div>
                  <div style="display:flex; justify-content:space-between;">
                    <span>Exit Projection</span><kbd class="mono" style="background:rgba(255,255,255,0.14); padding:2px 8px; border-radius:6px;">Esc</kbd>
                  </div>
                </div>
              </aside>
            </div>`
      }
    `;

    document.getElementById('wb-go-banks')?.addEventListener('click', () => navigate('/banks'));
    document.getElementById('wb-bank-select')?.addEventListener('change', (e) => {
      selectedBankId = Number(e.target.value);
      selectedTopics = new Set();
      drawSetup();
    });
    container.querySelectorAll('[data-wb-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.wbTopic;
        if (selectedTopics.has(t)) selectedTopics.delete(t);
        else selectedTopics.add(t);
        drawSetup();
      });
    });
    document.getElementById('wb-count')?.addEventListener('change', (e) => {
      questionCount = Number(e.target.value);
    });
    document.getElementById('wb-timer-min')?.addEventListener('change', (e) => {
      timerMinutes = Number(e.target.value);
    });
    document.getElementById('wb-class')?.addEventListener('change', (e) => {
      selectedClassId = e.target.value;
    });
    document.getElementById('wb-launch-btn')?.addEventListener('click', generateAndProject);
  };

  try {
    const [bRes, cRes] = await Promise.all([api.get('/api/banks'), api.get('/api/classes')]);
    banks = bRes.banks || [];
    classes = cRes.classes || [];
    const qsBank = Number(new URLSearchParams(window.location.search).get('bank'));
    selectedBankId = banks.some((b) => b.id === qsBank) ? qsBank : banks[0]?.id || null;
    selectedClassId = classes[0]?.id ? String(classes[0].id) : '';
    drawSetup();
  } catch (err) {
    container.innerHTML = `<div class="card"><p style="color:var(--red-700)">${esc(err.message)}</p></div>`;
  }
}
