import { esc, openModal } from '../utils.js';

/**
 * Mounts an interactive 3D Flashcards active-recall deck into any container.
 * Features:
 * - 3D flip card (click or Spacebar)
 * - Leitner-style confidence rating: Still Learning (1), Almost There (2), Got It (3)
 * - Automatic retry queue for "Still Learning" cards until mastery
 * - Shuffle, topic filter, and keyboard shortcuts
 */
export function mountFlashcards(container, { title = 'Flashcards', cards = [], onExit = null }) {
  const originalCards = cards.map((c, idx) => ({
    id: c.id ?? idx + 1,
    topic: c.topic || 'General',
    question: c.question || c.question_text || '',
    answer: c.answer || c.model_answer || '',
    hint: c.hint || '',
  }));

  let queue = [...originalCards];
  let index = 0;
  let flipped = false;
  let showHint = false;
  let masteredIds = new Set();
  let almostIds = new Set();
  let stillLearningIds = new Set();
  let round = 1;
  let completed = false;

  const shuffleDeck = () => {
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    index = 0;
    flipped = false;
    showHint = false;
    draw();
  };

  const restartAll = () => {
    queue = [...originalCards];
    index = 0;
    flipped = false;
    showHint = false;
    masteredIds = new Set();
    almostIds = new Set();
    stillLearningIds = new Set();
    round = 1;
    completed = false;
    draw();
  };

  const retryMissed = () => {
    const retryIds = new Set([...stillLearningIds, ...almostIds]);
    queue = originalCards.filter((c) => retryIds.has(c.id));
    if (!queue.length) return restartAll();
    stillLearningIds.clear();
    almostIds.clear();
    index = 0;
    flipped = false;
    showHint = false;
    round++;
    completed = false;
    draw();
  };

  const rateCard = (rating) => {
    const card = queue[index];
    if (!card) return;
    masteredIds.delete(card.id);
    almostIds.delete(card.id);
    stillLearningIds.delete(card.id);

    if (rating === 'gotit') masteredIds.add(card.id);
    else if (rating === 'almost') almostIds.add(card.id);
    else stillLearningIds.add(card.id);

    flipped = false;
    showHint = false;
    if (index + 1 < queue.length) {
      index++;
    } else {
      completed = true;
    }
    draw();
  };

  const onKeyDown = (e) => {
    if (!document.body.contains(container)) {
      document.removeEventListener('keydown', onKeyDown);
      return;
    }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (completed) return;

    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      flipped = !flipped;
      draw();
    } else if (flipped && e.key === '1') {
      rateCard('again');
    } else if (flipped && e.key === '2') {
      rateCard('almost');
    } else if (flipped && e.key === '3') {
      rateCard('gotit');
    }
  };
  document.addEventListener('keydown', onKeyDown);

  const draw = () => {
    const masteryPct = originalCards.length
      ? Math.round((masteredIds.size / originalCards.length) * 100)
      : 0;

    if (completed) {
      const needsRetry = stillLearningIds.size + almostIds.size;
      container.innerHTML = `
        <div class="fc-shell">
          <div class="card" style="text-align:center; padding:34px 28px;">
            <span class="badge badge-sapphire" style="margin-bottom:10px;">Round ${round} Complete</span>
            <h2 class="serif" style="font-size:28px; color:var(--sapphire-950); margin-bottom:8px;">
              ${needsRetry === 0 ? 'Full Mastery Achieved!' : 'Great Retrieval Session'}
            </h2>
            <p style="color:var(--ink-secondary); margin-bottom:22px;">
              You mastered <strong>${masteredIds.size} of ${originalCards.length}</strong> cards (${masteryPct}%).
            </p>

            <div class="grid-3" style="margin-bottom:24px;">
              <div class="stat-card" style="text-align:center;">
                <span class="stat-label">Got It</span>
                <span class="stat-value green">${masteredIds.size}</span>
              </div>
              <div class="stat-card" style="text-align:center;">
                <span class="stat-label">Almost There</span>
                <span class="stat-value" style="color:var(--amber-600);">${almostIds.size}</span>
              </div>
              <div class="stat-card" style="text-align:center;">
                <span class="stat-label">Still Learning</span>
                <span class="stat-value coral">${stillLearningIds.size}</span>
              </div>
            </div>

            <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
              ${needsRetry > 0 ? `<button class="btn btn-coral btn-lg" id="fc-retry-missed">Retry ${needsRetry} Missed Card${needsRetry === 1 ? '' : 's'}</button>` : ''}
              <button class="btn btn-primary btn-lg" id="fc-restart">Practice Full Deck Again</button>
              ${onExit ? `<button class="btn btn-secondary btn-lg" id="fc-exit">Back</button>` : ''}
            </div>
          </div>
        </div>
      `;

      document.getElementById('fc-retry-missed')?.addEventListener('click', retryMissed);
      document.getElementById('fc-restart')?.addEventListener('click', restartAll);
      document.getElementById('fc-exit')?.addEventListener('click', () => {
        document.removeEventListener('keydown', onKeyDown);
        onExit();
      });
      return;
    }

    const card = queue[index];
    const progressPct = queue.length ? Math.round(((index + 1) / queue.length) * 100) : 0;

    container.innerHTML = `
      <div class="fc-shell">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
          <div>
            <div style="font-weight:700; color:var(--sapphire-950);">${esc(title)}</div>
            <div style="font-size:13px; color:var(--ink-secondary);">
              Round ${round} · Card ${index + 1} of ${queue.length} · <strong style="color:var(--green-600);">${masteryPct}% mastered</strong>
            </div>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-secondary btn-sm" id="fc-shuffle">Shuffle</button>
            ${onExit ? `<button class="btn btn-ghost btn-sm" id="fc-exit">Exit Flashcards</button>` : ''}
          </div>
        </div>

        <div class="progress-track">
          <div class="progress-fill coral" style="width:${progressPct}%;"></div>
        </div>

        <div class="fc-scene">
          <div class="fc-card ${flipped ? 'flipped' : ''}" id="fc-flip-target" role="button" tabindex="0" aria-label="Flip flashcard">
            <div class="fc-face fc-front">
              <div class="fc-face-top">
                <span class="badge badge-sapphire">${esc(card.topic)}</span>
                <span class="badge badge-muted">Question</span>
              </div>

              <div>
                <div class="fc-prompt">${esc(card.question)}</div>
                ${
                  card.hint
                    ? showHint
                      ? `<p style="text-align:center; font-size:14px; color:var(--coral-700); background:var(--coral-50); padding:8px 14px; border-radius:10px;">Hint: ${esc(card.hint)}</p>`
                      : `<div style="text-align:center;"><button type="button" class="btn btn-ghost btn-sm" id="fc-hint-btn">Show Hint</button></div>`
                    : ''
                }
              </div>

              <div class="fc-face-foot">
                <span>Recall the answer in your head first</span>
                <span>Click card or press Space to flip ↻</span>
              </div>
            </div>

            <div class="fc-face fc-back">
              <div class="fc-face-top">
                <span class="badge" style="background:rgba(255,255,255,0.16); color:#fff;">${esc(card.topic)}</span>
                <span class="badge" style="background:var(--coral-600); color:#fff;">Model Answer</span>
              </div>

              <div class="fc-prompt">${esc(card.answer)}</div>

              <div class="fc-face-foot">
                <span>How well did you recall this?</span>
                <span>Rate below (keys 1 / 2 / 3)</span>
              </div>
            </div>
          </div>
        </div>

        ${
          flipped
            ? `
              <div class="fc-rate-bar">
                <button type="button" class="fc-rate-btn again" data-rate="again">
                  <span>1 · Still Learning</span>
                  <small>Retry in next round</small>
                </button>
                <button type="button" class="fc-rate-btn almost" data-rate="almost">
                  <span>2 · Almost There</span>
                  <small>Needs another look</small>
                </button>
                <button type="button" class="fc-rate-btn gotit" data-rate="gotit">
                  <span>3 · Got It!</span>
                  <small>Mark as mastered</small>
                </button>
              </div>
            `
            : `
              <div style="text-align:center; margin-top:14px;">
                <button type="button" class="btn btn-primary btn-lg" id="fc-reveal-btn">Flip to Check Answer</button>
              </div>
            `
        }
      </div>
    `;

    document.getElementById('fc-shuffle')?.addEventListener('click', shuffleDeck);
    document.getElementById('fc-exit')?.addEventListener('click', () => {
      document.removeEventListener('keydown', onKeyDown);
      onExit();
    });
    document.getElementById('fc-hint-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      showHint = true;
      draw();
    });
    document.getElementById('fc-flip-target')?.addEventListener('click', () => {
      flipped = !flipped;
      draw();
    });
    document.getElementById('fc-reveal-btn')?.addEventListener('click', () => {
      flipped = true;
      draw();
    });
    container.querySelectorAll('[data-rate]').forEach((btn) => {
      btn.addEventListener('click', () => rateCard(btn.dataset.rate));
    });
  };

  draw();
  return () => document.removeEventListener('keydown', onKeyDown);
}

export function renderFlashcardsModal({ title, cards }) {
  openModal({
    title: `Flashcards — ${title}`,
    large: true,
    bodyHtml: `<div id="fc-modal-mount"></div>`,
    onMount({ close }) {
      const mount = document.getElementById('fc-modal-mount');
      if (mount) {
        mountFlashcards(mount, { title, cards, onExit: close });
      }
    },
  });
}
