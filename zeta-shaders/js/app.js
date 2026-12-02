// app.js — ZETA SHADERS. Un solo documento (un shader ISF) al que se llega
// por cuatro caminos: la forja (receta), el código, la IA y la biblioteca.
// Los controles, el audio y la salida trabajan sobre ese documento sin
// importar de dónde vino.

import { Motor, valorInicial } from './motor.js';
import * as ISF from './isf.js';
import * as F from './forja.js';
import { crearEditor } from './editor.js';
import { Oido, BANDAS, bandaSugerida } from './audio.js';
import * as IA from './ia.js';
import * as S from './salida.js';
import { PIEZAS } from './biblioteca.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clon = x => JSON.parse(JSON.stringify(x));
const sinEspacios = s => s.replace(/\s+/g, '');
const escapar = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sinTilde = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const slug = s => sinTilde(s || 'shader').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'shader';

const lienzo = $('#lienzo');
let motor;
try { motor = new Motor(lienzo); }
catch (e) { $('#sinGl').hidden = false; throw e; }

const E = {
  nombre: '', nombrePropio: false, origen: 'forja', receta: F.recetaInicial(), src: '',
  prog: null, base: {}, mapa: {}, errores: [],
  t: 0, pausa: false, fuera: false, sucio: true, calidad: 'auto',
  hist: [], hi: -1,
};
const oido = new Oido();

// ───────── avisos ─────────
function aviso(texto, tipo) {
  const el = $('#aviso'); el.textContent = texto; el.className = 'ver' + (tipo === 'mal' ? ' mal' : '');
  clearTimeout(aviso._t); aviso._t = setTimeout(() => { el.className = ''; }, tipo === 'mal' ? 5200 : 2600);
}
async function copiar(texto, listo) {
  try { await navigator.clipboard.writeText(texto); aviso(listo); }
  catch (e) { aviso('El navegador no dejó copiar al portapapeles', 'mal'); }
}

// ───────── pestañas ─────────
function abrirHoja(muelle, hoja, alternar) {
  const m = $(muelle), yaEstaba = m.dataset.hoja === hoja && !m.classList.contains('plegado');
  if (alternar && yaEstaba) { m.classList.add('plegado'); return; }
  m.classList.remove('plegado'); m.dataset.hoja = hoja;
  $$('.pestanas button', m).forEach(b => b.setAttribute('aria-selected', b.dataset.hoja === hoja));
  $$('.hoja', m).forEach(h => h.classList.toggle('viva', h.id === 'hoja-' + hoja));
  if (matchMedia('(max-width:860px)').matches) $(muelle === '#taller' ? '#mesa' : '#taller').classList.add('plegado');
  if (hoja === 'codigo') { ponerCodigoAlDia(); requestAnimationFrame(() => editor.refrescar()); }
  if (hoja === 'biblioteca') pintarPiezas();
}
for (const m of ['#taller', '#mesa']) $$(m + ' .pestanas button').forEach(b => b.addEventListener('click', () => abrirHoja(m, b.dataset.hoja, true)));

// ───────── estado y errores ─────────
function pintarEstado() {
  const el = $('#estado'), n = E.errores.length;
  el.classList.toggle('mal', n > 0);
  el.textContent = n ? (n === 1 ? '1 error' : n + ' errores') + ' en el código' : (E.pausa ? 'en pausa' : 'en vivo');
  $('#arreglarIA').hidden = n === 0;
  const p = E.prog;
  $('#notaHost').textContent = !p ? '' : p.modo === 'es3'
    ? 'Este shader usa GLSL moderno (ES 3). Corre acá y en la web; VDMX y Resolume pueden pedir ajustes.'
    : 'Dialecto ISF clásico: lo abren VDMX, Resolume y Millumin.' + (p.conEstado ? ' Usa búferes persistentes: tu host tiene que soportar ISF 2.' : '');
  $('#sCompleto').hidden = E.origen !== 'forja';
}
function listarErrores() {
  const c = $('#errores'); c.textContent = '';
  E.errores.slice(0, 12).forEach(e => {
    const b = document.createElement('button');
    b.textContent = (e.linea ? 'renglón ' + e.linea + ' — ' : '') + e.msg;
    if (e.linea) b.addEventListener('click', () => editor.irA(e.linea));
    c.appendChild(b);
  });
}
$('#estado').addEventListener('click', () => abrirHoja('#taller', 'codigo'));

// ───────── el documento ─────────
function valOk(i, v) {
  if (i.TYPE === 'float') return typeof v === 'number' && Number.isFinite(v);
  if (i.TYPE === 'long') return Number.isInteger(v);
  if (i.TYPE === 'bool') return typeof v === 'boolean';
  if (i.TYPE === 'color') return Array.isArray(v) && v.length === 4 && v.every(Number.isFinite);
  if (i.TYPE === 'point2D') return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
  return false;
}

/** Compila y adopta. o: { conservar, vals, origen } */
function usar(src, o = {}) {
  const r = motor.compilar(src);
  if (!r.ok) { E.errores = r.errores; pintarEstado(); editor.errores(r.errores); listarErrores(); return r; }
  const viejo = E.prog, nuevo = r.prog;
  for (const i of nuevo.inputs) {
    if (nuevo.vals[i.NAME] === undefined) continue;
    const a = viejo && viejo.inputs.find(x => x.NAME === i.NAME && x.TYPE === i.TYPE);
    // al editar código, una perilla que ya habías movido se queda donde estaba (salvo que le cambies el DEFAULT)
    if (o.conservar && a && E.base[i.NAME] !== undefined && JSON.stringify(a.DEFAULT) === JSON.stringify(i.DEFAULT)) nuevo.vals[i.NAME] = clon(E.base[i.NAME]);
    if (o.vals && valOk(i, o.vals[i.NAME])) nuevo.vals[i.NAME] = clon(o.vals[i.NAME]);
  }
  E.prog = nuevo; E.src = src; E.errores = []; E.base = {}; E.sucio = true;
  nMedida = 36; costo = 0;
  if (o.origen) E.origen = o.origen;
  for (const i of nuevo.inputs) if (nuevo.vals[i.NAME] !== undefined && nuevo.vals[i.NAME] !== null) E.base[i.NAME] = clon(nuevo.vals[i.NAME]);
  if (viejo) motor.liberar(viejo);
  for (const n of Object.keys(E.mapa)) if (!nuevo.inputs.some(i => i.NAME === n && i.TYPE === 'float')) delete E.mapa[n];
  if (oido.on) sugerirMapa();
  armarControles(); pintarEstado(); editor.errores([]); listarErrores();
  return r;
}

function ponerNombre(n, automatico) { E.nombre = n; $('#nombre').value = n; E.nombrePropio = !automatico; }
$('#nombre').addEventListener('change', e => { E.nombre = e.target.value.trim() || 'sin nombre'; E.nombrePropio = true; e.target.value = E.nombre; guardarLuego(); });
$('#nombre').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

