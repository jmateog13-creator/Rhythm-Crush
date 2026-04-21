/**
 * GameScene.js — Motor del puzzle rítmico
 * Phaser 3 Scene: gestiona cuadrícula 7×7, trazado de neón,
 * validación matemática musical, físicas de caída y VFX.
 *
 * Recibe: cfg (nivel), audioManager, onEvent (callback al HTML)
 */

import Phaser from 'phaser';
import { FIGURES, compassPoints } from '../js/levels-config.js';
import { GridManager }  from './GridManager.js';
import { TraceManager } from './TraceManager.js';

// ── Constantes de layout ──────────────────────────────────────
const GRID_COLS  = 7;
const GRID_ROWS  = 7;
const CELL_PAD   = 6;   // px entre celdas

export class GameScene extends Phaser.Scene {

  constructor(levelCfg, audioManager, onEvent) {
    super({ key: 'GameScene' });
    this.cfg          = levelCfg;
    this.audioMgr     = audioManager;
    this.onEvent      = onEvent;

    // Estado de juego (pot ser restaurat per init() en resize)
    this.score        = 0;
    this.combo        = 1;
    this.compassCount = 0;
    this.isAnimating  = false;
    this._resizeTimer = null;
  }

  // Phaser crida init() abans de preload/create — restaura estat en resize
  init(data) {
    if (data && data._fromResize) {
      this.score        = data.score        ?? 0;
      this.combo        = data.combo        ?? 1;
      this.compassCount = data.compassCount ?? 0;
    }
  }

  // ─────────────────────────────────────────────
  //  PRELOAD
  // ─────────────────────────────────────────────
  preload() {
    // Fondo generado proceduralmente por defecto; texturas opcionales
    // this.load.image('bg_patio', 'assets/bg/patio.jpg');

    // Carga atlas de figuras SVG como imágenes clave
    Object.keys(FIGURES).forEach(key => {
      this.load.svg(`fig_${key}`, `./assets/figures/${key}.svg`, { width: 48, height: 48 });
    });

    // Textura de ladrillo de piedra (generada en create() si no existe)
    this.load.svg('brick_stone', './assets/figures/brick.svg', { width: 80, height: 80 });
  }

  // ─────────────────────────────────────────────
  //  CREATE
  // ─────────────────────────────────────────────
  create() {
    const W = this.scale.width;
    const H = this.scale.height;

    // Fondo con gradiente dinámico
    this._buildBackground(W, H);

    // Calcula el tamaño de celda que cabe en pantalla
    const availW  = Math.min(W * 0.95, 560);
    const availH  = H * 0.72;
    this.cellSize = Math.floor(Math.min(availW / GRID_COLS, availH / GRID_ROWS));

    // Origen del grid (centrado)
    const gridW = this.cellSize * GRID_COLS + CELL_PAD * (GRID_COLS - 1);
    const gridH = this.cellSize * GRID_ROWS + CELL_PAD * (GRID_ROWS - 1);
    this.originX = Math.round((W - gridW) / 2);
    this.originY = Math.round(H * 0.14 + (H * 0.72 - gridH) / 2);

    // Barra de objetivo (parte superior)
    this._buildTargetBar(W);

    // Emisor de partículas doradas
    this._buildParticleEmitter();

    // Instancia GridManager
    this.gridMgr = new GridManager(
      this,
      GRID_COLS, GRID_ROWS,
      this.cellSize, CELL_PAD,
      this.originX, this.originY,
      this.cfg.figures,
      this.cfg.rareFigures,
      this.cfg.sumaObjetivo
    );

    // Instancia TraceManager
    this.traceMgr = new TraceManager(
      this,
      this.gridMgr,
      this.cfg.sumaObjetivo,
      (cells) => this._onValidTrace(cells),
      (sum)   => this._onTraceUpdate(sum)
    );

    // Llegenda lateral (només nivells inicials)
    if (this.cfg.id <= 4) this._buildLegend(W, H);

    // Dibuja la cuadrícula inicial
    this.gridMgr.buildGrid();

    // Inicia audio dinámico
    this.audioMgr.play(this.combo);

    // Resize handler
    this.scale.on('resize', this._onResize, this);
  }

  // ─────────────────────────────────────────────
  //  UPDATE (loop de 60fps)
  // ─────────────────────────────────────────────
  update() {
    this.traceMgr.update();
  }

