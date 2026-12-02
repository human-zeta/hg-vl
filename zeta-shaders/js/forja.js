// forja.js — la FORJA: una receta (familia + encuadre + efectos + paleta) se
// vuelve un shader ISF. Es el generador de THE FORGE con una diferencia de
// fondo: en vez de un shader gigante con las 46 familias adentro, escribe un
// shader liviano con solo lo que la receta usa. Ese código se puede leer,
// tocar a mano, pasarle a la IA y exportar; corre más rápido acá y en VDMX.

import { FAMILIAS, SIN_WARP, APOYO, BLOQUES } from './familias.js';
import { armarHeader } from './isf.js';

export { FAMILIAS };

export const BASE = [
  { k: 'scale', l: 'escala', min: 0.5, max: 6 },
  { k: 'panx', l: 'pan X', min: -3, max: 3 },
  { k: 'pany', l: 'pan Y', min: -3, max: 3 },
  { k: 'rot', l: 'rotación', min: 0, max: 6.2832 },
  { k: 'sym', l: 'simetría', min: 0, max: 12, paso: 1 },
  { k: 'speed', l: 'velocidad', min: 0, max: 2 },
  { k: 'contrast', l: 'contraste', min: 0.4, max: 2.5 },
];
export const FX = [
  { k: 'warp', l: 'warp', min: 0, max: 1.5 },
  { k: 'glitch', l: 'glitch', min: 0, max: 1 },
  { k: 'aberr', l: 'aberración', min: 0, max: 1 },
  { k: 'bloom', l: 'bloom', min: 0, max: 1.5 },
  { k: 'edge', l: 'contorno', min: 2, max: 12 },
  { k: 'post', l: 'posterizar', min: 2, max: 12, paso: 1 },
  { k: 'pixel', l: 'pixelar', min: 4, max: 80, paso: 1 },
  { k: 'scan', l: 'scanlines', min: 0, max: 1 },
  { k: 'grain', l: 'grano', min: 0, max: 0.3 },
  { k: 'vig', l: 'viñeta', min: 0, max: 1 },
  { k: 'hue', l: 'giro de tono', min: 0, max: 1 },
  { k: 'wave', l: 'ondular', min: 0, max: 1 },
  { k: 'rgbsh', l: 'RGB shift', min: 0, max: 1 },
  { k: 'htone', l: 'semitonos', min: 0, max: 1 },
  { k: 'dither', l: 'dither', min: 0, max: 1 },
];
export const TOG = [
  { k: 'mirror', l: 'espejo' },
  { k: 'invert', l: 'invertir' },
  { k: 'duo', l: 'duotono' },
  { k: 'cosmic', l: 'paleta cósmica' },
];
export const MEZCLAS = [
  { k: 'mix', l: 'mezcla' }, { k: 'mul', l: 'multiplicar' }, { k: 'max', l: 'máximo' },
  { k: 'dif', l: 'diferencia' }, { k: 'scr', l: 'pantalla' }, { k: 'mask', l: 'máscara' }, { k: 'disp', l: 'desplazar' },
];
export const pasoDe = n => ([...BASE, ...FX].find(x => x.k === n) || {}).paso || 0;
const AUDIO = { aLow: ['bloom', 'graves → bloom'], aMid: ['warp', 'medios → warp'], aHigh: ['rgbsh', 'agudos → RGB'] };

export function recetaInicial() {
  return {
    seed: 1, mode: 0, scale: 2.2, panx: 0, pany: 0, rot: 0, sym: 0, speed: 0.4, contrast: 1.0, cosfreq: 1.0,
    amt: { warp: 0.5, glitch: 0.2, aberr: 0.3, bloom: 0.55, edge: 6, post: 5, pixel: 24, scan: 0.3, grain: 0.04, vig: 0.6, hue: 0.0, wave: 0.4, rgbsh: 0.3, htone: 0.6, dither: 0.5 },
    on: { warp: true, glitch: false, aberr: true, bloom: true, edge: false, post: false, pixel: false, scan: false, grain: true, vig: true, hue: false, wave: false, rgbsh: false, htone: false, dither: false },
    tog: { mirror: false, invert: false, duo: false, cosmic: false },
    colA: [0.02, 0.02, 0.03], colB: [0.62, 0.48, 1.0], colC: [1.0, 0.18, 0.33],
    capa: { on: false, mode: 3, mezcla: 'mix', cant: 0.5, escala: 1.0 },
    fb: { on: false, estela: 0.7, zoom: 0, giro: 0 },
  };
}

