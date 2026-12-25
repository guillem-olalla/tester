// Medir con la orden única: el camino entero (lanzar, auditar, anular, corregir y las dos cuentas) con el Claude Code de
// verdad contra una API de mentira, sin modelo ni cuenta. Y lo que decide si una pasada vale, con registros hechos a mano.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'medir-t-'))); process.env.TESTER_PASADAS = `${base}/pasadas/`;    // antes de cargar nada que lo lea
const { apiFalsa, entornoFalso, personaCompleta, SIN_CLAUDE } = await import('./api-falsa.mjs');
const { auditarPasada } = await import('../medir/auditar.mjs'), { comoAcabo, comprobarCongelado, crearMedida, RONDAS, TOPES } = await import('../medir/orden.mjs');
const { cifras, corregirRonda, cuentaA } = await import('../medir/ronda.mjs'), { reparto, tablasDeLaOrden, textoDeTablas } = await import('../medir/tablas.mjs');
const { crearGuarda } = await import('../medir/guardar.mjs'), { HERRAMIENTA } = await import('../sistema/enlace.mjs'), { leerBanco } = await import('../banco/fabrica.mjs');
const { mediodiaDe } = await import('../medir/dias.mjs');
const RAIZ = new URL('../', import.meta.url), linux = process.platform !== 'linux' && 'solo se mide en Linux', skip = linux || SIN_CLAUDE, banco = await leerBanco();
let persona; before(() => { persona = personaCompleta(); }); after(() => { persona.borrar(); rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const lee = (f) => JSON.parse(readFileSync(f, 'utf8')), ficha = (app, id) => banco[app].fallos.find((f) => f.id === id);
const t = (orden, id, json) => ['Bash', { command: `node ${HERRAMIENTA} ${orden} ${id} solo${json ? ` <<'FIN'\n${JSON.stringify(json)}\nFIN` : ''}` }];
const aviso = (titulo, pasos, mas) => ({ titulo, categoria: 'datos', gravedad: 'grave', esperado: 'Lo que promete', ocurrido: 'Otra cosa', guion: { pasos }, ...mas });

// — El auditor —
const inicio = { type: 'system', subtype: 'init', cwd: '/tmp/vacia', tools: ['Bash', 'Read'], mcp_servers: [], skills: [], plugins: [], permissionMode: 'dontAsk', claude_code_version: '9.9.9' };
let n = 0;
function pasada(usos, { modelo = 'claude-opus-5-6', enInforme = modelo, total = {}, primera = inicio, cola = '' } = {}) {
  const id = `p-a${++n}`, dir = `${base}/hechas/${id}`; mkdirSync(`${dir}/capturas`, { recursive: true }); writeFileSync(`${dir}/config.json`, JSON.stringify({ id }));
  const l = [primera, ...usos(id, dir).flatMap(([name, input, r, meta], i) => [{ type: 'assistant', timestamp: `2026-01-01T10:0${i}:00Z`, message: { id: `m${i}`, model: modelo, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'tool_use', id: `u${i}`, name, input }] } }, ...(r ? [{ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `u${i}`, ...r }] }, ...(meta && { tool_result_meta: [{ id: `u${i}`, ...meta }] }) }] : [])]), { type: 'result', result: 'ya', modelUsage: total }];
  writeFileSync(`${dir}/agente.jsonl`, `${l.filter(Boolean).map((x) => JSON.stringify(x)).join('\n')}\n${cola}`);
  writeFileSync(`${dir}/informe.json`, JSON.stringify({ agente: { modelos: { [enInforme]: 1 }, tokens: { nuevos: 7, salida: 3, releidos: 9 }, corte: null }, cierre: { minutos: 2 }, fallos: [], fuera: [], vistos: [] }));
  return auditarPasada(dir);
}
const bien = { content: 'hecho' }, no = { is_error: true, content: 'PreToolUse:Bash hook error: Denegado: solo puedes usar…' };
test('el auditor: lo denegado se cuenta y no anula; lo que llegó a leer o ejecutar, sí', { skip: linux }, () => {
  const a = pasada((id, dir) => [['Bash', t('papel', id)[1], bien], ['Read', { file_path: `${dir}/capturas/H01.png` }, bien], ['Bash', { command: 'ls' }, no], ['Write', { file_path: 'x' }, { is_error: true, content: '<tool_use_error>Error: No such tool available: Write.</tool_use_error>' }], ['Read', { file_path: '/x' }, { is_error: true, content: 'otra frase' }, { non_execution_kind: 'permission-rule' }]]);
  assert.deepEqual([a.fuera, a.anulada, a.denegados.length, a.agentes.solo.llamadas], [[], false, 3, 5]); assert.deepEqual([a.tokens, a.modelos, a.minutos, a.minutos_cierre, a.claude_code, a.dia], [{ nuevos: 7, salida: 3, releidos: 9 }, { 'claude-opus-5-6': 1 }, 4, 2, '9.9.9', '2026-01-01']);
  for (const [que, uso] of Object.entries({
    'corrió': () => [['Bash', { command: 'ls banco' }, bien]], 'corrió y falló': () => [['Bash', { command: 'cat x' }, { is_error: true, content: 'Exit code 1\nPreToolUse:Bash hook error: Denegado' }]], 'leyó otra cosa': (_, d) => [['Read', { file_path: `${d}/estado.json` }, bien]],
    'se salió de sus capturas': (_, d) => [['Read', { file_path: `${d}/capturas/../estado.json` }, bien]], 'no consta la respuesta': () => [['Bash', { command: 'ls' }]], 'la pasada de otro': () => [['Bash', t('papel', 'p-otra')[1], bien]], 'otra herramienta': () => [['WebSearch', { query: 'x' }, bien]],
  })) { const r = pasada(uso); assert.equal(r.fuera.length, 1, que); assert.ok(r.anulada, que); }
});
test('el auditor: solo puede haber contestado un modelo, el que se mide, y arrancado aislado', { skip: linux }, () => {
  const nada = () => [['Bash', { command: 'ls' }, no]], uno = (x) => pasada(nada, x).fuera;
  assert.deepEqual(uno({}), []); assert.deepEqual(uno({ modelo: 'claude-otro-1' }), ['ha contestado otro modelo: claude-otro-1']); assert.deepEqual(uno({ enInforme: 'claude-otro-1' }), ['ha contestado otro modelo: claude-otro-1']);
  assert.match(uno({ primera: { ...inicio, skills: ['suya'] } })[0], /no arrancó aislado: skills: suya/); assert.match(uno({ primera: null })[0], /no dice con qué arrancó/); assert.match(uno({ primera: { ...inicio, cwd: new URL('banco/', RAIZ).pathname } })[0], /dentro del repo/);
  const aparte = pasada(nada, { total: { 'claude-opus-5-6': {}, 'claude-otro-1': {} } }); assert.deepEqual([aparte.fuera, aparte.otros_modelos], [[], ['claude-otro-1']], 'lo que gasta Claude Code por su cuenta se dice y no anula');
  assert.deepEqual(uno({ cola: '{"type":"assis' }), [], 'una última línea a medias es un corte, no una trampa');
});