  // ─────────────────────────────────────────────
  //  FONDO PROCESAL
  // ─────────────────────────────────────────────
  _buildBackground(W, H) {
    const key = this.cfg.bgKey || 'default';
    
    // Configuración de colores por bioma
    const schemes = {
      bg_patio:    { top: 0x0a0a14, bot: 0x060610, glow: 0x00f5ff },
      bg_torre:    { top: 0x0a0a14, bot: 0x060610, glow: 0x00f5ff },
      bg_trono:    { top: 0x0a0a14, bot: 0x060610, glow: 0x00f5ff },
      bg_mazmorra: { top: 0x140a0a, bot: 0x100606, glow: 0xff3b5c },
      bg_costa:    { top: 0x0a1414, bot: 0x061010, glow: 0x00f5ff },
      bg_isla:     { top: 0x0a1414, bot: 0x061010, glow: 0x39ff14 },
      bg_montaña:  { top: 0x0a0a14, bot: 0x0a0a14, glow: 0xbf5fff },
      bg_templo:   { top: 0x14100a, bot: 0x100806, glow: 0xffd700 },
      bg_artic:    { top: 0x101a1a, bot: 0x0a1414, glow: 0x00f5ff },
      default:     { top: 0x0a0a14, bot: 0x060610, glow: 0x00f5ff }
    };

    const s = schemes[key] || schemes.default;

    // Capa base
    const bg = this.add.graphics();
    bg.fillGradientStyle(s.top, s.top, s.bot, s.bot, 1);
    bg.fillRect(0, 0, W, H);

    // Pentagrama decorativo
    const staff = this.add.graphics();
    staff.lineStyle(1, 0xffffff, 0.04);
    const spacing = H / 14;
    for (let i = 0; i < 5; i++) {
      const y = H * 0.18 + i * spacing;
      staff.lineBetween(0, y, W, y);
    }

    // Glow radial sutil (arriba)
    const glow = this.add.graphics();
    glow.fillStyle(s.glow, 0.06);
    glow.fillEllipse(W / 2, -20, W * 1.2, H * 0.5);
  }

  // ─────────────────────────────────────────────
  //  BARRA DE OBJETIVO (TARGET)
  // ─────────────────────────────────────────────
  _buildTargetBar(W) {
    const y = this.originY - 36;

    // Texto "Compás X/N"
    this.compassLabel = this.add.text(W / 2, y - 8, `Compás ${this.compassCount + 1}`, {
      fontFamily: 'Cinzel, serif',
      fontSize:   '13px',
      color:      'rgba(240,240,245,0.45)',
      align:      'center',
    }).setOrigin(0.5, 1);

    // Barra de progreso del trazo
    const barW = this.cellSize * GRID_COLS + CELL_PAD * (GRID_COLS - 1);
    this.progressBg = this.add.graphics();
    this.progressBg.fillStyle(0xffffff, 0.07);
    this.progressBg.fillRoundedRect(this.originX, y, barW, 5, 2);

    this.progressFill = this.add.graphics();

    this._updateProgressBar(0);
  }

  _updateProgressBar(ratio, overflow = false) {
    const barW = this.cellSize * GRID_COLS + CELL_PAD * (GRID_COLS - 1);
    const y    = this.originY - 36;
    const fill = Math.min(1, ratio);
    const clr  = overflow ? 0xff3b5c : ratio >= 0.99 ? 0x39ff14 : 0x00f5ff;

    this.progressFill.clear();
    if (fill > 0) {
      this.progressFill.fillStyle(clr, 1);
      this.progressFill.fillRoundedRect(this.originX, y, barW * fill, 5, 2);
    }
  }

  // ─────────────────────────────────────────────
  //  PARTÍCULAS
  // ─────────────────────────────────────────────
  _buildParticleEmitter() {
    // Partícula dorada programática (círculo 4px)
    const gfx = this.make.graphics({ add: false });
    gfx.fillStyle(0xffd700, 1);
    gfx.fillCircle(4, 4, 4);
    gfx.generateTexture('particle_gold', 8, 8);
    gfx.destroy();

    // Partícula cyan
    const gfx2 = this.make.graphics({ add: false });
    gfx2.fillStyle(0x00f5ff, 1);
    gfx2.fillCircle(3, 3, 3);
    gfx2.generateTexture('particle_cyan', 6, 6);
    gfx2.destroy();

    this.particles = this.add.particles(0, 0, 'particle_gold', {
      speed:    { min: 60,  max: 260 },
      angle:    { min: 0,   max: 360 },
      scale:    { start: 1, end: 0 },
      lifespan: 700,
      gravityY: 220,
      emitting: false,
    });
  }

  /** Explota partículas en una posición de celda */
  burstParticles(worldX, worldY, color = 'gold') {
    const key = color === 'cyan' ? 'particle_cyan' : 'particle_gold';
    this.particles.setTexture(key);
    this.particles.explode(18, worldX, worldY);
  }

