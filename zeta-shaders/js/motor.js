// motor.js — el motor de ZETA SHADERS. Corre ISF en WebGL2 sin librerías:
// varios pases, búferes que persisten entre cuadros (estelas, simulaciones),
// entradas de imagen/video/cámara y audio como textura.
//
// Un shader se intenta primero como GLSL ES 1.00 (el dialecto de ISF, el que
// leen VDMX y Resolume). Si no compila así, se prueba como ES 3.00: eso deja
// pegar código moderno de Shadertoy sin tocarlo, y `prog.modo` avisa cuál fue.

import { leerHeader } from './isf.js';

export const TIPO_GLSL = {
  float: 'float', bool: 'bool', long: 'int', event: 'bool', color: 'vec4',
  point2D: 'vec2', image: 'sampler2D', audio: 'sampler2D', audioFFT: 'sampler2D',
};
const ES_TEXTURA = t => t === 'image' || t === 'audio' || t === 'audioFFT';

const VS = {
  es1: 'attribute vec2 zs_p;varying vec2 isf_FragNormCoord;void main(){isf_FragNormCoord=zs_p*0.5+0.5;gl_Position=vec4(zs_p,0.0,1.0);}',
  es3: '#version 300 es\nin vec2 zs_p;out vec2 isf_FragNormCoord;void main(){isf_FragNormCoord=zs_p*0.5+0.5;gl_Position=vec4(zs_p,0.0,1.0);}',
};

