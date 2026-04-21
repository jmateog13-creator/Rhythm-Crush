/**
 * AudioManager.js — Sistema de audio dinámico con capas de intensidad
 *
 * Arquitectura de capas (Web Audio API puro, sin Phaser.Sound):
 *  - Capa BASE   : melodía/ambiente siempre activa (volumen fijo bajo)
 *  - Capa BEAT   : percusión rítmica (volumen sube con combo)
 *  - Capa HIGH   : orquesta/brillo (solo con combo ≥ 4)
 *  - Capa SFX    : efectos de un disparo (fanfarria, fallo, etc.)
 *
 * Si no hay archivos de audio reales, genera tonos sintéticos con
 * OscillatorNode para que el juego funcione offline (fallback educativo).
 *
 * NOTA para el profesor: sustituye las URLs de las constantes TRACKS
 * por tus pistas de Suno AI cuando las tengas disponibles.
 */

// ── URLs de pistas (sustituir con Suno AI) ─────────────────────
const TRACKS = {
  base:  null,   // ej: './assets/audio/base.mp3'
  beat:  null,   // ej: './assets/audio/beat.mp3'
  high:  null,   // ej: './assets/audio/high.mp3'
};

// Notas para la fanfarria sintética (en Hz)
const FANFARE_NOTES = [523.25, 659.25, 783.99, 1046.5];  // C5 E5 G5 C6
const FAIL_NOTES    = [220, 196];                          // A3 G3 descendente

export class AudioManager {

  constructor() {
    this.ctx     = null;   // AudioContext (se crea en play() tras gesto de usuario)
    this.layers  = {};     // { base, beat, high } → { source, gainNode }
    this.masterGain = null;
    this.combo   = 1;
    this.running = false;
  }

  // ─────────────────────────────────────────────
  //  ARRANQUE (debe ocurrir tras un gesto de usuario)
  // ─────────────────────────────────────────────
  play(combo = 1) {
    if (this.running) return;

    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      console.warn('[AudioManager] Web Audio API no disponible:', e);
      return;
    }

    // Master gain
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.65, this.ctx.currentTime);
    this.masterGain.connect(this.ctx.destination);

    // Intenta cargar pistas reales; si no, usa síntesis
    this._initLayers();
    this.setIntensity(combo);
    this.running = true;
  }

  // ─────────────────────────────────────────────
  //  INTENSIDAD DINÁMICA según combo
  // ─────────────────────────────────────────────
  setIntensity(combo) {
    if (!this.ctx) return;
    this.combo = combo;
    const t = this.ctx.currentTime;

    // Musíca de fondo desactivada a petición del usuario
    this._rampGain('base', 0, t);
    this._rampGain('beat', 0, t);
    this._rampGain('high', 0, t);
  }

  // ─────────────────────────────────────────────
  //  SFX: fanfarria al completar compás
  // ─────────────────────────────────────────────
  playFanfare() {
    if (!this.ctx) return;
    FANFARE_NOTES.forEach((freq, i) => {
      this._playTone(freq, 0.18, this.ctx.currentTime + i * 0.08, 0.25);
    });
  }

  // SFX: feedback de bloqueo
  playBlock() {
    if (!this.ctx) return;
    this._playTone(180, 0.12, this.ctx.currentTime, 0.08);
  }

  // SFX: combo caído
  playFail() {
    if (!this.ctx) return;
    FAIL_NOTES.forEach((freq, i) => {
      this._playTone(freq, 0.15, this.ctx.currentTime + i * 0.1, 0.15);
    });
  }

  // ─────────────────────────────────────────────
  //  PARADA (limpieza de nodos → sin memory leaks)
  // ─────────────────────────────────────────────
  stop() {
    if (!this.ctx) return;
    try {
      // Rampa de salida para evitar clic
      this.masterGain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.3);
      setTimeout(() => {
        Object.values(this.layers).forEach(l => {
          try { l.source?.stop(); l.source?.disconnect(); } catch (_) {}
          try { l.gainNode?.disconnect(); } catch (_) {}
        });
        this.ctx.close();
      }, 350);
    } catch (_) {}
    this.layers  = {};
    this.running = false;
    this.ctx     = null;
  }

  // ─────────────────────────────────────────────
  //  PRIVADOS
  // ─────────────────────────────────────────────

  /** Inicializa las capas: real si hay URL, sintética si no */
  _initLayers() {
    ['base', 'beat', 'high'].forEach(name => {
      const url = TRACKS[name];
      const gainNode = this.ctx.createGain();
      // Empezar en 0 (musica off)
      gainNode.gain.setValueAtTime(0, this.ctx.currentTime);
      gainNode.connect(this.masterGain);

      if (url) {
        this._loadTrack(url, gainNode, name);
      } else {
        // Fallback: oscilador en loop con notas de ambiente
        const source = this._createAmbientOscillator(name);
        source.connect(gainNode);
        source.start();
        this.layers[name] = { source, gainNode };
      }
    });
  }

  /** Carga y conecta un archivo de audio en loop */
  async _loadTrack(url, gainNode, name) {
    try {
      const resp   = await fetch(url);
      const buffer = await this.ctx.decodeAudioData(await resp.arrayBuffer());
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop   = true;
      source.connect(gainNode);
      source.start();
      this.layers[name] = { source, gainNode };
    } catch (e) {
      console.warn(`[AudioManager] No se pudo cargar ${url}, usando síntesis.`);
      const source = this._createAmbientOscillator(name);
      source.connect(gainNode);
      source.start();
      this.layers[name] = { source, gainNode };
    }
  }

  /**
   * Crea un oscilador de ambiente según la capa.
   * base  → sine grave (do central, 130 Hz)
   * beat  → square pulse (muy bajo volumen, 55 Hz)
   * high  → triangle agudo (mi 5ª, 659 Hz)
   */
  _createAmbientOscillator(layerName) {
    const osc = this.ctx.createOscillator();
    switch (layerName) {
      case 'base': osc.type = 'sine';     osc.frequency.value = 130.81; break;
      case 'beat': osc.type = 'square';   osc.frequency.value = 55;     break;
      case 'high': osc.type = 'triangle'; osc.frequency.value = 659.25; break;
    }
    return osc;
  }

  /** Rampa suave de volumen para una capa */
  _rampGain(name, value, t) {
    const layer = this.layers[name];
    if (!layer) return;
    // Forzamos 0 para base, beat y high
    layer.gainNode.gain.linearRampToValueAtTime(0, t + 0.5);
  }

  /** Genera y reproduce un tono de un disparo */
  _playTone(freq, volume, startTime, duration) {
    const osc  = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.frequency.value = freq;
    osc.type = 'sine';

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.linearRampToValueAtTime(0, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);

    // Limpieza automática
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
}