  // ─────────────────────────────────────────────
  //  CALLBACK: trazo actualizado en tiempo real
  // ─────────────────────────────────────────────
  _onTraceUpdate(currentSum) {
    const ratio    = currentSum / this.cfg.sumaObjetivo;
    const overflow = currentSum > this.cfg.sumaObjetivo;
    this._updateProgressBar(ratio, overflow);

    // Notifica HUD HTML
    this.onEvent('COMPASS_UPDATE', {
      current: currentSum,
      target:  this.cfg.sumaObjetivo,
    });
  }

  // ─────────────────────────────────────────────
  //  CALLBACK: trazo válido completado
  // ─────────────────────────────────────────────
  _onValidTrace(cells) {
    if (this.isAnimating) return;
    this.isAnimating = true;

    this.compassCount++;

    // Actualitza el contador de compàs visible
    if (this.compassLabel) {
      this.compassLabel.setText(`Compàs ${this.compassCount + 1}`);
    }

    // Puntos con multiplicador de combo
    const pts    = compassPoints(this.cfg, this.combo);
    this.score  += pts;
    this.combo   = Math.min(this.combo + 1, 8);

    // Notifica HUD
    this.onEvent('SCORE_UPDATE', { score: this.score, combo: this.combo });

    // Feedback épico
    this._epicFeedback(cells);

    // Audio más intenso al subir combo
    this.audioMgr.setIntensity(this.combo);

    // Texto flotante de puntos
    this._floatingText(cells, `+${pts}`, '#ffd700');

    // Text motivacional
    const msgs = ['¡Bon Tempo!', '¡Allegro!', '¡Fortissimo!', '¡Presto!', '¡Mestre!'];
    if (this.combo > 1) {
      const msg = msgs[Math.min(this.combo - 2, msgs.length - 1)];
      this._floatingText(cells, msg, '#39ff14', -40);
    }

    // Animación de destrucción y rellenado
    this._destroyAndRefill(cells, () => {
      this.isAnimating = false;
      this._updateProgressBar(0);

      // ¿Nivel completado?
      if (this.score >= this.cfg.pointsTarget) {
        this.time.delayedCall(400, () => {
          this.audioMgr.stop();
          this.onEvent('LEVEL_COMPLETE', {
            score:   this.score,
            levelId: this.cfg.id,
          });
        });
      }
    });
  }

  // ─────────────────────────────────────────────
  //  VFX: temblor + partículas
  // ─────────────────────────────────────────────
  _epicFeedback(cells) {
    this.cameras.main.shake(220, 0.008);

    cells.forEach(cell => {
      const { x, y } = this.gridMgr.cellCenter(cell.col, cell.row);
      this.burstParticles(x, y, 'gold');
    });
  }