/** La receta manda: genera el código y lo pone a correr. */
function forjar(receta, o = {}) {
  const src = F.codigo(receta);
  const r = usar(src, { origen: 'forja' });
  if (!r.ok) { aviso('La receta no compiló: ' + r.errores[0].msg, 'mal'); console.error(r.errores, src); return false; }
  E.receta = receta;
  ponerNombre(o.nombre || F.nombreReceta(receta), !o.nombre);
  editor.valor = src; pintarForja(); pintarEstado();
  if (!o.sinHist) apilar();
  guardarLuego();
  return true;
}

/** Código que viene de afuera de la forja: biblioteca, archivo, IA, enlace, historial. */
function abrirCodigo(crudo, o = {}) {
  let src = String(crudo), notas = [];
  if (ISF.detectar(src) !== 'isf') { const c = ISF.aISF(src, { nombre: o.nombre }); src = c.src; notas = c.notas; }
  const cab = ISF.leerHeader(src).json;
  const z = cab && F.desempaquetar(cab.ZETA);       // ¿un .fs nuestro con la receta adentro y el código intacto?
  if (z && sinEspacios(ISF.cuerpoDe(F.codigo(z))) === sinEspacios(ISF.cuerpoDe(src))) return forjar(z, o);
  const r = usar(src, { vals: o.vals, origen: 'codigo' });
  editor.valor = src;
  if (!r.ok) { E.origen = 'codigo'; pintarForja(); editor.errores(r.errores); listarErrores(); pintarEstado(); abrirHoja('#taller', 'codigo'); aviso('No compila todavía: quedó en Código para corregir', 'mal'); return false; }
  ponerNombre(o.nombre || ISF.nombreDe(src) || 'sin nombre', true);
  pintarForja(); pintarEstado();
  $('#notaCodigo').textContent = notas.length ? 'Convertido a ISF: ' + notas.join(' · ') : 'Pegá código de Shadertoy, de The Book of Shaders o GLSL suelto: se convierte a ISF solo.';
  if (!o.sinHist) apilar();
  guardarLuego();
  return true;
}

/** El shader tal como se ve ahora: valores actuales como DEFAULT y el nombre puesto. */
function fuenteFinal(o = {}) {
  let s = E.origen === 'forja' ? F.codigo(E.receta, { receta: true, ...o }) : ISF.conValores(E.src, E.base);
  const cab = ISF.leerHeader(s).json;
  if (cab && E.nombre && (E.origen !== 'forja' || E.nombrePropio) && !o.completo && cab.DESCRIPTION !== E.nombre) { cab.DESCRIPTION = E.nombre; s = ISF.conHeader(s, cab); }
  return s;
}

// ───────── historial ─────────
const foto = () => E.origen === 'forja' ? { o: 'forja', r: clon(E.receta), n: E.nombrePropio ? E.nombre : undefined } : { o: 'codigo', s: E.src, v: clon(E.base), n: E.nombre };
function restaurar(f, o = {}) {
  if (!f || typeof f !== 'object') return false;
  if (f.o === 'forja') return forjar(F.normalizar(f.r), { ...o, nombre: typeof f.n === 'string' ? f.n.slice(0, 80) : undefined });
  if (typeof f.s !== 'string' || f.s.length > 400000) return false;
  return abrirCodigo(f.s, { ...o, vals: f.v && typeof f.v === 'object' ? f.v : undefined, nombre: typeof f.n === 'string' ? f.n.slice(0, 80) : undefined });
}
function apilar() { E.hist.splice(E.hi + 1); E.hist.push(foto()); if (E.hist.length > 40) E.hist.shift(); E.hi = E.hist.length - 1; }
function histIr(d) {
  const i = E.hi + d;
  if (i < 0 || i >= E.hist.length) { aviso(d < 0 ? 'No hay más para atrás' : 'Este es el último'); return; }
  E.hi = i; restaurar(E.hist[i], { sinHist: true });
}
let tGuardar = 0, tApilar = 0;
function guardarLuego() { clearTimeout(tGuardar); tGuardar = setTimeout(() => { try { localStorage.setItem('zs_doc', JSON.stringify(foto())); } catch (e) { /* sin lugar: no es grave */ } }, 500); }
function apilarLuego() { clearTimeout(tApilar); tApilar = setTimeout(apilar, 1400); }
$('#bAtras').addEventListener('click', () => histIr(-1));
$('#bAdelante').addEventListener('click', () => histIr(1));

// ───────── editor ─────────
let tCompilar = 0, tCodigo = 0;
const editor = crearEditor($('#editor'), {
  alCambiar: () => { clearTimeout(tCompilar); tCompilar = setTimeout(compilarEditor, 420); },
  alPegar: texto => { if (texto.trim() && ISF.detectar(texto) !== 'isf') { clearTimeout(tCompilar); convertirEditor(texto); } },
  alAtajo: a => { if (a === 'compilar') { clearTimeout(tCompilar); compilarEditor(); } else guardarActual(); },
});
function convertirEditor(texto) {
  const c = ISF.aISF(texto);
  editor.valor = c.src;
  $('#notaCodigo').textContent = 'Convertido a ISF: ' + (c.notas.join(' · ') || 'sin cambios de fondo');
  aviso(c.dialecto === 'shadertoy' ? 'Era de Shadertoy: quedó en ISF' : 'GLSL convertido a ISF');
  compilarEditor();
}
function compilarEditor() {
  const src = editor.valor;
  if (src === E.src && !E.errores.length) return;
  const r = usar(src, { conservar: true, origen: 'codigo' });
  if (!r.ok) return;
  pintarForja(); pintarEstado();
  const n = ISF.nombreDe(src);
  if (n && !E.nombrePropio) ponerNombre(n, true);
  guardarLuego(); apilarLuego();
}
// En la forja el código se deriva de la receta: al mover una perilla cambian los DEFAULT.
function ponerCodigoAlDia() { if (E.origen === 'forja' && !E.errores.length) { E.src = F.codigo(E.receta); editor.valor = E.src; } }
function codigoLuego() { clearTimeout(tCodigo); tCodigo = setTimeout(() => { if ($('#taller').dataset.hoja === 'codigo') ponerCodigoAlDia(); }, 260); }

$('#masControl').addEventListener('change', e => {
  const tipo = e.target.value; e.target.value = '';
  if (!tipo) return;
  const r = ISF.agregarInput(editor.valor, tipo);
  editor.valor = r.src; compilarEditor();
  aviso('Perilla «' + r.nombre + '» agregada: usala por su nombre en el código');
});
$('#promover').addEventListener('click', () => {
  const r = ISF.promoverConstantes(editor.valor);
  if (!r.n) { aviso('No encontré ningún «const float nombre = número;» suelto'); return; }
  editor.valor = r.src; compilarEditor();
  aviso(r.n === 1 ? 'Una constante pasó a ser perilla' : r.n + ' constantes pasaron a ser perillas');
});
$('#arreglarIA').addEventListener('click', () => { abrirHoja('#taller', 'ia'); pedirIA('arreglar'); });