/** Lo que el motor le antepone al código del usuario. Devuelve { codigo, antes } (renglones agregados). */
export function armarFragmento(src, inputs, bufs, modo) {
  let pre = modo === 'es3'
    ? '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n#define varying in\n#define texture2D texture\n#define gl_FragColor zs_FragColor\nout vec4 zs_FragColor;\nin vec2 isf_FragNormCoord;\n'
    : 'precision highp float;\nprecision highp int;\nvarying vec2 isf_FragNormCoord;\n';
  pre += 'uniform vec2 RENDERSIZE;\nuniform float TIME;\nuniform float TIMEDELTA;\nuniform int FRAMEINDEX;\nuniform int PASSINDEX;\nuniform vec4 DATE;\n';
  pre += '#define vv_FragNormCoord isf_FragNormCoord\n';
  pre += 'vec4 zsPix(sampler2D s, vec2 tam, vec2 px){ return texture2D(s, px/tam); }\n';
  for (const i of inputs) {
    pre += 'uniform ' + TIPO_GLSL[i.TYPE] + ' ' + i.NAME + ';\n';
    if (ES_TEXTURA(i.TYPE)) pre += 'uniform vec2 zsT_' + i.NAME + ';\n';
  }
  for (const n of bufs) pre += 'uniform sampler2D ' + n + ';\nuniform vec2 zsT_' + n + ';\n';
  const cuerpo = src
    .replace(/^[ \t]*#version[^\n]*/gm, '')
    .replace(/\bIMG_THIS_NORM_PIXEL\s*\(\s*(\w+)\s*\)/g, 'texture2D($1, isf_FragNormCoord)')
    .replace(/\bIMG_THIS_PIXEL\s*\(\s*(\w+)\s*\)/g, 'texture2D($1, isf_FragNormCoord)')
    .replace(/\bIMG_NORM_PIXEL\s*\(/g, 'texture2D(')
    .replace(/\bIMG_PIXEL\s*\(\s*(\w+)\s*,/g, 'zsPix($1, zsT_$1,')
    .replace(/\bIMG_SIZE\s*\(\s*(\w+)\s*\)/g, 'zsT_$1');
  return { codigo: pre + cuerpo, antes: pre.split('\n').length - 1 };
}

function leerErrores(log, antes) {
  const out = [];
  for (const l of String(log || '').split('\n')) {
    const m = /ERROR:\s*\d+:(\d+):\s*(.*)/.exec(l);
    if (m) out.push({ linea: Math.max(1, +m[1] - antes), msg: m[2].trim() });
    else if (l.trim() && !/^\s*WARNING/.test(l) && l.trim().length > 1) out.push({ linea: 0, msg: l.trim() });
  }
  return out;
}

// "$WIDTH/2", "floor($HEIGHT*0.5)"… solo números, operadores y cinco funciones.
export function medida(exp, W, H, porDefecto) {
  if (exp === undefined || exp === null || exp === '') return porDefecto;
  if (typeof exp === 'number') return Math.max(1, Math.min(8192, Math.round(exp)));
  const s = String(exp).replace(/\$WIDTH/g, String(W)).replace(/\$HEIGHT/g, String(H));
  if (s.length > 80 || !/^[\d\s+\-*/().,]*$/.test(s.replace(/\b(floor|ceil|round|min|max)\b/g, ''))) return porDefecto;
  try {
    const v = Function('floor', 'ceil', 'round', 'min', 'max', '"use strict";return (' + s + ');')(Math.floor, Math.ceil, Math.round, Math.min, Math.max);
    return Number.isFinite(v) ? Math.max(1, Math.min(8192, Math.round(v))) : porDefecto;
  } catch (e) { return porDefecto; }
}

export function valorInicial(i) {
  const d = i.DEFAULT;
  switch (i.TYPE) {
    case 'float': return Number.isFinite(+d) && d !== null && d !== undefined ? +d
      : (Number.isFinite(+i.MIN) && Number.isFinite(+i.MAX) && i.MIN !== undefined ? (+i.MIN + +i.MAX) / 2 : 0.5);
    case 'long': return Number.isFinite(+d) && d !== undefined ? Math.round(+d) : (Array.isArray(i.VALUES) && i.VALUES.length ? +i.VALUES[0] : 0);
    case 'bool': return !!(+d || d === true);
    case 'event': return false;
    case 'color': return Array.isArray(d) && d.length >= 3 ? [+d[0], +d[1], +d[2], d[3] === undefined ? 1 : +d[3]] : [1, 1, 1, 1];
    case 'point2D': return Array.isArray(d) && d.length >= 2 ? [+d[0], +d[1]] : (Array.isArray(i.MAX) ? [0.5, 0.5] : [0, 0]);
    default: return null;
  }
}

export class Motor {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('sin-webgl2');
    this.flotante = !!gl.getExtension('EXT_color_buffer_float');
    this.maxTam = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    this._vs = {};
    this.fuentes = new Map();   // nombre de input image → { tex, w, h, el, vivo }
    this._carta();
    this._audio();
    this._copia = null;
  }

  // ───────── compilar ─────────
  _shader(tipo, codigo) {
    const gl = this.gl, sh = gl.createShader(tipo);
    gl.shaderSource(sh, codigo); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'no compiló'; gl.deleteShader(sh);
      return { log };
    }
    return { sh };
  }

  _enlazar(src, inputs, bufs, modo) {
    const gl = this.gl;
    if (!this._vs[modo]) this._vs[modo] = this._shader(gl.VERTEX_SHADER, VS[modo]).sh;
    const f = armarFragmento(src, inputs, bufs, modo);
    const fs = this._shader(gl.FRAGMENT_SHADER, f.codigo);
    if (fs.log) return { errores: leerErrores(fs.log, f.antes) };
    const p = gl.createProgram();
    gl.attachShader(p, this._vs[modo]); gl.attachShader(p, fs.sh);
    gl.bindAttribLocation(p, 0, 'zs_p');
    gl.linkProgram(p);
    gl.deleteShader(fs.sh);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p) || 'no enlazó'; gl.deleteProgram(p);
      return { errores: [{ linea: 0, msg: log.trim() }] };
    }
    return { p, fragmento: f.codigo };
  }

  /** src (ISF) → { ok:true, prog } | { ok:false, errores:[{linea,msg}] } */
  compilar(src) {
    const gl = this.gl;
    const cab = leerHeader(src);
    if (cab.error) return { ok: false, errores: [{ linea: cab.linea || 1, msg: 'El encabezado no es JSON válido: ' + cab.error }] };
    const h = cab.json || {};
    const nombres = new Set();
    const inputs = (Array.isArray(h.INPUTS) ? h.INPUTS : []).filter(i => {
      if (!i || typeof i.NAME !== 'string' || !/^[A-Za-z_]\w*$/.test(i.NAME) || !TIPO_GLSL[i.TYPE] || nombres.has(i.NAME)) return false;
      nombres.add(i.NAME); return true;
    });
    const pases = (Array.isArray(h.PASSES) && h.PASSES.length ? h.PASSES : [{}]).slice(0, 24).map(p => (p && typeof p === 'object') ? p : {});
    const bufs = {};
    for (const p of pases) {
      const n = p.TARGET;
      if (typeof n !== 'string' || !/^[A-Za-z_]\w*$/.test(n) || nombres.has(n)) { delete p.TARGET; continue; }
      const b = bufs[n] || (bufs[n] = { nombre: n, persistente: false, flotante: false, wExp: null, hExp: null, w: 0, h: 0, tex: [null, null], fbo: [null, null], i: 0 });
      b.persistente = b.persistente || !!(+p.PERSISTENT || p.PERSISTENT === true);
      b.flotante = b.flotante || !!(+p.FLOAT || p.FLOAT === true);
      if (p.WIDTH !== undefined) b.wExp = p.WIDTH;
      if (p.HEIGHT !== undefined) b.hExp = p.HEIGHT;
    }
    const nb = Object.keys(bufs);
    let r = this._enlazar(src, inputs, nb, 'es1'), modo = 'es1';
    if (!r.p) {
      const r3 = this._enlazar(src, inputs, nb, 'es3');
      if (r3.p) { r = r3; modo = 'es3'; }
      else return { ok: false, errores: (r3.errores.length < r.errores.length ? r3 : r).errores };
    }
    const u = n => gl.getUniformLocation(r.p, n);
    const prog = {
      src, header: h, inputs, pases, bufs, p: r.p, modo, fragmento: r.fragmento,
      conEstado: nb.some(n => bufs[n].persistente), frame: 0, vals: {}, w: 0, h: 0,
      loc: { RENDERSIZE: u('RENDERSIZE'), TIME: u('TIME'), TIMEDELTA: u('TIMEDELTA'), FRAMEINDEX: u('FRAMEINDEX'), PASSINDEX: u('PASSINDEX'), DATE: u('DATE') },
      li: {}, lt: {},
    };
    for (const i of inputs) {
      prog.li[i.NAME] = u(i.NAME);
      if (ES_TEXTURA(i.TYPE)) prog.lt[i.NAME] = u('zsT_' + i.NAME);
      else prog.vals[i.NAME] = valorInicial(i);
    }
    for (const n of nb) { prog.li[n] = u(n); prog.lt[n] = u('zsT_' + n); }
    return { ok: true, prog };
  }

  liberar(prog) {
    if (!prog) return;
    const gl = this.gl;
    gl.deleteProgram(prog.p);
    for (const b of Object.values(prog.bufs)) for (let k = 0; k < 2; k++) { if (b.tex[k]) gl.deleteTexture(b.tex[k]); if (b.fbo[k]) gl.deleteFramebuffer(b.fbo[k]); }
  }

  // ───────── búferes ─────────
  _ajustar(prog, W, H) {
    if (prog.w === W && prog.h === H) return;
    const gl = this.gl;
    prog.w = W; prog.h = H; prog.frame = 0;
    for (const b of Object.values(prog.bufs)) {
      const w = medida(b.wExp, W, H, W), h = medida(b.hExp, W, H, H);
      const f16 = b.flotante && this.flotante;
      for (let k = 0; k < 2; k++) {
        if (b.tex[k]) gl.deleteTexture(b.tex[k]);
        if (b.fbo[k]) gl.deleteFramebuffer(b.fbo[k]);
        const t = b.tex[k] = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, f16 ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, f16 ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const fb = b.fbo[k] = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      }
      b.w = w; b.h = h; b.i = 0;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Vacía los búferes y vuelve al cuadro 0 (las simulaciones arrancan de nuevo). */
  reiniciar(prog) { if (prog) { const w = prog.w, h = prog.h; prog.w = prog.h = 0; if (w) this._ajustar(prog, w, h); } }

  // ───────── entradas de imagen ─────────
  _textura(el, repetir) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repetir ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repetir ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return t;
  }

  // Carta de ajuste: lo que ve un shader de imagen hasta que le cargás algo.
  _carta() {
    const c = document.createElement('canvas'); c.width = 640; c.height = 360;
    const x = c.getContext('2d');
    const barras = ['#ededed', '#e8e337', '#3fd6e0', '#48d957', '#d94fd0', '#e0453a', '#3b4fe0'];
    barras.forEach((col, i) => { x.fillStyle = col; x.fillRect(i * 640 / 7, 0, 640 / 7 + 1, 250); });
    const g = x.createLinearGradient(0, 0, 640, 0); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff');
    x.fillStyle = g; x.fillRect(0, 250, 640, 50);
    x.fillStyle = '#000'; x.fillRect(0, 300, 640, 60);
    x.fillStyle = '#9e7aff'; x.beginPath(); x.arc(320, 150, 70, 0, 7); x.fill();
    x.fillStyle = '#000'; x.font = '700 30px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('ZETA', 320, 152);
    x.fillStyle = '#fff'; x.font = '500 17px system-ui,sans-serif';
    x.fillText('cargá una imagen, un video o la cámara', 320, 331);
    this.carta = { tex: this._textura(c, true), w: 640, h: 360 };
  }

  /** el: <img>, <video>, <canvas> o null para volver a la carta de ajuste. */
  ponerImagen(nombre, el) {
    const gl = this.gl, vieja = this.fuentes.get(nombre);
    if (vieja) { gl.deleteTexture(vieja.tex); this.fuentes.delete(nombre); }
    if (!el) return;
    const vivo = el instanceof HTMLVideoElement;
    const w = el.videoWidth || el.naturalWidth || el.width || 2, h = el.videoHeight || el.naturalHeight || el.height || 2;
    this.fuentes.set(nombre, { tex: this._textura(vivo && el.readyState < 2 ? this._vacio() : el, true), w, h, el, vivo });
  }
  _vacio() { const c = document.createElement('canvas'); c.width = c.height = 2; return c; }

  _refrescar() {
    const gl = this.gl;
    for (const f of this.fuentes.values()) {
      if (!f.vivo || f.el.readyState < 2) continue;
      gl.bindTexture(gl.TEXTURE_2D, f.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.el);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      f.w = f.el.videoWidth || f.w; f.h = f.el.videoHeight || f.h;
    }
  }

  // ───────── audio como textura (audioFFT = espectro, audio = onda) ─────────
  _audio() {
    const gl = this.gl;
    this.audioN = 256;
    const hacer = () => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.audioN, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(this.audioN));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.texFFT = hacer(); this.texOnda = hacer();
  }
  ponerAudio(fft, onda) {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (fft) { gl.bindTexture(gl.TEXTURE_2D, this.texFFT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.audioN, 1, gl.RED, gl.UNSIGNED_BYTE, fft.subarray(0, this.audioN)); }
    if (onda) { gl.bindTexture(gl.TEXTURE_2D, this.texOnda); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.audioN, 1, gl.RED, gl.UNSIGNED_BYTE, onda.subarray(0, this.audioN)); }
  }

  // ───────── pintar ─────────
  /** o: { w, h, time, dt, destino? (framebuffer) } */
  pintar(prog, o) {
    const gl = this.gl, W = o.w, H = o.h;
    this._ajustar(prog, W, H);
    if (!o.sinRefresco) this._refrescar();
    gl.useProgram(prog.p);
    const L = prog.loc;
    gl.uniform1f(L.TIME, o.time); gl.uniform1f(L.TIMEDELTA, o.dt || 0); gl.uniform1i(L.FRAMEINDEX, prog.frame);
    const d = new Date();
    gl.uniform4f(L.DATE, d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
    let unidad = 0;
    for (const i of prog.inputs) {
      const l = prog.li[i.NAME], v = prog.vals[i.NAME];
      switch (i.TYPE) {
        case 'float': if (l) gl.uniform1f(l, +v || 0); break;
        case 'long': if (l) gl.uniform1i(l, Math.round(+v || 0)); break;
        case 'bool': case 'event': if (l) gl.uniform1i(l, v ? 1 : 0); break;
        case 'color': if (l && v) gl.uniform4f(l, v[0], v[1], v[2], v[3]); break;
        case 'point2D': if (l && v) gl.uniform2f(l, v[0], v[1]); break;
        default: {
          let tex, tw, th;
          if (i.TYPE === 'image') { const f = this.fuentes.get(i.NAME) || this.carta; tex = f.tex; tw = f.w; th = f.h; }
          else { tex = i.TYPE === 'audioFFT' ? this.texFFT : this.texOnda; tw = this.audioN; th = 1; }
          gl.activeTexture(gl.TEXTURE0 + unidad); gl.bindTexture(gl.TEXTURE_2D, tex);
          if (l) gl.uniform1i(l, unidad);
          if (prog.lt[i.NAME]) gl.uniform2f(prog.lt[i.NAME], tw, th);
          unidad++;
        }
      }
    }
    const bufs = Object.values(prog.bufs);
    bufs.forEach((b, k) => { b.unidad = unidad + k; if (prog.li[b.nombre]) gl.uniform1i(prog.li[b.nombre], b.unidad); if (prog.lt[b.nombre]) gl.uniform2f(prog.lt[b.nombre], b.w, b.h); });
    let ultimo = null;
    prog.pases.forEach((pase, n) => {
      const b = pase.TARGET ? prog.bufs[pase.TARGET] : null;
      const pw = b ? b.w : W, ph = b ? b.h : H;
      gl.bindFramebuffer(gl.FRAMEBUFFER, b ? b.fbo[1 - b.i] : (o.destino || null));
      gl.viewport(0, 0, pw, ph);
      gl.uniform2f(L.RENDERSIZE, pw, ph); gl.uniform1i(L.PASSINDEX, n);
      for (const x of bufs) { gl.activeTexture(gl.TEXTURE0 + x.unidad); gl.bindTexture(gl.TEXTURE_2D, x.tex[x.i]); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (b) b.i = 1 - b.i;
      ultimo = b;
    });
    if (ultimo) this._copiar(ultimo.tex[ultimo.i], o.destino || null, W, H);   // ningún pase iba a pantalla
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const i of prog.inputs) if (i.TYPE === 'event') prog.vals[i.NAME] = false;
    prog.frame++;
  }

  _copiar(tex, destino, W, H) {
    const gl = this.gl;
    if (!this._copia) {
      const fs = this._shader(gl.FRAGMENT_SHADER, 'precision highp float;varying vec2 isf_FragNormCoord;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,isf_FragNormCoord).rgb,1.0);}').sh;
      if (!this._vs.es1) this._vs.es1 = this._shader(gl.VERTEX_SHADER, VS.es1).sh;
      const p = gl.createProgram(); gl.attachShader(p, this._vs.es1); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, 'zs_p'); gl.linkProgram(p);
      this._copia = { p, t: gl.getUniformLocation(p, 't') };
    }
    gl.useProgram(this._copia.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, destino); gl.viewport(0, 0, W, H);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(this._copia.t, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ───────── fotos fuera de pantalla ─────────
  /** Renderiza a w×h sin tocar el canvas. `pasos` cuadros previos para shaders con estado. → ImageData */
  foto(prog, w, h, time, pasos = 1) {
    const gl = this.gl;
    w = Math.max(2, Math.min(this.maxTam, Math.round(w))); h = Math.max(2, Math.min(this.maxTam, Math.round(h)));
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const dt = 1 / 30;
    for (let k = pasos - 1; k >= 0; k--) this.pintar(prog, { w, h, time: time - k * dt, dt, destino: fb, sinRefresco: k > 0 });
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const px = new Uint8ClampedArray(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb); gl.deleteTexture(t);
    const fila = w * 4, tmp = new Uint8ClampedArray(fila);
    for (let y = 0; y < h >> 1; y++) {       // readPixels viene de abajo hacia arriba
      const a = y * fila, b = (h - 1 - y) * fila;
      tmp.set(px.subarray(a, a + fila)); px.copyWithin(a, b, b + fila); px.set(tmp, b);
    }
    for (let k = 3; k < px.length; k += 4) px[k] = 255;
    return new ImageData(px, w, h);
  }

  /** Compila aparte, saca una foto chica y libera. null si no compila. */
  miniatura(src, vals, w, h, time, pasos) {
    const r = this.compilar(src);
    if (!r.ok) return null;
    Object.assign(r.prog.vals, vals || {});
    const img = this.foto(r.prog, w, h, time, r.prog.conEstado ? (pasos || 24) : 1);
    this.liberar(r.prog);
    return img;
  }
}
