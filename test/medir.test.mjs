// Lo que decide si una medición vale: el auditor de los agentes y las cuentas de la tabla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { auditarAgente, minutosActivos, ordenPermitida } from '../medir/auditar.mjs';
import { cifras, reanudarPasada, wilson } from '../medir/ronda.mjs';
import { conConfirmados } from '../medir/tablas.mjs';
import { encargo } from '../sistema/pasada.mjs';

// Solo se mide en Linux: el auditor compara rutas de Linux.
const skip = process.platform === 'win32' && 'el auditor solo sirve para medir, y se mide en Linux';
const T = fileURLToPath(new URL('../sistema/t.mjs', import.meta.url)), vale = (o) => ordenPermitida(o, 'p-1a2b', 'rompedor-1');

test('el auditor deja pasar solo la herramienta del agente', { skip }, () => {
  assert.ok(vale(`node ${T} papel p-1a2b rompedor-1`));
  assert.ok(vale(`node ${T} actuar p-1a2b rompedor-1 <<'FIN'\n{"acciones":[{"a":"escribir","texto":"$(cat x); cat banco"}]}\nFIN`), 'entre comillas, el JSON no se ejecuta');
  assert.ok(vale(`node ${T} ayuda p-1a2b rompedor-1\nnode ${T} devueltos p-1a2b rompedor-1`));
  for (const o of ['ls', 'cat banco/apps/web/fallos.mjs', `node ${T} papel p-1a2b rompedor-1; ls banco`, `node ${T} papel p-1a2b rompedor-1 && cat x`, `node ${T} papel p-1a2b rompedor-1 | tee x`, `node ${T} papel p-9999 rompedor-1`, `node ${T} pendientes p-1a2b validador`,
    `node ${T} actuar p-1a2b rompedor-1 <<FIN\n{"x":"$(cat banco/x)"}\nFIN`, `node ${T} actuar p-1a2b rompedor-1 <<'FIN'\n{}\nFIN\nls`, `node ${T} papel p-1a2b $(ls)`, `node /tmp/t.mjs papel p-1a2b rompedor-1`, 'medir/telon.sh detras ls', '', `cd / && node ${T} papel p-1a2b rompedor-1`]) assert.ok(!vale(o), o);
});

const registro = (usos, pedido = encargo('p-1a2b', 'rompedor-1')) => [{ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: pedido } },
  ...usos.flatMap(([name, input], i) => [1, 2].map((v) => ({ type: 'assistant', timestamp: `2026-01-01T10:0${i + 1}:00Z`, message: { id: `m${i}`, usage: { input_tokens: 1, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: 5 * v }, content: v === 1 ? [{ type: 'text', text: 'x' }] : [{ type: 'tool_use', name, input }] } })))].map((x) => JSON.stringify(x)).join('\n');

test('el auditor anula al que mira otra cosa, y suma los tokens sin repetir', { skip }, () => {
  const bien = auditarAgente(registro([['Bash', { command: `node ${T} papel p-1a2b rompedor-1` }], ['Read', { file_path: fileURLToPath(new URL('../pasadas/p-1a2b/capturas/H01.png', import.meta.url)) }], ['SubagentHandback', { message: 'ya' }]]));
  assert.deepEqual(bien.fuera, []); assert.deepEqual(bien.tokens, { nuevos: 33, salida: 30, releidos: 300 }); assert.equal(bien.agente, 'rompedor-1');
  for (const x of [['Bash', { command: 'ls /home' }], ['Read', { file_path: fileURLToPath(new URL('../banco/apps/web/fallos.mjs', import.meta.url)) }], ['Read', { file_path: `${T}/../../pasadas/p-1a2b/capturas/../estado.json` }], ['Grep', { pattern: 'W01' }], ['Agent', { prompt: 'mira tú' }], ['WebSearch', { query: 'x' }]])
    assert.equal(auditarAgente(registro([x])).fuera.length, 1, JSON.stringify(x));
  assert.equal(auditarAgente(registro([], 'Haz otra cosa')), null);
  const A = fileURLToPath(new URL('../AGENTS.md', import.meta.url)), con = (attachment) => auditarAgente(`${registro([])}\n${JSON.stringify({ type: 'attachment', attachment })}`).fuera;
  const nota = (path, content) => con({ type: 'nested_memory', path, content: { content } }), inicio = (path, content) => con({ type: 'instructions', files: [{ path, content }] });
  for (const f of [nota, inicio]) {                             // al entrar en la carpeta, o ya al arrancar o al reanudar
    assert.deepEqual(f(A, 'Trae el banco con el que se mide'), ['ha visto AGENTS.md'], 'Claude Code se lo ha enseñado sin que lo pida');
    assert.deepEqual(f(A, 'Un agente que usa una aplicación'), []); assert.deepEqual(f('/otro/AGENTS.md', 'el banco'), []);
  }
});

