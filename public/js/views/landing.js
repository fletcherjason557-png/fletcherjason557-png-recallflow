import { api } from '../api.js';
import { navigate } from '../router.js';
import { esc, toast, openModal } from '../utils.js';

export function renderLanding(container, { teacher, setTeacher }) {
  document.title = 'RecallFlow — Classroom Retrieval Practice';
  let activeTab = 'student';

  const draw = () => {
    container.innerHTML = `
      <div class="landing-page">
        <header class="landing-nav">
          <div class="brand-logo" id="landing-brand">
            <span class="brand-icon">R</span>
            <span class="brand-word">Recall<span>Flow</span></span>
          </div>
          <div class="header-actions">
            ${
              teacher
                ? `<button class="btn btn-primary" id="btn-go-dashboard">Open Teacher Dashboard →</button>`
                : `<button class="btn btn-secondary" id="btn-open-login">Teacher Sign In</button>
                   <button class="btn btn-coral" id="btn-try-demo">Launch Demo Classroom</button>`
            }
          </div>
        </header>

        <main class="landing-hero">
          <div>
            <p class="hero-eyebrow">Retrieval Practice · Built for Classrooms</p>
            <h1 class="hero-title">Turn knowledge banks into lasting memory.</h1>
            <p class="hero-lead">
              Project instant Do-Now starters in Whiteboard Mode, assign self-marking quizzes and flashcard study packs,
              moderate answers in minutes, and project Whole Class Feedback that pinpoints every misconception.
            </p>
            <div class="hero-actions">
              ${
                teacher
                  ? `<button class="btn btn-primary btn-lg" id="hero-dashboard-btn">Go to Dashboard</button>
                     <button class="btn btn-coral btn-lg" id="hero-wb-btn">Open Whiteboard Mode</button>`
                  : `<button class="btn btn-coral btn-lg" id="hero-demo-btn">Explore Demo Teacher Workspace</button>
                     <button class="btn btn-secondary btn-lg" id="hero-register-btn">Create Free Teacher Account</button>`
              }
            </div>

            <div class="feature-strip">
              <div class="feature-item">
                <strong>Whiteboard Mode</strong>
                Full-screen Do-Now projector with timer, reveal answers & cold-call picker.
              </div>
              <div class="feature-item">
                <strong>Quiz + Self-Marking</strong>
                Zero-login student links with side-by-side mark scheme comparison.
              </div>
              <div class="feature-item">
                <strong>Marking Moderation</strong>
                Auto-flagged discrepancies & one-click overrides across the whole class.
              </div>
              <div class="feature-item">
                <strong>Whole Class Feedback</strong>
                RAG mastery matrix, common errors, reteach slides & CSV/Excel import.
              </div>
            </div>
          </div>

          <section class="portal-card" aria-label="Student Join and Teacher Access">
            <div class="portal-tabs" role="tablist">
              <button class="portal-tab ${activeTab === 'student' ? 'active' : ''}" data-tab="student" role="tab">
                Student Join
              </button>
              <button class="portal-tab ${activeTab === 'teacher' ? 'active' : ''}" data-tab="teacher" role="tab">
                Teacher Login
              </button>
            </div>

            ${
              activeTab === 'student'
                ? `
                  <form id="student-join-form">
                    <div class="form-group">
                      <label class="form-label" for="join-kind">What are you opening?</label>
                      <select class="select" id="join-kind">
                        <option value="quiz">Retrieval Quiz (Answer & Self-Mark)</option>
                        <option value="study">Study Pack (Revision Sheet & Flashcards)</option>
                      </select>
                    </div>
                    <div class="form-group">
                      <label class="form-label" for="join-code">Enter Share Code</label>
                      <input class="input mono" id="join-code" placeholder="e.g. RF-1042 or BIO-101" autocomplete="off" required style="text-transform:uppercase; font-size:16px; letter-spacing:0.06em;">
                      <span class="form-hint">Ask your teacher for your Quiz or Study Pack code — no student password needed.</span>
                    </div>
                    <button type="submit" class="btn btn-primary btn-lg" style="width:100%">Continue →</button>
                  </form>

                  <div class="quick-codes">
                    <div>Try a live sample code right now:</div>
                    <button type="button" class="quick-code-btn" data-quick-kind="quiz" data-quick-code="RF-1042">Quiz: RF-1042</button>
                    <button type="button" class="quick-code-btn" data-quick-kind="quiz" data-quick-code="RF-2088">Quiz: RF-2088</button>
                    <button type="button" class="quick-code-btn" data-quick-kind="study" data-quick-code="BIO-101">Study Pack: BIO-101</button>
                    <button type="button" class="quick-code-btn" data-quick-kind="study" data-quick-code="HIS-204">Study Pack: HIS-204</button>
                  </div>
                `
                : `
                  <form id="teacher-login-form">
                    <div class="form-group">
                      <label class="form-label" for="login-email">Teacher Email</label>
                      <input class="input" id="login-email" type="email" value="ms.clarke@recallflow.edu" required>
                    </div>
                    <div class="form-group">
                      <label class="form-label" for="login-password">Password</label>
                      <input class="input" id="login-password" type="password" value="recallflow123" required>
                    </div>
                    <button type="submit" class="btn btn-primary btn-lg" style="width:100%; margin-bottom:10px;">Sign In to Dashboard</button>
                    <button type="button" class="btn btn-coral-soft" id="portal-demo-btn" style="width:100%;">One-Click Demo Login (Ms. Clarke)</button>
                  </form>
                  <div class="quick-codes" style="display:flex; justify-content:space-between; align-items:center;">
                    <span>New teacher?</span>
                    <button type="button" class="btn btn-ghost btn-sm" id="portal-register-link">Create an account →</button>
                  </div>
                `
            }
          </section>
        </main>
      </div>
    `;

    container.querySelectorAll('.portal-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        draw();
      });
    });

    const launchDemo = async () => {
      try {
        const res = await api.post('/api/auth/demo');
        setTeacher(res.teacher);
        toast(`Signed in as ${res.teacher.name}`, 'success');
        navigate('/dashboard');
      } catch (err) {
        toast(err.message, 'error');
      }
    };

    document.getElementById('btn-go-dashboard')?.addEventListener('click', () => navigate('/dashboard'));
    document.getElementById('hero-dashboard-btn')?.addEventListener('click', () => navigate('/dashboard'));
    document.getElementById('hero-wb-btn')?.addEventListener('click', () => navigate('/whiteboard'));
    document.getElementById('btn-try-demo')?.addEventListener('click', launchDemo);
    document.getElementById('hero-demo-btn')?.addEventListener('click', launchDemo);
    document.getElementById('portal-demo-btn')?.addEventListener('click', launchDemo);

    document.getElementById('btn-open-login')?.addEventListener('click', () => {
      activeTab = 'teacher';
      draw();
      document.getElementById('login-email')?.focus();
    });

    const openRegisterModal = () => {
      openModal({
        title: 'Create Teacher Account',
        bodyHtml: `
          <form id="register-form">
            <div class="form-group">
              <label class="form-label" for="reg-name">Full Name</label>
              <input class="input" id="reg-name" placeholder="e.g. Mr. Jordan Patel" required>
            </div>
            <div class="form-group">
              <label class="form-label" for="reg-school">School / Department</label>
              <input class="input" id="reg-school" placeholder="e.g. Oakridge High School">
            </div>
            <div class="form-group">
              <label class="form-label" for="reg-email">Email Address</label>
              <input class="input" id="reg-email" type="email" placeholder="name@school.edu" required>
            </div>
            <div class="form-group">
              <label class="form-label" for="reg-password">Password (min 6 characters)</label>
              <input class="input" id="reg-password" type="password" minlength="6" required>
            </div>
            <button type="submit" class="btn btn-coral btn-lg" style="width:100%;">Create Account & Start</button>
          </form>
        `,
        onMount({ close }) {
          document.getElementById('register-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
              const res = await api.post('/api/auth/register', {
                name: document.getElementById('reg-name').value,
                school: document.getElementById('reg-school').value,
                email: document.getElementById('reg-email').value,
                password: document.getElementById('reg-password').value,
              });
              close();
              setTeacher(res.teacher);
              toast('Welcome to RecallFlow!', 'success');
              navigate('/dashboard');
            } catch (err) {
              toast(err.message, 'error');
            }
          });
        },
      });
    };

    document.getElementById('hero-register-btn')?.addEventListener('click', openRegisterModal);
    document.getElementById('portal-register-link')?.addEventListener('click', openRegisterModal);

    document.getElementById('student-join-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const kind = document.getElementById('join-kind').value;
      const code = document.getElementById('join-code').value.trim().toUpperCase();
      if (!code) return;
      navigate(kind === 'study' ? `/study/${encodeURIComponent(code)}` : `/quiz/${encodeURIComponent(code)}`);
    });

    container.querySelectorAll('.quick-code-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.quickKind;
        const code = btn.dataset.quickCode;
        navigate(kind === 'study' ? `/study/${code}` : `/quiz/${code}`);
      });
    });

    document.getElementById('teacher-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api.post('/api/auth/login', {
          email: document.getElementById('login-email').value,
          password: document.getElementById('login-password').value,
        });
        setTeacher(res.teacher);
        toast(`Welcome back, ${res.teacher.name}`, 'success');
        navigate('/dashboard');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  };

  draw();
}
