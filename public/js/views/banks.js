import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, openModal, formatDate, icons } from '../utils.js';
import { renderFlashcardsModal } from './flashcards.js';

export async function renderBanksList(container) {
  document.title = 'Question Banks — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Loading question banks…</p></div>`;

  let banks = [];
  const load = async () => {
    const data = await api.get('/api/banks');
    banks = data.banks || [];
    draw();
  };

  const openCreateBankModal = () => {
    openModal({
      title: 'Create Question Bank',
      bodyHtml: `
        <form id="create-bank-form">
          <div class="form-group">
            <label class="form-label" for="bank-title">Bank Title</label>
            <input class="input" id="bank-title" placeholder="e.g. GCSE Physics: Forces & Motion" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="bank-subject">Subject</label>
            <input class="input" id="bank-subject" placeholder="e.g. Physics, History, French">
          </div>
          <div class="form-group">
            <label class="form-label" for="bank-desc">Description (optional)</label>
            <textarea class="textarea" id="bank-desc" placeholder="Notes on curriculum unit, exam board, or year group"></textarea>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Create Question Bank</button>
        </form>
      `,
      onMount({ close }) {
        document.getElementById('create-bank-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api.post('/api/banks', {
              title: document.getElementById('bank-title').value,
              subject: document.getElementById('bank-subject').value,
              description: document.getElementById('bank-desc').value,
            });
            close();
            toast('Question bank created', 'success');
            navigate(`/banks/${res.bank.id}`);
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      },
    });
  };

  const draw = () => {
    container.innerHTML = `
      <header class="page-header">
        <div>
          <h1 class="page-title">Question Banks</h1>
          <p class="page-subtitle">Organise retrieval questions by topic, or import directly from CSV & Excel spreadsheets.</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-coral" id="btn-open-upload">${icons.upload} Upload CSV / Excel</button>
          <button class="btn btn-primary" id="btn-create-bank">${icons.plus} New Bank</button>
        </div>
      </header>

      ${
        banks.length === 0
          ? `<div class="card empty-state">
               <h3>Build your first Question Bank</h3>
               <p>Upload a spreadsheet of Topic / Question / Answer rows or create a blank bank to start adding questions.</p>
               <div style="display:flex; gap:10px; justify-content:center;">
                 <button class="btn btn-coral" id="empty-upload-btn">${icons.upload} Upload CSV / Excel</button>
                 <button class="btn btn-primary" id="empty-new-btn">${icons.plus} Create Manually</button>
               </div>
             </div>`
          : `<div class="grid-3">
              ${banks
                .map(
                  (b) => `
                  <article class="card card-interactive" style="display:flex; flex-direction:column; gap:12px;">
                    <div style="display:flex; justify-content:space-between; gap:8px; align-items:flex-start;">
                      <span class="badge badge-sapphire">${esc(b.subject || 'General')}</span>
                      <span style="font-size:12px; color:var(--ink-muted);">${formatDate(b.updated_at)}</span>
                    </div>
                    <div>
                      <h2 style="font-size:18px; font-weight:700; color:var(--sapphire-950); cursor:pointer;" data-open-bank="${b.id}">
                        ${esc(b.title)}
                      </h2>
                      <p style="font-size:13.5px; color:var(--ink-secondary); margin-top:5px;">
                        ${esc(b.description || 'Retrieval question bank')}
                      </p>
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                      <span class="badge badge-coral">${b.question_count} questions</span>
                      <span class="badge badge-muted">${b.topic_count} topics</span>
                    </div>
                    <div style="margin-top:auto; padding-top:12px; border-top:1px solid var(--border); display:flex; gap:8px; flex-wrap:wrap;">
                      <button class="btn btn-primary btn-sm" data-open-bank="${b.id}">Open Bank</button>
                      <button class="btn btn-soft btn-sm" data-wb-bank="${b.id}">Whiteboard</button>
                      <a class="btn btn-ghost btn-sm" href="/api/banks/${b.id}/export">Export CSV</a>
                    </div>
                  </article>
                `
                )
                .join('')}
            </div>`
      }
    `;

    document.getElementById('btn-create-bank')?.addEventListener('click', openCreateBankModal);
    document.getElementById('empty-new-btn')?.addEventListener('click', openCreateBankModal);
    document.getElementById('btn-open-upload')?.addEventListener('click', () => openCsvExcelUploadModal(banks, load));
    document.getElementById('empty-upload-btn')?.addEventListener('click', () => openCsvExcelUploadModal(banks, load));

    container.querySelectorAll('[data-open-bank]').forEach((el) => {
      el.addEventListener('click', () => navigate(`/banks/${el.dataset.openBank}`));
    });
    container.querySelectorAll('[data-wb-bank]').forEach((el) => {
      el.addEventListener('click', () => navigate(`/whiteboard?bank=${el.dataset.wbBank}`));
    });
  };

  try {
    await load();
    if (new URLSearchParams(window.location.search).get('upload') === '1') {
      openCsvExcelUploadModal(banks, load);
    }
  } catch (err) {
    container.innerHTML = `<div class="card"><p style="color:var(--red-700)">${esc(err.message)}</p></div>`;
  }
}

