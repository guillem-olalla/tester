// Una ronda es una pasada completa: las seis variantes con fallos, una vez cada una, con un mismo modo.
//   node medir/ronda.mjs crear <ronda> <sistema|solo> <direcciones.json> [variantes,…]   crea las pasadas y enseña sus nombres
//   node medir/ronda.mjs reanudar <direcciones.json> <ronda> …                             tras un corte: direcciones nuevas y reloj sin la pausa
//   node medir/ronda.mjs corregir <ronda> [carpeta subagents]                              corrige, audita y guarda mediciones/<ronda>.json
//   node medir/ronda.mjs tabla <ronda> …                                                   las cifras juntas, por ronda y con su intervalo
// Los nombres de las pasadas son al azar: a un agente no le dicen qué variante le ha tocado ni si es la limpia.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { leerBanco, variantes } from '../banco/fabrica.mjs';
import { avisosDe, crearCorrector } from '../banco/corrector.mjs';
import { leerRegistro } from '../banco/rastro.mjs';
import { lanzarNavegador } from '../sistema/motor/navegador.mjs';
import { PASADAS } from '../sistema/pasada.mjs';
import { auditar } from './auditar.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), M = `${RAIZ}mediciones/`;
const leer = (f) => JSON.parse(readFileSync(f, 'utf8'));
export const CON_FALLOS = ['web-1', 'web-2', 'movil-1', 'movil-2', 'saas-1', 'saas-2'];

// Intervalo de Wilson al 95 %: lo que se puede decir de un porcentaje con tan pocos casos.
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), r = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - r) / d), Math.min(1, (c + r) / d)];
}

// Las cifras de una ronda. Un aviso «a mano» cuenta como lo que diga mediciones/a-mano.json; si no está resuelto, se
// dice y se cuenta como falsa alarma, que es lo que menos favorece.
export function cifras(ronda, aMano = {}) {
  const v = Object.values(ronda.variantes), junta = (k) => v.flatMap((x) => x[k].map((y) => ({ ...y, variante: x.variante })));
  const avisos = junta('avisos').filter((a) => a.informado), encontrados = junta('encontrados'), perdidos = junta('perdidos'), trampas = junta('trampas');
  const falsas = [], reales = [], sinResolver = [];
  for (const a of avisos) {
    if (a.que === 'falsa alarma') falsas.push(a);
    if (a.que === 'a mano') { const r = aMano[`${ronda.ronda}/${a.variante}/${a.id}`]; if (r?.es === 'real' || r?.es === 'acierto') reales.push(a); else { falsas.push(a); if (!r) sinResolver.push(a); } }
  }
  const buenos = encontrados.length + reales.length, malos = falsas.length + trampas.length, graves = (l) => l.filter((x) => x.gravedad === 'grave').length;
  const cob = (k) => v.reduce((s, x) => [s[0] + (x.cobertura?.[k].visitados ?? 0), s[1] + (x.cobertura?.[k].hay ?? 0)], [0, 0]);
  return { ronda: ronda.ronda, fallos: encontrados.length + perdidos.length, encontrados: encontrados.length, graves: [graves(encontrados), graves(encontrados) + graves(perdidos)], reales_no_metidos: reales.length,
    falsas: falsas.length, trampas: trampas.length, trampas_graves: graves(trampas), sin_resolver: sinResolver.length, precision: buenos + malos ? buenos / (buenos + malos) : null, avisos: avisos.length,
    pantallas: cob('pantallas'), controles: cob('controles'), usados: cob('controles_usados'), estados: cob('estados'), acciones: v.reduce((s, x) => s + x.acciones, 0),
    tokens: v.reduce((s, x) => s + (x.uso ? x.uso.tokens.nuevos + x.uso.tokens.salida : 0), 0), releidos: v.reduce((s, x) => s + (x.uso?.tokens.releidos ?? 0), 0), minutos: v.reduce((s, x) => s + (x.uso?.minutos ?? x.minutos ?? 0), 0), anuladas: v.filter((x) => x.uso?.anulada).length };
}
const pc = (x) => (x === null ? 'n/a' : `${Math.round(x * 100)} %`), de = ([a, b]) => `${a}/${b}`, m = (n) => `${(n / 1e6).toFixed(2)} M`;

// Una pasada cortada (se acabó el uso o se reinició la máquina) sigue donde estaba: conserva sus notas y su cuenta de
// acciones, la aplicación se le abre en una copia nueva y la pausa no le gasta minutos. Queda apuntada en su estado.
export function reanudarPasada(dir, fabrica, ahora = Date.now()) {
  const conf = leer(`${dir}/config.json`); conf.fabrica = fabrica; writeFileSync(`${dir}/config.json`, JSON.stringify(conf, null, 1));
  if (!existsSync(`${dir}/estado.json`)) return 'sin empezar';
  const e = leer(`${dir}/estado.json`), ultima = e.inicio + (leerRegistro(dir).at(-1)?.t ?? 0), pausa = Math.max(0, ahora - ultima);
  (e.pausas ??= []).push({ desde: new Date(ultima).toISOString(), minutos: Math.round(pausa / 60000) }); e.inicio += pausa;
  writeFileSync(`${dir}/estado.json`, JSON.stringify(e));
  return `${Object.values(e.gastadas).reduce((a, b) => a + b, 0)} acciones gastadas, ${Math.round(pausa / 60000)} min de pausa`;
}