/** Acepta una receta nuestra o el estado viejo del Forge ({seed, P}) y la deja completa y dentro de rango. */
export function normalizar(x) {
  const r = recetaInicial();
  if (!x || typeof x !== 'object') return r;
  const P = x.P && typeof x.P === 'object' ? x.P : x;
  const n = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v)) ? Math.max(a, Math.min(b, v)) : d;
  r.seed = Math.abs(Math.floor(n(x.seed ?? P.seed, 0, 1e9, 1)));
  r.mode = Math.floor(n(P.mode, 0, FAMILIAS.length - 1, 0));
  for (const b of BASE) r[b.k] = n(P[b.k], b.min, b.max, r[b.k]);
  r.cosfreq = n(P.cosfreq, 0.5, 3, 1);
  for (const f of FX) {
    if (P.amt) r.amt[f.k] = n(P.amt[f.k], 0, f.max, r.amt[f.k]);
    if (P.on) r.on[f.k] = !!P.on[f.k];
  }
  for (const t of TOG) if (P.tog) r.tog[t.k] = !!P.tog[t.k];
  for (const c of ['colA', 'colB', 'colC']) if (Array.isArray(P[c]) && P[c].length >= 3) r[c] = P[c].slice(0, 3).map(v => n(+v, 0, 1, 0));
  if (P.capa && typeof P.capa === 'object') {
    r.capa.on = !!P.capa.on; r.capa.mode = Math.floor(n(P.capa.mode, 0, FAMILIAS.length - 1, 3));
    r.capa.mezcla = MEZCLAS.some(m => m.k === P.capa.mezcla) ? P.capa.mezcla : 'mix';
    r.capa.cant = n(P.capa.cant, 0, 1, 0.5); r.capa.escala = n(P.capa.escala, 0.3, 3, 1);
  }
  if (P.fb && typeof P.fb === 'object') {
    r.fb.on = !!P.fb.on; r.fb.estela = n(P.fb.estela, 0, 0.98, 0.7); r.fb.zoom = n(P.fb.zoom, -1, 1, 0); r.fb.giro = n(P.fb.giro, -1, 1, 0);
  } else if (typeof P.estela === 'number' && P.estela > 0.001) {   // receta del Forge
    r.fb.on = true; r.fb.estela = n(P.estela, 0, 0.98, 0.7);
  }
  return r;
}

const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
const sinTilde = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const nombreReceta = r => FAMILIAS[r.mode] + (r.capa.on ? ' × ' + FAMILIAS[r.capa.mode] : '') + ' ' + r.seed;
export const slugReceta = r => 'zeta-' + sinTilde(FAMILIAS[r.mode]) + (r.capa.on ? '-' + sinTilde(FAMILIAS[r.capa.mode]) : '') + '-' + r.seed;

