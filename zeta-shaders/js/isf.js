// isf.js — el formato de ZETA SHADERS es ISF (encabezado JSON + GLSL).
// Acá vive todo lo que lee, arma y traduce ese formato: es el PUENTE ISF
// de antes, ahora en los dos sentidos (Shadertoy / GLSL suelto ⇄ ISF).

const RE_CAB = /^\s*\/\*\s*(\{[\s\S]*?\})\s*\*\//;

export function leerHeader(src) {
  const m = RE_CAB.exec(src || '');
  if (!m) return { json: null, fin: 0 };
  try {
    const json = JSON.parse(m[1]);
    return { json: json && typeof json === 'object' ? json : null, fin: m[0].length };
  } catch (e) {
    let linea = 1;
    const p = /position (\d+)/.exec(e.message);
    if (p) linea = src.slice(0, src.indexOf(m[1]) + (+p[1])).split('\n').length;
    return { json: null, error: e.message, linea, fin: m[0].length };
  }
}

export function cuerpoDe(src) {
  return src.slice(leerHeader(src).fin).replace(/^\s*\n/, '');
}

// Un INPUT por renglón: se lee de corrido y se edita a mano sin perderse.
export function armarHeader(h) {
  const r = ['/*{'];
  const simples = Object.keys(h).filter(k => k !== 'INPUTS' && k !== 'PASSES');
  const partes = simples.map(k => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(h[k]));
  if (Array.isArray(h.INPUTS)) {
    partes.push('  "INPUTS": [\n' + h.INPUTS.map(i => '    ' + JSON.stringify(i)).join(',\n') + '\n  ]');
  }
  if (Array.isArray(h.PASSES)) {
    partes.push('  "PASSES": [' + h.PASSES.map(p => JSON.stringify(p)).join(', ') + ']');
  }
  r.push(partes.join(',\n'));
  r.push('}*/');
  return r.join('\n');
}

export function conHeader(src, h) {
  return armarHeader(h) + '\n\n' + cuerpoDe(src);
}

const redondo = x => Math.round(x * 1000) / 1000;

// Deja los valores actuales como DEFAULT: el .fs que sale es lo que estás viendo.
export function conValores(src, vals) {
  const { json } = leerHeader(src);
  if (!json || !Array.isArray(json.INPUTS)) return src;
  const h = JSON.parse(JSON.stringify(json));
  for (const i of h.INPUTS) {
    const v = vals[i.NAME];
    if (v === undefined || v === null) continue;
    if (i.TYPE === 'float') i.DEFAULT = redondo(+v);
    else if (i.TYPE === 'long') i.DEFAULT = Math.round(+v);
    else if (i.TYPE === 'bool') i.DEFAULT = v ? 1 : 0;
    else if (i.TYPE === 'color' && Array.isArray(v)) i.DEFAULT = v.slice(0, 4).map(redondo);
    else if (i.TYPE === 'point2D' && Array.isArray(v)) i.DEFAULT = v.slice(0, 2).map(redondo);
  }
  return conHeader(src, h);
}

