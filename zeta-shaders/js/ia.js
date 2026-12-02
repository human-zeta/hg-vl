// ia.js — pedirle un shader a un modelo (lo que hacía AETHER). El modelo
// escribe, la GPU juzga: si no compila, el error vuelve al modelo y corrige.
// La clave es de quien usa la página, vive en su navegador y viaja directo al
// proveedor que eligió; no pasa por ningún servidor nuestro.

export const PROVEEDORES = {
  gemini: { nombre: 'Gemini', modelos: ['gemini-3.6-flash'], clave: 'https://aistudio.google.com/apikey' },
  claude: { nombre: 'Claude', modelos: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'], clave: 'https://console.anthropic.com/settings/keys' },
  grok: { nombre: 'Grok', modelos: ['grok-4'], clave: 'https://console.x.ai/' },
};

const SISTEMA = `Sos un experto en shaders ISF (Interactive Shader Format) para VJs y artistas visuales. Escribís shaders que compilan a la primera y se ven bien proyectados.

SALIDA: devolvés solo el código ISF completo. Sin markdown, sin bloques de código, sin explicaciones. Empieza con el encabezado JSON dentro de /*{ ... }*/ y sigue con el GLSL.

ENCABEZADO: /*{ "DESCRIPTION": "nombre corto", "CREDIT": "ZETA SHADERS", "ISFVSN": "2", "CATEGORIES": ["generator"], "INPUTS": [...] }*/
Cada INPUT lleva "NAME" (identificador GLSL válido), "TYPE", "LABEL" (en castellano, corto) y "DEFAULT"; los float también "MIN" y "MAX". TYPE puede ser "float", "bool", "long" (con "VALUES" y "LABELS"), "color" (DEFAULT [r,g,b,a] de 0 a 1), "point2D" (con "MIN":[0,0] y "MAX":[1,1]), "image" o "audioFFT". Poné entre 3 y 8 controles que de verdad cambien la imagen, siempre uno de velocidad y al menos uno de color. Los INPUTS quedan disponibles como uniforms con su nombre: no los declares.

GLSL (ES 1.00, el dialecto de ISF): no escribas #version ni precision. Coordenada del píxel de 0 a 1: isf_FragNormCoord. Tamaño en píxeles: RENDERSIZE. Segundos: TIME. Salida: gl_FragColor = vec4(rgb, 1.0). Corregí el aspecto con RENDERSIZE.x/RENDERSIZE.y. Texturas: IMG_NORM_PIXEL(nombre, uv). Declarás todas las variables y funciones antes de usarlas. No mezcles int y float sin convertir (1.0, float(i)). Los bucles for tienen límite constante. Nada de GLSL ES 3 (texture(), in/out, operadores de bits, arreglos dinámicos).

MEMORIA ENTRE CUADROS (solo si el pedido habla de estela, feedback, simulación o algo que se acumula): agregá "PASSES": [{"TARGET": "bufA", "PERSISTENT": true, "FLOAT": true}, {}] al encabezado. El mismo main() corre una vez por pase; PASSINDEX dice cuál. En el pase 0 leés el cuadro anterior con IMG_NORM_PIXEL(bufA, uv) y escribís el nuevo; en el último mostrás IMG_THIS_PIXEL(bufA).

ESTILO: si el pedido no habla de color, fondo oscuro con uno o dos acentos vivos y buen contraste. Evitá el ruido blanco a pantalla completa y los parpadeos fuertes salvo que te los pidan.

Si te paso un shader existente, cambiá lo que se pide y conservá el resto (nombres de controles incluidos). Si te paso un error del compilador, corregilo y devolvé el ISF completo otra vez.`;

const LS = k => 'zs_ia_' + k;
export const prefs = {
  get proveedor() { const p = localStorage.getItem(LS('prov')); return PROVEEDORES[p] ? p : 'gemini'; },
  set proveedor(p) { localStorage.setItem(LS('prov'), p); },
  modelo(p) { return localStorage.getItem(LS('modelo_' + p)) || PROVEEDORES[p].modelos[0]; },
  ponerModelo(p, m) { m ? localStorage.setItem(LS('modelo_' + p), m) : localStorage.removeItem(LS('modelo_' + p)); },
  // quien ya había cargado su clave en Aether no la tiene que pegar de nuevo
  clave(p) { return localStorage.getItem(LS('clave_' + p)) || localStorage.getItem('aether2_key_' + p) || ''; },
  ponerClave(p, c) { c ? localStorage.setItem(LS('clave_' + p), c) : localStorage.removeItem(LS('clave_' + p)); },
};

const dormir = ms => new Promise(r => setTimeout(r, ms));

async function pedirHttp(url, opciones, etiqueta, alAviso) {
  let ultimo = etiqueta + ': error de red';
  for (let intento = 0; intento < 3; intento++) {
    let res;
    try { res = await fetch(url, opciones); }
    catch (e) { ultimo = 'No pude conectar con ' + etiqueta + ' (' + e.message + ')'; if (intento < 2) { await dormir(1500); continue; } throw new Error(ultimo); }
    if (res.ok) return res.json();
    const txt = await res.text();
    let detalle = txt.slice(0, 220);
    try { const j = JSON.parse(txt); detalle = (j.error && (j.error.message || j.error)) || detalle; } catch (e) { /* no era JSON */ }
    if (res.status === 429 && intento < 2) {
      const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(txt), espera = Math.min(m ? Math.ceil(+m[1]) : 4 * (intento + 1), 30);
      alAviso && alAviso(etiqueta + ' pidió esperar: reintento en ' + espera + ' s');
      await dormir(espera * 1000); continue;
    }
    if (res.status === 401 || res.status === 403) throw new Error(etiqueta + ' rechazó la clave (' + res.status + '). Revisala en la pestaña IA. ' + String(detalle).slice(0, 140));
    if (res.status === 429) throw new Error(etiqueta + ' cortó por límite de uso (429). Esperá un rato o revisá el plan de tu cuenta.');
    throw new Error(etiqueta + ' respondió ' + res.status + ': ' + String(detalle).slice(0, 200));
  }
  throw new Error(ultimo);
}

async function gemini(historial, modelo, clave, alAviso) {
  const j = await pedirHttp('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': clave },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: SISTEMA }] }, contents: historial.map(m => ({ role: m.rol === 'modelo' ? 'model' : 'user', parts: [{ text: m.texto }] })) }),
  }, 'Gemini', alAviso);
  const c = j.candidates && j.candidates[0], partes = c && c.content && c.content.parts;
  if (!partes || !partes.length) throw new Error('Gemini no devolvió texto (' + ((c && c.finishReason) || 'respuesta vacía') + '). Probá con otro pedido.');
  return partes.map(p => p.text || '').join('');
}