// ───────── forja ─────────
// Un retoque a la receta (otra familia, un efecto más) no le cambia el nombre que le pusiste.
function retocar(cambio) {
  const r = clon(E.receta); cambio(r);
  return forjar(r, { nombre: E.nombrePropio && E.origen === 'forja' ? E.nombre : undefined });
}
const elFam = $('#familias'), elFx = $('#efectos'), elTog = $('#toggles');
F.FAMILIAS.forEach((n, i) => {
  const b = document.createElement('button'); b.className = 'pastilla'; b.textContent = n; b.title = n.toLowerCase();
  b.addEventListener('click', () => retocar(r => { r.mode = i; if (r.capa.mode === i) r.capa.on = false; }));
  elFam.appendChild(b);
  $('#capaFam').add(new Option(n.toLowerCase(), i));
});
F.MEZCLAS.forEach(m => $('#capaMez').add(new Option(m.l, m.k)));
F.FX.forEach(f => {
  const b = document.createElement('button'); b.className = 'pastilla'; b.textContent = f.l;
  b.addEventListener('click', () => { retocar(r => { r.on[f.k] = !r.on[f.k]; }); if (E.receta.on[f.k] && !matchMedia('(max-width:860px)').matches) abrirHoja('#mesa', 'controles'); });
  elFx.appendChild(b);
});
[...F.TOG, { k: 'estela', l: 'estela' }].forEach(t => {
  const b = document.createElement('button'); b.className = 'pastilla'; b.textContent = t.l;
  if (t.k === 'estela') b.title = 'Cada cuadro se mezcla con el anterior. Viaja adentro del .fs.';
  b.addEventListener('click', () => retocar(r => { if (t.k === 'estela') r.fb.on = !r.fb.on; else r.tog[t.k] = !r.tog[t.k]; }));
  elTog.appendChild(b);
});
$('#capaOn').addEventListener('change', e => retocar(r => { r.capa.on = e.target.checked; if (r.capa.mode === r.mode) r.capa.mode = (r.mode + 3) % F.FAMILIAS.length; }));
$('#capaFam').addEventListener('change', e => retocar(r => { r.capa.mode = +e.target.value; r.capa.on = r.capa.mode !== r.mode; }));
$('#capaMez').addEventListener('change', e => retocar(r => { r.capa.mezcla = e.target.value; r.capa.on = r.capa.mode !== r.mode; }));

function pintarForja() {
  const r = E.receta, viva = E.origen === 'forja';
  $('#suelto').hidden = viva;
  [...elFam.children].forEach((b, i) => { b.setAttribute('aria-pressed', viva && i === r.mode); b.classList.toggle('capa', viva && r.capa.on && i === r.capa.mode); });
  [...elFx.children].forEach((b, i) => b.setAttribute('aria-pressed', viva && !!r.on[F.FX[i].k]));
  [...elTog.children].forEach((b, i) => b.setAttribute('aria-pressed', viva && (i < F.TOG.length ? !!r.tog[F.TOG[i].k] : r.fb.on)));
  $('#capaOn').checked = viva && r.capa.on; $('#capaFam').value = r.capa.mode; $('#capaMez').value = r.capa.mezcla;
  $('#capaOpc').style.opacity = r.capa.on && viva ? 1 : 0.5;
  $('#semilla').textContent = r.seed;
}

const todosMenos = g => Object.fromEntries(F.GRUPOS.map(x => [x, x !== g]));
function tirar(grupo) {
  $('#variantes').textContent = '';
  if (!grupo) return forjar(F.tirar());
  // si venías de código libre, la base es la última receta que hubo
  return forjar(F.tirar(undefined, E.receta, todosMenos(grupo)));
}
$('#generar').addEventListener('click', () => tirar());
$$('[data-dado]').forEach(b => b.addEventListener('click', () => tirar(b.dataset.dado)));
$('#mutar').addEventListener('click', () => forjar(F.mutar(E.receta, Math.random)));
$('#semilla').addEventListener('click', () => {
  const v = prompt('Semilla (un número). La misma semilla arma siempre la misma receta.', E.receta.seed);
  if (v === null) return;
  const n = parseInt(v, 10);
  if (Number.isFinite(n)) forjar(F.tirar(n)); else aviso('Eso no es un número', 'mal');
});

function ponerImagen(canvas, img) {
  canvas.width = img.width; canvas.height = img.height;
  canvas.getContext('2d').putImageData(img, 0, 0);
}
let variando = 0;
$('#variar').addEventListener('click', async () => {
  const c = $('#variantes'), turno = ++variando, base = clon(E.receta);
  c.textContent = '';
  for (let k = 0; k < 8; k++) {
    await new Promise(r => setTimeout(r, 0));
    if (turno !== variando) return;
    const r = F.mutar(base, Math.random, 0.2 + k * 0.03);
    const img = motor.miniatura(F.codigo(r), null, 320, 180, E.t + 2, 40);
    E.sucio = true;
    if (!img) continue;
    const b = document.createElement('button'); b.className = 'mini';
    const cv = document.createElement('canvas'); ponerImagen(cv, img);
    b.append(cv); b.title = 'Quedarme con esta';
    b.addEventListener('click', () => forjar(r));
    c.appendChild(b);
  }
});

// ───────── controles ─────────
const fmt = (v, paso, rango) => paso >= 1 ? String(Math.round(v)) : (+v).toFixed(rango < 0.5 ? 3 : 2);
const aHex = c => '#' + [0, 1, 2].map(k => ('0' + Math.round(Math.max(0, Math.min(1, c[k])) * 255).toString(16)).slice(-2)).join('');
const deHex = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255);
const LETRA = { graves: 'G', medios: 'M', agudos: 'A', nivel: 'N', pulso: 'P' };
let nCtl = 0;

function alMover(nombre, v) {
  E.base[nombre] = clon(v); E.prog.vals[nombre] = clon(v); E.sucio = true;
  if (E.origen === 'forja') { F.fijar(E.receta, nombre, v); codigoLuego(); }
  guardarLuego();
}
function rangoDe(i) {
  const min = Number.isFinite(+i.MIN) && i.MIN !== undefined ? +i.MIN : 0, max = Number.isFinite(+i.MAX) && i.MAX !== undefined ? +i.MAX : 1;
  return { min, max: max > min ? max : min + 1 };
}
function limites(i) {     // de un point2D: su rango, o píxeles si el shader no lo dice
  const norm = Array.isArray(i.MAX) && Array.isArray(i.MIN);
  return norm ? { x0: +i.MIN[0], y0: +i.MIN[1], x1: +i.MAX[0], y1: +i.MAX[1] } : { x0: 0, y0: 0, x1: lienzo.width, y1: lienzo.height };
}