export function detectar(src) {
  const cab = RE_CAB.exec(src);
  if (cab && /"(INPUTS|ISFVSN|DESCRIPTION|PASSES|CATEGORIES)"/.test(cab[1])) return 'isf';
  if (/void\s+mainImage\s*\(/.test(src)) return 'shadertoy';
  if (/\bRENDERSIZE\b|\bisf_FragNormCoord\b/.test(src)) return 'isf';
  return 'glsl';
}

const RESERVADAS = ['TIME', 'TIMEDELTA', 'RENDERSIZE', 'FRAMEINDEX', 'DATE', 'PASSINDEX', 'isf_FragNormCoord'];
const TIPO_DE_UNIFORM = { float: 'float', int: 'long', bool: 'bool', vec2: 'point2D', vec3: 'color', vec4: 'color', sampler2D: 'image' };

// Nombres que usan The Book of Shaders, glslsandbox y three.js para lo que ISF ya trae.
const ALIAS = [
  { re: /^(u_time|uTime|u_Time|time|iTime|iGlobalTime)$/, tipo: 'float', por: 'TIME' },
  { re: /^(u_resolution|uResolution|resolution|u_Resolution)$/, tipo: 'vec2', por: 'RENDERSIZE' },
  { re: /^(u_resolution|uResolution|resolution|iResolution)$/, tipo: 'vec3', por: 'vec3(RENDERSIZE,1.0)' },
];

/**
 * Shadertoy o GLSL suelto → ISF. Devuelve { src, notas }.
 * No toca un ISF que ya lo es.
 */
export function aISF(crudo, meta = {}) {
  const dialecto = detectar(crudo);
  if (dialecto === 'isf') return { src: crudo, notas: [], dialecto };
  const notas = [];
  const inputs = [];
  const s_alias = [], s_mouse = [], s_vec3 = [];
  const tiene = n => inputs.some(i => i.NAME === n);
  let s = crudo.replace(/\r\n/g, '\n');

  s = s.replace(/^[ \t]*#version[^\n]*\n?/gm, '');
  s = s.replace(/^[ \t]*precision\s+\w+\s+\w+\s*;[ \t]*\n?/gm, '');

  // uniforms declarados: los conocidos pasan a ser lo que ISF ya da; el resto, controles
  s = s.replace(/^[ \t]*uniform\s+(float|int|bool|vec2|vec3|vec4|sampler2D)\s+(\w+)\s*;[^\n]*\n?/gm, (linea, tipo, nombre) => {
    if (RESERVADAS.includes(nombre)) return '';
    const a = ALIAS.find(x => x.tipo === tipo && x.re.test(nombre));
    if (a) { s_alias.push([nombre, a.por]); return ''; }
    if (/^(u_mouse|uMouse|mouse|iMouse)$/.test(nombre)) { s_mouse.push([nombre, tipo]); return ''; }
    if (/^i[A-Z]/.test(nombre)) return '';
    if (!tiene(nombre)) {
      const T = TIPO_DE_UNIFORM[tipo];
      const i = { NAME: nombre, TYPE: T };
      if (T === 'float') Object.assign(i, { DEFAULT: 0.5, MIN: 0, MAX: 1 });
      else if (T === 'long') Object.assign(i, { DEFAULT: 1, MIN: 0, MAX: 10 });
      else if (T === 'bool') i.DEFAULT = 0;
      else if (T === 'color') i.DEFAULT = [1, 1, 1, 1];
      else if (T === 'point2D') Object.assign(i, { DEFAULT: [0.5, 0.5], MIN: [0, 0], MAX: [1, 1] });
      inputs.push(i);
      notas.push('uniform ' + nombre + ' → control ' + T + (tipo === 'vec3' ? ' (se usa como ' + nombre + '.rgb)' : ''));
      if (tipo === 'vec3') s_vec3.push(nombre);
    }
    return '';
  });
  for (const [nombre, por] of s_alias.splice(0)) s = s.replace(new RegExp('\\b' + nombre + '\\b', 'g'), por);
  for (const nombre of s_vec3.splice(0)) s = s.replace(new RegExp('\\b' + nombre + '\\b(?!\\s*\\.)', 'g'), nombre + '.rgb');
  for (const [nombre, tipo] of s_mouse.splice(0)) {
    const enPixeles = nombre !== 'mouse';
    const expr = tipo === 'vec4' ? 'vec4(mouse*RENDERSIZE,0.0,0.0)' : enPixeles ? '(mouse*RENDERSIZE)' : 'mouse';
    if (nombre !== 'mouse' || tipo !== 'vec2') s = s.replace(new RegExp('\\b' + nombre + '\\b', 'g'), expr);
    if (!tiene('mouse')) inputs.push({ NAME: 'mouse', TYPE: 'point2D', LABEL: 'puntero', DEFAULT: [0.5, 0.5], MIN: [0, 0], MAX: [1, 1] });
    notas.push(nombre + ' → control de punto «mouse» (también se mueve arrastrando sobre la imagen)');
  }

  // Shadertoy
  s = s.replace(/\biResolution\.xy\b/g, 'RENDERSIZE');
  s = s.replace(/\biResolution\.x\b/g, 'RENDERSIZE.x').replace(/\biResolution\.y\b/g, 'RENDERSIZE.y');
  s = s.replace(/\biResolution\b/g, 'vec3(RENDERSIZE,1.0)');
  s = s.replace(/\bi(Global)?Time\b/g, 'TIME');
  s = s.replace(/\biChannelTime\s*\[\s*\d+\s*\]/g, 'TIME');
  s = s.replace(/\biTimeDelta\b/g, 'TIMEDELTA');
  s = s.replace(/\biFrameRate\b/g, '(1.0/max(TIMEDELTA,0.0001))');
  s = s.replace(/\biFrame\b/g, 'FRAMEINDEX');
  s = s.replace(/\biDate\b/g, 'DATE');
  s = s.replace(/\biSampleRate\b/g, '44100.0');
  if (/\biMouse\b/.test(s)) {
    s = s.replace(/\biMouse\b/g, 'vec4(mouse*RENDERSIZE,0.0,0.0)');
    if (!tiene('mouse')) inputs.push({ NAME: 'mouse', TYPE: 'point2D', LABEL: 'puntero', DEFAULT: [0.5, 0.5], MIN: [0, 0], MAX: [1, 1] });
    notas.push('iMouse → control de punto «mouse»');
  }
  s = s.replace(/\btextureLod\s*\(/g, 'texture2D(').replace(/\btexture\s*\(/g, 'texture2D(');
  const canales = [...new Set(s.match(/\biChannel\d\b/g) || [])].sort();
  canales.forEach((ch, n) => {
    const nombre = n === 0 ? 'inputImage' : 'inputImage' + n;
    const idx = ch.slice(-1);
    s = s.replace(new RegExp('texture2D\\s*\\(\\s*' + ch + '\\s*,', 'g'), 'IMG_NORM_PIXEL(' + nombre + ',');
    s = s.replace(new RegExp('\\biChannelResolution\\s*\\[\\s*' + idx + '\\s*\\]', 'g'), 'vec3(IMG_SIZE(' + nombre + '),1.0)');
    s = s.replace(new RegExp('\\b' + ch + '\\b', 'g'), nombre);
    if (!tiene(nombre)) inputs.push({ NAME: nombre, TYPE: 'image', LABEL: 'imagen ' + (n + 1) });
    notas.push(ch + ' → entrada de imagen «' + nombre + '» (elegí foto, video o cámara en Controles)');
  });
  s = s.replace(/\biChannelResolution\s*\[\s*\d+\s*\]/g, 'vec3(RENDERSIZE,1.0)');

  // GLSL ES 3 suelto: "out vec4 color;" y varyings que venían de un vertex shader ajeno
  s = s.replace(/^[ \t]*(?:layout\s*\([^)]*\)\s*)?out\s+vec4\s+(\w+)\s*;[^\n]*$/gm, (l, n) => '#define ' + n + ' gl_FragColor');
  s = s.replace(/^[ \t]*(?:varying|in)\s+vec2\s+(\w+)\s*;[^\n]*$/gm, (l, n) => {
    if (n === 'isf_FragNormCoord') return '';
    notas.push('varying ' + n + ' → coordenada del píxel');
    return /surfacePosition/i.test(n)
      ? '#define ' + n + ' ((isf_FragNormCoord-0.5)*vec2(RENDERSIZE.x/RENDERSIZE.y,1.0))'
      : '#define ' + n + ' isf_FragNormCoord';
  });

  const hayMain = /\bvoid\s+main\s*\(\s*(void)?\s*\)/.test(s);
  if (/void\s+mainImage\s*\(/.test(s) && !hayMain) {
    s = s.trimEnd() + '\n\nvoid main(){\n  vec4 c = vec4(0.0);\n  mainImage(c, gl_FragCoord.xy);\n  gl_FragColor = vec4(c.rgb, 1.0);\n}\n';
    notas.push('mainImage() envuelta en main()');
  } else if (!hayMain) {
    notas.push('No encontré main() ni mainImage(): fijate que el shader esté completo.');
  }

  const h = {
    DESCRIPTION: meta.nombre || (dialecto === 'shadertoy' ? 'Traído de Shadertoy' : 'GLSL traído a ISF'),
    CREDIT: meta.credito || 'convertido con ZETA SHADERS',
    ISFVSN: '2',
    CATEGORIES: [inputs.some(i => i.TYPE === 'image') ? 'filter' : 'generator'],
    INPUTS: inputs,
  };
  return { src: armarHeader(h) + '\n\n' + s.replace(/\n{3,}/g, '\n\n').trim() + '\n', notas, dialecto };
}

const num = x => { const s = String(redondo(+x)); return /[.e]/.test(s) ? s : s + '.0'; };

/** ISF → código para pegar en Shadertoy (un pase). Devuelve { src, notas }. */
export function aShadertoy(src, vals = {}) {
  const { json: h, fin } = leerHeader(src);
  let b = src.slice(fin).trim();
  const notas = [], arriba = [];
  let canal = 0;
  for (const i of (h && h.INPUTS) || []) {
    const v = vals[i.NAME] !== undefined ? vals[i.NAME] : i.DEFAULT;
    if (i.TYPE === 'float') arriba.push('const float ' + i.NAME + ' = ' + num(v ?? 0.5) + ';');
    else if (i.TYPE === 'long') arriba.push('const int ' + i.NAME + ' = ' + Math.round(+v || 0) + ';');
    else if (i.TYPE === 'bool' || i.TYPE === 'event') arriba.push('const bool ' + i.NAME + ' = ' + (v ? 'true' : 'false') + ';');
    else if (i.TYPE === 'color') { const c = Array.isArray(v) ? v : [1, 1, 1, 1]; arriba.push('const vec4 ' + i.NAME + ' = vec4(' + [0, 1, 2, 3].map(k => num(c[k] ?? 1)).join(',') + ');'); }
    else if (i.TYPE === 'point2D') arriba.push('#define ' + i.NAME + ' ' + (Array.isArray(i.MAX) ? '(iMouse.xy/iResolution.xy)' : 'iMouse.xy'));
    else if (i.TYPE === 'image') { arriba.push('#define ' + i.NAME + ' iChannel' + canal); notas.push('«' + i.NAME + '» quedó en iChannel' + canal + ': cargale una textura ahí'); canal++; }
    else notas.push('«' + i.NAME + '» (' + i.TYPE + ') no tiene equivalente directo en Shadertoy');
  }
  if (h && Array.isArray(h.PASSES) && h.PASSES.some(p => p && p.TARGET)) {
    notas.push('Este shader usa búferes entre cuadros: en Shadertoy cada uno va en su pestaña (Buffer A, B…). Lo que copiaste es el código completo, hay que repartirlo.');
  }
  if (/\bIMG_/.test(b)) {
    arriba.push('#define IMG_NORM_PIXEL(i,uv) texture(i,uv)', '#define IMG_PIXEL(i,px) texture(i,(px)/iResolution.xy)',
      '#define IMG_THIS_PIXEL(i) texture(i,gl_FragCoord.xy/iResolution.xy)', '#define IMG_THIS_NORM_PIXEL(i) texture(i,gl_FragCoord.xy/iResolution.xy)',
      '#define IMG_SIZE(i) iResolution.xy');
  }
  b = b.replace(/\bisf_FragNormCoord\b/g, '(gl_FragCoord.xy/iResolution.xy)')
    .replace(/\bRENDERSIZE\b/g, 'iResolution.xy').replace(/\bTIMEDELTA\b/g, 'iTimeDelta').replace(/\bTIME\b/g, 'iTime')
    .replace(/\bFRAMEINDEX\b/g, 'iFrame').replace(/\bDATE\b/g, 'iDate').replace(/\bPASSINDEX\b/g, '0')
    .replace(/\btexture2D\s*\(/g, 'texture(').replace(/\bgl_FragColor\b/g, 'fragColor')
    .replace(/\bvoid\s+main\s*\(\s*(void)?\s*\)/, 'void mainImage(out vec4 fragColor, in vec2 fragCoord)');
  const titulo = '// ' + ((h && h.DESCRIPTION) || 'ZETA SHADERS') + '\n// hecho con ZETA SHADERS · hg-vl.com\n';
  return { src: titulo + (arriba.length ? arriba.join('\n') + '\n\n' : '') + b + '\n', notas };
}

/** Sube cada `const float x = 1.0;` suelto a control del encabezado. */
export function promoverConstantes(src) {
  const { json } = leerHeader(src);
  const h = json ? JSON.parse(JSON.stringify(json)) : { DESCRIPTION: '', ISFVSN: '2', INPUTS: [] };
  h.INPUTS = h.INPUTS || [];
  let cuerpo = cuerpoDe(src), n = 0;
  const r4 = x => +(+x).toFixed(4);
  cuerpo = cuerpo.replace(/^[ \t]*const\s+float\s+(\w+)\s*=\s*(-?[\d.]+(?:[eE][-+]?\d+)?)\s*;[^\n]*\n?/gm, (l, nombre, valor) => {
    if (h.INPUTS.some(i => i.NAME === nombre)) return l;
    const v = parseFloat(valor);
    if (!Number.isFinite(v)) return l;
    h.INPUTS.push({ NAME: nombre, TYPE: 'float', DEFAULT: r4(v), MIN: r4(Math.min(0, v * 2)), MAX: r4(v === 0 ? 1 : Math.abs(v) * 3) });
    n++;
    return '';
  });
  return { src: n ? armarHeader(h) + '\n\n' + cuerpo : src, n };
}

/** Agrega un control al encabezado (crea el encabezado si no había). */
export function agregarInput(src, tipo) {
  const { json } = leerHeader(src);
  const h = json ? JSON.parse(JSON.stringify(json)) : { DESCRIPTION: 'Sin nombre', ISFVSN: '2', INPUTS: [] };
  h.INPUTS = h.INPUTS || [];
  const base = { float: 'nivel', color: 'tinte', bool: 'activo', point2D: 'punto', image: 'inputImage', long: 'modo', audioFFT: 'espectro' }[tipo] || 'control';
  let nombre = base, k = 2;
  while (h.INPUTS.some(i => i.NAME === nombre)) nombre = base + (k++);
  const i = { NAME: nombre, TYPE: tipo };
  if (tipo === 'float') Object.assign(i, { DEFAULT: 0.5, MIN: 0, MAX: 1 });
  if (tipo === 'color') i.DEFAULT = [0.62, 0.48, 1, 1];
  if (tipo === 'bool') i.DEFAULT = 1;
  if (tipo === 'point2D') Object.assign(i, { DEFAULT: [0.5, 0.5], MIN: [0, 0], MAX: [1, 1] });
  if (tipo === 'long') Object.assign(i, { DEFAULT: 0, VALUES: [0, 1, 2], LABELS: ['uno', 'dos', 'tres'] });
  h.INPUTS.push(i);
  return { src: armarHeader(h) + '\n\n' + cuerpoDe(src), nombre };
}

export function nombreDe(src) {
  const { json } = leerHeader(src);
  return (json && typeof json.DESCRIPTION === 'string' && json.DESCRIPTION.trim()) || '';
}
