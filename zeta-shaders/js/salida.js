// salida.js — todo lo que sale de ZETA SHADERS: imagen, video en loop,
// grabación en vivo, página HTML suelta y enlace para compartir.

import { medida } from './motor.js';

export function bajar(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const bajarTexto = (texto, nombre, tipo = 'text/plain') => bajar(new Blob([texto], { type: tipo }), nombre);

export const FORMATOS = [
  { k: 'pantalla', l: 'como la pantalla' },
  { k: '1920x1080', l: '16:9 · 1920 × 1080' },
  { k: '1080x1920', l: '9:16 · 1080 × 1920' },
  { k: '1080x1080', l: '1:1 · 1080 × 1080' },
  { k: '3840x2160', l: '4K · 3840 × 2160' },
];
export function tamano(formato, canvas, maxPx = 2.1e6) {
  if (formato && formato !== 'pantalla') { const [w, h] = formato.split('x').map(Number); return { w, h }; }
  const asp = canvas.clientWidth / Math.max(1, canvas.clientHeight), h = Math.sqrt(maxPx / asp);
  return { w: Math.round(h * asp) & ~1, h: Math.round(h) & ~1 };
}

// ───────── imagen ─────────
export async function png(c, formato) {
  const prog = c.prog();
  if (prog.conEstado) {       // una simulación no se puede recalcular a otro tamaño: sale lo que hay en pantalla
    return new Promise(res => c.canvas.toBlob(b => res({ blob: b, nota: 'Salió al tamaño de pantalla: este shader guarda memoria entre cuadros y no se puede recalcular más grande.' }), 'image/png'));
  }
  const t = tamano(formato, c.canvas, 8.3e6);
  const img = c.motor.foto(prog, t.w, t.h, c.tiempo());
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').putImageData(img, 0, 0);
  return new Promise(res => cv.toBlob(b => res({ blob: b, nota: img.width + ' × ' + img.height }), 'image/png'));
}

// ───────── grabación en vivo (WebM) ─────────
// Chrome no escribe la duración en los WebM de MediaRecorder y Premiere/AE no
// pueden recorrerlos. Esto agrega Duration en Segment→Info cuando es seguro.
async function arreglarDuracion(blob, ms) {
  try {
    const u8 = new Uint8Array(await blob.arrayBuffer()); let pos = 0;
    const rv = keep => {
      if (pos >= u8.length) return null; const f = u8[pos]; if (!f) return null;
      let len = 1; for (let m = 0x80; !(f & m); m >>= 1) len++;
      if (len > 8 || pos + len > u8.length) return null;
      let val = keep ? f : f & (0xFF >> len), unos = !keep && val === (0xFF >> len);
      for (let i = 1; i < len; i++) { val = val * 256 + u8[pos + i]; if (u8[pos + i] !== 0xFF) unos = false; }
      pos += len; return { val, len, desconocido: unos && !keep };
    };
    let segC = -1, segDesc = false;
    while (pos < u8.length) { const id = rv(true); if (!id) return blob; const sz = rv(false); if (!sz) return blob;
      if (id.val === 0x18538067) { segC = pos; segDesc = sz.desconocido; break; } pos += sz.val; }
    if (segC < 0 || !segDesc) return blob;
    pos = segC; let infoId = -1, infoC = -1, infoSz = 0;
    while (pos < u8.length) { const ip = pos, id = rv(true); if (!id) return blob;
      const sz = rv(false); if (!sz || sz.desconocido) return blob;
      if (id.val === 0x114D9B74 || id.val === 0x1F43B675) return blob;
      if (id.val === 0x1549A966) { infoId = ip; infoC = pos; infoSz = sz.val; break; } pos += sz.val; }
    if (infoC < 0) return blob;
    pos = infoC; let escala = 1e6;
    while (pos < infoC + infoSz) { const id = rv(true); if (!id) return blob; const sz = rv(false); if (!sz) return blob;
      if (id.val === 0x4489) return blob;
      if (id.val === 0x2AD7B1) { let v = 0; for (let i = 0; i < sz.val; i++) v = v * 256 + u8[pos + i]; if (v) escala = v; } pos += sz.val; }
    const dur = new Uint8Array(11); dur[0] = 0x44; dur[1] = 0x89; dur[2] = 0x88;
    new DataView(dur.buffer).setFloat64(3, ms * 1e6 / escala);
    const ns = infoSz + 11, sv = new Uint8Array(8); sv[0] = 0x01;
    for (let i = 7, v = ns; i >= 1; i--) { sv[i] = v & 0xFF; v = Math.floor(v / 256); }
    return new Blob([u8.slice(0, infoId + 4), sv, u8.slice(infoC, infoC + infoSz), dur, u8.slice(infoC + infoSz)], { type: blob.type || 'video/webm' });
  } catch (e) { return blob; }
}

/** Empieza a grabar el canvas. Devuelve { parar() → Promise<Blob> }. */
export function grabar(canvas) {
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('Este navegador no puede grabar el canvas.');
  const flujo = canvas.captureStream(60), trozos = [], t0 = performance.now();
  const rec = new MediaRecorder(flujo, { mimeType: mime, videoBitsPerSecond: 14e6 });
  rec.ondataavailable = e => { if (e.data.size) trozos.push(e.data); };
  rec.start(1000);
  return {
    parar: () => new Promise(res => {
      rec.onstop = async () => { flujo.getTracks().forEach(t => t.stop()); res(await arreglarDuracion(new Blob(trozos, { type: 'video/webm' }), performance.now() - t0)); };
      rec.stop();
    }),
  };
}

// ───────── MP4 en loop sin salto ─────────
// Render fuera de tiempo real, cuadro por cuadro, así cada uno cae en su
// instante exacto. El loop cierra por fundido: los últimos K cuadros se
// mezclan con los K primeros (guardados), y el archivo repite sin corte.
// Sirve igual para shaders con memoria, porque los cuadros se hacen en orden.
const ceder = () => new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

export async function mp4(c, { formato, segundos, alAvance }) {
  if (!('VideoEncoder' in window)) throw new Error('Este navegador no tiene WebCodecs. Probá en Chrome o Edge.');
  let MX;
  try { MX = await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5/+esm'); }
  catch (e) { throw new Error('No pude bajar el armador de MP4 (¿sin conexión?).'); }
  const prog = c.prog(), fps = 30, N = Math.round(segundos * fps), K = Math.min(Math.floor(N / 2), 20);
  let t = tamano(formato, c.canvas);
  if (t.w * t.h > 8.3e6) t = { w: 3840, h: 2160 };
  const W = t.w & ~1, H = t.h & ~1, canvas = c.canvas;
  let codec = null;
  for (const cd of ['avc1.640033', 'avc1.640032', 'avc1.64002a', 'avc1.640028', 'avc1.42002a', 'avc1.42001f']) {
    const s = await VideoEncoder.isConfigSupported({ codec: cd, width: W, height: H, bitrate: 14e6, framerate: fps });
    if (s.supported) { codec = cd; break; }
  }
  if (!codec) throw new Error('Este equipo no puede codificar H.264 a ' + W + ' × ' + H + '.');
  c.pausar(true);
  const antes = { w: canvas.width, h: canvas.height };
  try {
    canvas.width = W; canvas.height = H;
    const ex = document.createElement('canvas'); ex.width = W; ex.height = H;
    const x = ex.getContext('2d');
    const mux = new MX.Muxer({ target: new MX.ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
    let falla = null;
    const enc = new VideoEncoder({ output: (ch, meta) => mux.addVideoChunk(ch, meta), error: e => { falla = e; } });
    enc.configure({ codec, width: W, height: H, bitrate: W * H > 3e6 ? 40e6 : 14e6, framerate: fps });
    const T0 = c.tiempo(), dt = 1 / fps;
    const pintar = tiempo => c.motor.pintar(prog, { w: W, h: H, time: tiempo, dt });
    if (prog.conEstado) for (let k = 60; k > 0; k--) pintar(T0 - k * dt);   // que la estela ya traiga historia
    const cabeza = [];
    for (let s = 0; s < N + K; s++) {
      if (falla) throw falla;
      pintar(T0 + s * dt);
      if (s < K) { cabeza.push(await createImageBitmap(canvas)); continue; }
      x.globalAlpha = 1; x.drawImage(canvas, 0, 0);
      if (s >= N) { x.globalAlpha = (s - N) / K; x.drawImage(cabeza[s - N], 0, 0); x.globalAlpha = 1; }
      const j = s - K;
      const vf = new VideoFrame(ex, { timestamp: Math.round(j * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: j % (fps * 2) === 0 }); vf.close();
      while (enc.encodeQueueSize > 6) await ceder();
      if (s % 10 === 0) { alAvance && alAvance(s / (N + K)); await ceder(); }
    }
    await enc.flush(); mux.finalize();
    cabeza.forEach(b => b.close());
    return { blob: new Blob([mux.target.buffer], { type: 'video/mp4' }), nota: W + ' × ' + H + ' · ' + segundos + ' s' };
  } finally {
    canvas.width = antes.w; canvas.height = antes.h;
    c.pausar(false);
  }
}

// ───────── página HTML suelta ─────────
// El shader ya armado para la GPU + un reproductor mínimo. Un solo archivo,
// sin dependencias: sirve de fondo de una web o para mandárselo a alguien.
function reproductor(D) {
  var cv = document.getElementById('c'), gl = cv.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) { document.body.textContent = 'Este navegador no tiene WebGL2.'; return; }
  var f16 = !!gl.getExtension('EXT_color_buffer_float');
  function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
  var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, D.vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, D.fs));
  gl.bindAttribLocation(p, 0, 'zs_p'); gl.linkProgram(p); gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  var U = function (n) { return gl.getUniformLocation(p, n); }, W = 0, H = 0, cuadro = 0, t0 = performance.now(), antes = t0;
  var gris = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, gris);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
  function armar() {
    var d = Math.min(devicePixelRatio || 1, D.dpr || 1.5);
    W = cv.width = Math.max(2, Math.round(cv.clientWidth * d)); H = cv.height = Math.max(2, Math.round(cv.clientHeight * d)); cuadro = 0;
    D.bufs.forEach(function (b) {
      if (b.t) { b.t.forEach(function (t) { gl.deleteTexture(t); }); b.f.forEach(function (f) { gl.deleteFramebuffer(f); }); }
      b.w = b.wa || Math.max(1, Math.round(W * b.wr)); b.h = b.ha || Math.max(1, Math.round(H * b.hr)); b.i = 0; b.t = []; b.f = [];
      for (var k = 0; k < 2; k++) {
        var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); var fl = b.fl && f16;
        gl.texImage2D(gl.TEXTURE_2D, 0, fl ? gl.RGBA16F : gl.RGBA8, b.w, b.h, 0, gl.RGBA, fl ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        var fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        b.t.push(t); b.f.push(fb);
      }
    });
  }
  function cuadroNuevo(ahora) {
    requestAnimationFrame(cuadroNuevo);
    var d = Math.min(devicePixelRatio || 1, D.dpr || 1.5);
    if (Math.max(2, Math.round(cv.clientWidth * d)) !== W || Math.max(2, Math.round(cv.clientHeight * d)) !== H) armar();
    gl.uniform1f(U('TIME'), (ahora - t0) / 1000); gl.uniform1f(U('TIMEDELTA'), (ahora - antes) / 1000); antes = ahora;
    gl.uniform1i(U('FRAMEINDEX'), cuadro++);
    var f = new Date(); gl.uniform4f(U('DATE'), f.getFullYear(), f.getMonth() + 1, f.getDate(), f.getHours() * 3600 + f.getMinutes() * 60 + f.getSeconds());
    var u = 0;
    D.ins.forEach(function (i) {
      var l = U(i.n); if (!l) return;
      if (i.t === 'f') gl.uniform1f(l, i.v); else if (i.t === 'i') gl.uniform1i(l, i.v);
      else if (i.t === '4') gl.uniform4fv(l, i.v); else if (i.t === '2') gl.uniform2fv(l, i.v);
      else { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, gris); gl.uniform1i(l, u); u++; }
    });
    D.bufs.forEach(function (b, k) { b.u = u + k; gl.uniform1i(U(b.n), b.u); gl.uniform2f(U('zsT_' + b.n), b.w, b.h); });
    D.pases.forEach(function (n, i) {
      var b = n === null ? null : D.bufs[n];
      gl.bindFramebuffer(gl.FRAMEBUFFER, b ? b.f[1 - b.i] : null); gl.viewport(0, 0, b ? b.w : W, b ? b.h : H);
      gl.uniform2f(U('RENDERSIZE'), b ? b.w : W, b ? b.h : H); gl.uniform1i(U('PASSINDEX'), i);
      D.bufs.forEach(function (x) { gl.activeTexture(gl.TEXTURE0 + x.u); gl.bindTexture(gl.TEXTURE_2D, x.t[x.i]); });
      gl.drawArrays(gl.TRIANGLES, 0, 3); if (b) b.i = 1 - b.i;
    });
  }
  armar(); requestAnimationFrame(cuadroNuevo);
}