function control(i) {
  const id = 'c' + (++nCtl), d = document.createElement('div'), nombre = i.NAME, rotulo = escapar(i.LABEL || i.NAME);
  d.className = 'ctl'; d.dataset.n = nombre;
  const v = E.prog.vals[nombre];
  if (i.TYPE === 'float' || (i.TYPE === 'long' && !Array.isArray(i.VALUES))) {
    const { min, max } = rangoDe(i), paso = i.TYPE === 'long' ? 1 : (E.origen === 'forja' && F.pasoDe(nombre)) || (max - min) / 400;
    d.innerHTML = `<label for="${id}" title="${escapar(nombre)}">${rotulo}</label><span class="der">${i.TYPE === 'float' ? '<button class="nota-audio" title="Atar esta perilla al audio" aria-label="Atar al audio">♪</button>' : ''}<output></output></span><input type="range" id="${id}" min="${min}" max="${max}" step="${paso}">`;
    const r = $('input', d), o = $('output', d);
    const pintar = x => { o.textContent = fmt(x, paso, max - min); r.style.setProperty('--p', ((x - min) / (max - min) * 100) + '%'); };
    r.value = v; pintar(+v);
    r.addEventListener('input', () => { const x = i.TYPE === 'long' ? Math.round(+r.value) : +r.value; pintar(x); alMover(nombre, x); });
    r.addEventListener('dblclick', () => { const x = E.inicio[nombre]; if (x === undefined) return; r.value = x; pintar(+x); alMover(nombre, x); });
    const na = $('.nota-audio', d);
    if (na) na.addEventListener('click', () => {
      const orden = [undefined, ...BANDAS.map(b => b.k)], sig = orden[(orden.indexOf(E.mapa[nombre]) + 1) % orden.length];
      if (sig) E.mapa[nombre] = sig; else { delete E.mapa[nombre]; E.prog.vals[nombre] = E.base[nombre]; }
      pintarMapa();
      if (sig && !oido.on) aviso('Atada a ' + sig + '. Prendé el micrófono o cargá un tema en Audio.');
    });
  } else if (i.TYPE === 'long') {
    d.innerHTML = `<label for="${id}">${rotulo}</label><span></span><select class="campo" id="${id}">${i.VALUES.map((x, k) => `<option value="${+x}">${escapar(String((i.LABELS && i.LABELS[k]) ?? x).toLowerCase())}</option>`).join('')}</select>`;
    const s = $('select', d); s.value = v;
    s.addEventListener('change', () => alMover(nombre, +s.value));
  } else if (i.TYPE === 'bool') {
    d.innerHTML = `<label class="llave" style="grid-column:1/-1"><input type="checkbox" id="${id}"> ${rotulo}</label>`;
    const c = $('input', d); c.checked = !!v;
    c.addEventListener('change', () => alMover(nombre, c.checked));
  } else if (i.TYPE === 'event') {
    d.innerHTML = `<div class="fila"><button class="b">${rotulo}</button></div>`;
    $('button', d).addEventListener('click', () => { E.prog.vals[nombre] = true; E.sucio = true; });
  } else if (i.TYPE === 'color') {
    d.innerHTML = `<label for="${id}">${rotulo}</label><input type="color" id="${id}">`;
    const c = $('input', d); c.value = aHex(v);
    c.addEventListener('input', () => alMover(nombre, deHex(c.value).concat(E.base[nombre][3] ?? 1)));
  } else if (i.TYPE === 'point2D') {
    d.innerHTML = `<span class="tit">${rotulo}</span><span></span><div class="cancha" title="Arrastrá acá o sobre la imagen"><i></i></div>`;
    const cancha = $('.cancha', d);
    const mover = e => { const b = cancha.getBoundingClientRect(); ponerPunto(i, (e.clientX - b.left) / b.width, 1 - (e.clientY - b.top) / b.height); };
    cancha.addEventListener('pointerdown', e => { cancha.setPointerCapture(e.pointerId); mover(e); });
    cancha.addEventListener('pointermove', e => { if (e.buttons) mover(e); });
    setTimeout(() => pintarPunto(i), 0);
  } else if (i.TYPE === 'image') {
    d.innerHTML = `<span class="tit">${rotulo}</span><span></span><div class="fila"><button class="b" data-f="carta">Carta</button><button class="b" data-f="archivo">Foto o video…</button><button class="b" data-f="camara">Cámara</button></div><input type="file" accept="image/*,video/*" hidden>`;
    const fi = $('input', d);
    $('[data-f=carta]', d).addEventListener('click', () => { soltarMedio(nombre); motor.ponerImagen(nombre, null); E.sucio = true; });
    $('[data-f=archivo]', d).addEventListener('click', () => fi.click());
    fi.addEventListener('change', () => { if (fi.files[0]) cargarMedio(nombre, fi.files[0]); fi.value = ''; });
    $('[data-f=camara]', d).addEventListener('click', () => prenderCamara(nombre));
  } else {
    d.innerHTML = `<span class="tit">${rotulo}</span><span></span><p class="nota" style="grid-column:1/-1;margin:2px 0 0">Recibe el sonido de la pestaña Audio.</p>`;
  }
  return d;
}

function ponerPunto(i, nx, ny) {
  nx = Math.max(0, Math.min(1, nx)); ny = Math.max(0, Math.min(1, ny));
  const l = limites(i);
  alMover(i.NAME, [l.x0 + (l.x1 - l.x0) * nx, l.y0 + (l.y1 - l.y0) * ny]);
  pintarPunto(i);
}
function pintarPunto(i) {
  const p = $(`.ctl[data-n="${i.NAME}"] .cancha i`); if (!p) return;
  const l = limites(i), v = E.base[i.NAME];
  p.style.left = ((v[0] - l.x0) / ((l.x1 - l.x0) || 1) * 100) + '%';
  p.style.top = (100 - (v[1] - l.y0) / ((l.y1 - l.y0) || 1) * 100) + '%';
}

function armarControles() {
  const c = $('#controles'), p = E.prog; c.textContent = '';
  E.inicio = {}; E.porNombre = {};
  if (!p) return;
  for (const i of p.inputs) { E.porNombre[i.NAME] = i; if (E.base[i.NAME] !== undefined) E.inicio[i.NAME] = valorInicial(i); }
  if (!p.inputs.length) { c.innerHTML = '<p class="vacio">Este shader no tiene perillas. En Código, «Agregar perilla» le suma una.</p>'; $('#aInicio').hidden = true; pintarMapa(); return; }
  $('#aInicio').hidden = false;
  for (const i of p.inputs) c.appendChild(control(i));
  pintarMapa();
}
$('#aInicio').addEventListener('click', () => {
  if (E.origen === 'forja') { aviso('En la forja los valores son la receta: usá ← para volver atrás'); return; }
  for (const n in E.inicio) { E.base[n] = clon(E.inicio[n]); E.prog.vals[n] = clon(E.inicio[n]); }
  E.sucio = true; armarControles(); guardarLuego();
});

