/**
 * GridManager.js — Cuadrícula de ladrillos musicales
 *
 * Responsabilidades:
 *  - Mantiene la matriz lógica grid[col][row]
 *  - Crea y destruye GameObjects Phaser (Container por ladrillo)
 *  - Aplica gravedad (caída de columnas) con tweens Bounce
 *  - Rellena celdas vacías con nuevas figuras que caen desde arriba
 */

import { FIGURES } from '../js/levels-config.js';

// Profundidad (z-order) de los ladrillos
const DEPTH_BRICK = 10;

export class GridManager {

  /**
   * @param {Phaser.Scene} scene
   * @param {number} cols
   * @param {number} rows
   * @param {number} cellSize   — lado de cada celda en px
   * @param {number} cellPad    — separación entre celdas
   * @param {number} originX    — X del grid en mundo
   * @param {number} originY    — Y del grid en mundo
   * @param {string[]} figureKeys — figuras permitidas en este nivel
   * @param {string[]} rareFigures — figuras con baja probabilidad de aparecer
   */
  constructor(scene, cols, rows, cellSize, cellPad, originX, originY, figureKeys, rareFigures = [], target = 0) {
    this.scene      = scene;
    this.cols       = cols;
    this.rows       = rows;
    this.cellSize   = cellSize;
    this.cellPad    = cellPad;
    this.originX    = originX;
    this.originY    = originY;
    this.figureKeys = figureKeys;
    this.rareFigures = rareFigures;
    this.target     = target;

    // grid[col][row] = BrickData | null
    this.grid = Array.from({ length: cols }, () => Array(rows).fill(null));
  }

  // ─────────────────────────────────────────────
  //  CONSTRUCCIÓN INICIAL
  // ─────────────────────────────────────────────
  buildGrid() {
    for (let col = 0; col < this.cols; col++) {
      for (let row = 0; row < this.rows; row++) {
        const key  = this._randomFigure();
        const brick = this._createBrick(col, row, key);
        this.grid[col][row] = brick;
      }
    }
    if (this.target > 0) this._ensureSolvable();
  }

  // ─────────────────────────────────────────────
  //  ACCESORES
  // ─────────────────────────────────────────────
  getBrick(col, row) { return this.grid[col]?.[row] ?? null; }

  removeBrick(col, row) {
    const b = this.grid[col][row];
    if (b) { b.container.destroy(); this.grid[col][row] = null; }
  }

  /** Centro en coordenadas de mundo de una celda */
  cellCenter(col, row) {
    return {
      x: this.originX + col * (this.cellSize + this.cellPad) + this.cellSize / 2,
      y: this.originY + row * (this.cellSize + this.cellPad) + this.cellSize / 2,
    };
  }

  /** Devuelve {col, row} desde coordenadas de mundo, o null si fuera del grid */
  worldToCell(wx, wy) {
    const step = this.cellSize + this.cellPad;
    const col  = Math.floor((wx - this.originX) / step);
    const row  = Math.floor((wy - this.originY) / step);
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return null;
    // Verifica que el punto cae dentro de la celda (no en el padding)
    const cx = this.originX + col * step;
    const cy = this.originY + row * step;
    if (wx < cx || wx > cx + this.cellSize) return null;
    if (wy < cy || wy > cy + this.cellSize) return null;
    return { col, row };
  }

  /** ¿Son dos celdas adyacentes (incluida diagonal)? */
  isAdjacent(a, b) {
    return Math.abs(a.col - b.col) <= 1 && Math.abs(a.row - b.row) <= 1;
  }

