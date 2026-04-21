/**
 * tutorial.js — Tutorial interactiu
 * Slide 2: demo animada + mini-joc real → avança automàticament
 */

// ─────────────────────────────────────────────
//  NAVEGACIÓ DE DIAPOSITIVES
// ─────────────────────────────────────────────
export function initTutorial() {
  const slides  = document.querySelectorAll('.slide');
  const dots    = document.querySelectorAll('.slide-dot');
  const prevBtn = document.getElementById('slidePrev');
  const nextBtn = document.getElementById('slideNext');
  let current   = 0;

  function goTo(index) {
    slides[current].classList.remove('active');
    dots[current].classList.remove('active');
    current = Math.max(0, Math.min(slides.length - 1, index));
    slides[current].classList.add('active');
    dots[current].classList.add('active');
    prevBtn.style.opacity = current === 0 ? '0.3' : '1';
    nextBtn.textContent   = current === slides.length - 1 ? '¡Som-hi! →' : 'Següent →';

    if (current === 1) initMiniGame(() => goTo(2));
  }

  dots.forEach(dot => dot.addEventListener('click', () => goTo(Number(dot.dataset.target))));
  prevBtn.addEventListener('click', () => goTo(current - 1));
  nextBtn.addEventListener('click', () => {
    if (current < slides.length - 1) goTo(current + 1);
    else document.getElementById('btn-tutorial-back')?.click();
  });

  goTo(0);
}

// ─────────────────────────────────────────────
//  CONFIGURACIÓ DEL MINI-JOC
// ─────────────────────────────────────────────
const MG_COLS   = 4;
const MG_TARGET = 2.0;

// Grid 4×3. Índexs de demo: 2 (negra) i 7 (negra) → suma = 2.0
// Adjacència [0][2] ↔ [1][3]: |dc|=1, |dr|=1 → diagonal ✓
const MG_LAYOUT = [
  { key: 'corchea',         v: 0.5 },  // 0
  { key: 'negra',           v: 1.0 },  // 1
  { key: 'negra',           v: 1.0 },  // 2  ← demo A
  { key: 'corchea',         v: 0.5 },  // 3

  { key: 'negra',           v: 1.0 },  // 4
  { silence: true           },          // 5
  { key: 'blanca',          v: 2.0 },  // 6  (solució alternativa sola)
  { key: 'negra',           v: 1.0 },  // 7  ← demo B

  { key: 'corchea',         v: 0.5 },  // 8
  { key: 'negra',           v: 1.0 },  // 9
  { key: 'corchea',         v: 0.5 },  // 10
  { key: 'negra',           v: 1.0 },  // 11
];

// Parelles demo: idx 2 i 7 (negra+negra adjacents en diagonal)
const DEMO_PAIR = [2, 7];

let mgState = { tracing: false, cells: [], currentSum: 0, solved: false };
let mgReady = false;

// ─────────────────────────────────────────────
//  INICIALITZACIÓ
// ─────────────────────────────────────────────
export function initMiniGame(onSuccess) {
  const gridEl     = document.getElementById('mgGrid');
  const fillEl     = document.getElementById('mgFill');
  const sumEl      = document.getElementById('mgSum');
  const feedbackEl = document.getElementById('mgFeedback');
  if (!gridEl) return;

  // Construeix el grid si és la primera vegada
  if (!mgReady) {
    mgReady = true;
    gridEl.innerHTML = '';

    MG_LAYOUT.forEach((cell, idx) => {
      const div = document.createElement('div');

      if (cell.silence) {
        div.className = 'mg-brick mg-silence';
        const img = document.createElement('img');
        img.src = './assets/figures/silencio_negra.svg';
        img.className = 'mg-icon';
        img.style.opacity = '0.45';
        div.appendChild(img);
      } else {
        div.className = 'mg-brick';
        div.dataset.idx = idx;
        div.dataset.val = cell.v;
        const img = document.createElement('img');
        img.src = `./assets/figures/${cell.key}.svg`;
        img.className = 'mg-icon';
        div.appendChild(img);
      }

      gridEl.appendChild(div);
    });

    _bindMgEvents(gridEl, fillEl, sumEl, feedbackEl, onSuccess);
  }

  // Sempre reseteja i llança demo quan s'obre el slide
  _mgReset(gridEl, fillEl, sumEl, feedbackEl);
  _runDemo(gridEl, fillEl, sumEl, feedbackEl);
}