// arrastrar sobre la imagen mueve el primer punto del shader
let arrastre = null;
const puntoDe = e => { const b = lienzo.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, 1 - (e.clientY - b.top) / b.height]; };
lienzo.addEventListener('pointerdown', e => {
  const i = E.prog && E.prog.inputs.find(x => x.TYPE === 'point2D'); if (!i) return;
  arrastre = i; lienzo.setPointerCapture(e.pointerId); ponerPunto(i, ...puntoDe(e));
});
lienzo.addEventListener('pointermove', e => { if (arrastre && e.buttons) ponerPunto(arrastre, ...puntoDe(e)); });
lienzo.addEventListener('pointerup', () => { arrastre = null; });

// ───────── imágenes, video, cámara ─────────
const medios = new Map();   // nombre de input → { video?, flujo?, url? }
function soltarMedio(nombre) {
  const m = medios.get(nombre); if (!m) return;
  if (m.flujo) m.flujo.getTracks().forEach(t => t.stop());
  if (m.video) m.video.pause();
  if (m.url) URL.revokeObjectURL(m.url);
  medios.delete(nombre);
}
function cargarMedio(nombre, archivo) {
  soltarMedio(nombre);
  const url = URL.createObjectURL(archivo);
  if (archivo.type.startsWith('video/')) {
    const v = document.createElement('video'); v.src = url; v.loop = true; v.muted = true; v.playsInline = true;
    v.play().then(() => { motor.ponerImagen(nombre, v); E.sucio = true; }).catch(() => aviso('No pude reproducir ese video', 'mal'));
    medios.set(nombre, { video: v, url });
  } else {
    const img = new Image();
    img.onload = () => { motor.ponerImagen(nombre, img); E.sucio = true; URL.revokeObjectURL(url); };
    img.onerror = () => aviso('No pude abrir esa imagen', 'mal');
    img.src = url;
  }
}
async function prenderCamara(nombre) {
  try {
    const flujo = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
    soltarMedio(nombre);
    const v = document.createElement('video'); v.srcObject = flujo; v.muted = true; v.playsInline = true;
    await v.play(); motor.ponerImagen(nombre, v); medios.set(nombre, { video: v, flujo });
  } catch (e) { aviso('No pude prender la cámara', 'mal'); }
}
const hayVideo = () => [...medios.values()].some(m => m.video);

// ───────── audio ─────────
$('#medidores').innerHTML = BANDAS.map(b => `<div class="medidor"><span>${b.l}</span><div><i data-b="${b.k}"></i></div></div>`).join('');
const barras = Object.fromEntries($$('#medidores i').map(i => [i.dataset.b, i]));
function sugerirMapa() {
  if (!E.prog) return;
  for (const i of E.prog.inputs) if (i.TYPE === 'float' && !E.mapa[i.NAME] && /^a(Low|Mid|High)$/.test(i.NAME)) E.mapa[i.NAME] = bandaSugerida(i.NAME);
  if (!Object.keys(E.mapa).length) {      // nada atado todavía: una sugerencia por nombre, a lo sumo tres
    let n = 0;
    for (const i of E.prog.inputs) { if (i.TYPE !== 'float' || n >= 3) continue; const b = bandaSugerida(i.NAME); if (b) { E.mapa[i.NAME] = b; n++; } }
  }
  pintarMapa();
}
function pintarMapa() {
  $$('#controles .ctl').forEach(d => { const b = $('.nota-audio', d); if (!b) return; const banda = E.mapa[d.dataset.n]; b.classList.toggle('atada', !!banda); b.textContent = banda ? LETRA[banda] : '♪'; b.title = banda ? 'La mueven los ' + banda + ' (tocá para cambiar)' : 'Atar esta perilla al audio'; });
  const c = $('#audioMapa'), nombres = Object.keys(E.mapa);
  c.innerHTML = nombres.length ? nombres.map(n => `<div class="medidor" style="grid-template-columns:1fr auto"><span>${escapar((E.porNombre[n] && E.porNombre[n].LABEL) || n)}</span><span style="color:var(--texto)">${E.mapa[n]}</span></div>`).join('')
    : '<p class="vacio">Ninguna perilla atada al audio todavía.</p>';
}
function pintarAudio() {
  $('#mic').classList.toggle('principal', oido.fuente === 'mic');
  $('#tema').classList.toggle('principal', oido.fuente === 'archivo');
  $('#audioOff').hidden = !oido.on;
  if (!oido.on) { for (const k in barras) barras[k].style.width = '0'; if (E.prog) for (const n in E.mapa) E.prog.vals[n] = E.base[n]; motor.ponerAudio(oido.fft, oido.onda); E.sucio = true; }
}
$('#mic').addEventListener('click', async () => {
  if (oido.fuente === 'mic') { oido.apagar(); pintarAudio(); return; }
  try { await oido.microfono(); sugerirMapa(); aviso('Micrófono prendido'); } catch (e) { aviso('No pude usar el micrófono', 'mal'); }
  pintarAudio();
});
$('#tema').addEventListener('click', () => $('#temaArchivo').click());
$('#temaArchivo').addEventListener('change', e => { if (e.target.files[0]) cargarTema(e.target.files[0]); e.target.value = ''; });
async function cargarTema(f) {
  try { await oido.archivo(f); sugerirMapa(); aviso('Suena «' + f.name + '»'); } catch (e) { aviso('No pude reproducir ese archivo', 'mal'); }
  pintarAudio();
}
$('#audioOff').addEventListener('click', () => { oido.apagar(); pintarAudio(); });
$('#audioCant').addEventListener('input', e => { oido.cant = +e.target.value; $('#audioCantV').textContent = oido.cant.toFixed(2); e.target.style.setProperty('--p', (oido.cant / 1.5 * 100) + '%'); });
$('#audioCant').dispatchEvent(new Event('input'));

function modular(ahora) {
  if (!oido.on) return;
  const b = oido.leer(ahora);
  motor.ponerAudio(oido.fft, oido.onda);
  for (const n in E.mapa) {
    const i = E.porNombre[n]; if (!i) continue;
    const { min, max } = rangoDe(i);
    E.prog.vals[n] = Math.max(min, Math.min(max, E.base[n] + (max - min) * b[E.mapa[n]] * oido.cant));
  }
  for (const k in barras) barras[k].style.width = (b[k] * 100).toFixed(0) + '%';
}