/** Los controles que quedan en el shader de esta receta, con su valor. */
export function entradas(r, completo) {
  const ins = [];
  const on = k => completo || r.on[k];
  if (completo) ins.push({ NAME: 'mode', TYPE: 'long', LABEL: 'familia', DEFAULT: r.mode, VALUES: FAMILIAS.map((_, i) => i), LABELS: FAMILIAS });
  for (const b of BASE) ins.push({ NAME: b.k, TYPE: 'float', LABEL: b.l, DEFAULT: r2(r[b.k]), MIN: b.min, MAX: b.max });
  if (completo || r.tog.cosmic) ins.push({ NAME: 'cosfreq', TYPE: 'float', LABEL: 'ciclos de paleta', DEFAULT: r2(r.cosfreq), MIN: 0.5, MAX: 3 });
  if (r.capa.on && !completo) {
    ins.push({ NAME: 'capaCant', TYPE: 'float', LABEL: 'capa B · cuánto', DEFAULT: r2(r.capa.cant), MIN: 0, MAX: 1 });
    ins.push({ NAME: 'capaEscala', TYPE: 'float', LABEL: 'capa B · escala', DEFAULT: r2(r.capa.escala), MIN: 0.3, MAX: 3 });
  }
  for (const f of FX) if (on(f.k)) ins.push({ NAME: f.k, TYPE: 'float', LABEL: f.l, DEFAULT: r.on[f.k] ? r3(r.amt[f.k]) : 0, MIN: completo ? 0 : f.min, MAX: f.max });
  if (completo) for (const t of TOG) ins.push({ NAME: t.k, TYPE: 'float', LABEL: t.l, DEFAULT: r.tog[t.k] ? 1 : 0, MIN: 0, MAX: 1 });
  if (r.fb.on && !completo) {
    ins.push({ NAME: 'estela', TYPE: 'float', LABEL: 'estela', DEFAULT: r2(r.fb.estela), MIN: 0, MAX: 0.98 });
    ins.push({ NAME: 'fbzoom', TYPE: 'float', LABEL: 'estela · zoom', DEFAULT: r2(r.fb.zoom), MIN: -1, MAX: 1 });
    ins.push({ NAME: 'fbgiro', TYPE: 'float', LABEL: 'estela · giro', DEFAULT: r2(r.fb.giro), MIN: -1, MAX: 1 });
  }
  for (const a of Object.keys(AUDIO)) if (on(AUDIO[a][0])) ins.push({ NAME: a, TYPE: 'float', LABEL: 'audio ' + AUDIO[a][1], DEFAULT: 0, MIN: 0, MAX: 1 });
  ins.push({ NAME: 'colA', TYPE: 'color', LABEL: 'fondo', DEFAULT: r.colA.concat(1).map(r3) });
  ins.push({ NAME: 'colB', TYPE: 'color', LABEL: 'medio', DEFAULT: r.colB.concat(1).map(r3) });
  ins.push({ NAME: 'colC', TYPE: 'color', LABEL: 'acento', DEFAULT: r.colC.concat(1).map(r3) });
  return ins;
}

/** Un control se movió: guardarlo en la receta. Devuelve false si ese control no es de la receta. */
export function fijar(r, nombre, v) {
  if (BASE.some(b => b.k === nombre) || nombre === 'cosfreq') r[nombre] = +v;
  else if (FX.some(f => f.k === nombre)) r.amt[nombre] = +v;
  else if (nombre === 'capaCant') r.capa.cant = +v;
  else if (nombre === 'capaEscala') r.capa.escala = +v;
  else if (nombre === 'estela') r.fb.estela = +v;
  else if (nombre === 'fbzoom') r.fb.zoom = +v;
  else if (nombre === 'fbgiro') r.fb.giro = +v;
  else if (nombre === 'colA' || nombre === 'colB' || nombre === 'colC') r[nombre] = v.slice(0, 3);
  else return false;
  return true;
}

function apoyoPara(texto) {
  const hace = new Set();
  const visitar = n => { if (hace.has(n)) return; hace.add(n); APOYO.find(a => a.n === n).d.forEach(visitar); };
  for (const a of APOYO) if (new RegExp('\\b' + a.n + '\\s*\\(').test(texto)) visitar(a.n);
  return APOYO.filter(a => hace.has(a.n)).map(a => a.c);
}

const MEZCLA_GLSL = {
  mix: 'mix(a, b, capaCant)',
  mul: 'mix(a, clamp(a*b*1.7, 0.0, 1.0), capaCant)',
  max: 'mix(a, max(a, b), capaCant)',
  dif: 'mix(a, abs(a-b), capaCant)',
  scr: 'mix(a, 1.0-(1.0-a)*(1.0-b), capaCant)',
  mask: 'a*mix(1.0, smoothstep(0.35, 0.65, b), capaCant)',
};

/**
 * La receta → código ISF.
 * completo:true arma el shader «de escenario»: las 46 familias en un desplegable
 * y todos los efectos como perillas, para cambiar de familia adentro de VDMX.
 */
