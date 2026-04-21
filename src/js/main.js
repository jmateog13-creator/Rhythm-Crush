/**
 * main.js — State Machine principal de la aplicación
 * Gestiona las transiciones entre pantallas sin recargas.
 * Es el único punto que instancia y destruye el juego Phaser.
 */

import { buildLevelMap, registerLevelComplete, loadSaveData } from './levelmap.js';
import { initTutorial } from './tutorial.js';
import { LEVELS_CONFIG } from './levels-config.js';

// ── Estado global ─────────────────────────────────────────────
let phaserGame  = null;
let activeLevel = null;

// ── Referencias DOM ───────────────────────────────────────────
const screens = {
  menu:     document.getElementById('screen-menu'),
  tutorial: document.getElementById('screen-tutorial'),
  levelmap: document.getElementById('screen-levelmap'),
  game:     document.getElementById('screen-game'),
};

// ── Router: cambio de pantalla ────────────────────────────────
function showScreen(name) {
  Object.entries(screens).forEach(([key, el]) => {
    if (key === name) {
      el.classList.remove('exit');
      el.classList.add('active');
    } else if (el.classList.contains('active')) {
      el.classList.add('exit');
      // Limpia clases tras la transición
      setTimeout(() => el.classList.remove('active', 'exit'), 400);
    }
  });
}