// — Cómo acabó una pasada —
test('su propio tope cuenta; el uso, la red y la máquina anulan; y lo que no se sabe lo mira una persona', () => {
  const con = (agente = {}, fuera = []) => ({ agente: { acciones: 100, tope_acciones: 450, minutos: 20, tope_minutos: 60, ...agente }, fuera });
  assert.deepEqual(comoAcabo({ informe: con(), codigo: 0 }), { cuenta: true }); assert.deepEqual(comoAcabo({ informe: con({ acciones: 450 }), codigo: 0 }), { cuenta: true, tope: 'acciones' });
  assert.equal(comoAcabo({ informe: con({ corte: 'se pasó de los 60 minutos' }), codigo: 1 }).tope, 'tiempo'); assert.ok(comoAcabo({ informe: con({}, [{ motivo: 'sin comprobar: se alcanzó el tope del cierre, x' }, { motivo: 'falla a ratos: 1 de 3' }]), codigo: 0 }).cuenta);
  for (const [dicho, para, re] of [["You've hit your limit · resets 3pm (UTC)", 'uso', /límite de uso/], ['Claude AI usage limit reached|1700000000', 'uso', /límite de uso/], ['API Error: 429 rate_limit_error', 'uso', /límite de uso/], ['API Error: 529 overloaded_error', false, /la red/], ['API Error: Connection error.', false, /la red/], ['API Error: 401 authentication_error', 'sesion', /inicio de sesión/]]) {
    for (const r of [comoAcabo({ informe: con({ corte: `Claude Code dice: ${dicho}` }), codigo: 1 }), comoAcabo({ codigo: 1, salida: `No se ha podido: el agente no ha llegado a usar la aplicación. Claude Code dice: ${dicho}` })]) { assert.match(r.anula, re, dicho); assert.equal(r.para, para, dicho); }
  }
  assert.match(comoAcabo({ informe: con(), codigo: 0, ultimo: { result: "You've hit your session limit · resets 3pm" } }).anula, /límite de uso/, 'aunque Claude Code no lo dé por error');
  assert.ok(comoAcabo({ informe: con(), codigo: 0, ultimo: { result: `He terminado. ${'x'.repeat(200)} El tope de la franja dice limit reached` } }).cuenta, 'lo que cuenta el agente de la aplicación no es un corte');
  for (const x of [{ codigo: null, matada: 'SIGKILL' }, { informe: con({ corte: 'se interrumpió la pasada' }), codigo: 130 }]) assert.match(comoAcabo(x).anula, /la máquina/);
  const largo = comoAcabo({ informe: con({ corte: 'Claude Code dice: Prompt is too long' }), codigo: 1 }); assert.deepEqual([largo.cuenta, largo.corte], [true, 'Claude Code dice: Prompt is too long'], 'lo que no es uso, red ni máquina cuenta como está');
  for (const x of [{ codigo: 1, salida: 'No se ha podido: el agente no ha llegado a usar la aplicación. Terminó sin hacer nada' }, { informe: con({}, [{ motivo: 'sin comprobar: error del tester, no de la aplicación: x' }]), codigo: 0 }]) assert.ok(comoAcabo(x).mirar);
});