const VS_SUELTO = {
  es1: 'attribute vec2 zs_p;varying vec2 isf_FragNormCoord;void main(){isf_FragNormCoord=zs_p*0.5+0.5;gl_Position=vec4(zs_p,0.0,1.0);}',
  es3: '#version 300 es\nin vec2 zs_p;out vec2 isf_FragNormCoord;void main(){isf_FragNormCoord=zs_p*0.5+0.5;gl_Position=vec4(zs_p,0.0,1.0);}',
};

export function html(prog, vals, titulo) {
  const nombres = Object.keys(prog.bufs);
  const D = {
    vs: VS_SUELTO[prog.modo], fs: prog.fragmento, dpr: 1.5,
    ins: prog.inputs.map(i => {
      const v = vals[i.NAME];
      if (i.TYPE === 'float') return { n: i.NAME, t: 'f', v: +v || 0 };
      if (i.TYPE === 'long') return { n: i.NAME, t: 'i', v: Math.round(+v || 0) };
      if (i.TYPE === 'bool' || i.TYPE === 'event') return { n: i.NAME, t: 'i', v: v ? 1 : 0 };
      if (i.TYPE === 'color') return { n: i.NAME, t: '4', v };
      if (i.TYPE === 'point2D') return { n: i.NAME, t: '2', v };
      return { n: i.NAME, t: 's' };
    }),
    bufs: nombres.map(n => {
      const b = prog.bufs[n], fijo = e => e !== null && e !== undefined && !/\$/.test(String(e));
      return { n, fl: b.flotante, wr: medida(b.wExp, 1000, 1000, 1000) / 1000, hr: medida(b.hExp, 1000, 1000, 1000) / 1000,
        wa: fijo(b.wExp) ? medida(b.wExp, 1, 1, 0) : 0, ha: fijo(b.hExp) ? medida(b.hExp, 1, 1, 0) : 0 };
    }),
    pases: prog.pases.map(p => p.TARGET ? nombres.indexOf(p.TARGET) : null),
  };
  const datos = JSON.stringify(D).replace(/<\//g, '<\\/').replace(new RegExp('[' + String.fromCharCode(0x2028, 0x2029) + ']', 'g'), c => '\\u' + c.charCodeAt(0).toString(16));
  const t = String(titulo || 'ZETA SHADERS').replace(/[<>&]/g, '');
  return '<!doctype html>\n<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n<title>' + t +
    '</title>\n<!-- hecho con ZETA SHADERS · hg-vl.com -->\n<style>html,body{margin:0;height:100%;background:#000}canvas{display:block;width:100vw;height:100vh}</style></head>\n<body><canvas id="c"></canvas>\n<script>\n(' +
    reproductor.toString() + ')(' + datos + ');\n</' + 'script>\n</body></html>\n';
}

// ───────── enlace ─────────
const b64url = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const deB64url = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

export async function empacar(obj) {
  const crudo = new TextEncoder().encode(JSON.stringify(obj));
  if ('CompressionStream' in window) {
    const buf = await new Response(new Blob([crudo]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return 'z.' + b64url(new Uint8Array(buf));
  }
  return 'j.' + b64url(crudo);
}
export async function desempacar(s) {
  const tipo = s.slice(0, 2), u8 = deB64url(s.slice(2));
  if (u8.length > 400000) throw new Error('enlace demasiado grande');
  if (tipo === 'j.') return JSON.parse(new TextDecoder().decode(u8));
  if (tipo !== 'z.') throw new Error('enlace desconocido');
  const buf = await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  if (buf.byteLength > 2e6) throw new Error('enlace demasiado grande');
  return JSON.parse(new TextDecoder().decode(buf));
}
