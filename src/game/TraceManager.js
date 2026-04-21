/**
 * TraceManager.js — Gestión del trazado de línea de neón
 *
 * Responsabilidades:
 *  - Captura pointerdown / pointermove / pointerup
 *  - Mantiene la lista de celdas seleccionadas y su suma
 *  - Bloquea físicamente si suma + siguiente > objetivo (línea roja, sin castigo)
 *  - Dibuja la línea de neón con Graphics en tiempo real
 *  - Muestra texto flotante de suma actual junto al cursor
 *  - Llama onValidTrace(cells) o resetea al soltar
 */

const NEON_CYAN    = 0x00f5ff;
const NEON_RED     = 0xff3b5c;
const NEON_GREEN   = 0x39ff14;
const LINE_WIDTH   = 4;
const FLOAT_OFFSET = { x: 18, y: -22 };

export class TraceManager {

  /**
   * @param {Phaser.Scene}  scene
   * @param {GridManager}   gridMgr
   * @param {number}        target        sumaObjetivo del nivel
   * @param {Function}      onValidTrace  callback(cells[])
   * @param {Function}      onTraceUpdate callback(currentSum)
   */
  constructor(scene, gridMgr, target, onValidTrace, onTraceUpdate) {
    this.scene         = scene;
    this.gridMgr       = gridMgr;
    this.target        = target;
    this.onValidTrace  = onValidTrace;
    this.onTraceUpdate = onTraceUpdate;

    this.tracing   = false;
    this.cells     = [];          // [{col,row}]
    this.currentSum = 0;
    this.pointerX  = 0;
    this.pointerY  = 0;
    this.blocked   = false;       // si el último intento fue bloqueado

    // Graphics para línea y nodos
    this.lineGfx = scene.add.graphics().setDepth(40);

    // Texto flotante de suma
    this.sumText = scene.add.text(0, 0, '', {
      fontFamily: 'Cinzel, serif',
      fontSize:   '14px',
      color:      '#00f5ff',
      stroke:     '#000000',
      strokeThickness: 3,
    }).setDepth(50).setVisible(false);

    this._bindEvents();
  }

  // ─────────────────────────────────────────────
  //  EVENTOS DE PUNTERO
  // ─────────────────────────────────────────────
  _bindEvents() {
    // Guardem refs per poder desregistrar exactament aquests handlers
    this._onDown = (ptr) => this._startTrace(ptr.x, ptr.y);
    this._onMove = (ptr) => {
      this.pointerX = ptr.x;
      this.pointerY = ptr.y;
      if (this.tracing) this._extendTrace(ptr.x, ptr.y);
    };
    this._onUp  = () => this._endTrace();
    this._onOut = () => { if (this.tracing) this._cancelTrace(); };

    this.scene.input.on('pointerdown', this._onDown);
    this.scene.input.on('pointermove', this._onMove);
    this.scene.input.on('pointerup',   this._onUp);
    this.scene.input.on('gameout',     this._onOut);
  }

  _startTrace(wx, wy) {
    const cell = this.gridMgr.worldToCell(wx, wy);
    if (!cell) return;

    const brick = this.gridMgr.getBrick(cell.col, cell.row);
    if (!brick || brick.isSilence) {
      if (brick?.isSilence) this.gridMgr.setBrickState(cell.col, cell.row, 'blocked');
      return;
    }

    this.tracing     = true;
    this.cells       = [cell];
    this.currentSum  = brick.value;
    this.blocked     = false;

    this.gridMgr.setBrickState(cell.col, cell.row, 'selected');
    this.onTraceUpdate(this.currentSum);
  }

  _extendTrace(wx, wy) {
    const cell = this.gridMgr.worldToCell(wx, wy);
    if (!cell) return;

    const last = this.cells[this.cells.length - 1];

    // Ya en la lista → ignorar
    if (this.cells.some(c => c.col === cell.col && c.row === cell.row)) return;

    // Debe ser adyacente al último
    if (!this.gridMgr.isAdjacent(last, cell)) return;

    const brick = this.gridMgr.getBrick(cell.col, cell.row);
    if (!brick || brick.isSilence) {
      if (brick?.isSilence) {
        this.gridMgr.setBrickState(cell.col, cell.row, 'blocked');
        this.blocked = true;
        this.scene.time.delayedCall(300, () => this.blocked = false);
      }
      return;
    }

    const newSum = this.currentSum + brick.value;

    // ── LÍMITE SIN CASTIGO ───────────────────────────────────
    if (newSum > this.target + 0.001) {
      // Bloqueo visual temporal (rojo) sin añadir la celda
      this.gridMgr.setBrickState(cell.col, cell.row, 'blocked');
      this.blocked = true;
      // Restaura a normal tras 300ms
      this.scene.time.delayedCall(300, () => {
        if (!this.cells.some(c => c.col === cell.col && c.row === cell.row)) {
          this.gridMgr.setBrickState(cell.col, cell.row, 'normal');
        }
        this.blocked = false;
      });
      return;
    }

    // ── CELDA VÁLIDA ─────────────────────────────────────────
    this.cells.push(cell);
    this.currentSum = +newSum.toFixed(4);
    this.gridMgr.setBrickState(cell.col, cell.row, 'selected');
    this.onTraceUpdate(this.currentSum);
  }