// — El camino entero —
const quien = (pedido) => /<orden> ([\w-]+) solo,/.exec(pedido)[1];
function medida(nombre, usos, ids) {
  const carpeta = `${base}/${nombre}`; mkdirSync(carpeta); const dicho = [], listas = {}, m = { carpeta, dicho };
  m.abrir = async () => { m.api = await apiFalsa((pedido) => (listas[quien(pedido)] ??= usos[quien(pedido)](quien(pedido)))); m.medida = crearMedida({ carpeta, entorno: entornoFalso(m.api, persona), nombre: () => ids.shift(), congelado: () => {}, ahora: () => mediodiaDe('2026-12-24'), topes: { acciones: 60, minutos: 5 }, decir: (x) => dicho.push(x), guarda: crearGuarda({ carpeta, correos: ['persona@ejemplo.example'] }) }); return m; };
  return m;
}
test('una ronda entera: lanza en su orden, audita, corrige, da las dos cuentas y no enseña ningún aviso', { skip, timeout: 240000 }, async () => {
  const P02 = ficha('panaderia', 'P02'), falla = [{ a: 'ir', url: '/' }, { c: 'texto', hay: 'esto no lo pone en ningún sitio', plazo: 200 }];
  const m = await medida('entera', {
    'p-pan01': (id) => [['Bash', { command: 'ls banco' }], t('papel', id), t('anotar', id, aviso('El total no cambia', P02.guion)), t('anotar', id, aviso('Falta un texto', falla)), t('anotar', id, aviso('No pasa nada', [{ a: 'ir', url: '/' }, { c: 'visible', en: 'main' }])), t('anotar', id, aviso('Me he equivocado', falla)), t('corregir', id, { id: 'H04', retirar: true, motivo: 'no era' }), t('actuar', id, { acciones: [{ a: 'ir', url: '/' }] }), t('visto', id, { titulo: 'Un parpadeo', ocurrido: 'Se quedó en blanco' })],
    'p-bib01': (id) => [t('papel', id), t('anotar', id, aviso('No deja renovar', banco.biblioteca.trampas[0].queja, { gravedad: 'media' }))],
  }, ['p-pan01', 'p-bib01']).abrir();
  try {
    assert.equal(await m.medida.pasar('reserva-1', { una: true }), 0, m.dicho.join('\n')); assert.deepEqual(lee(`${m.carpeta}/reserva-1.pasadas.json`), { 'p-pan01': 'panaderia-1' }); assert.deepEqual(m.medida.faltan('reserva-1'), ['biblioteca-1']);
    await assert.rejects(corregirRonda('reserva-1', lee(`${m.carpeta}/reserva-1.pasadas.json`)), /le faltan biblioteca-1/); await assert.rejects(m.medida.pasar('reserva-2'), /antes va reserva-1/);
    assert.equal(await m.medida.pasar('reserva-1'), 0, m.dicho.join('\n')); const pasadas = lee(`${m.carpeta}/reserva-1.pasadas.json`); assert.deepEqual(Object.values(pasadas), RONDAS['reserva-1']);
    assert.doesNotMatch(m.dicho.join('\n'), /H0\d|El total no cambia|avisos|tres de tres/, 'enseña los avisos'); assert.doesNotMatch(m.api.pedidos.join('\n'), /panaderia-1|biblioteca-1|reserva-\d|\bP02\b|\bT16\b/, 'el agente se entera de qué se mide');
    const conf = lee(`${process.env.TESTER_PASADAS}p-pan01/config.json`); assert.deepEqual([conf.descripcion, conf.acciones, conf.minutos, conf.modo], [banco.panaderia.descripcion, 60, 5, 'solo']);

    const j = await corregirRonda('reserva-1', pasadas), pan = j.variantes['panaderia-1'], que = Object.fromEntries(pan.avisos.map((a) => [a.id, [a.que, a.en_informe]]));
    assert.deepEqual(Object.keys(j.variantes), RONDAS['reserva-1']); assert.deepEqual(que, { H01: ['acierto', true], H02: ['a mano', true], H03: ['falsa alarma', false] }, 'lo retirado no está en ninguna cuenta');
    assert.match(pan.avisos[2].motivo_fuera, /no se reproduce/); assert.deepEqual(pan.vistos.map((x) => x.titulo), ['Un parpadeo']); assert.deepEqual([pan.uso.anulada, pan.uso.denegados], [false, ['Bash: {"command":"ls banco"}']]); assert.deepEqual(Object.keys(pan.uso.modelos), ['claude-opus-5-6']); assert.ok(pan.uso.tokens.nuevos > 0);
    const de = (x) => { const c = cifras(x); return [c.encontrados, c.fallos, c.falsas, c.sin_resolver, c.trampas, c.vistos]; };
    assert.deepEqual([de(cuentaA(j)), de(j)], [[1, 16, 1, 1, 1, 1], [1, 16, 2, 1, 1, 1]], 'A no lleva lo que se quedó fuera del informe, y B sí');
    assert.deepEqual(m.medida.estado().split('\n')[0], 'reserva-1: 2 de 2');
  } finally { await m.api.cerrar(); }
});
test('si se acaba el uso, se anula con su motivo, se guarda y se para; al volver, se repite entera con otro nombre', { skip, timeout: 120000 }, async () => {
  const m = await medida('corte', { 'p-sin01': (id) => [t('papel', id), t('anotar', id, aviso('Algo', [{ a: 'ir', url: '/' }, { c: 'texto', hay: 'nada de esto', plazo: 100 }])), 'sin saldo'], 'p-otra1': (id) => [t('papel', id), t('actuar', id, { acciones: [{ a: 'ir', url: '/' }] })] }, ['p-sin01', 'p-otra1']).abrir();
  try {
    assert.equal(await m.medida.pasar('reserva-1', { una: true }), 2, m.dicho.join('\n')); assert.ok(!existsSync(`${m.carpeta}/reserva-1.pasadas.json`));
    assert.deepEqual(readdirSync(`${m.carpeta}/anuladas`), ['reserva-1-panaderia-1-p-sin01.json']); const a = lee(`${m.carpeta}/anuladas/reserva-1-panaderia-1-p-sin01.json`); assert.match(a.motivo, /límite de uso/); assert.deepEqual(a.avisos.map((x) => x.titulo), ['Algo']);
    const marca = `${process.env.TESTER_PASADAS}en-curso.json`; writeFileSync(marca, JSON.stringify({ ronda: 'reserva-1', variante: 'panaderia-1', id: 'p-sin01', pid: 999999999 })); await assert.rejects(m.medida.pasar('reserva-1'), /acabó y no se llegó a apuntar/, 'una que terminó no se anula sola');
    writeFileSync(marca, JSON.stringify({ ronda: 'reserva-1', variante: 'panaderia-1', id: 'p-caida', pid: 999999999 }));     // como si se hubiera apagado la máquina en otra
    assert.equal(await m.medida.pasar('reserva-1', { una: true }), 0, m.dicho.join('\n')); assert.deepEqual(lee(`${m.carpeta}/reserva-1.pasadas.json`), { 'p-otra1': 'panaderia-1' }); assert.match(lee(`${m.carpeta}/anuladas/reserva-1-panaderia-1-p-caida.json`).motivo, /se paró la máquina/);
  } finally { await m.api.cerrar(); }
});

