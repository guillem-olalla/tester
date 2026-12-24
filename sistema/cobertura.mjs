// Qué parte de la aplicación tocó el agente, sacado solo del registro de la pasada y de las pantallas guardadas. No sabe
// qué aplicación es, así que vale para cualquiera, y por lo mismo no puede saber de lo que el agente nunca llegó a ver.
//   - Una pantalla es una dirección sin su consulta (?a=b). Las que solo cambian en un número o identificador son la misma.
//   - Un control es lo que la pantalla anuncia como botón, enlace, campo, casilla… Los enlaces que llevan a la misma clase
//     de dirección cuentan como uno; el menú, la cabecera y el pie cuentan una vez para toda la aplicación.
//     Los botones de una lista que solo cambian en el dato de su fila («Borrar pan», «Borrar leche») también son uno.
//   - Usado es que una acción que se pudo hacer iba a ese control. Si no se puede saber a cuál iba, se dice aparte.
import { existsSync, readFileSync } from 'node:fs';
import { analizar } from './motor/selector.mjs';

export const NO_PUEDE_SABER = 'Esta cobertura no puede saber de pantallas a las que el agente nunca llegó.';
const CONTROLES = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'spinbutton', 'slider', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem']);
const COMUN = new Set(['banner', 'navigation', 'contentinfo']), REPETIDO = new Set(['listitem', 'row', 'article']);

// «/taller/4» → «/taller/{n}», «/reserva/TB-0009» → «/reserva/{n}», «/informe-2025» → «/informe-{n}».
const trozo = (t) => (/\d/.test(t) ? /^(\p{L}{3,}[-_])\d+$/u.exec(t)?.[1].concat('{n}') ?? '{n}' : t);
export function pantallaDe(direccion) {
  let u; try { u = new URL(direccion, 'http://127.0.0.1/'); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const fuera = !/^(localhost|127\.[\d.]+|\[::1\])$/.test(u.hostname), partir = (r) => { try { return decodeURIComponent(r).split('/').map(trozo).join('/'); } catch { return r; } };
  const ruta = partir(u.pathname).replace(/(.)\/$/, '$1'), h = /^#!?(\/.*)$/.exec(u.hash)?.[1].split('?')[0];     // «#/ajustes» también es una pantalla
  return `${fuera ? u.origin : ''}${h && h !== '/' ? `${ruta === '/' ? '' : ruta}/#${partir(h).replace(/(.)\/$/, '$1')}` : ruta}`;
}

// La pantalla guardada es un árbol con sangrías, como el que lee un lector de pantalla.
export function leerArbol(texto) {
  const raiz = { papel: 'raiz', hijos: [], texto: '' }, pila = [[-1, raiz]];
  for (const l of texto.split('\n')) {
    const m = /^(\s*)- (.*)$/.exec(l); if (!m) continue;
    let resto = m[2], comillas = /^'((?:[^']|'')*)'(.*)$/.exec(resto);
    if (comillas) resto = comillas[1].replaceAll("''", "'") + comillas[2];
    while (pila.at(-1)[0] >= m[1].length) pila.pop();
    const padre = pila.at(-1)[1], url = /^\/url: (.*)$/.exec(resto);
    if (url) { padre.url = sinComillas(url[1]); continue; }
    const n = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])*)(?:: ?(.*))?$/.exec(resto); if (!n) continue;
    const nodo = { papel: n[1], nombre: n[2] ? sinComillas(n[2]) : '', desactivado: / \[disabled\]/.test(n[3]), valor: sinComillas(n[4] ?? ''), hijos: [], padre };
    padre.hijos.push(nodo); pila.push([m[1].length, nodo]);
  }
  return raiz;
}
const sinComillas = (t) => { if (!t.startsWith('"')) return t; try { return JSON.parse(t); } catch { return t.slice(1, -1); } };
const todos = (n) => n.hijos.flatMap((h) => [h, ...todos(h)]);
const textoDe = (n) => [n.nombre, n.valor, ...n.hijos.map(textoDe)].filter(Boolean).join(' ');
const dentroDe = (n, papeles) => { for (let p = n.padre; p; p = p.padre) if (papeles.has(p.papel)) return true; return false; };