test('los intervalos y las cuentas', () => {
  const [a, b] = wilson(8, 10); assert.ok(Math.abs(a - 0.490) < 0.002 && Math.abs(b - 0.943) < 0.002, `${a} ${b}`); assert.deepEqual(wilson(0, 0), [0, 1]);
  const cob = { visitados: 1, hay: 2 }, v = { variante: 'x-1', avisos: [{ id: 'H01', informado: true, que: 'acierto' }, { id: 'H02', informado: true, que: 'falsa alarma' }, { id: 'H03', informado: true, que: 'a mano' }, { id: 'H04', informado: true, que: 'a mano' }, { id: 'H05', informado: false, que: 'falsa alarma' }, { id: 'H06', informado: true, que: 'trampa', gravedad: 'grave' }],
    encontrados: [{ id: 'A', gravedad: 'grave' }], perdidos: [{ id: 'B', gravedad: 'grave' }, { id: 'C', gravedad: 'leve' }], trampas: [{ id: 'Z', gravedad: 'grave' }], cobertura: { pantallas: cob, controles: cob, controles_usados: cob, estados: cob }, acciones: 7, minutos: 2, uso: null };
  const c = cifras({ ronda: 'r', variantes: { 'x-1': v } }, { 'r/x-1/H03': { es: 'real', porque: 'se ve' } });
  assert.deepEqual([c.encontrados, c.fallos, c.graves, c.reales_no_metidos, c.falsas, c.trampas, c.trampas_graves, c.sin_resolver], [1, 3, [1, 2], 1, 2, 1, 1, 1]);
  assert.equal(c.precision, 2 / 5);
});

test('una pasada cortada sigue con su cuenta y sin que la pausa le gaste minutos', () => {
  const M = 60000; assert.equal(minutosActivos([0, 2 * M, 3 * M, 143 * M, 144 * M]), 4); assert.equal(minutosActivos([]), 0);
  const d = mkdtempSync(`${tmpdir()}/reanuda-`), lee = (f) => JSON.parse(readFileSync(`${d}/${f}`, 'utf8'));
  try {
    writeFileSync(`${d}/config.json`, JSON.stringify({ id: 'p-1', fabrica: 'http://127.0.0.1:1/nueva', acciones: 450 }));
    assert.equal(reanudarPasada(d, 'http://127.0.0.1:2/nueva'), 'sin empezar'); assert.deepEqual(lee('config.json'), { id: 'p-1', fabrica: 'http://127.0.0.1:2/nueva', acciones: 450 });
    writeFileSync(`${d}/estado.json`, JSON.stringify({ gastadas: { solo: 300 }, hallazgos: [{ id: 'H01' }], inicio: 1000 })); writeFileSync(`${d}/registro.jsonl`, `${JSON.stringify({ n: 1, t: 5 * M, a: 'ir' })}\n`);
    reanudarPasada(d, 'http://127.0.0.1:3/nueva', 1000 + 145 * M);
    const e = lee('estado.json'); assert.equal(e.inicio, 1000 + 140 * M, 'lleva cinco minutos gastados, no 145'); assert.deepEqual([e.gastadas.solo, e.hallazgos.length, e.pausas[0].minutos], [300, 1, 140]);
  } finally { rmSync(d, { recursive: true }); }
});