export function codigo(r, o = {}) {
  const completo = !!o.completo;
  const on = k => completo || r.on[k];
  const capaB = r.capa.on && !completo;
  const fb = r.fb.on && !completo;
  const aud = a => on(AUDIO[a][0]);
  const T = k => completo ? `if(${k}>0.5){ ` : r.tog[k] ? '' : null;   // prefijo del toggle, o null si no va
  const cierre = completo ? ' }' : '';
  const L = [];

  // ── patrón ──
  const warpLineas = on('warp') ? [
    `  float warpE=warp${aud('aMid') ? '*(1.0+aMid*1.2)' : ''};`,
    `  if(warpE>0.001${completo ? ' && !noWarp' : ''}){ vec2 q=vec2(fbm(p+t*0.1), fbm(p+vec2(5.2,1.3)-t*0.08)); p+=warpE*(q-0.5)*2.0; }`,
  ] : [];
  const P = [];
  if (completo) {
    const mascara = SIN_WARP.map(i => `(m>${i - 0.5} && m<${i + 0.5})`).join(' || ');
    P.push('float pattern(vec2 p, float t){', '  float m=floor(float(mode)+0.5);', `  bool noWarp=${mascara};`, ...warpLineas);
    BLOQUES.forEach((b, i) => P.push('  ' + (i ? 'else ' : '') + (i < BLOQUES.length - 1 ? `if(m<${i + 0.5})` : '') + '{ ' + b + ' }'));
    P.push('}');
  } else if (capaB) {
    P.push(`float capaA(vec2 p, float t){ ${BLOQUES[r.mode]} }`, `float capaB(vec2 p, float t){ ${BLOQUES[r.capa.mode]} }`);
    P.push('float pattern(vec2 p, float t){');
    if (!SIN_WARP.includes(r.mode)) P.push(...warpLineas);
    P.push('  float b=capaB(p*capaEscala+vec2(3.1,-1.7), t);');
    if (r.capa.mezcla === 'disp') P.push('  return capaA(p+(b-0.5)*capaCant*1.6, t);');
    else P.push('  float a=capaA(p, t);', '  return ' + MEZCLA_GLSL[r.capa.mezcla] + ';');
    P.push('}');
  } else {
    P.push('float pattern(vec2 p, float t){');
    if (!SIN_WARP.includes(r.mode)) P.push(...warpLineas);
    P.push('  ' + BLOQUES[r.mode], '}');
  }

  // ── paleta ──
  const cosmica = 'return clamp(colA.rgb+(colB.rgb-colA.rgb)*(0.5+0.5*cos(6.2831*(cosfreq*x+colC.rgb))),0.0,1.0);';
  const tricolor = 'vec3 c=mix(colA.rgb,colB.rgb,smoothstep(0.0,0.55,x)); c=mix(c,colC.rgb,smoothstep(0.5,1.0,x)); return c;';
  P.push('vec3 pal(float x){ x=clamp(x,0.0,1.0);');
  if (completo) P.push('  if(cosmic>0.5){ ' + cosmica + ' }', '  ' + tricolor + ' }');
  else P.push('  ' + (r.tog.cosmic ? cosmica : tricolor) + ' }');
  if (on('hue')) P.push('vec3 hueRot(vec3 c, float a){ vec3 k=vec3(0.57735); float ca=cos(a),sa=sin(a);', '  return c*ca+cross(k,c)*sa+k*dot(k,c)*(1.0-ca); }');

  // ── color: del píxel al color, antes de la óptica ──
  const C = [];
  C.push('vec2 uv=nc-0.5; uv.x*=RENDERSIZE.x/RENDERSIZE.y;', 'float t=TIME*speed;');
  C.push('if(rot>0.001){ float cr=cos(rot),sr=sin(rot); uv=mat2(cr,-sr,sr,cr)*uv; }');
  if (T('mirror') !== null) C.push(T('mirror') + 'uv=abs(uv);' + cierre);
  C.push('uv=kaleido(uv, floor(sym));');
  if (on('wave')) C.push('if(wave>0.001){ uv+=wave*0.15*vec2(sin(uv.y*6.0+t*1.5), sin(uv.x*6.0+t*1.2)); }');
  C.push('vec2 p=uv*scale+vec2(panx,pany);');
  if (on('pixel')) C.push('if(pixel>=4.0){ p=(floor(p*pixel)+0.5)/pixel; }');
  if (on('glitch')) C.push('float gt=floor(TIME*12.0);', 'float burst=step(0.86,hash(vec2(gt,3.7)))*glitch;',
    'float ln=floor(nc.y*30.0); p.x+=(hash(vec2(ln,gt))-0.5)*burst*0.3;');
  const corrido = on('aberr') || on('glitch') || on('rgbsh');
  if (corrido) C.push('vec2 shift=vec2(' + ([on('aberr') ? 'aberr*0.02' : '', on('glitch') ? 'burst*0.05' : ''].filter(Boolean).join('+') || '0.0') + ', 0.0);');
  if (on('rgbsh')) C.push(`float rgbshE=rgbsh${aud('aHigh') ? '*(1.0+aHigh*1.5)' : ''};`, 'if(rgbshE>0.001){ shift+=rgbshE*0.05*vec2(cos(t*0.7),sin(t*0.9)); }');
  C.push('float fg=pattern(p,t);');
  const tresCanales = corrido || on('edge');
  if (tresCanales) C.push('float fr=fg, fb=fg;');
  if (corrido) C.push('if(dot(shift,shift)>1e-8){ fr=pattern(p+shift,t); fb=pattern(p-shift,t); }');
  if (on('edge')) C.push('if(edge>0.001){ float e=0.012;',
    '  float dx=pattern(p+vec2(e,0.0),t)-pattern(p-vec2(e,0.0),t);',
    '  float dy=pattern(p+vec2(0.0,e),t)-pattern(p-vec2(0.0,e),t);',
    '  float mag=clamp(length(vec2(dx,dy))*(1.5+edge),0.0,1.0); fr=mag; fg=mag; fb=mag; }');
  if (on('post')) C.push(tresCanales ? 'if(post>=2.0){ fr=floor(fr*post)/post; fg=floor(fg*post)/post; fb=floor(fb*post)/post; }' : 'if(post>=2.0){ fg=floor(fg*post)/post; }');
  C.push(tresCanales ? 'col.r=pal(fr).r; col.g=pal(fg).g; col.b=pal(fb).b;' : 'col=pal(fg);');
  if (on('bloom')) C.push(`float bloomE=bloom${aud('aLow') ? '*(1.0+aLow*1.5)' : ''};`, 'if(bloomE>0.001){ col+=pal(fg)*smoothstep(0.72,1.0,fg)*bloomE; }');
  if (T('duo') !== null) C.push(T('duo') + 'float lum=dot(col,vec3(0.299,0.587,0.114));',
    '  col = lum<0.5 ? mix(colA.rgb,colB.rgb,lum*2.0) : mix(colB.rgb,colC.rgb,(lum-0.5)*2.0);' + cierre);
  C.push('col=(col-0.5)*contrast+0.5;');
  if (on('hue')) C.push('if(hue>0.001){ col=hueRot(col, hue*6.2831); }');
  if (T('invert') !== null) C.push(T('invert') + 'col=1.0-col;' + cierre);
  C.push('col=pow(max(col,0.0),vec3(0.9));');

  // ── óptica: lo que pasa «en el lente», después de la estela ──
  const O = [];
  if (on('htone')) O.push('if(htone>0.001){ float lum=dot(col,vec3(0.299,0.587,0.114));',
    '  vec2 gp=nc*RENDERSIZE.xy/8.0; vec2 f=fract(gp)-0.5;',
    '  float rad=sqrt(clamp(lum,0.0,1.0))*0.5; float dt=smoothstep(rad,rad-0.08,length(f));',
    '  col=mix(col, col*dt, htone); }');
  if (on('dither')) O.push('if(dither>0.001){ float lv=mix(8.0,3.0,dither);',
    '  float dn=(hash(floor(nc*RENDERSIZE.xy))-0.5)/lv;',
    '  col=floor((col+dn)*lv+0.5)/lv; }');
  if (on('grain')) O.push('if(grain>0.001){ col+=(hash(nc*RENDERSIZE.xy+TIME)-0.5)*grain; }');
  if (on('scan')) O.push('if(scan>0.001){ float s=0.5+0.5*sin(nc.y*RENDERSIZE.y*3.14159); col*=1.0-scan*(1.0-s); }');
  if (on('vig')) O.push('float vd=length(nc-0.5); col*=mix(1.0, smoothstep(1.25,0.3,vd), clamp(vig,0.0,1.0));');

  const M = ['void main(){', '  vec2 nc=isf_FragNormCoord;', '  vec3 col;'];
  const sangria = (lineas, n) => lineas.map(l => ' '.repeat(n) + l);
  if (fb) {
    M.push('  if(PASSINDEX==0){   // este pase dibuja y se mezcla con el cuadro anterior');
    M.push(...sangria(C, 4));
    M.push('    vec2 fu=nc-0.5; float fa=fbgiro*0.06; fu=mat2(cos(fa),-sin(fa),sin(fa),cos(fa))*fu*(1.0-fbzoom*0.03);');
    M.push('    vec3 antes=IMG_NORM_PIXEL(estelaBuf, fu+0.5).rgb;');
    M.push('    gl_FragColor=vec4(mix(col, antes, estela), 1.0);', '    return;', '  }');
    M.push('  col=IMG_THIS_PIXEL(estelaBuf).rgb;');
  } else M.push(...sangria(C, 2));
  M.push(...sangria(O, 2));
  M.push('  gl_FragColor=vec4(max(col,0.0),1.0);', '}');

  const cuerpo = P.join('\n') + '\n' + M.join('\n');
  const apoyo = completo ? APOYO.map(a => a.c) : apoyoPara(cuerpo);
  const h = {
    DESCRIPTION: completo ? 'ZETA SHADERS · las ' + FAMILIAS.length + ' familias' : nombreReceta(r),
    CREDIT: 'Human Glitche · ZETA SHADERS',
    ISFVSN: '2',
    CATEGORIES: ['generator', 'procedural'],
    INPUTS: entradas(r, completo),
  };
  if (fb) h.PASSES = [{ TARGET: 'estelaBuf', PERSISTENT: true, FLOAT: true }, {}];
  if (!completo && o.receta) h.ZETA = empaquetar(r);
  return armarHeader(h) + '\n\n' + apoyo.join('\n') + '\n' + cuerpo + '\n';
}