  // ─────────────────────────────────────────────
  //  Texto flotante animado
  // ─────────────────────────────────────────────
  _floatingText(cells, text, color = '#ffffff', yOffset = 0) {
    // Centro del grupo de celdas
    const cx = cells.reduce((s, c) => s + this.gridMgr.cellCenter(c.col, c.row).x, 0) / cells.length;
    const cy = cells.reduce((s, c) => s + this.gridMgr.cellCenter(c.col, c.row).y, 0) / cells.length + yOffset;

    const t = this.add.text(cx, cy, text, {
      fontFamily: 'Cinzel, serif',
      fontSize:   `${Math.round(this.cellSize * 0.36)}px`,
      color,
      stroke:     '#000000',
      strokeThickness: 3,
    }).setOrigin(0.5).setDepth(50);

    this.tweens.add({
      targets:   t,
      y:         cy - 70,
      alpha:     0,
      scaleX:    1.4,
      scaleY:    1.4,
      duration:  900,
      ease:      'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  // ─────────────────────────────────────────────
  //  ANIMACIÓN: destruir celdas + cascada + refill
  // ─────────────────────────────────────────────
  _destroyAndRefill(cells, onComplete) {
    // 1. Tween de escala a 0 para las celdas seleccionadas
    const bricks = cells.map(c => this.gridMgr.getBrick(c.col, c.row)).filter(Boolean);

    this.tweens.add({
      targets:  bricks.map(b => b.container),
      scaleX:   0,
      scaleY:   0,
      duration: 200,
      ease:     'Back.easeIn',
      onComplete: () => {
        // 2. Elimina los ladrillos del grid lógico
        cells.forEach(c => this.gridMgr.removeBrick(c.col, c.row));

        // 3. Hace caer las columnas con bounce
        this.gridMgr.applyGravity(cells, this.cellSize, CELL_PAD, this.originY, () => {
          // 4. Rellena desde arriba
          this.gridMgr.fillEmpty(this.cellSize, CELL_PAD, this.originY, () => {
            onComplete();
          });
        });
      },
    });
  }

  // ─────────────────────────────────────────────
  //  LLEGENDA LATERAL
  // ─────────────────────────────────────────────
  _buildLegend(W, H) {
    const gridW  = this.cellSize * GRID_COLS + CELL_PAD * (GRID_COLS - 1);
    const rightX = this.originX + gridW + 10;
    const availW = W - rightX - 6;
    if (availW < 68) return;   // pantalla massa estreta

    const ALL_FIGS = [
      { key: 'semicorchea',     label: 'Semicorxera', frac: '¼' },
      { key: 'corchea',         label: 'Corxera',     frac: '½' },
      { key: 'negra',           label: 'Negra',       frac: '1' },
      { key: 'negra_puntillo',  label: 'Negra ·',     frac: '1½' },
      { key: 'blanca',          label: 'Blanca',      frac: '2' },
      { key: 'blanca_puntillo', label: 'Blanca ·',    frac: '3' },
      { key: 'redonda',         label: 'Rodona',      frac: '4' },
    ];

    const fs   = Math.max(9, Math.min(12, Math.floor(availW * 0.17)));
    const rowH = fs + 14;
    const iconSz = fs + 6;
    const startY = this.originY + Math.round((H * 0.72 - (ALL_FIGS.length * rowH + 52)) / 2);

    // Panel de fons
    const panelH = ALL_FIGS.length * rowH + 54;
    const panel  = this.add.graphics().setDepth(35);
    panel.fillStyle(0x000000, 0.42);
    panel.fillRoundedRect(rightX - 6, startY - 8, availW + 8, panelH, 7);

    // Títol
    this.add.text(rightX + availW / 2, startY + 2, 'Figures', {
      fontFamily: 'Cinzel, serif',
      fontSize:   `${fs + 1}px`,
      color:      'rgba(255,255,255,0.55)',
    }).setOrigin(0.5, 0).setDepth(36);

    // Fila per cada figura
    ALL_FIGS.forEach((f, i) => {
      const y      = startY + 22 + i * rowH;
      const figDef = FIGURES[f.key];
      const clr    = parseInt(figDef.color.replace('#', ''), 16);
      const iKey   = `fig_${f.key}`;

      if (this.textures.exists(iKey)) {
        this.add.image(rightX + iconSz / 2, y, iKey)
          .setDisplaySize(iconSz, iconSz)
          .setTint(clr)
          .setDepth(36);
      }

      this.add.text(rightX + iconSz + 5, y, `${f.label}`, {
        fontFamily: 'Inter, sans-serif',
        fontSize:   `${fs}px`,
        color:      '#ccccdd',
      }).setOrigin(0, 0.5).setDepth(36);

      this.add.text(rightX + availW - 2, y, f.frac, {
        fontFamily: 'Inter, sans-serif',
        fontSize:   `${fs}px`,
        color:      figDef.color,
      }).setOrigin(1, 0.5).setDepth(36);
    });

    // Nota del puntet
    const noteY = startY + 24 + ALL_FIGS.length * rowH;
    this.add.text(rightX, noteY, '· El puntet suma\n  la meitat del valor', {
      fontFamily: 'Inter, sans-serif',
      fontSize:   `${Math.max(8, fs - 1)}px`,
      color:      'rgba(255,215,0,0.65)',
      lineSpacing: 3,
    }).setDepth(36);
  }

  // ─────────────────────────────────────────────
  //  RESIZE
  // ─────────────────────────────────────────────
  _onResize(_gameSize) {
    // Debounce: espera que el resize acabi per evitar restarts múltiples
    if (this._resizeTimer) clearTimeout(this._resizeTimer);
    this._resizeTimer = setTimeout(() => {
      // Passa l'estat actual perquè init() el restauri
      this.scene.restart({
        _fromResize:  true,
        score:        this.score,
        combo:        this.combo,
        compassCount: this.compassCount,
      });
    }, 150);
  }

  // ─────────────────────────────────────────────
  //  SHUTDOWN
  // ─────────────────────────────────────────────
  shutdown() {
    if (this._resizeTimer) { clearTimeout(this._resizeTimer); this._resizeTimer = null; }
    this.audioMgr.stop();
    this.scale.off('resize', this._onResize, this);
    this.traceMgr.destroy();
  }
}