test('una pasada del tester sin informe cuenta cero, y al lado se enseña lo ya validado', () => {
  const v = (informado) => ({ variante: 'x-1', encontrados: [], trampas: [], perdidos: [{ id: 'X1', categoria: 'datos', gravedad: 'grave', donde: 'x' }, { id: 'X2', categoria: 'datos', gravedad: 'leve', donde: 'x' }],
    avisos: [{ id: 'H01', informado, que: 'acierto', ficha: 'X1', perdido: 'el redactor no lo contó' }, { id: 'H02', informado: false, que: 'acierto', ficha: 'X2', perdido: 'se quedó sin validar' }, { id: 'H03', informado: false, que: 'trampa', ficha: 'T9', gravedad: 'media', perdido: 'el redactor no lo contó' }] });
  const antes = { modo: 'sistema', variantes: { 'x-1': v(false) } }, r = conConfirmados(antes).variantes['x-1'];
  assert.deepEqual(r.encontrados.map((x) => x.id), ['X1']); assert.deepEqual(r.perdidos.map((x) => x.id), ['X2'], 'lo que no se validó no cuenta'); assert.deepEqual(r.trampas.map((x) => x.id), ['T9']);
  assert.equal(antes.variantes['x-1'].encontrados.length, 0, 'no toca lo guardado');
  assert.deepEqual(conConfirmados({ modo: 'sistema', variantes: { 'x-1': v(true) } }).variantes['x-1'].encontrados, [], 'con informe, manda el informe');
  assert.deepEqual(conConfirmados({ modo: 'solo', variantes: { 'x-1': v(false) } }).variantes['x-1'].encontrados, [], 'a las referencias no se les aplica');
});

test('el reloj de quien corrige se mueve en Node y en el navegador, y sin pedirlo no toca nada', () => {
  const dia = (horas) => { const r = spawnSync(process.execPath, ['--import', './medir/reloj.mjs', '--input-type=module', '-e', `import { chromium } from 'playwright';
    const n = await chromium.launch(), p = await (await n.newContext()).newPage(); await p.goto('data:text/html,x');
    console.log(JSON.stringify([Date.now(), +new Date(), await p.evaluate(() => Date.now()), await p.evaluate(() => +new Date()), +new Date('2026-01-02')])); await n.close();`], { cwd: fileURLToPath(new URL('../', import.meta.url)), env: { ...process.env, RELOJ_HORAS: horas }, encoding: 'utf8' }); return JSON.parse(r.stdout); };
  for (const [h, ms] of [['-24', -86400000], ['', 0]]) { const [a, b, c, d, fija] = dia(h); for (const x of [a, b, c, d]) assert.ok(Math.abs(x - Date.now() - ms) < 60000, `${h}: ${x - Date.now()}`); assert.equal(fija, Date.parse('2026-01-02'), 'una fecha escrita no se mueve'); }
});

test('el auditor anula si el banco se delata por un mensaje o por el estado de git, y no si los dos son limpios', () => {
  const fuera = (...lineas) => auditarAgente([registro([]), ...lineas.map((x) => JSON.stringify(x))].join('\n')).fuera, nota = (attachment) => ({ type: 'attachment', attachment });
  const cola = (prompt) => nota({ type: 'queued_command', prompt });
  assert.deepEqual(fuera(cola('Sube el banco y las tablas')), ['un mensaje de la conversación dice «banco»']);
  assert.deepEqual(fuera(cola([{ type: 'text', text: 'Mira las 13 trampas' }])), ['un mensaje de la conversación dice «trampas»'], 'también cuando llega por trozos');
  assert.deepEqual(fuera({ type: 'user', message: { content: [{ type: 'text', text: 'El examen son 48 fallos' }] } }), ['un mensaje al agente dice «examen»']);
  const git = (rama, commit) => `gitStatus: This is the git status at the start of the conversation.\nCurrent branch: ${rama}\n\nRecent commits:\n1a2b3c4 ${commit}`;
  for (const f of [(t) => nota({ type: 'session_context', context: { gitStatus: t } }), (t) => nota({ type: 'prompt_snapshot', systemPrompt: ['Eres un agente', t] }), (t) => nota({ type: 'environment', snapshot: { isGitRepo: true, branch: t } })]) {
    assert.deepEqual(fuera(f(git('7-banco-y-tester', 'Arregla un texto'))), ['el estado de git dice «banco»'], 'por la rama');
    assert.deepEqual(fuera(f(git('main', 'Quita dos parches'))), ['el estado de git dice «parches»'], 'por un commit');
    assert.deepEqual(fuera(f(git('main', 'Primera versión'))), []);
  }
  assert.deepEqual(fuera(cola('puedes seguir'), nota({ type: 'environment', snapshot: { isGitRepo: false } }), { type: 'user', message: { content: [{ type: 'tool_result', content: 'La aplicación dice: banco de alimentos' }] } }), [], 'lo que enseña la aplicación no es un mensaje');
});