  // ─────────────────────────────────────────────
  //  ESTADO VISUAL DE UN LADRILLO
  // ─────────────────────────────────────────────
  setBrickState(col, row, state) {
    const b = this.grid[col]?.[row];
    if (!b) return;
    // Les silències no canvien d'estat visual (són obstacles fixos)
    if (b.isSilence) return;

    const { bg, glow } = b;
    const cs  = this.cellSize;
    const r   = cs / 2;  // offset: container centrat, dibuix des de (-r,-r)

    switch (state) {
      case 'selected':
        bg.clear();
        bg.fillStyle(0x00f5ff, 0.22);
        bg.lineStyle(2, 0x00f5ff, 1);
        bg.fillRoundedRect(-r, -r, cs, cs, 8);
        bg.strokeRoundedRect(-r, -r, cs, cs, 8);
        glow.setVisible(true);
        this.scene.tweens.add({
          targets: b.container, scaleX: 1.06, scaleY: 1.06,
          duration: 100, ease: 'Quad.easeOut',
        });
        break;

      case 'blocked':
        bg.clear();
        bg.fillStyle(0xff3b5c, 0.25);
        bg.lineStyle(2, 0xff3b5c, 1);
        bg.fillRoundedRect(-r, -r, cs, cs, 8);
        bg.strokeRoundedRect(-r, -r, cs, cs, 8);
        glow.setVisible(false);
        this.scene.tweens.add({
          targets: b.container, scaleX: 0.93, scaleY: 0.93,
          duration: 80, yoyo: true, ease: 'Quad.easeOut',
        });
        break;

      case 'normal':
      default:
        bg.clear();
        bg.fillStyle(0x1a1a2e, 1);
        bg.lineStyle(1.5, 0x2a2a4a, 1);
        bg.fillRoundedRect(-r, -r, cs, cs, 8);
        bg.strokeRoundedRect(-r, -r, cs, cs, 8);
        glow.setVisible(false);
        this.scene.tweens.add({
          targets: b.container, scaleX: 1, scaleY: 1,
          duration: 120, ease: 'Quad.easeOut',
        });
        break;
    }
  }

  // ─────────────────────────────────────────────
  //  GRAVEDAD: columnas caen hacia abajo
  // ─────────────────────────────────────────────
  /**
   * @param {Array<{col,row}>} removedCells  celdas eliminadas
   * @param {number} cellSize
   * @param {number} cellPad
   * @param {number} originY
   * @param {Function} onComplete
   */
  applyGravity(removedCells, cellSize, cellPad, originY, onComplete) {
    const affectedCols = [...new Set(removedCells.map(c => c.col))];
    let   tweenCount   = 0;
    let   tweenDone    = 0;
    const step         = cellSize + cellPad;

    affectedCols.forEach(col => {
      // Les silències actuen com a ancores: dividim la columna en segments
      // separats per silències. Dins de cada segment, els ladrillos cauen
      // fins a la primera silència per sota (o al fons).
      //
      // Algorisme:
      //   1. Escaneig de baix a dalt.
      //   2. En trobar una silència, és un "pis". Les figures regulars
      //      per sobre d'ella compacten cap avall fins a tocar-la.
      //   3. La silència no es mou mai.

      // Snapshot de la columna actual (pot tenir nulls)
      const col_snapshot = [];
      for (let row = 0; row < this.rows; row++) {
        col_snapshot.push(this.grid[col][row]);
      }

      // Construïm la nova columna respectant les silències com a ancores
      const newCol = Array(this.rows).fill(null);

      // Particionem la columna per les posicions de silències
      // Les silències queden fixes a la seva fila original.
      const silenceRows = new Set(
        col_snapshot
          .map((b, r) => (b?.isSilence ? r : -1))
          .filter(r => r >= 0)
      );

      // Per cada "segment" entre silències (o entre extrems i silències),
      // recollim les figures normals i les compactem cap al fons del segment.
      let segStart = 0;
      const boundaries = [...silenceRows].sort((a, b) => a - b);
      boundaries.push(this.rows); // sentinella final

      boundaries.forEach(silRow => {
        // Segment: [segStart, silRow - 1] (files normals)
        const segEnd = silRow - 1;

        if (segStart <= segEnd) {
          // Recull les figures normals del segment (no null, no silència)
          const normals = [];
          for (let r = segStart; r <= segEnd; r++) {
            const b = col_snapshot[r];
            if (b && !b.isSilence) normals.push(b);
          }
          // Les col·loca al fons del segment
          let writeRow = segEnd;
          for (let i = normals.length - 1; i >= 0; i--) {
            newCol[writeRow] = normals[i];
            writeRow--;
          }
        }

        // Col·loca la silència a la seva fila (no es mou)
        if (silRow < this.rows) {
          newCol[silRow] = col_snapshot[silRow];
        }

        segStart = silRow + 1;
      });

      // Aplica la nova disposició a this.grid i anima els canvis
      for (let row = 0; row < this.rows; row++) {
        const brick = newCol[row];
        this.grid[col][row] = brick ?? null;

        if (brick && !brick.isSilence) {
          const targetY = originY + row * step + cellSize / 2;
          if (Math.abs(brick.container.y - targetY) > 1) {
            tweenCount++;
            this.scene.tweens.add({
              targets:  brick.container,
              y:        targetY,
              duration: 320,
              ease:     'Bounce.easeOut',
              onComplete: () => {
                tweenDone++;
                if (tweenDone === tweenCount) onComplete();
              },
            });
          }
        }
      }
    });

    if (tweenCount === 0) onComplete();
  }

