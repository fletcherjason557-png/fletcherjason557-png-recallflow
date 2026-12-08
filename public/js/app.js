import { api } from './api.js';
import { navigate, onRouteChange, matchRoute } from './router.js';
import { esc, toast, initials, icons } from './utils.js';

import { renderLanding } from './views/landing.js';
import { renderDashboard } from './views/dashboard.js';
import { renderBanksList, renderBankDetail } from './views/banks.js';
import { renderClasses } from './views/classes.js';
import { renderWhiteboard } from './views/whiteboard.js';
import { renderStudyPacksManager, renderPublicStudyPack } from './views/studyPacks.js';
import { renderQuizzes } from './views/quizzes.js';
import { renderStudentQuiz } from './views/studentQuiz.js';
import { renderModeration } from './views/moderation.js';
import { renderWholeClassFeedback } from './views/feedback.js';

const state = {
  teacher: null,
};

function setTeacher(t) {
  state.teacher = t;
}

const ROUTES = [
  { path: '/', auth: false, handler: renderLanding },
  { path: '/quiz/:code', auth: false, handler: renderStudentQuiz },
  { path: '/study/:code', auth: false, handler: renderPublicStudyPack },
  { path: '/dashboard', auth: true, nav: 'dashboard', handler: renderDashboard },
  { path: '/banks', auth: true, nav: 'banks', handler: renderBanksList },
  { path: '/banks/:id', auth: true, nav: 'banks', handler: renderBankDetail },
  { path: '/whiteboard', auth: true, nav: 'whiteboard', handler: renderWhiteboard },
  { path: '/quizzes', auth: true, nav: 'quizzes', handler: renderQuizzes },
  { path: '/quizzes/:id/moderate', auth: true, nav: 'quizzes', handler: renderModeration },
  { path: '/quizzes/:id/feedback', auth: true, nav: 'quizzes', handler: renderWholeClassFeedback },
  { path: '/study-packs', auth: true, nav: 'study-packs', handler: renderStudyPacksManager },
  { path: '/classes', auth: true, nav: 'classes', handler: renderClasses },
];

function renderTeacherShell(activeNav) {
  const app = document.getElementById('app');
  const t = state.teacher;

  const navItems = [
    { id: 'dashboard', path: '/dashboard', label: 'Teacher Dashboard', icon: icons.dashboard },
    { id: 'whiteboard', path: '/whiteboard', label: 'Whiteboard Mode', icon: icons.whiteboard },
    { id: 'banks', path: '/banks', label: 'Question Banks', icon: icons.banks },
    { id: 'quizzes', path: '/quizzes', label: 'Quizzes & WCF', icon: icons.quizzes },
    { id: 'study-packs', path: '/study-packs', label: 'Study Packs', icon: icons.studyPacks },
    { id: 'classes', path: '/classes', label: 'Classes & Rosters', icon: icons.classes },
  ];

  app.innerHTML = `
    <div class="mobile-topbar">
      <div class="brand-logo" id="mob-brand">
        <span class="brand-icon on-dark">R</span>
        <span class="brand-word" style="color:#fff;">Recall<span>Flow</span></span>
      </div>
      <button class="btn btn-sm" style="background:rgba(255,255,255,0.14); color:#fff;" id="mob-menu-btn">Menu</button>
    </div>

    <div class="shell">
      <aside class="sidebar" id="app-sidebar">
        <div class="sidebar-head">
          <div class="brand-logo" id="side-brand">
            <span class="brand-icon on-dark">R</span>
            <span class="brand-word">Recall<span>Flow</span></span>
          </div>
        </div>

        <div class="nav-section-label">Teaching Suite</div>
        <nav class="nav-list" aria-label="Primary navigation">
          ${navItems
            .map(
              (item) => `
              <button class="nav-item ${activeNav === item.id ? 'active' : ''}" data-nav-path="${item.path}">
                ${item.icon}
                <span>${esc(item.label)}</span>
              </button>
            `
            )
            .join('')}
        </nav>

        <div class="nav-section-label" style="margin-top:12px;">Student Portal</div>
        <div class="nav-list">
          <button class="nav-item" data-nav-path="/">
            ${icons.cards}
            <span>Student Join Page ↗</span>
          </button>
        </div>

        <div class="sidebar-footer">
          <div class="teacher-chip">
            <div class="teacher-avatar">${esc(initials(t.name))}</div>
            <div class="teacher-meta">
              <div class="teacher-name">${esc(t.name)}</div>
              <div class="teacher-school">${esc(t.school || t.email)}</div>
            </div>
          </div>
          <button class="nav-item" id="btn-logout" style="color:rgba(255,200,188,0.9);">
            ${icons.logout}
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <main class="main-area" id="view-outlet"></main>
    </div>
  `;

  const sidebar = document.getElementById('app-sidebar');
  document.getElementById('mob-menu-btn')?.addEventListener('click', () => {
    sidebar?.classList.toggle('open');
  });
  document.getElementById('side-brand')?.addEventListener('click', () => navigate('/dashboard'));
  document.getElementById('mob-brand')?.addEventListener('click', () => navigate('/dashboard'));

  app.querySelectorAll('[data-nav-path]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sidebar?.classList.remove('open');
      navigate(btn.dataset.navPath);
    });
  });

  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    try {
      await api.post('/api/auth/logout');
    } catch (_) {}
    setTeacher(null);
    toast('Signed out', 'info');
    navigate('/');
  });

  return document.getElementById('view-outlet');
}

function dispatch(pathname) {
  // Remove any lingering fullscreen projection overlays on route change
  document.getElementById('wb-fullscreen-portal')?.remove();
  document.getElementById('wcf-slide-portal')?.remove();

  const matched = matchRoute(pathname, ROUTES);
  if (!matched) {
    navigate(state.teacher ? '/dashboard' : '/', { replace: true });
    return;
  }

  const { route, params } = matched;

  if (route.auth && !state.teacher) {
    toast('Please sign in as a teacher to view that page.', 'info');
    navigate('/', { replace: true });
    return;
  }

  const ctx = {
    teacher: state.teacher,
    setTeacher,
    params,
  };

  if (route.auth) {
    const outlet = renderTeacherShell(route.nav);
    route.handler(outlet, ctx);
  } else {
    const app = document.getElementById('app');
    route.handler(app, ctx);
  }
}

async function boot() {
  try {
    const res = await api.get('/api/auth/me');
    state.teacher = res.teacher || null;
  } catch (_) {
    state.teacher = null;
  }

  onRouteChange(dispatch);
  dispatch(window.location.pathname || '/');
}

boot();