// El control de la pantalla al que iba una acción, con las mismas reglas con las que lo busca el navegador (selector.mjs).
export function buscar(raiz, en) {
  let ambito = [raiz];
  for (const p of analizar(en).reverse()) {
    let l = [...new Set(ambito.flatMap(todos))]; const tiene = (t) => t.toLowerCase().includes(p.nombre.toLowerCase());
    if (p.papel === 'css') { const href = /\[href[\^*]?="?([^"\]]+)"?\]/.exec(p.nombre)?.[1]; l = href ? l.filter((n) => n.url === href) : []; }
    else if (p.papel === 'texto') l = l.filter((n) => (p.contiene ? tiene(n.nombre || n.valor) : [n.nombre, n.valor].includes(p.nombre)));
    else {
      l = l.filter((n) => n.papel === p.papel);
      if (p.nombre !== undefined) { const exactos = l.filter((n) => n.nombre === p.nombre); l = exactos.length && !p.contiene ? exactos : l.filter((n) => tiene(textoDe(n)) && (p.contiene || !CONTROLES.has(n.papel))); }
    }
    ambito = p.puesto ? l.slice(p.puesto - 1, p.puesto) : l;
  }
  return ambito.find((n) => CONTROLES.has(n.papel)) ?? null;
}

const PAPELES = { button: 'botón', link: 'enlace', textbox: 'campo', searchbox: 'buscador', combobox: 'desplegable', listbox: 'lista', checkbox: 'casilla', radio: 'opción', spinbutton: 'número', slider: 'deslizador', switch: 'interruptor', tab: 'pestaña', menuitem: 'entrada de menú', menuitemcheckbox: 'entrada de menú', menuitemradio: 'entrada de menú', treeitem: 'rama' };
// «Borrar pan de molde», en una fila que dice «Pan de molde, 1 bolsa», es «Borrar …». Si el nombre entero es el dato, se
// queda como está: podría ser una lista de ajustes, y juntarlos escondería los que nadie ha tocado.
function sinDato(n) {
  let fila = n.padre; while (fila && !REPETIDO.has(fila.papel)) fila = fila.padre;
  if (!fila) return n.nombre;
  const conControl = (x) => CONTROLES.has(x.papel) || x.hijos.some(conControl), propio = (x) => x.hijos.flatMap((h) => (conControl(h) ? (CONTROLES.has(h.papel) ? [] : propio(h)) : [textoDe(h)]));
  const dice = ` ${propio(fila).join(' ')} `.toLowerCase(), t = n.nombre.split(' ');
  if (dice.includes(` ${n.nombre.toLowerCase()} `)) return n.nombre;
  for (let largo = t.length - 1; largo > 0; largo--) for (let i = 0; i + largo <= t.length; i++) {
    const dato = t.slice(i, i + largo).join(' ');
    if (dato.length > 2 && n.nombre.length - dato.length > 3 && dice.includes(` ${dato.toLowerCase()} `)) return [...t.slice(0, i), '…', ...t.slice(i + largo)].join(' ');
  }
  return n.nombre;
}

const corto = (t) => (t.length > 60 ? `${t.slice(0, 57)}…` : t);
// Qué control es: su clave para juntar los que son el mismo y cómo se le llama en el informe.
function identidad(n, pantalla, sinNombre) {
  const comun = dentroDe(n, COMUN), visible = sinDato(n), nombre = visible.replace(/\d+/g, '{n}'), destino = n.papel === 'link' && n.url ? n.url.startsWith('#') && !/^#!?\//.test(n.url) ? n.url : pantallaDe(n.url) ?? n.url : null;
  const rotulo = `${PAPELES[n.papel]} ${n.nombre ? `«${corto(visible)}»` : `sin nombre${sinNombre > 1 ? ` (${sinNombre}.º)` : ''}`}`;
  if (destino?.includes('{n}')) return { clave: `link ${destino}`, rotulo: `enlaces a ${destino}`, comun };
  if (destino) return { clave: `link ${nombre} ${destino}`, rotulo, comun };
  return { clave: `${comun ? '' : pantalla} ${n.papel} ${nombre}${sinNombre > 1 ? ` ${sinNombre}` : ''}`, rotulo, comun };
}

