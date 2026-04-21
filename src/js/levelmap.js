/**
 * levelmap.js — Mapa de nivells interactiu
 * 18 nivells agrupats per mons.
 * Persistència: localStorage.
 */

import { LEVELS_CONFIG, calcStars } from './levels-config.js';

const SAVE_KEY = 'rhythm_crush_save';

// ─────────────────────────────────────────────
//  PERSISTÈNCIA
// ─────────────────────────────────────────────
export function loadSaveData() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) { /* ignore */ }

  return {
    levels: Object.fromEntries(
      Object.keys(LEVELS_CONFIG).map(id => [id, {
        unlocked:  Number(id) === 1,
        completed: false,
        stars:     0,
        bestScore: 0,
      }])
    ),
    totalScore: 0,
  };
}

export function saveSaveData(data) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(data));
}

export function registerLevelComplete(levelId, score, pointsTarget) {
  const data  = loadSaveData();
  const entry = data.levels[levelId];
  const stars = calcStars(score, pointsTarget);

  if (score > (entry.bestScore ?? 0)) {
    data.totalScore  += score - (entry.bestScore ?? 0);
    entry.bestScore   = score;
  }

  entry.completed = true;
  entry.stars     = Math.max(entry.stars ?? 0, stars);

  // Desbloqueja el nivell següent
  const nextId = String(Number(levelId) + 1);
  if (data.levels[nextId]) data.levels[nextId].unlocked = true;

  saveSaveData(data);
  return stars;
}

// ─────────────────────────────────────────────
//  CONSTRUCCIÓ DEL MAPA
// ─────────────────────────────────────────────

/** Agrupa els nivells per mon */
function groupByWorld(levels) {
  const worlds = new Map();
  for (const cfg of Object.values(levels)) {
    if (!worlds.has(cfg.world)) worlds.set(cfg.world, []);
    worlds.get(cfg.world).push(cfg);
  }
  return worlds;
}

/**
 * Construeix tots els nodes del mapa en el contenidor DOM.
 * @param {HTMLElement} container
 * @param {Function}    onSelectLevel  callback(levelId)
 */
export function buildLevelMap(container, onSelectLevel) {
  const data   = loadSaveData();
  container.innerHTML = '';

  // Actualitza puntuació total
  const totalEl = document.getElementById('totalScoreDisplay');
  if (totalEl) totalEl.textContent = data.totalScore.toLocaleString();

  const worlds = groupByWorld(LEVELS_CONFIG);
  let   nodeIndex = 0;

  worlds.forEach((levels, worldName) => {
    // ── Capçalera de món ──────────────────────────────────────
    const worldHeader = document.createElement('div');
    worldHeader.className = 'world-header';
    worldHeader.style.animationDelay = `${nodeIndex * 40}ms`;

    // Comprova si algun nivell d'aquest món és accessible
    const worldUnlocked = levels.some(cfg => data.levels[cfg.id]?.unlocked);
    const worldCompleted = levels.every(cfg => data.levels[cfg.id]?.completed);

    worldHeader.innerHTML = `
      <div class="world-header-line"></div>
      <span class="world-header-name ${!worldUnlocked ? 'world-locked' : ''} ${worldCompleted ? 'world-done' : ''}">
        ${worldCompleted ? '✓ ' : ''}${worldName}
      </span>
      <div class="world-header-line"></div>
    `;
    container.appendChild(worldHeader);

    // ── Nodes de nivell ───────────────────────────────────────
    const rowsWrapper = document.createElement('div');
    rowsWrapper.className = 'world-levels-row';
    container.appendChild(rowsWrapper);

    levels.forEach((cfg, i) => {
      const entry = data.levels[cfg.id] ?? { unlocked: false, completed: false, stars: 0, bestScore: 0 };
      const state = !entry.unlocked ? 'locked' : entry.completed ? 'completed' : 'unlocked';

      const node = document.createElement('div');
      node.className = `level-node ${state}`;
      node.style.animationDelay = `${(nodeIndex + i) * 60}ms`;

      const starsHtml = [1, 2, 3].map(s =>
        `<span class="${s <= entry.stars ? '' : 'star-empty'}">⭐</span>`
      ).join('');

      node.innerHTML = `
        <div class="level-node-btn" title="${cfg.name}">
          <span class="level-node-emoji">${cfg.emoji ?? '🎵'}</span>
          <span class="level-node-number">${cfg.id}</span>
        </div>
        <div class="level-node-stars">${starsHtml}</div>
        <div class="level-node-name">${cfg.name}<br/><small>${cfg.subtitle}</small></div>
        ${entry.bestScore > 0 ? `<div class="level-node-score">${entry.bestScore.toLocaleString()} pts</div>` : ''}
      `;

      if (entry.unlocked) {
        node.querySelector('.level-node-btn').addEventListener('click', () => {
          onSelectLevel(cfg.id);
        });
      }

      rowsWrapper.appendChild(node);
    });

    nodeIndex += levels.length + 1;
  });
}
