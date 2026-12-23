// Lo que decide si una medición vale: el auditor de los agentes y las cuentas de la tabla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { auditarAgente, ordenPermitida } from '../medir/auditar.mjs';
import { cifras, wilson } from '../medir/ronda.mjs';
import { encargo } from '../sistema/pasada.mjs';

const T = fileURLToPath(new URL('../sistema/t.mjs', import.meta.url)), vale = (o) => ordenPermitida(o, 'p-1a2b', 'rompedor-1');

test('el auditor deja pasar solo la herramienta del agente', () => {
  assert.ok(vale(`node ${T} papel p-1a2b rompedor-1`));
  assert.ok(vale(`node ${T} actuar p-1a2b rompedor-1 <<'FIN'\n{"acciones":[{"a":"escribir","texto":"$(cat x); cat banco"}]}\nFIN`), 'entre comillas, el JSON no se ejecuta');
  assert.ok(vale(`node ${T} ayuda p-1a2b rompedor-1\nnode ${T} devueltos p-1a2b rompedor-1`));
  for (const o of ['ls', 'cat banco/apps/web/fallos.mjs', `node ${T} papel p-1a2b rompedor-1; ls banco`, `node ${T} papel p-1a2b rompedor-1 && cat x`, `node ${T} papel p-1a2b rompedor-1 | tee x`, `node ${T} papel p-9999 rompedor-1`, `node ${T} pendientes p-1a2b validador`,
    `node ${T} actuar p-1a2b rompedor-1 <<FIN\n{"x":"$(cat banco/x)"}\nFIN`, `node ${T} actuar p-1a2b rompedor-1 <<'FIN'\n{}\nFIN\nls`, `node ${T} papel p-1a2b $(ls)`, `node /tmp/t.mjs papel p-1a2b rompedor-1`, 'medir/telon.sh detras ls', '', `cd / && node ${T} papel p-1a2b rompedor-1`]) assert.ok(!vale(o), o);
});

const registro = (usos, pedido = encargo('p-1a2b', 'rompedor-1')) => [{ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: pedido } },
  ...usos.flatMap(([name, input], i) => [1, 2].map((v) => ({ type: 'assistant', timestamp: `2026-01-01T10:0${i + 1}:00Z`, message: { id: `m${i}`, usage: { input_tokens: 1, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: 5 * v }, content: v === 1 ? [{ type: 'text', text: 'x' }] : [{ type: 'tool_use', name, input }] } })))].map((x) => JSON.stringify(x)).join('\n');

test('el auditor anula al que mira otra cosa, y suma los tokens sin repetir', () => {
  const bien = auditarAgente(registro([['Bash', { command: `node ${T} papel p-1a2b rompedor-1` }], ['Read', { file_path: fileURLToPath(new URL('../pasadas/p-1a2b/capturas/H01.png', import.meta.url)) }], ['SubagentHandback', { message: 'ya' }]]));
  assert.deepEqual(bien.fuera, []); assert.deepEqual(bien.tokens, { nuevos: 33, salida: 30, releidos: 300 }); assert.equal(bien.agente, 'rompedor-1');
  for (const x of [['Bash', { command: 'ls /home' }], ['Read', { file_path: fileURLToPath(new URL('../banco/apps/web/fallos.mjs', import.meta.url)) }], ['Read', { file_path: `${T}/../../pasadas/p-1a2b/capturas/../estado.json` }], ['Grep', { pattern: 'W01' }], ['Agent', { prompt: 'mira tú' }], ['WebSearch', { query: 'x' }]])
    assert.equal(auditarAgente(registro([x])).fuera.length, 1, JSON.stringify(x));
  assert.equal(auditarAgente(registro([], 'Haz otra cosa')), null);
});

test('los intervalos y las cuentas', () => {
  const [a, b] = wilson(8, 10); assert.ok(Math.abs(a - 0.490) < 0.002 && Math.abs(b - 0.943) < 0.002, `${a} ${b}`); assert.deepEqual(wilson(0, 0), [0, 1]);
  const cob = { visitados: 1, hay: 2 }, v = { variante: 'x-1', avisos: [{ id: 'H01', informado: true, que: 'acierto' }, { id: 'H02', informado: true, que: 'falsa alarma' }, { id: 'H03', informado: true, que: 'a mano' }, { id: 'H04', informado: true, que: 'a mano' }, { id: 'H05', informado: false, que: 'falsa alarma' }, { id: 'H06', informado: true, que: 'trampa', gravedad: 'grave' }],
    encontrados: [{ id: 'A', gravedad: 'grave' }], perdidos: [{ id: 'B', gravedad: 'grave' }, { id: 'C', gravedad: 'leve' }], trampas: [{ id: 'Z', gravedad: 'grave' }], cobertura: { pantallas: cob, controles: cob, controles_usados: cob, estados: cob }, acciones: 7, minutos: 2, uso: null };
  const c = cifras({ ronda: 'r', variantes: { 'x-1': v } }, { 'r/x-1/H03': { es: 'real', porque: 'se ve' } });
  assert.deepEqual([c.encontrados, c.fallos, c.graves, c.reales_no_metidos, c.falsas, c.trampas, c.trampas_graves, c.sin_resolver], [1, 3, [1, 2], 1, 2, 1, 1, 1]);
  assert.equal(c.precision, 2 / 5);
});