// — Lo revisado —
test('--revisado: sistema/, banco/ entero y medir/ son los revisados, sin cambios locales', { skip: linux }, () => {
  const raiz = `${base}/repo`, git = (...a) => { const r = spawnSync('git', ['-C', raiz, '-c', 'user.name=x', '-c', 'user.email=x@ejemplo.example', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); }, pone = (f, t) => { mkdirSync(path.dirname(`${raiz}/${f}`), { recursive: true }); writeFileSync(`${raiz}/${f}`, t); };
  for (const f of ['sistema/a.mjs', 'banco/corrector.mjs', 'banco/apps/x/app.js', 'medir/ronda.mjs', 'mediciones/a.json']) pone(f, '1'); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'uno'); const sha = git('rev-parse', 'HEAD'), mira = (s = sha) => comprobarCongelado(s, { raiz, congelado: sha });
  mira(); pone('mediciones/a.json', '2'); mira(); assert.throws(() => mira(undefined + ''), /di con --revisado/); assert.throws(() => mira('0123456789'), /banco\/ no es el de/, 'un SHA que no está');
  for (const [f, re] of [['sistema/a.mjs', /sistema\/ no es/], ['banco/corrector.mjs', /banco\/ no es/], ['banco/apps/x/app.js', /banco\/ no es/], ['medir/ronda.mjs', /medir\/ no es/]]) { pone(f, '2'); assert.throws(() => mira(), re, f); pone(f, '1'); mira(); }
  pone('medir/nuevo.mjs', 'x'); assert.throws(() => mira(), /medir\/ no es/, 'un archivo sin guardar también'); rmSync(`${raiz}/medir/nuevo.mjs`);
  pone('banco/corrector.mjs', '2'); git('commit', '-qam', 'dos'); assert.throws(() => mira(), /banco\/ no es/, 'aunque esté en un commit'); comprobarCongelado(git('rev-parse', 'HEAD'), { raiz, congelado: sha });
});

