/* Lo que comparten la portada (/) y el hub (/labs/) para mostrar el compendio.
 * Va después de /labs/apps.js, que es donde viven las categorías y las apps.
 *
 *   HGC.cats, HGC.apps   los datos, con `cuenta` calculada en cada categoría
 *   HGC.cat(id)          la categoría
 *   HGC.barras(el)       dibuja las barras dentro de `el` y devuelve los botones
 *   HGC.va(app, texto)   ¿la app coincide con lo que se escribió?
 */
(() => {
  const cats = window.HG_CATS || [], apps = window.HG_APPS || [];
  const porId = Object.fromEntries(cats.map((c) => [c.id, c]));
  for (const c of cats) c.cuenta = apps.filter((a) => a.cat === c.id).length;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Sin mayúsculas ni tildes: «guion» encuentra GUIÓN DE CAMPAÑA.
  const llano = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Las etiquetas del compendio vienen como «audio · separación ML»; en un renglón se leen mejor con coma.
  const coma = (s) => String(s || '').replace(/\s*·\s*/g, ', ');
  const plural = (n) => `${n} ${n === 1 ? 'herramienta' : 'herramientas'}`;
  const cat = (id) => porId[id] || { id, name: id, sub: '', c: '#bfbfbf', t: '#000', cuenta: 0 };
  const indice = new Map(apps.map((a) => [a, llano(`${a.name} ${a.tag} ${a.desc} ${cat(a.cat).name}`)]));
  const va = (a, texto) => !texto || indice.get(a).includes(llano(texto.trim()));

  function barras(el) {
    el.innerHTML = cats.map((c, i) => `<button class="hg-barra" type="button" data-cat="${esc(c.id)}" aria-pressed="false" style="--c:${c.c};--t:${c.t};--i:${i}">
      <span class="q" aria-hidden="true">${c.cuenta}</span><span class="n">${esc(c.name)}</span><span class="hg-salto">, ${plural(c.cuenta)}</span></button>`).join('');
    return [...el.querySelectorAll('.hg-barra')];
  }

  /* Escribir en cualquier lado lleva el foco al buscador: la página entera es el buscador. */
  function escribirBusca(input) {
    document.addEventListener('keydown', (e) => {
      if (e.key.length !== 1 || !/[\p{L}\p{N}]/u.test(e.key) || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      input.focus();
    });
  }

  window.HGC = { cats, apps, cat, esc, llano, coma, plural, va, barras, escribirBusca };
})();
