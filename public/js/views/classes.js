import { api } from '../api.js';
import { esc, toast, openModal, pctColor, icons } from '../utils.js';

export async function renderClasses(container) {
  document.title = 'Classes & Rosters — RecallFlow';
  container.innerHTML = `<div class="card"><p style="color:var(--ink-secondary)">Loading classes…</p></div>`;

  let classes = [];
  let selectedClassId = null;
  let selectedDetail = null;

  const loadClasses = async () => {
    const data = await api.get('/api/classes');
    classes = data.classes || [];
    if (!selectedClassId && classes.length > 0) {
      selectedClassId = classes[0].id;
    }
    if (selectedClassId) {
      await loadClassDetail(selectedClassId);
    } else {
      selectedDetail = null;
      draw();
    }
  };

  const loadClassDetail = async (id) => {
    selectedClassId = id;
    selectedDetail = await api.get(`/api/classes/${id}`);
    draw();
  };

  const openNewClassModal = () => {
    openModal({
      title: 'Create New Class',
      bodyHtml: `
        <form id="new-class-form">
          <div class="form-group">
            <label class="form-label" for="cls-name">Class Name</label>
            <input class="input" id="cls-name" placeholder="e.g. 11B2 — Triple Biology" required>
          </div>
          <div class="grid-2">
            <div class="form-group">
              <label class="form-label" for="cls-subject">Subject</label>
              <input class="input" id="cls-subject" placeholder="e.g. Biology">
            </div>
            <div class="form-group">
              <label class="form-label" for="cls-year">Year Group</label>
              <input class="input" id="cls-year" placeholder="e.g. Year 11">
            </div>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Create Class</button>
        </form>
      `,
      onMount({ close }) {
        document.getElementById('new-class-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api.post('/api/classes', {
              name: document.getElementById('cls-name').value,
              subject: document.getElementById('cls-subject').value,
              year_group: document.getElementById('cls-year').value,
            });
            close();
            toast('Class created', 'success');
            selectedClassId = res.class.id;
            await loadClasses();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      },
    });
  };

  const openBulkAddStudentsModal = (cls) => {
    openModal({
      title: `Add Students to ${cls.name}`,
      bodyHtml: `
        <form id="bulk-students-form">
          <div class="form-group">
            <label class="form-label" for="bulk-names">Paste Student Names (one per line)</label>
            <textarea class="textarea" id="bulk-names" rows="8" placeholder="Amara Okafor&#10;Oliver Bennett&#10;Patel, Priya" required></textarea>
            <span class="form-hint">Accepts either "First Last" or "Last, First" format.</span>
          </div>
          <button type="submit" class="btn btn-coral" style="width:100%;">Add Students to Roster</button>
        </form>
      `,
      onMount({ close }) {
        document.getElementById('bulk-students-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api.post(`/api/classes/${cls.id}/students`, {
              bulk_text: document.getElementById('bulk-names').value,
            });
            close();
            toast(`Added ${res.count} student${res.count === 1 ? '' : 's'}`, 'success');
            await loadClasses();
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
          <h1 class="page-title">Classes & Student Rosters</h1>
          <p class="page-subtitle">Track participation, power Whiteboard cold-calling, and identify missing quiz submissions.</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-primary" id="btn-new-class">${icons.plus} New Class</button>
        </div>
      </header>

      ${
        classes.length === 0
          ? `<div class="card empty-state">
               <h3>No classes yet</h3>
               <p>Create a class and paste your student list to enable participation tracking and Whole Class Feedback RAG matrices.</p>
               <button class="btn btn-primary" id="empty-new-class">${icons.plus} Create First Class</button>
             </div>`
          : `<div class="grid-2" style="grid-template-columns: 310px minmax(0, 1fr); align-items:start;">
              <section style="display:flex; flex-direction:column; gap:10px;">
                ${classes
                  .map(
                    (c) => `
                    <button class="card card-interactive" data-select-class="${c.id}" style="text-align:left; border-color:${c.id === selectedClassId ? 'var(--sapphire-700)' : 'var(--border)'}; background:${c.id === selectedClassId ? 'var(--sapphire-50)' : 'var(--surface)'};">
                      <div style="font-weight:700; font-size:15.5px; color:var(--sapphire-950);">${esc(c.name)}</div>
                      <div style="font-size:13px; color:var(--ink-secondary); margin-top:3px;">${esc(c.year_group || '')}${c.year_group && c.subject ? ' · ' : ''}${esc(c.subject || '')}</div>
                      <div style="margin-top:8px; display:flex; gap:6px;">
                        <span class="badge badge-sapphire">${c.student_count} students</span>
                        <span class="badge badge-muted">${c.quiz_count} quizzes</span>
                      </div>
                    </button>
                  `
                  )
                  .join('')}
              </section>

              <section class="card">
                ${
                  !selectedDetail
                    ? `<p style="color:var(--ink-secondary);">Select a class to view its roster.</p>`
                    : `
                      <div class="card-header" style="flex-wrap:wrap;">
                        <div>
                          <h2 class="card-title" style="font-size:20px;">${esc(selectedDetail.class.name)}</h2>
                          <p style="font-size:13px; color:var(--ink-secondary);">${selectedDetail.students.length} students on roster</p>
                        </div>
                        <div style="display:flex; gap:8px;">
                          <button class="btn btn-coral btn-sm" id="btn-bulk-add">${icons.plus} Bulk Add Students</button>
                          <button class="btn btn-danger btn-sm" id="btn-del-class">Delete Class</button>
                        </div>
                      </div>

                      <form id="quick-add-student" style="display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap;">
                        <input class="input" id="st-first" placeholder="First name" required style="flex:1; min-width:140px;">
                        <input class="input" id="st-last" placeholder="Last name" style="flex:1; min-width:140px;">
                        <button type="submit" class="btn btn-primary btn-sm">Add Student</button>
                      </form>

                      ${
                        selectedDetail.students.length === 0
                          ? `<p style="color:var(--ink-muted); font-size:14px;">No students added yet. Add individually above or use Bulk Add.</p>`
                          : `<div class="table-wrap">
                              <table class="data-table">
                                <thead>
                                  <tr>
                                    <th>Student</th>
                                    <th>Quizzes Completed</th>
                                    <th>Average Recall</th>
                                    <th style="text-align:right;">Remove</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  ${selectedDetail.students
                                    .map(
                                      (st) => `
                                      <tr>
                                        <td style="font-weight:600;">${esc(st.first_name)} ${esc(st.last_name)}</td>
                                        <td>${st.quizzes_taken}</td>
                                        <td>
                                          ${
                                            st.avg_score !== null
                                              ? `<span class="badge badge-${pctColor(st.avg_score)}">${Math.round(st.avg_score)}%</span>`
                                              : `<span class="badge badge-muted">—</span>`
                                          }
                                        </td>
                                        <td style="text-align:right;">
                                          <button class="btn btn-ghost btn-sm" style="color:var(--red-700);" data-remove-st="${st.id}">Remove</button>
                                        </td>
                                      </tr>
                                    `
                                    )
                                    .join('')}
                                </tbody>
                              </table>
                            </div>`
                      }
                    `
                }
              </section>
            </div>`
      }
    `;

    document.getElementById('btn-new-class')?.addEventListener('click', openNewClassModal);
    document.getElementById('empty-new-class')?.addEventListener('click', openNewClassModal);

    container.querySelectorAll('[data-select-class]').forEach((btn) => {
      btn.addEventListener('click', () => loadClassDetail(Number(btn.dataset.selectClass)));
    });

    document.getElementById('btn-bulk-add')?.addEventListener('click', () => {
      if (selectedDetail) openBulkAddStudentsModal(selectedDetail.class);
    });

    document.getElementById('quick-add-student')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api.post(`/api/classes/${selectedClassId}/students`, {
          first_name: document.getElementById('st-first').value,
          last_name: document.getElementById('st-last').value,
        });
        toast('Student added', 'success');
        await loadClasses();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-remove-st]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.delete(`/api/classes/${selectedClassId}/students/${btn.dataset.removeSt}`);
          toast('Student removed', 'info');
          await loadClasses();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    document.getElementById('btn-del-class')?.addEventListener('click', async () => {
      if (!confirm(`Delete class "${selectedDetail.class.name}"?`)) return;
      try {
        await api.delete(`/api/classes/${selectedClassId}`);
        toast('Class deleted', 'info');
        selectedClassId = null;
        await loadClasses();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  };

  try {
    await loadClasses();
  } catch (err) {
    container.innerHTML = `<div class="card"><p style="color:var(--red-700)">${esc(err.message)}</p></div>`;
  }
}
