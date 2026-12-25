// Saca mediciones/tablas.md de lo guardado: la tabla de las rondas, los avisos juzgados a mano y qué encontró cada uno.
//   node medir/tablas.mjs [carpeta con el registro de los subagentes]
// Con la carpeta, guarda antes en mediciones/tiempos.json lo que trabajó cada agente (solo cuentas, nada de su texto).
// Las rondas de la orden única van detrás, en sus propias tablas y con sus dos cuentas, A y B (medir/ronda.mjs): sus tokens y
// minutos están en su JSON. La reserva va aparte del banco. Lo de antes no cambia porque haya rondas nuevas.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { auditarAgente, minutosActivos } from './auditar.mjs';
import { CorreoDentro, crearGuarda } from './guardar.mjs';
import { RONDAS } from './orden.mjs';
import { cifras, cuentaA, wilson } from './ronda.mjs';

const RAIZ = fileURLToPath(new URL('../', import.meta.url)), M = `${RAIZ}mediciones/`, leer = (f) => JSON.parse(readFileSync(f, 'utf8'));
const pc = (x) => `${Math.round(x * 100)} %`, mill = (n) => (n / 1e6).toFixed(2).replace('.', ',');

// Una pasada del tester cortada antes del redactor no tiene informe y cuenta cero. Esta es la otra lectura: dar por
// informado lo que el validador ya confirmó. No sustituye a la primera; se enseña al lado.
export function conConfirmados(ronda) {
  const r = structuredClone(ronda);
  for (const v of Object.values(r.variantes)) {
    if (r.modo !== 'sistema' || v.avisos.some((a) => a.informado)) continue;
    for (const a of v.avisos) if (a.perdido === 'el redactor no lo contó') a.informado = true;
    const suyos = v.avisos.filter((a) => a.informado), con = new Set(suyos.filter((a) => a.que === 'acierto').map((a) => a.ficha));
    v.encontrados.push(...v.perdidos.filter((p) => con.has(p.id)).map(({ id, categoria, gravedad }) => ({ id, categoria, gravedad })));
    v.perdidos = v.perdidos.filter((p) => !con.has(p.id));
    v.trampas = suyos.filter((a) => a.que === 'trampa').map((a) => ({ id: a.ficha, aviso: a.id, gravedad: a.gravedad }));
  }
  return r;
}