// ─────────────────────────────────────────────
//  DEMO ANIMADA
// ─────────────────────────────────────────────
function _runDemo(gridEl, fillEl, sumEl, feedbackEl) {
  // Etiqueta "Observa"
  let label = gridEl.parentElement.querySelector('.mg-demo-label');
  if (!label) {
    label = document.createElement('div');
    label.className = 'mg-demo-label';
    gridEl.parentElement.insertBefore(label, gridEl);
  }
  label.textContent = '👀 Observa com es juga…';
  label.style.opacity = '1';
  gridEl.style.pointerEvents = 'none'; // bloqueja interacció durant demo

  const bA = gridEl.children[DEMO_PAIR[0]];
  const bB = gridEl.children[DEMO_PAIR[1]];

  const t = (fn, ms) => setTimeout(fn, ms);

  // Pas 1: il·lumina brick A
  t(() => {
    bA?.classList.add('mg-demo');
    fillEl.style.transition = 'width .55s ease';
    fillEl.style.width = '50%';
    sumEl.textContent = '1 / 2';
  }, 700);

  // Pas 2: il·lumina brick B + barra plena
  t(() => {
    bB?.classList.add('mg-demo');
    fillEl.style.transition = 'width .55s ease, background .4s ease';
    fillEl.style.width = '100%';
    fillEl.style.background = '#39ff14';
    sumEl.style.color = '#39ff14';
    sumEl.textContent = '2 / 2';
  }, 1550);

  // Pas 3: feedback
  t(() => {
    feedbackEl.textContent = '🎵 Compàs Perfecte!';
    feedbackEl.className = 'mg-feedback mg-feedback-success';
  }, 2300);

  // Pas 4: neteja i activa torn del jugador
  t(() => {
    bA?.classList.remove('mg-demo');
    bB?.classList.remove('mg-demo');
    _mgReset(gridEl, fillEl, sumEl, feedbackEl);

    label.textContent = '🎮 Ara el teu torn!';
    t(() => {
      label.style.transition = 'opacity .6s ease';
      label.style.opacity = '0';
      t(() => label.remove(), 650);
      gridEl.style.pointerEvents = '';   // desbloqueja interacció
    }, 1200);
  }, 3400);
}