  // ─────────────────────────────────────────────
  //  RELLENO: crea nuevos ladrillos para celdas vacías
  // ─────────────────────────────────────────────
  fillEmpty(cellSize, cellPad, originY, onComplete) {
    const step  = cellSize + cellPad;
    let spawned = 0;
    let landed  = 0;

    const done = () => {
      if (this.target > 0) this._ensureSolvable();
      onComplete();
    };

    for (let col = 0; col < this.cols; col++) {
      for (let row = 0; row < this.rows; row++) {
        if (!this.grid[col][row]) {
          const key   = this._randomFigure(false);   // no silences in refill
          const brick = this._createBrick(col, row, key);
          this.grid[col][row] = brick;

          // Empieza fuera de pantalla (arriba)
          const targetY = brick.container.y;
          brick.container.y = originY - (this.rows - row) * step;

          spawned++;
          this.scene.tweens.add({
            targets:  brick.container,
            y:        targetY,
            duration: 400 + row * 30,
            ease:     'Bounce.easeOut',
            delay:    col * 20,
            onComplete: () => {
              landed++;
              if (landed === spawned) done();
            },
          });
        }
      }
    }

    if (spawned === 0) done();
  }

  // ─────────────────────────────────────────────
  //  CREACIÓN DE UN LADRILLO (Container Phaser)
  // ─────────────────────────────────────────────
  _createBrick(col, row, figKey) {
    const { x, y } = this.cellCenter(col, row);
    const cs = this.cellSize;
    const fig = FIGURES[figKey];

    // Container centrado en (x, y)
    const container = this.scene.add.container(x, y).setDepth(DEPTH_BRICK);

    // Fondo de ladrillo (Graphics o Imagen de piedra)
    const bg = this.scene.add.graphics();
    const isSilence = fig.isSilence;
    
    if (isSilence) {
      // Estètica blanca — cel·la obstacle clara
      bg.fillStyle(0xffffff, 0.92);
      bg.lineStyle(2, 0xccccdd, 1);
      bg.fillRoundedRect(-cs / 2, -cs / 2, cs, cs, 8);
      bg.strokeRoundedRect(-cs / 2, -cs / 2, cs, cs, 8);
    } else {
      const bgColor   = 0x1a1a2e;
      const strokeClr = 0x2a2a4a;
      bg.fillStyle(bgColor, 1);
      bg.lineStyle(1.5, strokeClr, 1);
      bg.fillRoundedRect(-cs / 2, -cs / 2, cs, cs, 8);
      bg.strokeRoundedRect(-cs / 2, -cs / 2, cs, cs, 8);
    }

    // Glow ring (oculto por defecto)
    const glow = this.scene.add.graphics();
    if (!isSilence) {
      glow.lineStyle(2, parseInt(fig.color.replace('#',''), 16), 0.8);
      glow.strokeRoundedRect(-cs / 2 - 2, -cs / 2 - 2, cs + 4, cs + 4, 10);
    }
    glow.setVisible(false);

    // Icono de la figura (SVG cargado en preload)
    const iconSize  = Math.round(cs * 0.52);
    const iconKey   = `fig_${figKey}`;
    let   icon;
    
    // Si es silencio, bajamos un poco la opacidad para que "moleste" visualmente como hueco
    const iconAlpha = isSilence ? 0.6 : 1.0;

    if (this.scene.textures.exists(iconKey)) {
      icon = this.scene.add.image(0, -4, iconKey)
        .setDisplaySize(iconSize, iconSize)
        .setTint(parseInt(fig.color.replace('#',''), 16))
        .setAlpha(iconAlpha);
    } else {
      // Fallback: símbolo unicode
      icon = this.scene.add.text(0, -4, fig.symbol, {
        fontFamily: 'serif',
        fontSize:   `${Math.round(cs * 0.40)}px`,
        color:      fig.color,
      }).setOrigin(0.5).setAlpha(iconAlpha);
    }

    // Valor numérico (creat però sempre invisible — la llegenda lateral substitueix)
    const valLabel = this.scene.add.text(0, cs * 0.3, fig.value.toString(), {
      fontFamily: 'Inter, sans-serif',
      fontSize:   `${Math.round(cs * 0.19)}px`,
      color:      'rgba(240,240,245,0.5)',
    }).setOrigin(0.5).setVisible(false);

    if (isSilence) {
      if (icon) icon.setTint(0x222233).setAlpha(0.85);
    }

    container.add([bg, glow, icon, valLabel]);

    // Animación de aparición
    container.setScale(0);
    this.scene.tweens.add({
      targets:  container,
      scaleX:   1, scaleY: 1,
      duration: 200,
      ease:     'Back.easeOut',
      delay:    (col + row) * 15,
    });

    return { container, bg, glow, icon, valLabel, figKey, value: fig.value, col, row, isSilence };
  }

