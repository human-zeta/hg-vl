// audio.js — el oído de ZETA SHADERS (lo que hacía PULSO): micrófono o un
// archivo de audio, partido en graves / medios / agudos / nivel / pulso.
// Cada banda se normaliza contra su propio pico reciente, así un tema bajito
// mueve las perillas igual que uno fuerte.

export const BANDAS = [
  { k: 'graves', l: 'graves', de: 30, a: 250 },
  { k: 'medios', l: 'medios', de: 250, a: 2000 },
  { k: 'agudos', l: 'agudos', de: 2000, a: 8000 },
  { k: 'nivel', l: 'nivel', de: 30, a: 8000 },
  { k: 'pulso', l: 'pulso' },
];

// A qué banda conviene atar un control según cómo se llama.
const PISTAS = [
  [/^alow$|bajo|bass|grave|scale|escala|zoom|size|tama|bloom|brillo|glow/i, 'graves'],
  [/^amid$|medio|mid|warp|speed|veloc|rate|giro|rot/i, 'medios'],
  [/^ahigh$|agudo|treble|high|rgb|hue|tono|sym|simet|aberr/i, 'agudos'],
  [/glitch|burst|corte|distor|flash|golpe|shake/i, 'pulso'],
  [/ganancia|gain|nivel|level|intens|amount|cant/i, 'nivel'],
];
export function bandaSugerida(nombre) {
  const p = PISTAS.find(([re]) => re.test(nombre));
  return p ? p[1] : null;
}

export class Oido {
  constructor() {
    this.on = false; this.fuente = null; this.cant = 0.8;
    this.ctx = null; this.an = null; this.nodo = null; this.flujo = null; this.el = null;
    this.b = { graves: 0, medios: 0, agudos: 0, nivel: 0, pulso: 0 };
    this.pico = { graves: 0.1, medios: 0.1, agudos: 0.1, nivel: 0.1 };
    this.fft = new Uint8Array(256); this.onda = new Uint8Array(256).fill(128);
    this._f = null; this._o = null; this._media = 0; this._ultimoGolpe = 0;
  }

  _preparar() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.an) {
      this.an = this.ctx.createAnalyser(); this.an.fftSize = 1024; this.an.smoothingTimeConstant = 0.55;
      this._f = new Uint8Array(this.an.frequencyBinCount); this._o = new Uint8Array(this.an.fftSize);
    }
  }
  _soltar() {
    if (this.nodo) { try { this.nodo.disconnect(); } catch (e) { /* ya estaba suelto */ } this.nodo = null; }
    if (this.flujo) { this.flujo.getTracks().forEach(t => t.stop()); this.flujo = null; }
    if (this.el) { this.el.pause(); URL.revokeObjectURL(this.el.src); this.el = null; }
    try { this.an && this.an.disconnect(); } catch (e) { /* idem */ }
  }

  async microfono() {
    this._preparar(); this._soltar();
    this.flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    this.nodo = this.ctx.createMediaStreamSource(this.flujo);
    this.nodo.connect(this.an);            // el micrófono no va a los parlantes: se acoplaría
    this.on = true; this.fuente = 'mic';
  }

  async archivo(file) {
    this._preparar(); this._soltar();
    this.el = new Audio(URL.createObjectURL(file)); this.el.loop = true;
    this.nodo = this.ctx.createMediaElementSource(this.el);
    this.nodo.connect(this.an); this.an.connect(this.ctx.destination);
    await this.el.play();
    this.on = true; this.fuente = 'archivo';
  }

  apagar() {
    this._soltar(); this.on = false; this.fuente = null;
    for (const k in this.b) this.b[k] = 0;
    this.fft.fill(0); this.onda.fill(128);
  }

  /** Llamar una vez por cuadro. Devuelve las bandas (0..1). */
  leer(ahora) {
    if (!this.on) return this.b;
    const an = this.an, f = this._f;
    an.getByteFrequencyData(f); an.getByteTimeDomainData(this._o);
    this.fft.set(f.subarray(0, 256));
    for (let i = 0; i < 256; i++) this.onda[i] = this._o[i * 4];
    const hzPorBin = (this.ctx.sampleRate / 2) / f.length;
    let grave = 0;
    for (const banda of BANDAS) {
      if (banda.k === 'pulso') continue;
      const i0 = Math.max(0, Math.floor(banda.de / hzPorBin)), i1 = Math.min(f.length - 1, Math.ceil(banda.a / hzPorBin));
      let s = 0; for (let i = i0; i <= i1; i++) s += f[i];
      const crudo = (s / (i1 - i0 + 1)) / 255;
      if (banda.k === 'graves') grave = crudo;
      this.pico[banda.k] = Math.max(crudo, this.pico[banda.k] * 0.995, 0.08);
      const norm = Math.min(1, crudo / this.pico[banda.k]);
      this.b[banda.k] += (norm - this.b[banda.k]) * 0.35;
    }
    // pulso: el grave salta por encima de su promedio reciente
    this._media += (grave - this._media) * 0.06;
    if (grave > this._media * 1.32 && grave > 0.1 && ahora - this._ultimoGolpe > 170) { this.b.pulso = 1; this._ultimoGolpe = ahora; }
    else this.b.pulso *= 0.86;
    return this.b;
  }
}
