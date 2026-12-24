// Una ronda es una pasada completa: todas sus variantes con fallos, una vez cada una, con un mismo modo.
// Las rondas de la orden única las lanza medir/orden.mjs; aquí solo se corrigen, sin decir dónde está el registro:
//   node medir/ronda.mjs corregir <ronda>   y   node medir/ronda.mjs tabla <ronda> …
// Cada pasada se corrige con el reloj del día de Madrid en que se hizo, sea cual sea el de hoy: las de un mismo día van juntas
// en un proceso aparte que arranca con medir/reloj.mjs, y los días, uno detrás de otro.
// De cada una salen dos cuentas. A es lo que recibe quien usa el tester: lo que sale como fallo en informe.md. B es todo lo
// anotado y no retirado, que es como se contó en las rondas anteriores y lo que se guarda en «encontrados», «falsas» y demás.
// Lo demás es de las rondas lanzadas a mano, antes de que hubiera una orden única:
//   node medir/ronda.mjs crear <ronda> <sistema|solo> <direcciones.json> [variantes,…]   crea las pasadas y enseña sus nombres
//   node medir/ronda.mjs reanudar <direcciones.json> <ronda> …                             tras un corte: direcciones nuevas y reloj sin la pausa
//   node medir/ronda.mjs corregir <ronda> [carpeta subagents]                              corrige, audita y guarda mediciones/<ronda>.json
//   node medir/ronda.mjs tabla <ronda> …                                                   las cifras juntas, por ronda y con su intervalo
// Los nombres de las pasadas son al azar: a un agente no le dicen qué variante le ha tocado ni si es la limpia.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fork, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { leerBanco, variantes } from '../banco/fabrica.mjs';
import { avisosDe, crearCorrector, delInforme } from '../banco/corrector.mjs';
import { leerRegistro } from '../banco/rastro.mjs';
import { lanzarNavegador } from '../sistema/motor/navegador.mjs';
import { PASADAS } from '../sistema/pasada.mjs';
import { auditar, auditarPasada } from './auditar.mjs';
import { CorreoDentro, crearGuarda } from './guardar.mjs';
import { RONDAS } from './orden.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), M = `${RAIZ}mediciones/`;
const leer = (f) => JSON.parse(readFileSync(f, 'utf8'));
export const CON_FALLOS = RONDAS['banco-1'];

// Intervalo de Wilson al 95 %: lo que se puede decir de un porcentaje con tan pocos casos.
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), r = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - r) / d), Math.min(1, (c + r) / d)];
}

// Las cifras de una ronda. Un aviso «a mano» cuenta como lo que diga mediciones/a-mano.json; si no está resuelto, o solo
// hay una propuesta («sin_confirmar»), se dice y se cuenta como falsa alarma, que es lo que menos favorece.
export function cifras(ronda, aMano = {}) {
  const v = Object.values(ronda.variantes), junta = (k) => v.flatMap((x) => x[k].map((y) => ({ ...y, variante: x.variante })));
  const avisos = junta('avisos').filter((a) => a.informado), encontrados = junta('encontrados'), perdidos = junta('perdidos'), trampas = junta('trampas');
  const falsas = [], reales = [], sinResolver = [], sinConfirmar = [];
  for (const a of avisos) {
    if (a.que === 'falsa alarma') falsas.push(a);
    if (a.que === 'a mano') { const r = aMano[`${ronda.ronda}/${a.variante}/${a.id}`]; if (r?.sin_confirmar) { falsas.push(a); sinConfirmar.push(a); } else if (r?.es === 'real' || r?.es === 'acierto') reales.push(a); else { falsas.push(a); if (!r) sinResolver.push(a); } }
  }
  const buenos = encontrados.length + reales.length, malos = falsas.length + trampas.length, graves = (l) => l.filter((x) => x.gravedad === 'grave').length;
  const cob = (k) => v.reduce((s, x) => [s[0] + (x.cobertura?.[k].visitados ?? 0), s[1] + (x.cobertura?.[k].hay ?? 0)], [0, 0]);
  return { ronda: ronda.ronda, fallos: encontrados.length + perdidos.length, encontrados: encontrados.length, graves: [graves(encontrados), graves(encontrados) + graves(perdidos)], reales_no_metidos: reales.length,
    falsas: falsas.length, trampas: trampas.length, trampas_graves: graves(trampas), sin_resolver: sinResolver.length, sin_confirmar: sinConfirmar.length, vistos: v.reduce((s, x) => s + (x.vistos?.length ?? 0), 0), precision: buenos + malos ? buenos / (buenos + malos) : null, avisos: avisos.length,
    pantallas: cob('pantallas'), controles: cob('controles'), usados: cob('controles_usados'), estados: cob('estados'), acciones: v.reduce((s, x) => s + x.acciones, 0),
    tokens: v.reduce((s, x) => s + (x.uso ? x.uso.tokens.nuevos + x.uso.tokens.salida : 0), 0), releidos: v.reduce((s, x) => s + (x.uso?.tokens.releidos ?? 0), 0), minutos: v.reduce((s, x) => s + (x.uso?.minutos ?? x.minutos ?? 0), 0), anuladas: v.filter((x) => x.uso?.anulada).length };
}

