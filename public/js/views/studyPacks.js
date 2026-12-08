import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, openModal, copyText, formatDate, icons } from '../utils.js';
import { mountFlashcards } from './flashcards.js';

export async function renderStudyPacksManager(container) {
  document.title = 'Study Packs — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Loading Study Packs…</p></div>`;

  let packs = [];
  let banks = [];
  let classes = [];

  const load = async () => {
    const [pRes, bRes, cRes] = await Promise.all([
      api.get('/api/study-packs'),
      api.get('/api/banks'),
      api.get('/api/classes'),
    ]);
    packs = pRes.studyPacks || [];
    banks = bRes.banks || [];
    classes = cRes.classes || [];
    draw();
  };

  const openCreatePackModal = () => {
    if (!banks.length) {
      return toast('Create a Question Bank before creating a Study Pack.', 'error');
    }
    let chosenBankId = banks[0].id;
    let chosenTopics = new Set();

    openModal({
      title: 'Create Shareable Study Pack',
      large: true,
      bodyHtml: `<div id="sp-create-body"></div>`,
      onMount({ root, close }) {
        const renderForm = () => {
          const bank = banks.find((b) => b.id === Number(chosenBankId));
          const topics = bank?.topics || [];
          const el = document.getElementById('sp-create-body');
          el.innerHTML = `
            <form id="sp-form">
              <div class="form-group">
                <label class="form-label" for="sp-title">Study Pack Title</label>
                <input class="input" id="sp-title" value="${esc(document.getElementById('sp-title')?.value || `${bank?.title || ''} — Revision Pack`)}" required>
              </div>
              <div class="grid-2">
                <div class="form-group">
                  <label class="form-label" for="sp-bank">Question Bank</label>
                  <select class="select" id="sp-bank">
                    ${banks.map((b) => `<option value="${b.id}" ${b.id === Number(chosenBankId) ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="sp-class">Assign to Class (optional)</label>
                  <select class="select" id="sp-class">
                    <option value="">All Students / Open</option>
                    ${classes.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">Topics Included <span style="font-weight:400; color:var(--ink-muted);">(leave unselected to include all topics)</span></label>
                <div class="topic-pills">
                  ${topics
                    .map(
                      (t) =>
                        `<button type="button" class="topic-chip ${chosenTopics.has(t.topic) ? 'selected' : ''}" data-sp-topic="${esc(t.topic)}">${esc(t.topic)} (${t.count})</button>`
                    )
                    .join('')}
                </div>
              </div>
              <div class="form-group">
                <label class="form-label" for="sp-instructions">Instructions for Students</label>
                <textarea class="textarea" id="sp-instructions" placeholder="e.g. Practice these flashcards twice before Friday's retrieval check."></textarea>
              </div>
              <button type="submit" class="btn btn-coral btn-lg" style="width:100%;">Create Study Pack & Generate Share Code</button>
            </form>
          `;

          document.getElementById('sp-bank')?.addEventListener('change', (e) => {
            chosenBankId = Number(e.target.value);
            chosenTopics = new Set();
            renderForm();
          });
          el.querySelectorAll('[data-sp-topic]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const t = btn.dataset.spTopic;
              if (chosenTopics.has(t)) chosenTopics.delete(t);
              else chosenTopics.add(t);
              renderForm();
            });
          });
          document.getElementById('sp-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
              const res = await api.post('/api/study-packs', {
                title: document.getElementById('sp-title').value,
                bank_id: Number(chosenBankId),
                class_id: document.getElementById('sp-class').value || null,
                topics: Array.from(chosenTopics),
                instructions: document.getElementById('sp-instructions').value,
              });
              close();
              toast(`Study Pack created (${res.studyPack.share_code})`, 'success');
              await load();
            } catch (err) {
              toast(err.message, 'error');
            }
          });
        };
        renderForm();
      },
    });
  };

  const draw = () => {
    container.innerHTML = `
      <header class="page-header">
        <div>
          <h1 class="page-title">Study Packs</h1>
          <p class="page-subtitle">Share zero-login revision packs with Knowledge Organisers and 3D Flashcards so students revise independently.</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-coral" id="btn-new-pack">${icons.plus} New Study Pack</button>
        </div>
      </header>

      ${
        packs.length === 0
          ? `<div class="card empty-state">
               <h3>No Study Packs yet</h3>
               <p>Turn any Question Bank into a shareable student revision hub with Flashcards and Knowledge Organisers.</p>
               <button class="btn btn-coral" id="empty-new-pack">${icons.plus} Create Study Pack</button>
             </div>`
          : `<div class="grid-2">
              ${packs
                .map(
                  (p) => `
                  <article class="card" style="display:flex; flex-direction:column; gap:12px;">
                    <div style="display:flex; justify-content:space-between; gap:10px; align-items:flex-start;">
                      <div>
                        <span class="badge ${p.is_active ? 'badge-green' : 'badge-muted'}">${p.is_active ? 'Active' : 'Paused'}</span>
                        ${p.class_name ? `<span class="badge badge-sapphire" style="margin-left:5px;">${esc(p.class_name)}</span>` : ''}
                      </div>
                      <button class="code-pill" data-copy-sp="${esc(p.share_code)}" title="Copy student link">
                        ${esc(p.share_code)} ${icons.copy}
                      </button>
                    </div>
                    <div>
                      <h2 style="font-size:18px; font-weight:700; color:var(--sapphire-950);">${esc(p.title)}</h2>
                      <p style="font-size:13.5px; color:var(--ink-secondary); margin-top:4px;">${esc(p.bank_title)} · ${p.question_count} cards · ${p.view_count} views</p>
                    </div>
                    ${p.instructions ? `<p style="font-size:13px; color:var(--ink-muted); background:var(--surface-subtle); padding:9px 12px; border-radius:9px;">${esc(p.instructions)}</p>` : ''}
                    <div style="margin-top:auto; padding-top:12px; border-top:1px solid var(--border); display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                      <button class="btn btn-primary btn-sm" data-preview-sp="${esc(p.share_code)}">Open Student View</button>
                      <button class="btn btn-secondary btn-sm" data-toggle-sp="${p.id}">${p.is_active ? 'Pause' : 'Activate'}</button>
                      <span style="margin-left:auto; font-size:12px; color:var(--ink-muted);">${formatDate(p.created_at)}</span>
                      <button class="btn btn-ghost btn-sm" style="color:var(--red-700);" data-del-sp="${p.id}">Delete</button>
                    </div>
                  </article>
                `
                )
                .join('')}
            </div>`
      }
    `;

    document.getElementById('btn-new-pack')?.addEventListener('click', openCreatePackModal);
    document.getElementById('empty-new-pack')?.addEventListener('click', openCreatePackModal);

    container.querySelectorAll('[data-copy-sp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.copySp;
        copyText(`${window.location.origin}/study/${code}`, `Copied Study Pack link (${code})`);
      });
    });
    container.querySelectorAll('[data-preview-sp]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(`/study/${btn.dataset.previewSp}`));
    });
    container.querySelectorAll('[data-toggle-sp]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.patch(`/api/study-packs/${btn.dataset.toggleSp}/toggle`);
          await load();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
    container.querySelectorAll('[data-del-sp]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this Study Pack?')) return;
        try {
          await api.delete(`/api/study-packs/${btn.dataset.delSp}`);
          toast('Study pack deleted', 'info');
          await load();
        } catch (err) {
          toast(err.message, 'error');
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

// =========================================================================
// PUBLIC STUDENT STUDY PACK VIEW (/study/:code)
// =========================================================================
export async function renderPublicStudyPack(container, { params }) {
  const code = params.code;
  document.title = `Study Pack ${code} — RecallFlow`;
  container.innerHTML = `
    <div class="student-shell">
      <div class="student-topbar">
        <div class="brand-logo" id="sp-home-link"><span class="brand-icon on-dark">R</span><span class="brand-word" style="color:#fff;">Recall<span>Flow</span></span></div>
        <span class="code-pill">${esc(code)}</span>
      </div>
      <div class="student-container"><div class="card"><p>Loading Study Pack…</p></div></div>
    </div>
  `;

  try {
    const data = await api.get(`/api/public/study/${encodeURIComponent(code)}`);
    const pack = data.studyPack;
    const allQuestions = data.questions || [];
    document.title = `${pack.title} — RecallFlow Study Pack`;

    let mode = 'organiser'; // 'organiser' | 'flashcards'
    let activeTopic = 'ALL';
    let hideAnswers = false;
    let revealedIds = new Set();

    const draw = () => {
      const filtered = activeTopic === 'ALL' ? allQuestions : allQuestions.filter((q) => q.topic === activeTopic);

      container.innerHTML = `
        <div class="student-shell">
          <header class="student-topbar">
            <div class="brand-logo" id="sp-home-link">
              <span class="brand-icon on-dark">R</span>
              <span class="brand-word" style="color:#fff;">Recall<span>Flow</span></span>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
              <span class="badge" style="background:rgba(255,255,255,0.16); color:#fff;">Study Pack · ${esc(pack.share_code)}</span>
              <button class="btn btn-sm" style="background:rgba(255,255,255,0.12); color:#fff;" id="sp-exit-home">Home</button>
            </div>
          </header>

          <main class="student-container">
            <div class="card" style="margin-bottom:20px; border-left:4px solid var(--coral-600);">
              <div style="display:flex; justify-content:space-between; gap:14px; flex-wrap:wrap; align-items:flex-start;">
                <div>
                  <span class="badge badge-sapphire" style="margin-bottom:6px;">${esc(pack.subject || 'Study Pack')}</span>
                  <h1 class="page-title" style="font-size:26px;">${esc(pack.title)}</h1>
                  <p style="font-size:13.5px; color:var(--ink-secondary); margin-top:4px;">
                    Prepared by ${esc(pack.teacher_name)}${pack.school ? ` · ${esc(pack.school)}` : ''} · ${allQuestions.length} revision items
                  </p>
                </div>
                <div style="display:flex; gap:8px;">
                  <button class="btn ${mode === 'organiser' ? 'btn-primary' : 'btn-secondary'}" id="sp-mode-org">Knowledge Sheet</button>
                  <button class="btn ${mode === 'flashcards' ? 'btn-coral' : 'btn-coral-soft'}" id="sp-mode-fc">${icons.cards} Study Flashcards</button>
                </div>
              </div>
              ${pack.instructions ? `<p style="margin-top:12px; font-size:14px; color:var(--ink); background:var(--surface-subtle); padding:10px 14px; border-radius:10px;">${esc(pack.instructions)}</p>` : ''}
            </div>

            <div class="card" style="margin-bottom:18px; padding:14px 18px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                <div class="topic-pills">
                  <button class="topic-chip ${activeTopic === 'ALL' ? 'selected' : ''}" data-st-topic="ALL">All Topics (${allQuestions.length})</button>
                  ${pack.topics
                    .map(
                      (t) =>
                        `<button class="topic-chip ${activeTopic === t ? 'selected' : ''}" data-st-topic="${esc(t)}">${esc(t)}</button>`
                    )
                    .join('')}
                </div>
                ${
                  mode === 'organiser'
                    ? `<button class="btn btn-secondary btn-sm" id="sp-toggle-cover">
                         ${hideAnswers ? 'Show All Answers' : 'Cover Answers (Self-Test)'}
                       </button>`
                    : ''
                }
              </div>
            </div>

            ${
              mode === 'flashcards'
                ? `<div id="sp-flashcards-mount"></div>`
                : `<div style="display:flex; flex-direction:column; gap:12px;">
                    ${filtered
                      .map((q, idx) => {
                        const isHidden = hideAnswers && !revealedIds.has(q.id);
                        return `
                          <article class="student-question-card" style="margin-bottom:0;">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
                              <span class="badge badge-sapphire">${esc(q.topic)}</span>
                              <span class="mono" style="font-size:12px; color:var(--ink-muted);">#${idx + 1}</span>
                            </div>
                            <div style="font-weight:700; font-size:16px; color:var(--sapphire-950); margin-bottom:10px;">${esc(q.question)}</div>
                            ${
                              isHidden
                                ? `<button class="btn btn-soft btn-sm" data-reveal-item="${q.id}">Reveal Answer</button>`
                                : `<div style="padding:11px 14px; border-radius:10px; background:var(--sapphire-50); border-left:3px solid var(--sapphire-700); color:var(--ink);">
                                     <strong style="color:var(--sapphire-900);">Answer:</strong> ${esc(q.answer)}
                                   </div>`
                            }
                          </article>
                        `;
                      })
                      .join('')}
                  </div>`
            }
          </main>
        </div>
      `;

      document.getElementById('sp-home-link')?.addEventListener('click', () => navigate('/'));
      document.getElementById('sp-exit-home')?.addEventListener('click', () => navigate('/'));
      document.getElementById('sp-mode-org')?.addEventListener('click', () => {
        mode = 'organiser';
        draw();
      });
      document.getElementById('sp-mode-fc')?.addEventListener('click', () => {
        mode = 'flashcards';
        draw();
      });
      document.getElementById('sp-toggle-cover')?.addEventListener('click', () => {
        hideAnswers = !hideAnswers;
        revealedIds.clear();
        draw();
      });
      container.querySelectorAll('[data-st-topic]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeTopic = btn.dataset.stTopic;
          draw();
        });
      });
      container.querySelectorAll('[data-reveal-item]').forEach((btn) => {
        btn.addEventListener('click', () => {
          revealedIds.add(Number(btn.dataset.revealItem));
          draw();
        });
      });

      if (mode === 'flashcards') {
        const fcMount = document.getElementById('sp-flashcards-mount');
        if (fcMount) {
          mountFlashcards(fcMount, {
            title: activeTopic === 'ALL' ? pack.title : `${pack.title} · ${activeTopic}`,
            cards: filtered,
            onExit: () => {
              mode = 'organiser';
              draw();
            },
          });
        }
      }
    };

    draw();
  } catch (err) {
    container.innerHTML = `
      <div class="student-shell">
        <header class="student-topbar">
          <div class="brand-logo" id="sp-err-home"><span class="brand-icon on-dark">R</span><span class="brand-word" style="color:#fff;">Recall<span>Flow</span></span></div>
        </header>
        <div class="student-container">
          <div class="card empty-state">
            <h3>Study Pack Unavailable</h3>
            <p>${esc(err.message)}</p>
            <button class="btn btn-primary" id="sp-err-back">Back to RecallFlow</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('sp-err-home')?.addEventListener('click', () => navigate('/'));
    document.getElementById('sp-err-back')?.addEventListener('click', () => navigate('/'));
  }
}
