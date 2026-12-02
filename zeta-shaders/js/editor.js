// editor.js — editor de GLSL sin dependencias: un <textarea> transparente
// sobre una capa pintada con el mismo texto coloreado. Números de renglón,
// marcas de error y Tab que no saca el foco.

const TIPOS = 'void|float|int|bool|vec2|vec3|vec4|ivec2|ivec3|ivec4|bvec2|bvec3|bvec4|mat2|mat3|mat4|sampler2D|const|uniform|varying|in|out|inout|if|else|for|while|do|return|break|continue|discard|struct|precision|highp|mediump|lowp|true|false';
const PROPIOS = 'TIME|TIMEDELTA|RENDERSIZE|FRAMEINDEX|PASSINDEX|DATE|isf_FragNormCoord|gl_FragColor|gl_FragCoord|IMG_NORM_PIXEL|IMG_PIXEL|IMG_THIS_PIXEL|IMG_THIS_NORM_PIXEL|IMG_SIZE';
const RE = new RegExp(
  '(\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*)' +                       // 1 comentario
  '|(^[ \\t]*#[^\\n]*)' +                                           // 2 preprocesador
  '|(\\b\\d+\\.?\\d*(?:[eE][-+]?\\d+)?\\b|\\B\\.\\d+\\b)' +         // 3 número
  '|\\b(' + TIPOS + ')\\b' +                                        // 4 palabra del lenguaje
  '|\\b(' + PROPIOS + ')\\b' +                                      // 5 lo que da ISF
  '|\\b([A-Za-z_]\\w*)(?=\\s*\\()', 'gm');                          // 6 llamada a función
const CLASE = [null, 'k-com', 'k-pre', 'k-num', 'k-tip', 'k-isf', 'k-fn'];
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export function pintar(src) {
  let out = '', ult = 0, m;
  RE.lastIndex = 0;
  while ((m = RE.exec(src))) {
    if (m[0] === '') { RE.lastIndex++; continue; }
    out += esc(src.slice(ult, m.index));
    let g = 1; while (g < 7 && m[g] === undefined) g++;
    const cls = g === 1 && /^\/\*\s*\{/.test(m[0]) ? 'k-cab' : CLASE[g];
    out += '<span class="' + cls + '">' + esc(m[0]) + '</span>';
    ult = m.index + m[0].length;
  }
  return out + esc(src.slice(ult)) + ' ';
}

export function crearEditor(raiz, { alCambiar, alPegar, alAtajo } = {}) {
  raiz.classList.add('ed');
  raiz.innerHTML = '<div class="ed-num" aria-hidden="true"><div></div></div><div class="ed-cuerpo"><div class="ed-marcas" aria-hidden="true"></div><pre class="ed-pinta" aria-hidden="true"></pre><textarea class="ed-texto" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Código del shader"></textarea></div>';
  const num = raiz.querySelector('.ed-num > div'), pinta = raiz.querySelector('.ed-pinta');
  const marcas = raiz.querySelector('.ed-marcas'), ta = raiz.querySelector('.ed-texto');
  let errores = [], renglones = 0;

  const alto = () => parseFloat(getComputedStyle(ta).lineHeight) || 19;
  function numeros() {
    const n = ta.value.split('\n').length;
    if (n !== renglones) { renglones = n; let h = ''; for (let i = 1; i <= n; i++) h += '<i>' + i + '</i>'; num.innerHTML = h; }
    const porLinea = new Map(); errores.forEach(e => { if (e.linea > 0) porLinea.set(e.linea, (porLinea.get(e.linea) || '') + e.msg + '\n'); });
    [...num.children].forEach((el, i) => { const msg = porLinea.get(i + 1); el.className = msg ? 'err' : ''; el.title = msg || ''; });
    const a = alto();
    marcas.innerHTML = [...porLinea.keys()].map(l => '<div style="top:' + ((l - 1) * a) + 'px;height:' + a + 'px"></div>').join('');
  }
  function refrescar() { pinta.innerHTML = pintar(ta.value); numeros(); mover(); }
  function mover() {
    pinta.scrollTop = ta.scrollTop; pinta.scrollLeft = ta.scrollLeft;
    num.style.transform = 'translateY(' + (-ta.scrollTop) + 'px)';
    marcas.style.transform = 'translate(' + (-ta.scrollLeft) + 'px,' + (-ta.scrollTop) + 'px)';
  }
  ta.addEventListener('input', () => { refrescar(); alCambiar && alCambiar(ta.value); });
  ta.addEventListener('scroll', mover);
  ta.addEventListener('paste', () => setTimeout(() => alPegar && alPegar(ta.value), 0));
  ta.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (!document.execCommand('insertText', false, '  ')) { ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
    } else if ((e.metaKey || e.ctrlKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's')) {
      e.preventDefault(); alAtajo && alAtajo(e.key === 'Enter' ? 'compilar' : 'guardar');
    }
  });
  refrescar();

  return {
    get valor() { return ta.value; },
    set valor(v) { if (ta.value === v) return; const st = ta.scrollTop; ta.value = v; errores = []; refrescar(); ta.scrollTop = st; mover(); },
    errores(lista) { errores = lista || []; numeros(); },
    irA(linea) {
      const antes = ta.value.split('\n').slice(0, Math.max(0, linea - 1)).join('\n').length + (linea > 1 ? 1 : 0);
      ta.focus(); ta.setSelectionRange(antes, antes);
      ta.scrollTop = Math.max(0, (linea - 4) * alto()); mover();
    },
    foco() { ta.focus(); },
    refrescar,
  };
}