// La cuenta A de una ronda guardada: solo cuenta lo que salió en el informe. No toca lo guardado. Las rondas de antes no
// tienen informe de la orden única, así que no tienen cuenta A.
export function cuentaA(ronda) {
  if (ronda.orden !== 'unica') return null;
  const r = structuredClone(ronda);
  for (const v of Object.values(r.variantes)) {
    for (const a of v.avisos) a.informado = a.en_informe;
    const suyos = v.avisos.filter((a) => a.informado), con = new Set(suyos.filter((a) => a.que === 'acierto').map((a) => a.ficha));
    v.perdidos.push(...v.encontrados.filter((e) => !con.has(e.id)).map((e) => { const a = v.avisos.find((x) => x.que === 'acierto' && x.ficha === e.id); return { ...e, donde: `lo anotó (${a.id}) y no salió en el informe: ${a.motivo_fuera}` }; }));
    v.encontrados = v.encontrados.filter((e) => con.has(e.id));
    v.trampas = suyos.filter((a) => a.que === 'trampa').map((a) => ({ id: a.ficha, aviso: a.id, gravedad: a.gravedad }));
    v.falsas = suyos.filter((a) => a.que === 'falsa alarma').map((a) => a.id); v.a_mano = suyos.filter((a) => a.que === 'a mano').map((a) => a.id);
  }
  return r;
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

// Corrige unas pasadas con el reloj que tenga este proceso. Devuelve { variante: lo que se guarda }.
async function corregirPasadas(pasadas, { unica, uso = {}, dirs }) {
  const banco = await leerBanco(), navegador = await lanzarNavegador(), c = crearCorrector({ banco, navegador }), cola = Object.entries(pasadas), listas = {};
  try {
    await Promise.all([1, 2, 3, 4, 5, 6].map(async () => { while (cola.length) {
      const [id, v] = cola.shift(), dir = `${dirs}${id}`, { avisos, descartados } = avisosDe(dir), registro = leerRegistro(dir), i = unica ? delInforme(dir) : null, r = await c.informe(v, avisos, { registro, descartados, aLaVez: 4 });
      const guiones = Object.fromEntries([...avisos, ...descartados].map((a) => [a.id, a]));
      r.avisos = r.avisos.map((a) => ({ ...a, ...(i && { en_informe: i.fallos.has(a.id), ...(!i.fallos.has(a.id) && { motivo_fuera: i.fuera[a.id] ?? 'no consta' }) }), esperado: guiones[a.id].esperado, ocurrido: guiones[a.id].ocurrido, guion: guiones[a.id].guion }));
      if (i) r.encontrados = r.encontrados.map((f) => ({ ...f, titulo: banco[v.replace(/-\d+$/, '')].fallos.find((x) => x.id === f.id).titulo }));
      listas[v] = { pasada: id, ...r, ...(i && { vistos: i.vistos }), minutos: Math.round((registro.at(-1)?.t ?? 0) / 6000) / 10, uso: i ? auditarPasada(dir) : uso[id] ?? null };
    } }));
  } finally { await navegador.close(); }
  return listas;
}
// Lo mismo en un proceso con el reloj puesto en ese día.
const conElRelojDe = (dia, pasadas, dirs) => new Promise((ok, mal) => {
  const { RELOJ_HORAS, ...entorno } = process.env; let listas;
  const h = fork(fileURLToPath(import.meta.url), ['corregir-dia'], { execArgv: ['--import', new URL('reloj.mjs', import.meta.url).href], env: { ...entorno, RELOJ_DIA: dia }, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  h.on('message', (x) => { listas = x; }); h.on('error', mal); h.on('close', (c) => (listas ? ok(listas) : mal(new Error(`no se han podido corregir las pasadas del ${dia} (código ${c})`)))); h.send({ pasadas, dirs });
});

// Corrige una ronda: pasa cada aviso por el corrector, la audita y devuelve lo que se guarda. `pasadas` es { id: variante }.
export async function corregirRonda(ronda, pasadas, { registros, dirs = PASADAS } = {}) {
  const ids = Object.keys(pasadas), unica = ids.some((id) => existsSync(`${dirs}${id}/agente.jsonl`)); let listas = {};
  if (!unica) listas = await corregirPasadas(pasadas, { uso: registros ? auditar(registros, ids) : {}, dirs });
  else {
    const faltan = (RONDAS[ronda] ?? []).filter((v) => !Object.values(pasadas).includes(v)); if (faltan.length) throw new Error(`a ${ronda} le faltan ${faltan.join(', ')}`);
    for (const id of ids) if (!delInforme(`${dirs}${id}`)) throw new Error(`la pasada ${id} no tiene informe`);
    const dias = Map.groupBy(ids, (id) => auditarPasada(`${dirs}${id}`).dia); if (dias.has(null)) throw new Error(`no se sabe qué día se hizo ${dias.get(null).join(', ')}`);
    for (const [dia, suyas] of dias) Object.assign(listas, await conElRelojDe(dia, Object.fromEntries(suyas.map((id) => [id, pasadas[id]])), dirs));
  }
  return { ronda, modo: leer(`${dirs}${ids[0]}/config.json`).modo, ...(unica && { orden: 'unica' }), variantes: Object.fromEntries(Object.values(pasadas).map((v) => [v, listas[v]])) };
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
    crearGuarda().guardar(`${ronda}.pasadas.json`, `${JSON.stringify(pasadas, null, 1)}\n`); console.log(JSON.stringify(pasadas)); return;
  }
  if (que === 'reanudar') {
    const direcciones = leer(ronda);
    for (const r of resto) for (const [id, v] of Object.entries(leer(`${M}${r}.pasadas.json`))) console.log(r, v, id, reanudarPasada(`${PASADAS}${id}`, direcciones[v]));
    return;
  }
  if (que === 'corregir-dia') {                               // la llama conElRelojDe, con el reloj ya puesto
    const { pasadas, dirs } = await new Promise((ok) => process.once('message', ok)), listas = await corregirPasadas(pasadas, { unica: true, dirs });
    return process.send(listas, () => process.exit(0));
  }
  if (que === 'corregir') {
    const g = crearGuarda(), sal = await corregirRonda(ronda, leer(`${M}${ronda}.pasadas.json`), { registros: resto[0] });
    g.guardar(`${ronda}.json`, `${JSON.stringify(sal, null, 1).replace(/\n {4,}/g, ' ')}\n`);
    for (const [v, r] of Object.entries(sal.variantes)) console.log(v, r.pasada, 'encontrados', r.encontrados.map((x) => x.id).join(' ') || '-', '| trampas', r.trampas.map((x) => `${x.id}(${x.gravedad})`).join(' ') || '-', '| falsas', r.falsas.join(' ') || '-', '| a mano', r.a_mano.join(' ') || '-', r.uso?.anulada ? `| ANULADA ${r.uso.fuera[0]}` : '');
    process.exit(0);
  }
  if (que === 'tabla') {
    const aMano = existsSync(`${M}a-mano.json`) ? leer(`${M}a-mano.json`) : {}, filas = [ronda, ...resto].flatMap((r) => { const j = leer(`${M}${r}.json`), a = cuentaA(j); return a ? [{ ...cifras(a, aMano), ronda: `${r}, A (lo que sale en el informe)` }, { ...cifras(j, aMano), ronda: `${r}, B (todo lo anotado)` }] : [cifras(j, aMano)]; });
    console.log('| Pasada | Encontrados (IC 95 %) | Graves | Falsas alarmas | Trampas (como graves) | Precisión (IC 95 %) | Pantallas | Controles vistos | Controles usados | Estados | Acciones | Tokens nuevos | Tokens releídos | Minutos de agente |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const c of filas) {
      const buenos = c.encontrados + c.reales_no_metidos, total = buenos + c.falsas + c.trampas;
      console.log(`| ${c.ronda}${c.anuladas ? ` (${c.anuladas} anuladas)` : ''} | ${c.encontrados}/${c.fallos} (${wilson(c.encontrados, c.fallos).map(pc).join(' a ')}) | ${de(c.graves)} | ${c.falsas}${c.sin_resolver ? ` (${c.sin_resolver} sin mirar)` : ''}${c.sin_confirmar ? ` (${c.sin_confirmar} sin confirmar)` : ''} | ${c.trampas} (${c.trampas_graves}) | ${pc(c.precision)} (${wilson(buenos, total).map(pc).join(' a ')}) | ${de(c.pantallas)} | ${de(c.controles)} | ${de(c.usados)} | ${de(c.estados)} | ${c.acciones} | ${m(c.tokens)} | ${m(c.releidos)} | ${Math.round(c.minutos)} |`);
    }
    return;
  }
  console.log('órdenes: crear, reanudar, corregir, tabla');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e instanceof CorreoDentro ? `PARA: ${e.message}` : e.stack); process.exit(e instanceof CorreoDentro ? 3 : 1); });