export async function renderBankDetail(container, { params }) {
  const bankId = Number(params.id);
  document.title = 'Question Bank — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Loading questions…</p></div>`;

  let bank = null;
  let topics = [];
  let questions = [];
  let activeTopic = 'ALL';
  let searchTerm = '';

  const load = async () => {
    const data = await api.get(`/api/banks/${bankId}`);
    bank = data.bank;
    topics = data.topics || [];
    questions = data.questions || [];
    document.title = `${bank.title} — RecallFlow`;
    draw();
  };

  const openQuestionModal = (existing = null) => {
    openModal({
      title: existing ? 'Edit Question' : 'Add Retrieval Question',
      bodyHtml: `
        <form id="q-form">
          <div class="form-group">
            <label class="form-label" for="q-topic">Topic</label>
            <input class="input" id="q-topic" list="topic-suggestions" value="${esc(existing?.topic || (activeTopic !== 'ALL' ? activeTopic : ''))}" placeholder="e.g. Cell Structure" required>
            <datalist id="topic-suggestions">
              ${topics.map((t) => `<option value="${esc(t.topic)}"></option>`).join('')}
            </datalist>
          </div>
          <div class="form-group">
            <label class="form-label" for="q-text">Question</label>
            <textarea class="textarea" id="q-text" required placeholder="Write a concise, unambiguous retrieval question…">${esc(existing?.question || '')}</textarea>
          </div>
          <div class="form-group">
            <label class="form-label" for="q-answer">Model Answer (Mark Scheme)</label>
            <textarea class="textarea" id="q-answer" required placeholder="Clear model answer students can compare against…">${esc(existing?.answer || '')}</textarea>
          </div>
          <div class="form-group">
            <label class="form-label" for="q-hint">Hint / Scaffold (optional)</label>
            <input class="input" id="q-hint" value="${esc(existing?.hint || '')}" placeholder="Optional prompt shown during study or flashcards">
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">${existing ? 'Save Changes' : 'Add Question'}</button>
        </form>
      `,
      onMount({ close }) {
        document.getElementById('q-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const payload = {
            topic: document.getElementById('q-topic').value,
            question: document.getElementById('q-text').value,
            answer: document.getElementById('q-answer').value,
            hint: document.getElementById('q-hint').value,
          };
          try {
            if (existing) {
              await api.put(`/api/banks/${bankId}/questions/${existing.id}`, payload);
              toast('Question updated', 'success');
            } else {
              await api.post(`/api/banks/${bankId}/questions`, payload);
              toast('Question added', 'success');
            }
            close();
            await load();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      },
    });
  };

  const draw = () => {
    const filtered = questions.filter((q) => {
      if (activeTopic !== 'ALL' && q.topic !== activeTopic) return false;
      if (searchTerm) {
        const s = searchTerm.toLowerCase();
        return (
          q.question.toLowerCase().includes(s) ||
          q.answer.toLowerCase().includes(s) ||
          q.topic.toLowerCase().includes(s)
        );
      }
      return true;
    });

    container.innerHTML = `
      <div class="breadcrumb">
        <a href="/banks" id="back-to-banks">Question Banks</a> / <span>${esc(bank.title)}</span>
      </div>
      <header class="page-header">
        <div>
          <h1 class="page-title">${esc(bank.title)}</h1>
          <p class="page-subtitle">${esc(bank.subject || 'General')} · ${questions.length} questions across ${topics.length} topic${topics.length === 1 ? '' : 's'}</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" id="bd-flashcards">${icons.cards} Preview Flashcards</button>
          <button class="btn btn-coral" id="bd-upload">${icons.upload} Import CSV / Excel</button>
          <button class="btn btn-primary" id="bd-add-q">${icons.plus} Add Question</button>
        </div>
      </header>

      <div class="card" style="margin-bottom:18px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:12px;">
          <div class="topic-pills">
            <button class="topic-chip ${activeTopic === 'ALL' ? 'selected' : ''}" data-topic="ALL">All Topics (${questions.length})</button>
            ${topics
              .map(
                (t) =>
                  `<button class="topic-chip ${activeTopic === t.topic ? 'selected' : ''}" data-topic="${esc(t.topic)}">${esc(t.topic)} (${t.count})</button>`
              )
              .join('')}
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <input class="input" id="bd-search" placeholder="Search questions…" value="${esc(searchTerm)}" style="width:220px; padding:7px 11px;">
            <a class="btn btn-ghost btn-sm" href="/api/banks/${bankId}/export">Export CSV</a>
            <button class="btn btn-danger btn-sm" id="bd-delete-bank">Delete Bank</button>
          </div>
        </div>
      </div>

      ${
        filtered.length === 0
          ? `<div class="card empty-state">
               <h3>No questions match this filter</h3>
               <p>Add a question manually or import a CSV / Excel file into this bank.</p>
               <button class="btn btn-primary" id="bd-empty-add">${icons.plus} Add Question</button>
             </div>`
          : `<div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th style="width:170px;">Topic</th>
                    <th>Question</th>
                    <th>Model Answer</th>
                    <th style="width:130px; text-align:right;">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered
                    .map(
                      (q) => `
                      <tr>
                        <td><span class="badge badge-sapphire">${esc(q.topic)}</span></td>
                        <td>
                          <div style="font-weight:600; color:var(--ink);">${esc(q.question)}</div>
                          ${q.hint ? `<div style="font-size:12.5px; color:var(--ink-muted); margin-top:4px;">Hint: ${esc(q.hint)}</div>` : ''}
                        </td>
                        <td style="color:var(--ink-secondary);">${esc(q.answer)}</td>
                        <td style="text-align:right; white-space:nowrap;">
                          <button class="btn btn-ghost btn-sm" data-edit-q="${q.id}">Edit</button>
                          <button class="btn btn-ghost btn-sm" style="color:var(--red-700);" data-del-q="${q.id}">Delete</button>
                        </td>
                      </tr>
                    `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
    `;

    document.getElementById('back-to-banks')?.addEventListener('click', (e) => {
      e.preventDefault();
      navigate('/banks');
    });
    document.getElementById('bd-add-q')?.addEventListener('click', () => openQuestionModal());
    document.getElementById('bd-empty-add')?.addEventListener('click', () => openQuestionModal());
    document.getElementById('bd-upload')?.addEventListener('click', () => {
      openCsvExcelUploadModal([bank], load, bank.id);
    });
    document.getElementById('bd-flashcards')?.addEventListener('click', () => {
      if (!filtered.length) return toast('No questions to practice', 'error');
      renderFlashcardsModal({ title: bank.title, cards: filtered });
    });
    document.getElementById('bd-search')?.addEventListener('input', (e) => {
      searchTerm = e.target.value;
      draw();
      const input = document.getElementById('bd-search');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    });
    container.querySelectorAll('[data-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTopic = btn.dataset.topic;
        draw();
      });
    });
    container.querySelectorAll('[data-edit-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = questions.find((item) => item.id === Number(btn.dataset.editQ));
        if (q) openQuestionModal(q);
      });
    });
    container.querySelectorAll('[data-del-q]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this question?')) return;
        try {
          await api.delete(`/api/banks/${bankId}/questions/${btn.dataset.delQ}`);
          toast('Question removed', 'info');
          await load();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
    document.getElementById('bd-delete-bank')?.addEventListener('click', async () => {
      if (!confirm(`Delete "${bank.title}" and all its questions?`)) return;
      try {
        await api.delete(`/api/banks/${bankId}`);
        toast('Question bank deleted', 'info');
        navigate('/banks');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  };

  try {
    await load();
  } catch (err) {
    container.innerHTML = `<div class="card"><p style="color:var(--red-700)">${esc(err.message)}</p></div>`;
  }
}

export function openCsvExcelUploadModal(existingBanks = [], onImported, defaultExistingBankId = null) {
  let previewData = null;
  let mapping = { topic: '', question: '', answer: '', hint: '' };
  let mode = defaultExistingBankId ? 'existing' : 'new';
  let targetBankId = defaultExistingBankId || (existingBanks[0]?.id ?? '');
  let newTitle = '';
  let newSubject = '';

  const renderStep = (root, close) => {
    const body = root.querySelector('.modal-body');
    if (!body) return;

    if (!previewData) {
      body.innerHTML = `
        <p style="font-size:14px; color:var(--ink-secondary); margin-bottom:16px;">
          Upload a <strong>.xlsx</strong>, <strong>.xls</strong>, or <strong>.csv</strong> spreadsheet containing your retrieval questions.
          Columns like <code>Topic</code>, <code>Question</code>, <code>Answer</code>, and <code>Hint</code> are automatically detected.
        </p>

        <div class="dropzone" id="csv-dropzone">
          <div style="font-size:28px; margin-bottom:6px; color:var(--sapphire-800);">${icons.upload}</div>
          <div style="font-weight:700; font-size:15.5px; color:var(--sapphire-950);">Drag & drop a CSV or Excel file here</div>
          <div style="font-size:13px; color:var(--ink-muted); margin-top:4px;">or click to browse (.xlsx, .xls, .csv up to 5 MB)</div>
          <input type="file" id="csv-file-input" accept=".csv,.xlsx,.xls" style="display:none;">
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px; padding-top:14px; border-top:1px solid var(--border); flex-wrap:wrap; gap:8px;">
          <span style="font-size:13px; color:var(--ink-muted);">Need a starting spreadsheet?</span>
          <div style="display:flex; gap:8px;">
            <a class="btn btn-secondary btn-sm" href="/api/banks/template/xlsx">Download Excel Template (.xlsx)</a>
            <a class="btn btn-ghost btn-sm" href="/api/banks/template/csv">Download CSV Template</a>
          </div>
        </div>
      `;

      const dropzone = document.getElementById('csv-dropzone');
      const fileInput = document.getElementById('csv-file-input');

      const handleFile = async (file) => {
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        dropzone.innerHTML = `<p style="font-weight:600; color:var(--sapphire-900);">Parsing ${esc(file.name)}…</p>`;
        try {
          const parsed = await api.upload('/api/banks/upload/preview', fd);
          previewData = parsed;
          mapping = { ...parsed.suggestedMapping };
          newTitle = parsed.suggestedTitle || 'Imported Question Bank';
          renderStep(root, close);
        } catch (err) {
          toast(err.message, 'error');
          renderStep(root, close);
        }
      };

      dropzone.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        handleFile(e.dataTransfer.files?.[0]);
      });
      return;
    }

    const headers = previewData.headers || [];
    const headerOpts = (selected, allowNone = false) =>
      `${allowNone ? `<option value="">— None —</option>` : ''}` +
      headers
        .map((h) => `<option value="${esc(h)}" ${selected === h ? 'selected' : ''}>${esc(h)}</option>`)
        .join('');

    const validCount = previewData.rows.filter(
      (r) => String(r[mapping.question] || '').trim() && String(r[mapping.answer] || '').trim()
    ).length;

    body.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; flex-wrap:wrap; gap:8px;">
        <div>
          <span class="badge badge-sapphire">${esc(previewData.fileName)}</span>
          <span class="badge badge-green">${validCount} valid rows</span>
          ${previewData.totalRows - validCount > 0 ? `<span class="badge badge-amber">${previewData.totalRows - validCount} skipped</span>` : ''}
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="upload-choose-another">Choose another file</button>
      </div>

      <div class="grid-2" style="margin-bottom:14px;">
        <div class="form-group" style="margin:0;">
          <label class="form-label">Destination</label>
          <select class="select" id="imp-mode">
            <option value="new" ${mode === 'new' ? 'selected' : ''}>Create New Question Bank</option>
            ${existingBanks.length ? `<option value="existing" ${mode === 'existing' ? 'selected' : ''}>Append to Existing Bank</option>` : ''}
          </select>
        </div>
        ${
          mode === 'existing'
            ? `<div class="form-group" style="margin:0;">
                 <label class="form-label">Select Existing Bank</label>
                 <select class="select" id="imp-bank-id">
                   ${existingBanks.map((b) => `<option value="${b.id}" ${Number(targetBankId) === b.id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}
                 </select>
               </div>`
            : `<div class="form-group" style="margin:0;">
                 <label class="form-label">New Bank Title</label>
                 <input class="input" id="imp-title" value="${esc(newTitle)}" required>
               </div>`
        }
      </div>

      ${
        mode === 'new'
          ? `<div class="form-group">
               <label class="form-label">Subject (optional)</label>
               <input class="input" id="imp-subject" value="${esc(newSubject)}" placeholder="e.g. Biology, Geography, Maths">
             </div>`
          : ''
      }

      <div style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:12px; padding:14px; margin-bottom:14px;">
        <div style="font-weight:700; font-size:13px; margin-bottom:10px; color:var(--sapphire-950);">Map Spreadsheet Columns</div>
        <div class="grid-4" style="gap:10px;">
          <div>
            <label class="form-label" style="font-size:12px;">Topic</label>
            <select class="select" id="map-topic" style="padding:7px 9px; font-size:13px;">${headerOpts(mapping.topic, true)}</select>
          </div>
          <div>
            <label class="form-label" style="font-size:12px;">Question *</label>
            <select class="select" id="map-question" style="padding:7px 9px; font-size:13px;">${headerOpts(mapping.question)}</select>
          </div>
          <div>
            <label class="form-label" style="font-size:12px;">Answer *</label>
            <select class="select" id="map-answer" style="padding:7px 9px; font-size:13px;">${headerOpts(mapping.answer)}</select>
          </div>
          <div>
            <label class="form-label" style="font-size:12px;">Hint</label>
            <select class="select" id="map-hint" style="padding:7px 9px; font-size:13px;">${headerOpts(mapping.hint, true)}</select>
          </div>
        </div>
      </div>

      <div class="table-wrap" style="max-height:220px; overflow-y:auto; margin-bottom:16px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Topic</th>
              <th>Question</th>
              <th>Answer</th>
            </tr>
          </thead>
          <tbody>
            ${previewData.rows
              .slice(0, 8)
              .map(
                (r) => `
                <tr>
                  <td><span class="badge badge-sapphire">${esc(mapping.topic ? r[mapping.topic] || 'General' : 'General')}</span></td>
                  <td>${esc(r[mapping.question] || '')}</td>
                  <td>${esc(r[mapping.answer] || '')}</td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px;">
        <button type="button" class="btn btn-secondary" id="imp-cancel">Cancel</button>
        <button type="button" class="btn btn-coral" id="imp-commit" ${validCount === 0 ? 'disabled' : ''}>
          Import ${validCount} Questions
        </button>
      </div>
    `;

    document.getElementById('upload-choose-another')?.addEventListener('click', () => {
      previewData = null;
      renderStep(root, close);
    });
    document.getElementById('imp-cancel')?.addEventListener('click', close);
    document.getElementById('imp-mode')?.addEventListener('change', (e) => {
      mode = e.target.value;
      renderStep(root, close);
    });
    document.getElementById('imp-bank-id')?.addEventListener('change', (e) => {
      targetBankId = e.target.value;
    });
    document.getElementById('imp-title')?.addEventListener('input', (e) => {
      newTitle = e.target.value;
    });
    document.getElementById('imp-subject')?.addEventListener('input', (e) => {
      newSubject = e.target.value;
    });

    ['topic', 'question', 'answer', 'hint'].forEach((k) => {
      document.getElementById(`map-${k}`)?.addEventListener('change', (e) => {
        mapping[k] = e.target.value;
        renderStep(root, close);
      });
    });

    document.getElementById('imp-commit')?.addEventListener('click', async () => {
      const btn = document.getElementById('imp-commit');
      btn.disabled = true;
      btn.textContent = 'Importing…';
      try {
        const res = await api.post('/api/banks/upload/commit', {
          mode,
          bank_id: mode === 'existing' ? Number(targetBankId) : null,
          title: newTitle,
          subject: newSubject,
          mapping,
          rows: previewData.rows,
        });
        close();
        toast(`Imported ${res.imported} questions into "${res.bank.title}"`, 'success');
        if (typeof onImported === 'function') await onImported(res.bank);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = `Import ${validCount} Questions`;
      }
    });
  };

  openModal({
    title: 'Upload CSV or Excel Question Bank',
    large: true,
    bodyHtml: '',
    onMount({ root, close }) {
      renderStep(root, close);
    },
  });
}