// ───────── IA ─────────
function logIA(texto, tipo) { const d = document.createElement('div'); d.textContent = texto; if (tipo) d.className = tipo; $('#iaLog').appendChild(d); }
function pintarCuenta() {
  const p = IA.prefs.proveedor, P = IA.PROVEEDORES[p];
  $('#iaProv').value = p; $('#iaModelo').value = IA.prefs.modelo(p);
  $('#iaModelos').innerHTML = P.modelos.map(m => `<option value="${m}">`).join('');
  $('#iaClave').value = IA.prefs.clave(p); $('#iaClave').placeholder = 'pegá tu clave de ' + P.nombre;
  $('#iaEnlace').href = P.clave; $('#iaEnlace').textContent = 'Conseguir una clave de ' + P.nombre;
}
Object.entries(IA.PROVEEDORES).forEach(([k, v]) => $('#iaProv').add(new Option(v.nombre, k)));
$('#iaProv').addEventListener('change', e => { IA.prefs.proveedor = e.target.value; pintarCuenta(); });
$('#iaModelo').addEventListener('change', e => IA.prefs.ponerModelo(IA.prefs.proveedor, e.target.value.trim()));
$('#iaClave').addEventListener('change', e => IA.prefs.ponerClave(IA.prefs.proveedor, e.target.value.trim()));
pintarCuenta();

let iaOcupada = false;
async function pedirIA(modo) {
  if (iaOcupada) return;
  const pedido = $('#pedido').value.trim();
  if (modo !== 'arreglar' && !pedido) { aviso('Escribí qué querés ver'); $('#pedido').focus(); return; }
  if (!IA.prefs.clave(IA.prefs.proveedor)) { $('#iaCuenta').open = true; $('#iaClave').focus(); aviso('Falta la clave del proveedor: va una sola vez', 'mal'); return; }
  iaOcupada = true; $('#iaNuevo').disabled = $('#iaCambiar').disabled = true; $('#iaLog').textContent = '';
  const errores = E.errores.map(e => (e.linea ? 'renglón ' + e.linea + ': ' : '') + e.msg).join('\n');
  const r = await IA.crear({
    pedido, alPaso: logIA,
    actual: modo === 'nuevo' ? null : modo === 'arreglar' ? editor.valor : fuenteFinal(),
    errores: modo === 'arreglar' ? errores : null,
    probar: src => { const c = motor.compilar(src); E.sucio = true; if (c.ok) { motor.liberar(c.prog); return null; } return c.errores.map(e => (e.linea ? 'renglón ' + e.linea + ': ' : '') + e.msg).join('\n'); },
  });
  if (r.src) abrirCodigo(r.src); else logIA(r.error, 'mal');
  iaOcupada = false; $('#iaNuevo').disabled = $('#iaCambiar').disabled = false;
}
$('#iaNuevo').addEventListener('click', () => pedirIA('nuevo'));
$('#iaCambiar').addEventListener('click', () => pedirIA('cambiar'));
$('#pedido').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) pedirIA('nuevo'); });