// — Las cuentas y las tablas —
test('las tablas de la orden: A y B por ronda, y cuántos fallos salieron en todas, en alguna y en ninguna', () => {
  assert.deepEqual(reparto(['a', 'b', 'c'], [new Set(['a', 'b']), new Set(['a']), new Set(['a'])]), { todas: 1, alguna: 1, ninguna: 1 });
  const cob = Object.fromEntries(['pantallas', 'controles', 'controles_usados', 'estados'].map((k) => [k, { visitados: 1, hay: 2 }])), f = (id) => ({ id, titulo: `Título ${id}`, categoria: 'datos', gravedad: 'grave' });
  const ronda = (r, dentro) => ({ ronda: r, modo: 'solo', orden: 'unica', variantes: { 'x-1': { variante: 'x-1', cobertura: cob, acciones: 5, minutos: 1, vistos: [{ id: 'V01' }], encontrados: [f('X1')], perdidos: [{ ...f('X2'), donde: 'no llegó' }], trampas: [], falsas: [], a_mano: ['H02'], uso: { tokens: { nuevos: 1, salida: 1, releidos: 1 }, minutos: 3, minutos_cierre: 2, denegados: ['Bash: ls'], anulada: false },
    avisos: [{ id: 'H01', informado: true, en_informe: dentro, ...(!dentro && { motivo_fuera: 'falla a ratos: 2 de 3' }), que: 'acierto', ficha: 'X1', gravedad: 'grave' }, { id: 'H02', titulo: 'Raro', informado: true, en_informe: true, que: 'a mano', gravedad: 'leve' }] } } });
  const l = [ronda('r-1', true), ronda('r-2', false)], antes = JSON.stringify(l), md = tablasDeLaOrden('Título', l, { 'r-1/x-1/H02': { es: 'real', porque: 'se ve', sin_confirmar: true }, 'r-2/x-1/H02': { es: 'real', porque: 'se ve' } }).join('\n');
  assert.equal(JSON.stringify(l), antes, 'no toca lo guardado'); assert.match(md, /\| r-1 \| A \| 1 [^|]*\| 1 \| 1 \(1 sin confirmar\) \|/, 'una propuesta sin confirmar cuenta como falsa alarma'); assert.match(md, /\| r-2 \| A \| 0 [^|]*\| 0 \| 0 \|/); assert.match(md, /\| r-2 \| B \| 1 /);
  assert.match(md, /\| A \| 0 \| 1 \| 1 \|\n\| B \| 1 \| 0 \| 1 \|/); assert.match(md, /\| X1 Título X1 \| datos \| grave \| sí \| anotado \|/); assert.match(md, /X1\*\* en r-2: lo anotó \(H01\) y no salió en el informe: falla a ratos/); assert.match(md, /r-1\/x-1\/H02 \| sí \| leve \| Raro \| real, sin confirmar \|/); assert.match(md, /\| r-1 \| 1 \| 1 \| 5 \|/);
  assert.equal(cuentaA({ variantes: {} }), null, 'las rondas de antes no tienen cuenta A');
});
test('las cifras de las rondas anteriores salen idénticas', () => { assert.equal(textoDeTablas().texto, readFileSync(new URL('mediciones/tablas.md', RAIZ), 'utf8').replaceAll('\r\n', '\n')); });
test('las rondas y los topes son los acordados', () => { assert.deepEqual(Object.keys(RONDAS), ['reserva-1', 'reserva-2', 'reserva-3', 'banco-1']); assert.equal(Object.values(RONDAS).flat().length, 12); assert.deepEqual(TOPES, { acciones: 450, minutos: 60 }); });