function tiempos(carpeta, rondas) {
  const de = Object.fromEntries(rondas.flatMap((r) => Object.keys(leer(`${M}${r}.pasadas.json`)).map((p) => [p, r]))), sal = {};
  for (const f of readdirSync(carpeta).filter((x) => x.endsWith('.jsonl'))) {
    const a = auditarAgente(readFileSync(`${carpeta}/${f}`, 'utf8')); if (!a || !de[a.pasada]) continue;
    ((sal[de[a.pasada]] ??= {})[a.pasada] ??= {})[a.agente] = { minutos: minutosActivos(a.horas), ...a.tokens };
  }
  for (const [p, r] of Object.entries(de)) {                     // el medidor no es un agente: su tiempo sale del registro
    const t = existsSync(`${RAIZ}pasadas/${p}/registro.jsonl`) ? readFileSync(`${RAIZ}pasadas/${p}/registro.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.agente === 'medidor').map((x) => x.t) : [];
    if (t.length) ((sal[r] ??= {})[p] ??= {}).medidor = { minutos: minutosActivos(t), nuevos: 0, salida: 0, releidos: 0 };
  }
  return sal;
}

// — Las rondas de la orden única —
const deQuien = (ids, porRonda) => ids.map((id) => [id, porRonda.map((s) => s.has(id))]);
// Cuántos fallos salieron en todas las rondas, en alguna pero no en todas, y en ninguna.
export function reparto(ids, porRonda) {
  const l = deQuien(ids, porRonda).map(([, x]) => x.filter(Boolean).length);
  return { todas: l.filter((n) => n && n === porRonda.length).length, alguna: l.filter((n) => n && n < porRonda.length).length, ninguna: l.filter((n) => !n).length };
}
export function tablasDeLaOrden(titulo, rondas, aMano) {
  const cuentas = rondas.flatMap((j) => [['A', cuentaA(j)], ['B', j]].map(([k, x]) => ({ ronda: j.ronda, k, j: x, c: cifras(x, aMano) }))), { fallos: hay, graves } = cuentas[0].c, L = [`## ${titulo}`, ''];
  L.push('**A** es lo que sale como fallo en el informe, que es lo que recibe quien usa el tester. **B** es todo lo anotado y no retirado, como se contó en las rondas anteriores.', '',
    `| Ronda | Cuenta | Aciertos de ${hay} (IC 95 %) | Graves de ${graves[1]} | Falsas alarmas | Precisión (IC 95 %) | Trampas (como graves) |`, '|---|---|---|---|---|---|---|');
  for (const { ronda, k, c } of cuentas) {
    const b = c.encontrados + c.reales_no_metidos, t = b + c.falsas + c.trampas, notas = [c.sin_resolver && `${c.sin_resolver} sin juzgar`, c.sin_confirmar && `${c.sin_confirmar} sin confirmar`].filter(Boolean);
    L.push(`| ${ronda} | ${k} | ${c.encontrados} (${wilson(c.encontrados, c.fallos).map(pc).join(' a ')}) | ${c.graves[0]} | ${c.falsas}${notas.length ? ` (${notas.join(', ')})` : ''} | ${t ? `${pc(c.precision)} (${wilson(b, t).map(pc).join(' a ')})` : 'n/a'} | ${c.trampas} (${c.trampas_graves}) |`);
  }
  const uno = cuentas.filter((x) => x.k === 'B'), suma = (j, f) => Object.values(j.variantes).reduce((s, v) => s + (f(v) ?? 0), 0);
  L.push('', '| Ronda | Vistos y no repetidos | Intentos denegados | Acciones | Tokens nuevos + salida (M) | Tokens releídos (M) | Minutos de agente | Minutos de comprobación | Pantallas | Controles usados | Estados |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const { ronda, c, j } of uno) L.push(`| ${ronda} | ${c.vistos} | ${suma(j, (v) => v.uso?.denegados?.length)} | ${c.acciones} | ${mill(c.tokens)} | ${mill(c.releidos)} | ${Math.round(c.minutos)} | ${Math.round(suma(j, (v) => v.uso?.minutos_cierre))} | ${c.pantallas.join('/')} | ${c.usados.join('/')} | ${c.estados.join('/')} |`);

  const fallos = {}, donde = [];
  for (const j of rondas) for (const [v, x] of Object.entries(j.variantes)) for (const f of [...x.encontrados, ...x.perdidos]) fallos[f.id] = { ...fallos[f.id], ...f, v };
  const ids = Object.keys(fallos).sort(), salio = (k) => cuentas.filter((x) => x.k === k).map(({ j }) => new Set(Object.values(j.variantes).flatMap((v) => v.encontrados.map((f) => f.id)))), A = salio('A'), B = salio('B');
  if (rondas.length > 1) {
    L.push('', `| Cuenta | En las ${rondas.length} rondas | En alguna, pero no en todas | En ninguna |`, '|---|---|---|---|');
    for (const [k, s] of [['A', A], ['B', B]]) { const n = reparto(ids, s); L.push(`| ${k} | ${n.todas} | ${n.alguna} | ${n.ninguna} |`); }
  }
  L.push('', '«sí» es que salió en el informe; «anotado», que solo está en la cuenta B.', '', `| Fallo | Categoría | Gravedad | ${rondas.map((j) => j.ronda).join(' | ')} |`, `|---|---|---|${rondas.map(() => '---').join('|')}|`);
  for (const id of ids) L.push(`| ${id} ${fallos[id].titulo} | ${fallos[id].categoria} | ${fallos[id].gravedad} | ${rondas.map((_, i) => (A[i].has(id) ? 'sí' : B[i].has(id) ? 'anotado' : '-')).join(' | ')} |`);
  for (const { ronda, j } of cuentas.filter((x) => x.k === 'A')) for (const x of Object.values(j.variantes)) for (const f of x.perdidos) donde.push(`- **${f.id}** en ${ronda}: ${f.donde}.`);
  if (donde.length) L.push('', 'Lo que no salió en el informe:', '', ...donde);
  const raros = rondas.flatMap((j) => Object.values(j.variantes).flatMap((x) => x.avisos.filter((a) => a.que === 'a mano').map((a) => ({ clave: `${j.ronda}/${x.variante}/${a.id}`, a }))));
  if (raros.length) L.push('', 'Avisos que fallan también en la aplicación limpia, juzgados a mano:', '', '| Aviso | En el informe | Gravedad que le puso | Título | Veredicto | Motivo |', '|---|---|---|---|---|---|', ...raros.map(({ clave, a }) => { const q = aMano[clave]; return `| ${clave} | ${a.en_informe ? 'sí' : 'no'} | ${a.gravedad} | ${String(a.titulo).replaceAll('|', '/').replace(/\s+/g, ' ')} | ${q ? `${q.es}${q.sin_confirmar ? ', sin confirmar' : ''}` : 'sin juzgar'} | ${q?.porque ?? ''} |`; }));
  return L;
}

const deAntes = () => readdirSync(M).filter((f) => /^(azar|solo|tester)-\d+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();
export function textoDeTablas() {
  const rondas = deAntes();
  const T = leer(`${M}tiempos.json`), aMano = leer(`${M}a-mano.json`), L = [], nombre = (r) => r.replace('azar-', 'Azar ').replace('solo-', 'Mismo modelo sin sistema ').replace('tester-', 'Tester '), todas = [];
  for (const r of rondas) {
    const j = leer(`${M}${r}.json`), falta = j.modo === 'sistema' && Object.values(j.variantes).some((v) => !v.avisos.some((a) => a.informado));
    todas.push({ r, titulo: nombre(r) + (falta ? ', tal como está' : ''), j }); if (falta) todas.push({ r, titulo: `${nombre(r)}, contando lo ya validado`, j: conConfirmados(j) });
  }
  L.push('# Tablas de las mediciones', '', 'La escribe `medir/tablas.mjs`: no se edita a mano. Cómo leerla, en [README.md](README.md).', '', '## Las rondas', '',
    '| Ronda | Aciertos de 48 (IC 95 %) | Graves de 19 | Falsas alarmas | Precisión (IC 95 %) | Trampas (como graves) | Acciones | Tokens nuevos + salida (M) | Tokens releídos (M) | Minutos de agente, sumados | Minutos de reloj, sumados |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const { r, titulo, j } of todas) {
    const c = cifras(j, aMano), b = c.encontrados + c.reales_no_metidos, t = b + c.falsas + c.trampas, ag = Object.values(T[r] ?? {}).flatMap((p) => Object.values(p)), s = (k) => ag.reduce((x, a) => x + a[k], 0);
    L.push(`| ${titulo} | ${c.encontrados} (${wilson(c.encontrados, c.fallos).map(pc).join(' a ')}) | ${c.graves[0]} | ${c.falsas}${c.sin_resolver ? ` (${c.sin_resolver} sin juzgar)` : ''} | ${pc(c.precision)} (${wilson(b, t).map(pc).join(' a ')}) | ${c.trampas} (${c.trampas_graves}) | ${c.acciones} | ${mill(s('nuevos') + s('salida'))} | ${mill(s('releidos'))} | ${ag.length ? Math.round(s('minutos')) : '-'} | ${Math.round(c.minutos)} |`);
  }
  L.push('', '## Cobertura', '', '| Ronda | Pantallas de 42 | Controles vistos de 176 | Controles usados de 176 | Estados de 54 |', '|---|---|---|---|---|');
  for (const { r, j } of todas.filter((x, i, l) => l.findIndex((y) => y.r === x.r) === i)) { const c = cifras(j, aMano); L.push(`| ${nombre(r)} | ${c.pantallas[0]} | ${c.controles[0]} | ${c.usados[0]} | ${c.estados[0]} |`); }

  const ultima = [...new Map(todas.map((x) => [x.r, x])).values()], fallos = {}, halla = {}, donde = {};
  for (const { r, j } of ultima) for (const [v, x] of Object.entries(j.variantes)) {
    for (const f of x.encontrados) { fallos[f.id] = { ...fallos[f.id], ...f, v }; (halla[f.id] ??= new Set()).add(r); }
    for (const f of x.perdidos) { fallos[f.id] = { ...fallos[f.id], ...f, v }; (donde[f.id] ??= {})[r] = f.donde; }
  }
  L.push('', '## Qué encontró cada ronda', '', `| Fallo | Gravedad | ${ultima.map((x) => nombre(x.r)).join(' | ')} |`, `|---|---|${ultima.map(() => '---').join('|')}|`);
  for (const [id, f] of Object.entries(fallos).sort(([a], [b]) => a.localeCompare(b))) L.push(`| ${id} ${f.titulo ?? ''} | ${f.gravedad} | ${ultima.map((x) => (halla[id]?.has(x.r) ? 'sí' : '-')).join(' | ')} |`);
  for (const { r } of ultima.filter((x) => x.r.startsWith('tester'))) { L.push('', `## Lo que no encontró: ${nombre(r)}`, ''); for (const [id, d] of Object.entries(donde).filter(([, d]) => d[r]).sort(([a], [b]) => a.localeCompare(b))) L.push(`- **${id}** (${fallos[id].gravedad}) ${fallos[id].titulo}: ${d[r]}.`); }

  L.push('', '## Avisos juzgados a mano', '', 'Los que fallan también en la aplicación limpia, sin ningún fallo metido.', '', '| Aviso | Gravedad que le puso | Título | Veredicto | Motivo |', '|---|---|---|---|---|');
  for (const { r, j } of ultima) for (const x of Object.values(j.variantes)) for (const a of x.avisos.filter((y) => y.que === 'a mano' && y.informado)) { const q = aMano[`${r}/${x.variante}/${a.id}`]; L.push(`| ${r}/${x.variante}/${a.id} | ${a.gravedad} | ${String(a.titulo).replaceAll('|', '/')} | ${q?.es ?? 'sin juzgar'} | ${q?.porque ?? ''} |`); }
  const nuevas = Object.keys(RONDAS).filter((r) => existsSync(`${M}${r}.json`)), grupo = (que) => nuevas.filter((r) => r.startsWith(que)).map((r) => leer(`${M}${r}.json`));
  for (const [que, titulo] of [['reserva', 'La orden única: la reserva, que el tester no había visto'], ['banco', 'La orden única: el banco de siempre']]) { const g = grupo(que); if (g.length) L.push('', ...tablasDeLaOrden(titulo, g, aMano)); }
  return { texto: `${L.join('\n')}\n`, resumen: L.slice(4, 6 + todas.length + 4).join('\n') };
}

function main([carpeta]) {
  const g = crearGuarda();
  if (carpeta) g.guardar('tiempos.json', `${JSON.stringify(tiempos(carpeta, deAntes()), null, 1).replace(/\n {4,}/g, ' ')}\n`);
  const { texto, resumen } = textoDeTablas(); g.guardar('tablas.md', texto); console.log(resumen);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) try { main(process.argv.slice(2)); } catch (e) { if (!(e instanceof CorreoDentro)) throw e; console.error(`PARA: ${e.message}`); process.exit(3); }