// La receta viaja adentro del .fs (clave ZETA, que los hosts ignoran): soltás
// el archivo de vuelta acá y recuperás las perillas de la forja.
export function empaquetar(r) { return 'r1.' + btoa(unescape(encodeURIComponent(JSON.stringify(r)))); }
export function desempaquetar(z) {
  if (typeof z !== 'string' || !z.startsWith('r1.')) return null;
  try { return normalizar(JSON.parse(decodeURIComponent(escape(atob(z.slice(3)))))); } catch (e) { return null; }
}

// ───────── azar con semilla (sfc32 + splitmix32, dominio público) ─────────
function sfc32(a, b, c, d) {
  return function () {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0;
    return (t >>> 0) / 4294967296;
  };
}
export function azar(semilla) {
  let s = semilla >>> 0;
  const sm = () => { s = s + 0x9e3779b9 | 0; let t = s ^ s >>> 16; t = Math.imul(t, 0x21f0aaad); t = t ^ t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ t >>> 15) >>> 0; };
  return sfc32(sm(), sm(), sm(), sm());
}
export function hsl(h, s, l) {
  h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l);
  const f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1))); };
  return [f(0), f(8), f(4)];
}
function aHsl([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 1e-5) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, Math.min(1, s), l];
}

export const GRUPOS = ['familia', 'encuadre', 'efectos', 'paleta', 'capa'];