async function main([que, ronda, ...resto]) {
  if (que === 'crear') {
    const [modo, archivo, cuales] = resto, direcciones = leer(archivo), banco = await leerBanco(), todas = variantes(banco), pasadas = {};
    if (existsSync(`${M}${ronda}.pasadas.json`)) throw new Error('esa ronda ya existe: las mediciones no se pisan');
    for (const v of cuales?.split(',') ?? CON_FALLOS) {
      const id = `p-${randomBytes(3).toString('hex')}`, r = spawnSync(process.execPath, [`${RAIZ}sistema/pasada.mjs`, 'nueva', id, '--fabrica', direcciones[v], '--descripcion', banco[todas[v].app].descripcion, '--modo', modo], { encoding: 'utf8' });
      if (r.status) throw new Error(r.stderr);
      pasadas[id] = v;
    }
    writeFileSync(`${M}${ronda}.pasadas.json`, `${JSON.stringify(pasadas, null, 1)}\n`); console.log(JSON.stringify(pasadas)); return;
  }
  if (que === 'reanudar') {
    const direcciones = leer(ronda);
    for (const r of resto) for (const [id, v] of Object.entries(leer(`${M}${r}.pasadas.json`))) console.log(r, v, id, reanudarPasada(`${PASADAS}${id}`, direcciones[v]));
    return;
  }
  if (que === 'corregir') {
    const pasadas = leer(`${M}${ronda}.pasadas.json`), banco = await leerBanco(), navegador = await lanzarNavegador(), c = crearCorrector({ banco, navegador }), uso = resto[0] ? auditar(resto[0], Object.keys(pasadas)) : {};
    const sal = { ronda, modo: null, variantes: {} };
    const cola = Object.entries(pasadas);
    await Promise.all([1, 2, 3, 4, 5, 6].map(async () => { while (cola.length) {
      const [id, v] = cola.shift(), dir = `${PASADAS}${id}`, { avisos, descartados } = avisosDe(dir), registro = leerRegistro(dir), r = await c.informe(v, avisos, { registro, descartados, aLaVez: 4 });
      sal.modo = leer(`${dir}/config.json`).modo;
      const guiones = Object.fromEntries([...avisos, ...descartados].map((a) => [a.id, a]));
      r.avisos = r.avisos.map((a) => ({ ...a, esperado: guiones[a.id].esperado, ocurrido: guiones[a.id].ocurrido, guion: guiones[a.id].guion }));
      sal.variantes[v] = { pasada: id, ...r, minutos: Math.round((registro.at(-1)?.t ?? 0) / 6000) / 10, uso: uso[id] ?? null };
    } }));
    await navegador.close();
    writeFileSync(`${M}${ronda}.json`, `${JSON.stringify(sal, null, 1).replace(/\n {4,}/g, ' ')}\n`);
    for (const [v, r] of Object.entries(sal.variantes)) console.log(v, r.pasada, 'encontrados', r.encontrados.map((x) => x.id).join(' ') || '-', '| trampas', r.trampas.map((x) => `${x.id}(${x.gravedad})`).join(' ') || '-', '| falsas', r.falsas.join(' ') || '-', '| a mano', r.a_mano.join(' ') || '-', r.uso?.anulada ? `| ANULADA ${r.uso.fuera[0]}` : '');
    process.exit(0);
  }
  if (que === 'tabla') {
    const aMano = existsSync(`${M}a-mano.json`) ? leer(`${M}a-mano.json`) : {}, filas = [ronda, ...resto].map((r) => cifras(leer(`${M}${r}.json`), aMano));
    console.log('| Pasada | Encontrados (IC 95 %) | Graves | Falsas alarmas | Trampas (como graves) | Precisión (IC 95 %) | Pantallas | Controles vistos | Controles usados | Estados | Acciones | Tokens nuevos | Tokens releídos | Minutos de agente |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const c of filas) {
      const buenos = c.encontrados + c.reales_no_metidos, total = buenos + c.falsas + c.trampas;
      console.log(`| ${c.ronda}${c.anuladas ? ` (${c.anuladas} anuladas)` : ''} | ${c.encontrados}/${c.fallos} (${wilson(c.encontrados, c.fallos).map(pc).join(' a ')}) | ${de(c.graves)} | ${c.falsas}${c.sin_resolver ? ` (${c.sin_resolver} sin mirar)` : ''} | ${c.trampas} (${c.trampas_graves}) | ${pc(c.precision)} (${wilson(buenos, total).map(pc).join(' a ')}) | ${de(c.pantallas)} | ${de(c.controles)} | ${de(c.usados)} | ${de(c.estados)} | ${c.acciones} | ${m(c.tokens)} | ${m(c.releidos)} | ${Math.round(c.minutos)} |`);
    }
    return;
  }
  console.log('órdenes: crear, reanudar, corregir, tabla');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e.stack); process.exit(1); });