// ─────────────────────────────────────────────
//  EVENTS DE RATOLÍ / TÀCTIL
// ─────────────────────────────────────────────
function _bindMgEvents(gridEl, fillEl, sumEl, feedbackEl, onSuccess) {
  const getIdx = (el) => {
    const b = el.closest('.mg-brick:not(.mg-silence)');
    return b ? Number(b.dataset.idx) : -1;
  };

  const isAdjacent = (a, b) => {
    const ac = a % MG_COLS, ar = Math.floor(a / MG_COLS);
    const bc = b % MG_COLS, br = Math.floor(b / MG_COLS);
    return Math.abs(ac - bc) <= 1 && Math.abs(ar - br) <= 1;
  };

  const updateUI = () => {
    const ratio = Math.min(1, mgState.currentSum / MG_TARGET);
    const over  = mgState.currentSum > MG_TARGET + 0.001;
    fillEl.style.width      = `${ratio * 100}%`;
    fillEl.style.background = over ? '#ff3b5c' : ratio >= 0.99 ? '#39ff14' : '#00f5ff';
    sumEl.style.color       = over ? '#ff3b5c' : ratio >= 0.99 ? '#39ff14' : '#00f5ff';
    const label = mgState.currentSum % 1 === 0
      ? mgState.currentSum.toFixed(0) : mgState.currentSum.toFixed(2);
    sumEl.textContent = `${label} / ${MG_TARGET}`;
  };

  const selectCell = (idx) => {
    if (mgState.solved) return;
    const cell = MG_LAYOUT[idx];
    if (!cell || cell.silence) return;
    if (mgState.cells.includes(idx)) return;
    if (mgState.cells.length > 0 && !isAdjacent(mgState.cells[mgState.cells.length - 1], idx)) return;

    const newSum = +(mgState.currentSum + cell.v).toFixed(4);
    if (newSum > MG_TARGET + 0.001) {
      const el = gridEl.children[idx];
      el.classList.add('mg-blocked');
      setTimeout(() => el.classList.remove('mg-blocked'), 300);
      return;
    }

    mgState.cells.push(idx);
    mgState.currentSum = newSum;
    gridEl.children[idx].classList.add('mg-selected');
    updateUI();

    if (Math.abs(newSum - MG_TARGET) < 0.001) {
      _mgSuccess(gridEl, feedbackEl, fillEl, sumEl, onSuccess);
    }
  };

  const startTrace = (e) => {
    if (mgState.solved) return;
    e.preventDefault();
    _mgReset(gridEl, fillEl, sumEl, feedbackEl);
    mgState.tracing = true;
    const idx = getIdx(e.target);
    if (idx >= 0) selectCell(idx);
  };

  const extendTrace = (e) => {
    if (!mgState.tracing || mgState.solved) return;
    e.preventDefault();
    let target = e.target;
    if (e.touches) {
      const t = e.touches[0];
      target = document.elementFromPoint(t.clientX, t.clientY);
    }
    const idx = getIdx(target);
    if (idx >= 0) selectCell(idx);
  };

  const endTrace = (e) => {
    e?.preventDefault();
    if (!mgState.tracing) return;
    mgState.tracing = false;
    if (Math.abs(mgState.currentSum - MG_TARGET) >= 0.001 && !mgState.solved) {
      setTimeout(() => _mgReset(gridEl, fillEl, sumEl, feedbackEl), 500);
    }
  };

  gridEl.addEventListener('mousedown',  startTrace);
  gridEl.addEventListener('mousemove',  extendTrace);
  gridEl.addEventListener('mouseup',    endTrace);
  gridEl.addEventListener('mouseleave', endTrace);
  gridEl.addEventListener('touchstart', startTrace, { passive: false });
  gridEl.addEventListener('touchmove',  extendTrace, { passive: false });
  gridEl.addEventListener('touchend',   endTrace,    { passive: false });
}

// ─────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────
function _mgReset(gridEl, fillEl, sumEl, feedbackEl) {
  mgState = { tracing: false, cells: [], currentSum: 0, solved: false };
  fillEl.style.transition = 'width .25s ease, background .25s ease';
  fillEl.style.width      = '0%';
  fillEl.style.background = '#00f5ff';
  sumEl.style.color       = '#00f5ff';
  sumEl.textContent       = `0 / ${MG_TARGET}`;
  feedbackEl.textContent  = '';
  feedbackEl.className    = 'mg-feedback';
  gridEl?.querySelectorAll('.mg-brick').forEach(b => {
    b.classList.remove('mg-selected', 'mg-blocked', 'mg-explode', 'mg-demo');
  });
}

function _mgSuccess(gridEl, feedbackEl, fillEl, sumEl, onSuccess) {
  mgState.solved = true;
  mgState.cells.forEach(idx => gridEl.children[idx]?.classList.add('mg-explode'));
  feedbackEl.textContent = '🎵 Perfecte! Avançant…';
  feedbackEl.className   = 'mg-feedback mg-feedback-success';

  setTimeout(() => {
    _mgReset(gridEl, fillEl, sumEl, feedbackEl);
    mgReady = false; // permet re-inicialitzar si es torna al slide
    onSuccess?.();
  }, 1400);
}