  // ─────────────────────────────────────────────
  //  UTIL
  // ─────────────────────────────────────────────
  _randomFigure(allowSilence = true) {
    const weights = this.figureKeys.map(key => {
      if (!allowSilence && FIGURES[key]?.isSilence) return 0;
      if (this.rareFigures.includes(key)) return 6;
      if (key.includes('silencio'))       return 25;
      return 100;
    });

    const totalWeight = weights.reduce((a, b) => a + b, 0);
    if (totalWeight === 0) {
      return this.figureKeys.find(k => !FIGURES[k]?.isSilence) ?? this.figureKeys[0];
    }

    let random = Math.random() * totalWeight;
    for (let i = 0; i < this.figureKeys.length; i++) {
      if (random < weights[i]) return this.figureKeys[i];
      random -= weights[i];
    }
    return this.figureKeys[0];
  }

  // ─────────────────────────────────────────────
  //  GARANTIA DE RESOLUBILITAT
  // ─────────────────────────────────────────────

  /** DFS: hi ha algun camí adjacent que sumi exactament this.target? */
  _hasSolution() {
    const target = this.target;
    const eps    = 0.001;

    const dfs = (col, row, sum, visited) => {
      if (Math.abs(sum - target) < eps) return true;
      if (sum > target + eps) return false;
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (dc === 0 && dr === 0) continue;
          const nc = col + dc, nr = row + dr;
          if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
          const key = nc * this.rows + nr;
          if (visited.has(key)) continue;
          const brick = this.grid[nc]?.[nr];
          if (!brick || brick.isSilence) continue;
          visited.add(key);
          if (dfs(nc, nr, sum + brick.value, visited)) return true;
          visited.delete(key);
        }
      }
      return false;
    };

    for (let col = 0; col < this.cols; col++) {
      for (let row = 0; row < this.rows; row++) {
        const brick = this.grid[col][row];
        if (!brick || brick.isSilence) continue;
        if (dfs(col, row, brick.value, new Set([col * this.rows + row]))) return true;
      }
    }
    return false;
  }

  /** Barreja in-place els valors de les figures normals (Fisher-Yates) */
  _shuffleNonSilence() {
    const cells = [];
    for (let col = 0; col < this.cols; col++) {
      for (let row = 0; row < this.rows; row++) {
        const b = this.grid[col][row];
        if (b && !b.isSilence) cells.push(b);
      }
    }
    const keys = cells.map(b => b.figKey);
    for (let i = keys.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [keys[i], keys[j]] = [keys[j], keys[i]];
    }
    cells.forEach((b, i) => this._updateBrickFig(b, keys[i]));
  }

  /** Actualitza en-lloc la figura d'un brick (visual + lògica) */
  _updateBrickFig(b, newFigKey) {
    const fig = FIGURES[newFigKey];
    b.figKey = newFigKey;
    b.value  = fig.value;

    // Icon
    const iconKey = `fig_${newFigKey}`;
    if (this.scene.textures.exists(iconKey)) {
      b.icon.setTexture(iconKey).setTint(parseInt(fig.color.replace('#', ''), 16));
    } else {
      b.icon.setText(fig.symbol).setStyle({ color: fig.color });
    }

    // Value label
    b.valLabel.setText(fig.value.toString());

    // Glow color
    const cs = this.cellSize;
    b.glow.clear();
    b.glow.lineStyle(2, parseInt(fig.color.replace('#', ''), 16), 0.8);
    b.glow.strokeRoundedRect(-cs / 2 - 2, -cs / 2 - 2, cs + 4, cs + 4, 10);
  }

  /**
   * Cerca una combinació de valors que sumin exactament target.
   * Retorna array de figKeys o null.
   */
  _findCombo(target, availableKeys, maxLen) {
    const eps = 0.001;
    const result = [];

    const search = (remaining, startIdx) => {
      if (Math.abs(remaining) < eps) return true;
      if (remaining < -eps || result.length >= maxLen) return false;
      for (let i = startIdx; i < availableKeys.length; i++) {
        const v = FIGURES[availableKeys[i]]?.value ?? 0;
        if (v > remaining + eps) continue;
        result.push(availableKeys[i]);
        if (search(remaining - v, i)) return true;  // allow repeats
        result.pop();
      }
      return false;
    };

    return search(target, 0) ? [...result] : null;
  }

  /** Injecta una solució garantida en la primera cursa horitzontal lliure (sense silències) */
  _injectSolution() {
    const nonSilenceKeys = this.figureKeys.filter(k => !FIGURES[k]?.isSilence);
    const combo = this._findCombo(this.target, nonSilenceKeys, this.cols);
    if (!combo) return;  // impossible (target massa gran per les figures disponibles)

    // Cerca una cursa de celdas normals *consecutives* de longitud >= combo.length
    // (les silències trenquen la cursa perquè no es poden travessar)
    for (let row = this.rows - 1; row >= 0; row--) {
      let run = [];
      for (let col = 0; col < this.cols; col++) {
        const b = this.grid[col][row];
        if (b && !b.isSilence) {
          run.push(b);
          if (run.length >= combo.length) break;
        } else {
          run = [];  // silència o buit trenca la cursa
        }
      }
      if (run.length >= combo.length) {
        run.slice(0, combo.length).forEach((brick, i) => {
          this._updateBrickFig(brick, combo[i]);
        });
        return;
      }
    }
  }

  /** Intenta 3 barreges; si cap funciona, injecta solució directa */
  _ensureSolvable() {
    if (this._hasSolution()) return;
    for (let attempt = 0; attempt < 3; attempt++) {
      this._shuffleNonSilence();
      if (this._hasSolution()) return;
    }
    this._injectSolution();
  }

  destroy() {
    for (let col = 0; col < this.cols; col++) {
      for (let row = 0; row < this.rows; row++) {
        const b = this.grid[col][row];
        if (b) b.container.destroy();
      }
    }
  }
}
