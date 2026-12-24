// Cómo se nombra un control en un guion, con las mismas palabras que enseña la pantalla:
//   button "Guardar"            por papel y nombre exacto
//   button ~ "Guard"            el nombre contiene ese texto
//   button "Borrar" #2          el segundo que cumple
//   button "Borrar" << listitem ~ "Leche"      dentro de otro
//   listitem ~ "Leche"          para lo que no tiene nombre propio, vale su texto
//   texto "Reserva hecha"       cualquier elemento con ese texto
//   css .aviso                  último recurso
const PARTE = /^(texto|css|[a-z]+)(?:\s*(~)?\s*("(?:[^"\\]|\\.)*"))?(?:\s*#(\d+))?$/;
const CON_NOMBRE = new Set(['alert', 'alertdialog', 'button', 'checkbox', 'combobox', 'dialog', 'form', 'gridcell', 'cell', 'heading',
  'img', 'link', 'menuitem', 'navigation', 'option', 'radio', 'region', 'row', 'rowheader', 'columnheader', 'searchbox', 'slider', 'spinbutton', 'switch', 'tab',
  'table', 'textbox', 'group', 'list', 'progressbar', 'main']);

export class SelectorMalo extends Error {}

export function analizar(texto) {
  if (typeof texto !== 'string' || !texto.trim()) throw new SelectorMalo('falta el control («en»)');
  return partir(texto).map((trozo) => {
    if (trozo.startsWith('css ')) return { papel: 'css', nombre: trozo.slice(4).trim() };
    const m = PARTE.exec(trozo);
    if (!m) throw new SelectorMalo(`no entiendo el control: ${trozo.slice(0, 80)}. Ejemplo: button "Guardar" << listitem ~ "Leche"`);
    let nombre;
    try { nombre = m[3] === undefined ? undefined : JSON.parse(m[3]); } catch { throw new SelectorMalo(`comillas mal puestas: ${trozo.slice(0, 80)}`); }
    if (m[1] === 'texto' && nombre === undefined) throw new SelectorMalo('«texto» necesita unas comillas con el texto');
    return { papel: m[1], contiene: Boolean(m[2]), nombre, puesto: m[4] ? Number(m[4]) : undefined };
  });
}

function partir(texto) {                                      // por «<<», fuera de comillas
  const trozos = []; let actual = ''; let dentro = false;
  for (let i = 0; i < texto.length; i++) {
    if (texto[i] === '\\' && dentro) { actual += texto[i] + (texto[++i] ?? ''); continue; }
    if (texto[i] === '"') dentro = !dentro;
    if (!dentro && texto.startsWith('<<', i)) { trozos.push(actual.trim()); actual = ''; i++; continue; }
    actual += texto[i];
  }
  return [...trozos, actual.trim()];
}

export function localizar(pagina, texto) {
  let ambito = pagina;
  for (const p of analizar(texto).reverse()) {
    let l;
    if (p.papel === 'css') l = ambito.locator(p.nombre);
    else if (p.papel === 'texto') l = ambito.getByText(p.nombre, { exact: !p.contiene });
    else if (p.nombre === undefined) l = ambito.getByRole(p.papel);
    else if (CON_NOMBRE.has(p.papel) && !p.contiene) l = ambito.getByRole(p.papel, { name: p.nombre, exact: true });
    else if (CON_NOMBRE.has(p.papel)) l = ambito.getByRole(p.papel, { name: p.nombre }).or(ambito.getByRole(p.papel).filter({ hasText: p.nombre }));
    else l = ambito.getByRole(p.papel).filter({ hasText: p.nombre });
    ambito = p.puesto ? l.nth(p.puesto - 1) : l;
  }
  return ambito;
}
