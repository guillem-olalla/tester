// Saca mediciones/tablas.md de lo guardado: la tabla de las rondas, los avisos juzgados a mano y qué encontró cada uno.
//   node medir/tablas.mjs [carpeta con el registro de los subagentes]
// Con la carpeta, guarda antes en mediciones/tiempos.json lo que trabajó cada agente (solo cuentas, nada de su texto).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { auditarAgente, minutosActivos } from './auditar.mjs';
import { cifras, wilson } from './ronda.mjs';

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

function main([carpeta]) {
  const rondas = readdirSync(M).filter((f) => /^(azar|solo|tester)-\d+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();
  if (carpeta) writeFileSync(`${M}tiempos.json`, `${JSON.stringify(tiempos(carpeta, rondas), null, 1).replace(/\n {4,}/g, ' ')}\n`);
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
  writeFileSync(`${M}tablas.md`, `${L.join('\n')}\n`); console.log(L.slice(4, 6 + todas.length + 4).join('\n'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