/**
 * Receta nueva desde una semilla. `fijos` nombra los grupos que se conservan
 * de `base` (familia, encuadre, efectos, paleta, capa): así «solo la paleta»
 * o «solo el encuadre» son el mismo dado con otras caras tapadas.
 */
export function tirar(semilla, base, fijos = {}) {
  const seed = Number.isFinite(semilla) ? Math.abs(Math.floor(semilla)) % 1e9 : Math.floor(Math.random() * 1e6);
  const rnd = azar(seed);
  const r = recetaInicial();
  r.seed = seed;
  // el orden de estas tiradas es el del Forge: no reordenar
  r.mode = Math.floor(rnd() * FAMILIAS.length);
  r.scale = 1.8 + rnd() * 3.0;
  r.sym = rnd() < 0.6 ? 0 : (3 + Math.floor(rnd() * 8));
  r.rot = rnd() < 0.5 ? 0 : rnd() * 6.2832;
  r.panx = rnd() < 0.4 ? 0 : (rnd() * 4 - 2);
  r.pany = rnd() < 0.4 ? 0 : (rnd() * 4 - 2);
  r.speed = 0.2 + rnd() * 0.9;
  r.contrast = 0.85 + rnd() * 0.9;
  const A = r.amt;
  A.warp = 0.15 + rnd() * rnd() * 1.2; A.glitch = 0.1 + rnd() * 0.5; A.aberr = 0.1 + rnd() * 0.6;
  A.bloom = 0.2 + rnd() * 0.9; A.edge = 3 + rnd() * 7; A.post = 3 + Math.floor(rnd() * 7);
  A.pixel = 8 + Math.floor(rnd() * 50); A.scan = 0.15 + rnd() * 0.5; A.grain = 0.02 + rnd() * 0.1;
  A.vig = 0.35 + rnd() * 0.55; A.hue = rnd();
  A.wave = 0.15 + rnd() * 0.5; A.rgbsh = 0.15 + rnd() * 0.5; A.htone = 0.4 + rnd() * 0.5; A.dither = 0.3 + rnd() * 0.5;
  const O = r.on;
  O.warp = rnd() < 0.8; O.aberr = rnd() < 0.55; O.bloom = rnd() < 0.7;
  O.grain = rnd() < 0.65; O.vig = rnd() < 0.85; O.glitch = rnd() < 0.3;
  O.scan = rnd() < 0.22; O.hue = rnd() < 0.3;
  O.wave = rnd() < 0.25; O.rgbsh = rnd() < 0.3; O.dither = rnd() < 0.2;
  O.edge = false; O.post = false; O.pixel = false; O.htone = false;   // a lo sumo un «look» fuerte
  const looks = ['none', 'none', 'edge', 'post', 'pixel', 'htone'], pick = looks[Math.floor(rnd() * looks.length)];
  if (pick !== 'none') O[pick] = true;
  r.tog.mirror = rnd() < 0.3; r.tog.invert = rnd() < 0.18; r.tog.duo = rnd() < 0.3;
  r.tog.cosmic = rnd() < 0.35; r.cosfreq = [0.5, 1, 1, 1.5, 2][Math.floor(rnd() * 5)];
  const h0 = rnd(), esquemas = [0.5, 0.33, -0.33, 0.08, 0.14], h1 = (h0 + esquemas[Math.floor(rnd() * esquemas.length)] + 1) % 1;
  r.colA = hsl(h0, 0.45 + rnd() * 0.3, 0.03 + rnd() * 0.05);
  r.colB = hsl(h0, 0.8 + rnd() * 0.2, 0.5 + rnd() * 0.12);
  r.colC = hsl(h1, 0.85 + rnd() * 0.15, 0.55 + rnd() * 0.15);
  // lo nuevo de ZETA SHADERS va después, para no correr las tiradas de arriba
  r.capa.on = rnd() < 0.28;
  r.capa.mode = Math.floor(rnd() * FAMILIAS.length);
  r.capa.mezcla = MEZCLAS[Math.floor(rnd() * MEZCLAS.length)].k;
  r.capa.cant = 0.35 + rnd() * 0.5; r.capa.escala = 0.6 + rnd() * 1.6;
  if (r.capa.mode === r.mode) r.capa.on = false;
  r.fb.on = rnd() < 0.14; r.fb.estela = 0.5 + rnd() * 0.42;
  r.fb.zoom = rnd() < 0.5 ? 0 : rnd() * 0.8 - 0.4; r.fb.giro = rnd() < 0.6 ? 0 : rnd() * 0.6 - 0.3;

  if (base) {
    if (fijos.familia) r.mode = base.mode;
    if (fijos.capa) r.capa = { ...base.capa };
    if (fijos.encuadre) for (const k of ['scale', 'sym', 'rot', 'panx', 'pany', 'speed']) r[k] = base[k];
    if (fijos.efectos) { r.amt = { ...base.amt }; r.on = { ...base.on }; r.contrast = base.contrast; r.fb = { ...base.fb };
      r.tog.mirror = base.tog.mirror; r.tog.invert = base.tog.invert; r.tog.duo = base.tog.duo; }
    if (fijos.paleta) { r.colA = base.colA.slice(); r.colB = base.colB.slice(); r.colC = base.colC.slice(); r.tog.cosmic = base.tog.cosmic; r.cosfreq = base.cosfreq; }
    if (r.capa.on && r.capa.mode === r.mode) r.capa.on = false;
  }
  return r;
}