// ───────── biblioteca ─────────
const MIOS = 'zs_mios';
const leerMios = () => { try { const l = JSON.parse(localStorage.getItem(MIOS)); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
function miniActual() {
  const c = document.createElement('canvas'); c.width = 320; c.height = 180;
  const a = lienzo.width / lienzo.height, b = 16 / 9; let sw = lienzo.width, sh = lienzo.height;
  if (a > b) sw = sh * b; else sh = sw / b;
  c.getContext('2d').drawImage(lienzo, (lienzo.width - sw) / 2, (lienzo.height - sh) / 2, sw, sh, 0, 0, 320, 180);
  return c.toDataURL('image/jpeg', 0.72);
}
function guardarActual() {
  if (!E.prog) return;
  const lista = leerMios();
  lista.unshift({ id: Date.now().toString(36), n: E.nombre, f: foto(), m: miniActual() });
  while (lista.length > 60) lista.pop();
  try { localStorage.setItem(MIOS, JSON.stringify(lista)); } catch (e) { aviso('No queda lugar en este navegador: borrá alguno de Míos', 'mal'); return; }
  pintarMios(); aviso('Guardado en Biblioteca');
}
function pintarMios() {
  const lista = leerMios(), c = $('#mios'); c.textContent = '';
  $('#miosVacio').hidden = lista.length > 0;
  for (const it of lista) {
    const b = document.createElement('button'); b.className = 'mini';
    const img = new Image(); if (typeof it.m === 'string' && it.m.startsWith('data:image/jpeg')) img.src = it.m; img.alt = '';
    const s = document.createElement('span'); s.textContent = it.n || 'sin nombre';
    const q = document.createElement('span'); q.className = 'quitar'; q.textContent = '✕'; q.title = 'Borrar'; q.setAttribute('role', 'button'); q.tabIndex = 0;
    q.addEventListener('click', e => { e.stopPropagation(); localStorage.setItem(MIOS, JSON.stringify(leerMios().filter(x => x.id !== it.id))); pintarMios(); });
    b.append(img, s, q);
    b.addEventListener('click', () => { restaurar(it.f, { nombre: it.n }) && aviso('Abierto: ' + (it.n || 'sin nombre')); });
    c.appendChild(b);
  }
}
$('#guardar').addEventListener('click', guardarActual);
$('#abrir').addEventListener('click', () => $('#archivo').click());
$('#archivo').addEventListener('change', e => { if (e.target.files[0]) abrirArchivo(e.target.files[0]); e.target.value = ''; });
async function abrirArchivo(f) {
  if (f.type.startsWith('audio/')) { abrirHoja('#mesa', 'audio'); return cargarTema(f); }
  if (f.type.startsWith('image/') || f.type.startsWith('video/')) {
    const i = E.prog && E.prog.inputs.find(x => x.TYPE === 'image');
    if (!i) { aviso('Este shader no recibe imágenes. Probá «Señal rota» en Biblioteca.', 'mal'); return; }
    return cargarMedio(i.NAME, f);
  }
  if (f.size > 400000) { aviso('Ese archivo es demasiado grande para ser un shader', 'mal'); return; }
  abrirCodigo(await f.text(), { nombre: f.name.replace(/\.[^.]+$/, '') }) && aviso('Abierto: ' + f.name);
}

let piezasListas = false;
function pintarPiezas() {
  if (piezasListas) return; piezasListas = true;
  const c = $('#piezas'), pasos = { reaccion: 420, eco: 150, tinta: 220 };
  const lienzos = PIEZAS.map(p => {
    const b = document.createElement('button'); b.className = 'pieza';
    const cv = document.createElement('canvas'); cv.width = 264; cv.height = 172;
    const d = document.createElement('div');
    d.innerHTML = `<strong>${escapar(p.nombre)}</strong><em>${escapar(p.tecnica)}</em><span>${escapar(p.desc)}</span>`;
    b.append(cv, d);
    b.addEventListener('click', () => { abrirCodigo(p.src) && aviso('Abierto: ' + p.nombre); });
    c.appendChild(b);
    return cv;
  });
  (async () => {       // las miniaturas se dibujan de a una, sin trabar la página
    for (let k = 0; k < PIEZAS.length; k++) {
      await new Promise(r => setTimeout(r, 30));
      const img = motor.miniatura(PIEZAS[k].src, null, 264, 172, 7.3, pasos[PIEZAS[k].id]);
      E.sucio = true;
      if (img) ponerImagen(lienzos[k], img);
    }
  })();
  // presets del Forge, si este navegador los tiene
  try {
    const viejos = JSON.parse(localStorage.getItem('hg_forge_presets_v1') || 'null');
    const nombres = viejos && typeof viejos === 'object' ? Object.keys(viejos) : [];
    if (nombres.length) {
      $('#viejos').hidden = false;
      nombres.sort().forEach(n => { const b = document.createElement('button'); b.className = 'b'; b.textContent = n; b.addEventListener('click', () => forjar(F.normalizar(viejos[n]))); $('#viejosLista').appendChild(b); });
    }
  } catch (e) { /* no había */ }
}

// ───────── salida ─────────
S.FORMATOS.forEach(f => $('#formato').add(new Option(f.l, f.k)));
const ctxSalida = { motor, canvas: lienzo, prog: () => E.prog, tiempo: () => E.t, pausar: v => { E.fuera = v; if (!v) { medir(); E.sucio = true; } } };
const archivoBase = () => E.origen === 'forja' && !E.nombrePropio ? F.slugReceta(E.receta) : slug(E.nombre);
async function conBoton(b, texto, tarea) {
  if (b.disabled) return; const antes = b.textContent; b.disabled = true; b.textContent = texto;
  try { await tarea(t => { b.textContent = t; }); } catch (e) { console.error(e); aviso(e.message || String(e), 'mal'); }
  b.disabled = false; b.textContent = antes;
}
$('#sPng').addEventListener('click', e => conBoton(e.currentTarget, 'Sacando la foto…', async () => {
  const r = await S.png(ctxSalida, $('#formato').value); E.sucio = true;
  if (!r.blob) throw new Error('No se pudo sacar la imagen');
  S.bajar(r.blob, archivoBase() + '.png'); aviso('PNG listo · ' + r.nota);
}));
$('#sMp4').addEventListener('click', e => conBoton(e.currentTarget, 'Preparando…', async decir => {
  const r = await S.mp4(ctxSalida, { formato: $('#formato').value, segundos: +$('#duracion').value, alAvance: p => decir('Calculando ' + Math.round(p * 100) + '%') });
  S.bajar(r.blob, archivoBase() + '-loop.mp4'); aviso('MP4 en loop listo · ' + r.nota);
}));
let grabacion = null;
$('#sWebm').addEventListener('click', async e => {
  const b = e.currentTarget;
  if (grabacion) { const g = grabacion; grabacion = null; clearInterval(g.reloj); b.classList.remove('grabando'); b.textContent = 'Grabar en vivo'; S.bajar(await g.rec.parar(), archivoBase() + '.webm'); aviso('Grabación lista'); return; }
  try { grabacion = { rec: S.grabar(lienzo), t0: Date.now() }; } catch (err) { aviso(err.message, 'mal'); return; }
  b.classList.add('grabando');
  const tope = +$('#duracion').value * 6;      // corta sola: no llenar el disco por olvido
  const tic = () => { const s = Math.round((Date.now() - grabacion.t0) / 1000); b.textContent = 'Parar · ' + s + ' s'; if (s >= tope) b.click(); };
  grabacion.reloj = setInterval(tic, 500); tic();
});
$('#sFs').addEventListener('click', () => { S.bajarTexto(fuenteFinal(), archivoBase() + '.fs'); aviso('Bajó el .fs: arrastralo a VDMX o a la carpeta de ISF de Resolume'); });
$('#sCopiar').addEventListener('click', () => copiar(fuenteFinal(), 'Código ISF copiado'));
$('#sCompleto').addEventListener('click', () => { S.bajarTexto(F.codigo(E.receta, { completo: true }), 'zeta-shaders-46-familias.fs'); aviso('Bajó el .fs con las 46 familias y todos los efectos'); });
$('#sToy').addEventListener('click', () => { const r = ISF.aShadertoy(fuenteFinal(), E.base); copiar(r.src, r.notas.length ? 'Copiado. Ojo: ' + r.notas[0] : 'Copiado: pegalo en un shader nuevo de Shadertoy'); });
$('#sHtml').addEventListener('click', () => {
  const p = E.prog; if (!p) return;
  S.bajarTexto(S.html(p, E.base, E.nombre), archivoBase() + '.html', 'text/html');
  aviso(p.inputs.some(i => /image|audio/.test(i.TYPE)) ? 'Bajó la página. Las entradas de imagen y audio quedan en gris: ese archivo no las carga.' : 'Bajó la página: un solo archivo que corre solo');
});
$('#sEnlace').addEventListener('click', async () => {
  const f = E.origen === 'forja' ? foto() : { o: 'codigo', s: fuenteFinal(), n: E.nombre };
  const url = location.origin + location.pathname + '#z=' + await S.empacar(f);
  if (url.length > 60000) { aviso('Este shader es muy largo para un enlace: bajá el .fs y mandá el archivo', 'mal'); return; }
  copiar(url, 'Enlace copiado: abre este mismo shader en cualquier navegador');
});

// ───────── soltar archivos ─────────
let dentro = 0;
addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dentro++; $('#suelta').classList.add('ver'); } });
addEventListener('dragleave', () => { if (--dentro <= 0) { dentro = 0; $('#suelta').classList.remove('ver'); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); dentro = 0; $('#suelta').classList.remove('ver'); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) abrirArchivo(f); });

// ───────── tamaño de la vista ─────────
let pxTope = 0.9e6;
function medir() {
  if (E.fuera) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let w = innerWidth * dpr, h = innerHeight * dpr;
  if (w < 2 || h < 2) return;
  const tope = { auto: pxTope, 540: 960 * 540, 720: 1280 * 720, 1080: 1920 * 1080, nativa: 1e9 }[E.calidad];
  const s = Math.sqrt(tope / (w * h)); if (s < 1) { w *= s; h *= s; }
  w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
  if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; E.sucio = true; }
}
addEventListener('resize', medir);
$('#calidad').addEventListener('change', e => { E.calidad = e.target.value; medir(); });