export function leerPasada(dir) {
  const arboles = new Map(), arbol = (h) => { if (!arboles.has(h)) { const f = `${dir}/pantallas/${h}.txt`; arboles.set(h, leerArbol(existsSync(f) ? readFileSync(f, 'utf8') : '')); } return arboles.get(h); };
  if (!existsSync(`${dir}/registro.jsonl`)) return [];
  return readFileSync(`${dir}/registro.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => !l.intencion).map((l) => ({ ...l, arbol: arbol(l.pantalla) }));
}

export function cobertura(registro) {
  const pantallas = new Map(), controles = new Map(), deLinea = new Map(), sinAtribuir = new Map(), ultimas = new Map(), asentado = new Map(), como = (n) => `${n.papel} ${n.nombre}`;
  const vistas = [];
  for (const r of registro) {
    const donde = r.url?.startsWith('/') ? pantallaDe(r.url) : null, antes = ultimas.get(r.sesion); ultimas.set(r.sesion, r); if (!donde) continue;
    const de = antes && pantallaDe(antes.url), nodos = todos(r.arbol).filter((n) => CONTROLES.has(n.papel));
    if (de === donde) { if (!asentado.has(donde)) asentado.set(donde, new Set()); for (const n of nodos) asentado.get(donde).add(como(n)); }
    vistas.push({ r, donde, de, antes, nodos });
  }
  for (const { r, donde, de, antes, nodos } of vistas) {         // todo lo que se vio
    if (!pantallas.has(donde)) pantallas.set(donde, { direcciones: new Set(), consultas: new Set(), controles: new Set() });
    const p = pantallas.get(donde), u = new URL(r.url, 'http://127.0.0.1/'); p.direcciones.add(u.pathname + u.hash.split('?')[0].replace(/^#!?\/?$/, ''));
    for (const c of [u.search, u.hash.split('?')[1] ?? '']) for (const k of new URLSearchParams(c).keys()) p.consultas.add(k);
    // Muchas aplicaciones cambian la dirección antes de pintar, y la pantalla que se guarda al llegar es aún la anterior. Se
    // nota en que es idéntica, o en que un control es de la pantalla de la que venía y aquí no vuelve a salir.
    if (de !== donde && antes?.pantalla === r.pantalla) { deLinea.set(r, deLinea.get(antes) ?? new Map()); continue; }
    const deAntes = (n) => de && de !== donde && asentado.has(donde) && !asentado.get(donde).has(como(n)) && asentado.get(de)?.has(como(n));
    const sueltos = {}, ya = new Map(); deLinea.set(r, ya);
    for (const n of nodos) {
      if (deAntes(n)) continue;
      const cual = identidad(n, donde, n.nombre || dentroDe(n, REPETIDO) ? 0 : (sueltos[n.papel] = (sueltos[n.papel] ?? 0) + 1));
      if (!controles.has(cual.clave)) controles.set(cual.clave, { ...cual, papel: n.papel, nombre: n.nombre, pantalla: donde, activo: false, usado: false, intentado: false });
      const c = controles.get(cual.clave); c.activo ||= !n.desactivado; c.comun ||= cual.comun; ya.set(n, c); p.controles.add(c);
    }
  }
  const previas = new Map();
  for (const r of registro) {                                   // después, a qué control iba cada acción
    const previa = previas.get(r.sesion); previas.set(r.sesion, r);
    for (const x of r.a === 'a_la_vez' ? r.acciones ?? [] : [r]) {
      if (!x.en) continue;
      const c = atribuir(x.en, r, previa);
      if (c) c[r.imposible ? 'intentado' : 'usado'] = true; else if (!r.imposible) sinAtribuir.set(x.en, (sinAtribuir.get(x.en) ?? 0) + 1);
    }
  }
  function atribuir(en, r, previa) {
    const n = previa && buscar(previa.arbol, en), c = n && deLinea.get(previa)?.get(n); if (c) return c;
    // Estaba en otra pestaña, o apareció después de guardar la pantalla: vale si hay uno con ese papel y ese nombre.
    const [p] = analizar(en); if (!p.nombre || !CONTROLES.has(p.papel)) return null;
    const casan = [...controles.values()].filter((x) => x.papel === p.papel && (p.contiene ? x.nombre.toLowerCase().includes(p.nombre.toLowerCase()) : x.nombre.replace(/\d+/g, '{n}') === p.nombre.replace(/\d+/g, '{n}')));
    return [r.antes, r.url].map((u) => casan.find((x) => x.comun || (u && x.pantalla === pantallaDe(u)))).find(Boolean) ?? (casan.length === 1 ? casan[0] : null);
  }
  const contados = new Set();                                   // un enlace que sale en varias pantallas se lista en la primera
  const resumir = (l) => {
    const nuevos = l.filter((c) => !contados.has(c)); for (const c of l) contados.add(c);
    const activos = l.filter((c) => c.activo || c.usado), de = (x) => x.map((c) => `${c.rotulo}${c.intentado ? ' (lo intentó y no pudo)' : ''}`);
    return { vistos: l.length, usados: l.filter((c) => c.usado).length, desactivados: l.length - activos.length, controles_usados: l.filter((c) => c.usado).map((c) => c.rotulo),
      nunca_usados: de(nuevos.filter((c) => activos.includes(c) && !c.usado)), siempre_desactivados: de(nuevos.filter((c) => !activos.includes(c))) };
  };
  const comunes = [...controles.values()].filter((c) => c.comun), total = [...controles.values()];
  return { pantallas: [...pantallas].map(([pantalla, p]) => ({ pantalla, direcciones: p.direcciones.size, consultas: [...p.consultas], ...resumir([...p.controles].filter((c) => !c.comun)) })), comunes: resumir(comunes),
    total: { pantallas: pantallas.size, vistos: total.length, usados: total.filter((c) => c.usado).length, desactivados: total.filter((c) => !c.activo && !c.usado).length },
    sin_atribuir: [...sinAtribuir].map(([control, veces]) => ({ control, veces })), aviso: NO_PUEDE_SABER };
}

// Los textos vienen de la aplicación: sin esto, un «&amp;» o un «<b>» se verían de otra forma en el informe.
export const literal = (t) => String(t).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const celda = (t) => literal(t).replaceAll('|', '\\|');
export function coberturaEnTexto(c) {
  const filas = [...c.pantallas.map((p) => [`${p.pantalla}${p.direcciones > 1 ? ` (${p.direcciones} direcciones)` : ''}${p.consultas.length ? `, también con ${p.consultas.map((x) => `?${x}`).join(' ')}` : ''}`, p]), ...(c.comunes.vistos ? [['Cabecera, menú y pie, en todas', c.comunes]] : [])];
  const lista = (k) => { const l = filas.filter(([, p]) => p[k].length).map(([n, p]) => `- **${literal(n)}:** ${p[k].map(literal).join(' · ')}`); return l.length ? l : ['- Ninguno.']; };
  return ['## Cobertura', '', `**${c.aviso}**`, '', `Pantallas visitadas: ${c.total.pantallas}. Controles distintos que vio: ${c.total.vistos}. Usados: ${c.total.usados}. Nunca usados: ${c.total.vistos - c.total.usados - c.total.desactivados}. Siempre desactivados: ${c.total.desactivados}.`, '',
    '| Pantalla | Controles vistos | Usados | Siempre desactivados |', '|---|---|---|---|', ...filas.map(([n, p]) => `| ${celda(n)} | ${p.vistos} | ${p.usados} | ${p.desactivados} |`), '',
    '### Controles que nunca se usaron', '', ...lista('nunca_usados'), '', '### Controles que siempre salieron desactivados', '', ...lista('siempre_desactivados'), '',
    ...(c.sin_atribuir.length ? ['### Acciones que no se sabe a qué control iban', '', 'O la pantalla no lo anuncia como control, o ya había cambiado. Puede que alguno de los de arriba sí se usara.', '', ...c.sin_atribuir.map((x) => `- \`${x.control}\`${x.veces > 1 ? `, ${x.veces} veces` : ''}`), ''] : [])].join('\n');
}