/** Una prima cercana de la receta: mismo shader, perillas corridas. */
export function mutar(base, rnd, fuerza = 0.22) {
  const r = normalizar(JSON.parse(JSON.stringify(base)));
  const j = (v, a, b) => Math.max(a, Math.min(b, v + (rnd() * 2 - 1) * fuerza * (b - a)));
  r.scale = j(r.scale, 0.5, 6); r.speed = j(r.speed, 0.05, 2); r.contrast = j(r.contrast, 0.6, 2.2);
  if (rnd() < 0.5) { r.panx = j(r.panx, -3, 3); r.pany = j(r.pany, -3, 3); }
  if (rnd() < 0.35) r.rot = j(r.rot, 0, 6.2832);
  if (rnd() < 0.25) r.sym = rnd() < 0.5 ? 0 : 3 + Math.floor(rnd() * 8);
  for (const f of FX) r.amt[f.k] = f.paso ? Math.round(j(r.amt[f.k], f.min, f.max)) : j(r.amt[f.k], f.min, f.max);
  const suaves = ['warp', 'aberr', 'bloom', 'grain', 'vig', 'glitch', 'scan', 'hue', 'wave', 'rgbsh', 'dither'];
  const cual = suaves[Math.floor(rnd() * suaves.length)];
  if (rnd() < 0.6) r.on[cual] = !r.on[cual];
  if (rnd() < 0.2) { const fuertes = ['edge', 'post', 'pixel', 'htone']; const f = fuertes[Math.floor(rnd() * fuertes.length)]; const estaba = r.on[f]; fuertes.forEach(x => { r.on[x] = false; }); r.on[f] = !estaba; }
  if (rnd() < 0.2) r.tog.mirror = !r.tog.mirror;
  if (rnd() < 0.15) r.tog.duo = !r.tog.duo;
  const giro = (rnd() * 2 - 1) * 0.09;
  for (const c of ['colA', 'colB', 'colC']) { const [h, s, l] = aHsl(r[c]); r[c] = hsl(h + giro + (c === 'colC' ? (rnd() * 2 - 1) * 0.06 : 0), s, l); }
  if (r.capa.on) { r.capa.cant = j(r.capa.cant, 0.1, 1); r.capa.escala = j(r.capa.escala, 0.3, 3); if (rnd() < 0.25) r.capa.mezcla = MEZCLAS[Math.floor(rnd() * MEZCLAS.length)].k; }
  else if (rnd() < 0.15) { r.capa.on = true; r.capa.mode = Math.floor(rnd() * FAMILIAS.length); if (r.capa.mode === r.mode) r.capa.on = false; }
  if (r.fb.on) { r.fb.estela = j(r.fb.estela, 0.3, 0.95); r.fb.zoom = j(r.fb.zoom, -0.6, 0.6); }
  r.seed = Math.floor(rnd() * 1e6);
  return r;
}