// ───────── el color de la interfaz sale de lo que estás haciendo ─────────
const muestra = document.createElement('canvas'); muestra.width = 16; muestra.height = 9;
const mx = muestra.getContext('2d', { willReadFrequently: true });
let acento = [158, 122, 255];
function tomarAcento() {
  let d;
  try { mx.drawImage(lienzo, 0, 0, 16, 9); d = mx.getImageData(0, 0, 16, 9).data; } catch (e) { return; }
  let mejor = 0, c = null;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], alto = Math.max(r, g, b), bajo = Math.min(r, g, b);
    const sat = alto ? (alto - bajo) / alto : 0, punt = sat * sat * (alto / 255);
    if (punt > mejor) { mejor = punt; c = [r, g, b]; }
  }
  let obj = [158, 122, 255];                       // sin color claro en pantalla: el violeta de Zeta
  if (c && mejor > 0.14) {
    const m = Math.max(...c); obj = c.map(v => v / m * 255);
    const lum = 0.2126 * obj[0] + 0.7152 * obj[1] + 0.0722 * obj[2];
    if (lum < 135) { const w = (135 - lum) / (255 - lum); obj = obj.map(v => v + (255 - v) * w); }   // que se lea sobre negro
  }
  acento = acento.map((v, k) => v + (obj[k] - v) * 0.4);
  document.documentElement.style.setProperty('--acento', 'rgb(' + acento.map(Math.round).join(' ') + ')');
}

// ───────── el cuadro ─────────
let ultimo = 0, nCuadros = 0, tFps = 0, nAcento = 0, nMedida = 36, costo = 0;
const unPixel = new Uint8Array(4);
function cuadro(ahora) {
  requestAnimationFrame(cuadro);
  if (E.fuera || !E.prog) return;
  const ms = ultimo ? ahora - ultimo : 16.7;
  if (ms < 1000 / 61 - 1) return;
  ultimo = ahora;
  const vivo = !E.pausa || oido.on || hayVideo();
  if (!vivo && !E.sucio) return;
  const dt = Math.min(0.1, ms / 1000);
  if (!E.pausa) E.t += dt;
  modular(ahora);
  // Cada tanto se mide cuánto le cuesta de verdad un cuadro a la GPU (leer un píxel la obliga a
  // terminar). Si no llega, baja la resolución de una vez a la que sí; si sobra, la sube. No depende
  // de a cuántos cuadros por segundo refresque la pantalla.
  const medirAhora = E.calidad === 'auto' && !E.pausa && ++nMedida % 45 === 0;
  const t0 = medirAhora ? performance.now() : 0;
  motor.pintar(E.prog, { w: lienzo.width, h: lienzo.height, time: E.t, dt: E.pausa ? 0 : dt });
  E.sucio = false;
  if (medirAhora) {
    motor.gl.readPixels(0, 0, 1, 1, motor.gl.RGBA, motor.gl.UNSIGNED_BYTE, unPixel);
    const c = performance.now() - t0;
    costo = costo ? costo * 0.5 + c * 0.5 : c;
    if (costo > 20 && pxTope > 0.15e6) { pxTope = Math.max(0.15e6, pxTope * Math.max(0.35, 13 / costo)); costo = 0; nMedida = 30; medir(); }
    else if (costo < 6 && pxTope < 2.1e6 && !E.prog.conEstado) { pxTope = Math.min(2.1e6, pxTope * Math.min(1.7, 9 / Math.max(costo, 1))); costo = 0; medir(); }
  }
  nCuadros++;
  if (ahora - tFps > 600) { $('#fps').textContent = Math.round(nCuadros * 1000 / (ahora - tFps)) + ' fps · ' + lienzo.width + ' × ' + lienzo.height; nCuadros = 0; tFps = ahora; }
  if (++nAcento % 75 === 20) tomarAcento();
}

// ───────── barra y teclado ─────────
function pausar(v) { E.pausa = v === undefined ? !E.pausa : v; $('#bPausa').setAttribute('aria-pressed', E.pausa); pintarEstado(); }
$('#bPausa').addEventListener('click', () => pausar());
$('#bCero').addEventListener('click', () => { E.t = 0; motor.reiniciar(E.prog); E.sucio = true; });
const pantalla = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
$('#bPantalla').addEventListener('click', pantalla);
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target, escribiendo = t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && !/range|checkbox|color/.test(t.type));
  if (e.key === 'Escape') { document.body.classList.remove('zen'); if (escribiendo) t.blur(); return; }
  if (escribiendo) return;
  const k = e.key.toLowerCase();
  if (k === 'g') tirar(); else if (k === 'r') tirar('encuadre'); else if (k === 'p') tirar('paleta'); else if (k === 'e') tirar('efectos');
  else if (k === 'm') $('#mutar').click(); else if (k === 's') $('#sFs').click(); else if (k === 'f') pantalla();
  else if (k === 'h') document.body.classList.toggle('zen');
  else if (k === ' ') { if (/^(BUTTON|A|SUMMARY)$/.test(t.tagName) || t.type === 'checkbox') return; e.preventDefault(); pausar(); }
  else if (e.key === 'ArrowLeft' && t.type !== 'range') histIr(-1); else if (e.key === 'ArrowRight' && t.type !== 'range') histIr(1);
});

// ───────── arranque ─────────
async function arrancar() {
  if (matchMedia('(max-width:860px)').matches) $('#mesa').classList.add('plegado');   // en el teléfono, primero se ve el shader
  medir();
  let listo = false;
  const h = location.hash;
  try {
    if (h.startsWith('#z=')) listo = restaurar(await S.desempacar(h.slice(3)));
    else if (h.startsWith('#p=')) listo = forjar(F.normalizar(JSON.parse(atob(h.slice(3)))));     // enlaces viejos de The Forge
    if (listo) history.replaceState(null, '', location.pathname + location.search);
    else if (h.length > 3) aviso('Ese enlace no se pudo abrir', 'mal');
  } catch (e) { aviso('Ese enlace no se pudo abrir', 'mal'); }
  if (!listo) { try { listo = restaurar(JSON.parse(localStorage.getItem('zs_doc') || 'null'), { sinHist: true }); } catch (e) { listo = false; } }
  if (!listo || !E.prog) forjar(BIENVENIDA(), { sinHist: true });
  if (!E.hist.length) apilar();
  pintarMios(); pintarAudio();
  requestAnimationFrame(cuadro);
}
// Lo primero que ve alguien que nunca entró: una receta elegida, no un dado.
function BIENVENIDA() {
  const r = F.recetaInicial();
  Object.assign(r, { seed: 2027, mode: 43, scale: 1.8, speed: 0.45, contrast: 1.35, panx: 0.4, pany: -0.2 });
  for (const k in r.on) r.on[k] = false;
  Object.assign(r.on, { warp: true, bloom: true, grain: true, vig: true });
  Object.assign(r.amt, { warp: 0.55, bloom: 0.7, grain: 0.05, vig: 0.7 });
  r.colA = [0.012, 0.008, 0.03]; r.colB = [0.45, 0.3, 0.95]; r.colC = [1.0, 0.62, 0.8];
  r.capa = { on: true, mode: 32, mezcla: 'disp', cant: 0.7, escala: 0.8 };
  return r;
}
arrancar();

// para depurar desde la consola
window.ZS = { E, motor, F, ISF, forjar, abrirCodigo, fuenteFinal };