// ── Lanzar nivel en Phaser ────────────────────────────────────
async function launchLevel(levelId) {
  const cfg = LEVELS_CONFIG[levelId];
  if (!cfg) return;

  activeLevel = cfg;

  // Actualitza HUD
  document.getElementById('hudLevelName').textContent  = cfg.name;
  document.getElementById('hudCompass').textContent    = `0 / ${cfg.sumaObjetivo}`;
  document.getElementById('hudScore').textContent      = '0';
  document.getElementById('hudTarget').textContent     = cfg.pointsTarget.toLocaleString();
  document.getElementById('hudCombo').textContent      = 'x1';
  document.getElementById('victoryPanel').classList.add('hidden');

  showScreen('game');

  // Destruye la instancia anterior si existe
  if (phaserGame) {
    phaserGame.destroy(true);
    phaserGame = null;
  }

  // Importación dinámica — Phaser es pesado, se carga solo cuando se juega
  const { default: Phaser }          = await import('phaser');
  const { GameScene }                = await import('../game/GameScene.js');
  const { AudioManager }             = await import('../game/AudioManager.js');

  const audioManager = new AudioManager();

  const config = {
    type:   Phaser.AUTO,
    parent: 'game-container',
    width:  window.innerWidth,
    height: window.innerHeight,
    backgroundColor: '#0a0a0f',
    scale: {
      mode:       Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [new GameScene(cfg, audioManager, onGameEvent)],
    fps: { target: 60, forceSetTimeOut: false },
  };

  phaserGame = new Phaser.Game(config);
}

// ── Receptor de eventos del GameScene ────────────────────────
function onGameEvent(type, payload) {
  switch (type) {

    case 'SCORE_UPDATE': {
      document.getElementById('hudScore').textContent = payload.score.toLocaleString();
      const comboEl = document.getElementById('hudCombo');
      comboEl.textContent = `x${payload.combo}`;
      comboEl.classList.remove('bump');
      void comboEl.offsetWidth; // reflow para reiniciar animación
      comboEl.classList.add('bump');
      break;
    }

    case 'COMPASS_UPDATE': {
      document.getElementById('hudCompass').textContent =
        `${payload.current.toFixed(2)} / ${payload.target}`;
      break;
    }

    case 'LEVEL_COMPLETE': {
      const { score, levelId } = payload;
      const cfg   = LEVELS_CONFIG[levelId];
      const stars = registerLevelComplete(levelId, score, cfg.pointsTarget);

      // Panell de victòria
      const starsStr = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
      document.getElementById('victoryStars').textContent    = starsStr;
      document.getElementById('victoryScoreVal').textContent = score.toLocaleString();
      document.getElementById('victoryPanel').classList.remove('hidden');
      break;
    }
  }
}

// ── Botones de navegación ─────────────────────────────────────

// MENÚ PRINCIPAL
document.getElementById('btn-play').addEventListener('click', () => {
  buildLevelMap(document.getElementById('levelmapPath'), launchLevel);
  showScreen('levelmap');
});

document.getElementById('btn-tutorial').addEventListener('click', () => {
  initTutorial();
  showScreen('tutorial');
});


// TUTORIAL
document.getElementById('btn-tutorial-back').addEventListener('click', () => {
  showScreen('menu');
});

// MAPA DE NIVELES
document.getElementById('btn-levelmap-back').addEventListener('click', () => {
  showScreen('menu');
});

// GAME — botón de salir
document.getElementById('btn-game-back').addEventListener('click', () => {
  if (phaserGame) {
    phaserGame.destroy(true);
    phaserGame = null;
  }
  buildLevelMap(document.getElementById('levelmapPath'), launchLevel);
  showScreen('levelmap');
});

// VICTORY PANEL — Repetir
document.getElementById('btn-retry').addEventListener('click', () => {
  if (activeLevel) launchLevel(activeLevel.id);
});

// VICTORY PANEL — Siguiente nivel
document.getElementById('btn-next-level').addEventListener('click', () => {
  const nextId = activeLevel ? activeLevel.id + 1 : null;
  if (nextId && LEVELS_CONFIG[nextId]) {
    const save = loadSaveData();
    if (save.levels[nextId]?.unlocked) {
      launchLevel(nextId);
      return;
    }
  }
  // No hay siguiente → volver al mapa
  if (phaserGame) { phaserGame.destroy(true); phaserGame = null; }
  buildLevelMap(document.getElementById('levelmapPath'), launchLevel);
  showScreen('levelmap');
});


// Resize — redimensiona Phaser si está activo
window.addEventListener('resize', () => {
  if (phaserGame) {
    phaserGame.scale.resize(window.innerWidth, window.innerHeight);
  }
});

// ── Animació del preview (traç de neó) ───────────────────────
function animateLandingPreview() {
  const b1       = document.getElementById('lpB1');
  const b2       = document.getElementById('lpB2');
  const fill     = document.querySelector('.lp-gf-bar');
  const badge    = document.querySelector('.lp-result-badge');
  const halo     = document.getElementById('lpHalo');
  const core     = document.getElementById('lpCore');
  const dot1     = document.getElementById('lpD1');
  const dot2     = document.getElementById('lpD2');
  if (!b1 || !b2) return;

  const reset = () => {
    b1.classList.remove('lp-sel'); b1.style.removeProperty('--sd');
    b2.classList.remove('lp-sel'); b2.style.removeProperty('--sd');
    fill.style.transition = 'width .3s ease, background .3s ease';
    fill.style.width = '0%';
    fill.style.background = 'linear-gradient(90deg,#00f5ff,#00f5ff)';
    badge.style.opacity = '0';
    [halo, core, dot1, dot2].forEach(e => { e.style.opacity = '0'; });
  };

  const run = () => {
    reset();

    // Pas 1 (800ms): selecciona brick 1
    setTimeout(() => {
      b1.classList.add('lp-sel');
      dot1.style.transition = 'opacity .25s ease';
      dot1.style.opacity = '1';
      fill.style.transition = 'width .5s ease';
      fill.style.width = '50%';
    }, 800);

    // Pas 2 (1600ms): traça la línia + selecciona brick 2
    setTimeout(() => {
      halo.style.transition = 'opacity .3s ease'; halo.style.opacity = '1';
      core.style.transition = 'opacity .3s ease'; core.style.opacity = '1';
    }, 1400);

    setTimeout(() => {
      b2.classList.add('lp-sel');
      dot2.style.transition = 'opacity .25s ease'; dot2.style.opacity = '1';
      fill.style.transition = 'width .5s ease, background .5s ease';
      fill.style.width = '100%';
      fill.style.background = 'linear-gradient(90deg,#00f5ff,#39ff14)';
    }, 1900);

    // Pas 3 (2600ms): mostra badge
    setTimeout(() => {
      badge.style.transition = 'opacity .35s ease, transform .35s ease';
      badge.style.opacity = '1';
      badge.style.transform = 'scale(1)';
    }, 2600);

    // Reset i torna a executar
    setTimeout(() => {
      badge.style.transition = 'opacity .3s ease';
      badge.style.opacity = '0';
      setTimeout(run, 400);
    }, 4000);
  };

  // Inicia el loop
  setTimeout(run, 600);
}

// ── Notes flotants del landing ────────────────────────────────
function spawnLandingNotes() {
  const container = document.getElementById('lbNotes');
  if (!container) return;
  const notes = ['♩','♪','♫','♬','𝅗𝅥','𝅝'];
  setInterval(() => {
    const note = document.createElement('span');
    note.className   = 'lb-note';
    note.textContent = notes[Math.floor(Math.random() * notes.length)];
    note.style.left  = `${Math.random() * 100}%`;
    note.style.bottom = '-2rem';
    note.style.fontSize = `${0.9 + Math.random() * 1.2}rem`;
    note.style.animationDuration = `${7 + Math.random() * 8}s`;
    note.style.animationDelay   = `${Math.random() * 2}s`;
    note.style.color = ['rgba(0,245,255,0.2)','rgba(191,95,255,0.2)','rgba(255,215,0,0.18)'][Math.floor(Math.random()*3)];
    container.appendChild(note);
    note.addEventListener('animationend', () => note.remove());
  }, 900);
}

// ── Arranque ──────────────────────────────────────────────────
showScreen('menu');
spawnLandingNotes();
animateLandingPreview();