async function claude(historial, modelo, clave, alAviso) {
  const cuerpo = { model: modelo, max_tokens: 16000, system: SISTEMA, messages: historial.map(m => ({ role: m.rol === 'modelo' ? 'assistant' : 'user', content: m.texto })) };
  const cabeceras = { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' };
  // En los modelos actuales el esfuerzo es la perilla de cuánto piensa: «medium» alcanza para un shader.
  if (/^claude-(opus|sonnet|haiku|fable|mythos)-5/.test(modelo)) cuerpo.output_config = { effort: 'medium' };
  // Si un filtro de seguridad declina el pedido, que otro modelo lo intente en la misma llamada.
  if (/^claude-(fable-5|opus-5|sonnet-5-5)/.test(modelo)) { cuerpo.fallbacks = 'default'; cabeceras['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
  const j = await pedirHttp('https://api.anthropic.com/v1/messages', { method: 'POST', headers: cabeceras, body: JSON.stringify(cuerpo) }, 'Claude', alAviso);
  if (j.stop_reason === 'refusal') throw new Error('Claude declinó este pedido' + (j.stop_details && j.stop_details.category ? ' (' + j.stop_details.category + ')' : '') + '. Reformulalo.');
  const texto = (j.content || []).filter(b => b && b.type === 'text').map(b => b.text).join('');
  if (!texto) throw new Error('Claude no devolvió texto (' + (j.stop_reason || 'respuesta vacía') + ').');
  if (j.stop_reason === 'max_tokens') alAviso && alAviso('La respuesta llegó al tope de largo: puede venir cortada.');
  return texto;
}

async function grok(historial, modelo, clave, alAviso) {
  const j = await pedirHttp('https://api.x.ai/v1/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + clave },
    body: JSON.stringify({ model: modelo, messages: [{ role: 'system', content: SISTEMA }].concat(historial.map(m => ({ role: m.rol === 'modelo' ? 'assistant' : 'user', content: m.texto }))) }),
  }, 'Grok', alAviso);
  const c = j.choices && j.choices[0] && j.choices[0].message;
  if (!c || !c.content) throw new Error('Grok no devolvió texto.');
  return c.content;
}

const LLAMAR = { gemini, claude, grok };

export function extraerISF(t) {
  t = String(t).replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();
  const i = t.indexOf('/*');
  return i >= 0 ? t.slice(i) : t;
}

/**
 * o: { pedido, actual?, errores?, probar(src) → null | texto del error, alPaso(texto, tipo) }
 * Devuelve { src } con un shader que compila, o { error }.
 */
export async function crear(o) {
  const p = prefs.proveedor, modelo = prefs.modelo(p), clave = prefs.clave(p);
  if (!clave) return { error: 'Falta la clave de ' + PROVEEDORES[p].nombre + '.' };
  const paso = o.alPaso || (() => {});
  let primero = o.pedido;
  if (o.errores) primero = 'Este shader ISF no compila. Errores del compilador:\n' + o.errores + '\n\nShader:\n' + o.actual + '\n\nCorregilo y devolvé el ISF completo.';
  else if (o.actual) primero = 'Shader ISF actual:\n\n' + o.actual + '\n\nCambio pedido: ' + o.pedido + '\n\nDevolvé el ISF completo con el cambio.';
  const historial = [{ rol: 'usuario', texto: primero }];
  const INTENTOS = 3;
  for (let n = 1; n <= INTENTOS; n++) {
    paso((n === 1 ? 'Le pido el shader a ' : 'Intento ' + n + ' con ') + PROVEEDORES[p].nombre + ' (' + modelo + ')…');
    let crudo;
    try { crudo = await LLAMAR[p](historial, modelo, clave, t => paso(t, 'aviso')); }
    catch (e) { return { error: e.message }; }
    const src = extraerISF(crudo);
    historial.push({ rol: 'modelo', texto: src });
    const error = o.probar(src);
    if (!error) { paso('Compiló. Ya está en pantalla.', 'ok'); return { src }; }
    paso('No compiló: ' + error.split('\n')[0], 'mal');
    if (n < INTENTOS) historial.push({ rol: 'usuario', texto: 'El shader no compiló. Errores del compilador GLSL:\n' + error + '\n\nCorregilo y devolvé el ISF completo (encabezado + GLSL), solo el código.' });
  }
  return { error: 'Después de ' + INTENTOS + ' intentos sigue sin compilar. Probá con un pedido más simple o cambiá de modelo.', ultimo: historial[historial.length - 1].texto };
}