  _endTrace() {
    if (!this.tracing) return;
    this.tracing = false;

    const epsilon = 0.001;
    const perfect = Math.abs(this.currentSum - this.target) < epsilon;

    if (perfect && this.cells.length >= 1) {
      // ¡Compás perfecto!
      this.onValidTrace([...this.cells]);
    } else {
      // Suelta sin completar → sin penalización, reset visual
      this._resetVisuals();
    }

    this._clearGraphics();
  }

  _cancelTrace() {
    this.tracing = false;
    this._resetVisuals();
    this._clearGraphics();
  }

  _resetVisuals() {
    this.cells.forEach(c => this.gridMgr.setBrickState(c.col, c.row, 'normal'));
    this.cells      = [];
    this.currentSum = 0;
    this.onTraceUpdate(0);
  }

  // ─────────────────────────────────────────────
  //  DIBUJO DE LÍNEA (llamado en update())
  // ─────────────────────────────────────────────
  update() {
    if (!this.tracing || this.cells.length === 0) {
      this.lineGfx.clear();
      this.sumText.setVisible(false);
      return;
    }

    this.lineGfx.clear();

    const perfect  = Math.abs(this.currentSum - this.target) < 0.001;
    const lineColor = this.blocked  ? NEON_RED
                    : perfect       ? NEON_GREEN
                    : NEON_CYAN;

    // Dibuja la línea de neón entre centros de celdas
    this.lineGfx.lineStyle(LINE_WIDTH, lineColor, 0.9);

    const points = this.cells.map(c => this.gridMgr.cellCenter(c.col, c.row));

    for (let i = 0; i < points.length - 1; i++) {
      this.lineGfx.beginPath();
      this.lineGfx.moveTo(points[i].x, points[i].y);
      this.lineGfx.lineTo(points[i + 1].x, points[i + 1].y);
      this.lineGfx.strokePath();
    }

    // Línea desde último punto al cursor
    if (points.length > 0) {
      const last = points[points.length - 1];
      this.lineGfx.lineStyle(LINE_WIDTH, lineColor, 0.45);
      this.lineGfx.beginPath();
      this.lineGfx.moveTo(last.x, last.y);
      this.lineGfx.lineTo(this.pointerX, this.pointerY);
      this.lineGfx.strokePath();
    }

    // Nodos en cada celda seleccionada
    this.lineGfx.fillStyle(lineColor, 1);
    points.forEach(p => {
      this.lineGfx.fillCircle(p.x, p.y, 6);
    });

    // Halo / glow extra (línea más ancha y translúcida)
    this.lineGfx.lineStyle(LINE_WIDTH + 6, lineColor, 0.15);
    for (let i = 0; i < points.length - 1; i++) {
      this.lineGfx.beginPath();
      this.lineGfx.moveTo(points[i].x, points[i].y);
      this.lineGfx.lineTo(points[i + 1].x, points[i + 1].y);
      this.lineGfx.strokePath();
    }

    // Texto flotante junto al cursor: "currentSum / target"
    const sumLabel = `${this.currentSum % 1 === 0 ? this.currentSum.toFixed(0) : this.currentSum.toFixed(2)} / ${this.target}`;
    const txtColor = perfect ? '#39ff14' : this.blocked ? '#ff3b5c' : '#00f5ff';
    this.sumText
      .setText(sumLabel)
      .setStyle({ color: txtColor })
      .setPosition(this.pointerX + FLOAT_OFFSET.x, this.pointerY + FLOAT_OFFSET.y)
      .setVisible(true);
  }

  // ─────────────────────────────────────────────
  //  LIMPIEZA
  // ─────────────────────────────────────────────
  _clearGraphics() {
    this.lineGfx.clear();
    this.sumText.setVisible(false);
    this.cells      = [];
    this.currentSum = 0;
  }

  destroy() {
    // Desregistrem exactament els handlers d'aquesta instància
    this.scene.input.off('pointerdown', this._onDown);
    this.scene.input.off('pointermove', this._onMove);
    this.scene.input.off('pointerup',   this._onUp);
    this.scene.input.off('gameout',     this._onOut);
    this.lineGfx.destroy();
    this.sumText.destroy();
  }
}
