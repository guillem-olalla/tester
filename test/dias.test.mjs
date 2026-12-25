// La fecha al medir: una pasada cabe en un día de Madrid y se corrige con el reloj de ese día. No usa modelo ni Claude Code.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'dias-t-'))); process.env.TESTER_PASADAS = `${base}/pasadas/`;    // antes de cargar nada que lo lea
after(() => rmSync(base, { recursive: true, force: true }));
const { auditarPasada } = await import('../medir/auditar.mjs'), { crearMedida, duraComoMucho, MARGEN, TOPES } = await import('../medir/orden.mjs'), { corregirRonda } = await import('../medir/ronda.mjs'), { crearGuarda } = await import('../medir/guardar.mjs');
const { diaDeMadrid, hastaMedianoche, horaDeMadrid, mediodiaDe } = await import('../medir/dias.mjs'), { crearCorrector } = await import('../banco/corrector.mjs'), { leerBanco } = await import('../banco/fabrica.mjs'), { lanzarNavegador } = await import('../sistema/motor/navegador.mjs');
const RAIZ = new URL('../', import.meta.url), linux = process.platform !== 'linux' && 'solo se mide en Linux', banco = await leerBanco(), ficha = (app, id) => banco[app].fallos.find((f) => f.id === id);
const inicio = { type: 'system', subtype: 'init', cwd: '/tmp/vacia', tools: ['Bash', 'Read'], mcp_servers: [], skills: [], plugins: [], permissionMode: 'dontAsk', claude_code_version: '9.9.9' };

const DIA = 86400000, h = (t) => Date.parse(t);
test('los días son los de Madrid, no los de la máquina', { skip: linux }, () => {
  assert.deepEqual([diaDeMadrid(h('2026-12-24T22:59:00Z')), diaDeMadrid(h('2026-12-24T23:00:00Z')), horaDeMadrid(h('2026-12-24T22:30:00Z')), diaDeMadrid(h('2026-07-01T22:00:00Z'))], ['2026-12-24', '2026-12-25', '23:30', '2026-07-02']);
  assert.equal(hastaMedianoche(h('2026-12-24T22:30:00Z')), 30 * 60000); assert.equal(diaDeMadrid(mediodiaDe('2026-07-01')), '2026-07-01'); assert.throws(() => mediodiaDe('2026-02-30')); assert.throws(() => mediodiaDe(undefined));
  const de = (hora, cierre) => { const id = `p-dia${hora}${cierre}`.replace(':', ''), dir = `${base}/hechas/${id}`; mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/config.json`, JSON.stringify({ id })); writeFileSync(`${dir}/agente.jsonl`, `${JSON.stringify({ ...inicio, timestamp: `2026-12-24T${hora}:00Z` })}\n`); writeFileSync(`${dir}/informe.json`, JSON.stringify({ agente: {}, cierre: { minutos: cierre } })); const a = auditarPasada(dir); return [a.dia, Boolean(a.cruza_medianoche)]; };
  assert.deepEqual([de('22:50', 5), de('22:50', 15), de('23:10', 5)], [['2026-12-24', false], ['2026-12-24', true], ['2026-12-25', false]], 'el campo «dia» es el de Madrid, y se dice si acabó en otro');
});
function conReloj(nombre, inicioDelReloj, dura) {
  const carpeta = `${base}/${nombre}`; mkdirSync(carpeta); const m = { dicho: [], lanzadas: [], reloj: h(inicioDelReloj) };
  m.medida = crearMedida({ carpeta, congelado: () => {}, nombre: () => `p-${nombre}${m.lanzadas.length}`, decir: (x) => m.dicho.push(x), guarda: crearGuarda({ carpeta, correos: ['persona@ejemplo.example'] }), ahora: () => m.reloj, esperar: async (ms) => { assert.ok(ms > 0); m.reloj += ms; },
    lanza: async ({ id }) => { m.lanzadas.push(`${diaDeMadrid(m.reloj)} ${horaDeMadrid(m.reloj)}`); const dir = `${process.env.TESTER_PASADAS}${id}`; mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/config.json`, JSON.stringify({ id })); writeFileSync(`${dir}/informe.json`, JSON.stringify({ agente: { modelos: { 'claude-opus-5-6': 1 } }, cierre: { minutos: 1 }, fallos: [], fuera: [], vistos: [] })); writeFileSync(`${dir}/agente.jsonl`, `${JSON.stringify({ ...inicio, timestamp: new Date(m.reloj).toISOString() })}\n`); m.reloj += dura; return { cuenta: true, dir }; } });
  return m;
}
test('no se empieza a las 23:30: se espera a que pase la medianoche de Madrid, y se dice', { skip: linux }, async () => {
  const m = conReloj('tarde', '2026-12-24T22:30:00Z', 60000); assert.equal(await m.medida.pasar('reserva-1', { una: true }), 0, m.dicho.join('\n')); assert.deepEqual(m.lanzadas, ['2026-12-25 00:00']); assert.match(m.dicho[0], /son las 23:30 en Madrid.*Espera a que pase la medianoche/);
  const dura = duraComoMucho(TOPES.minutos); assert.ok(dura > (60 + 3 + 30) * 60000, 'el tope, el margen y el tope del cierre'); assert.match(readFileSync(new URL('sistema/agente.mjs', RAIZ), 'utf8'), new RegExp(`margen = ${MARGEN},`), 'el margen es el del agente');
  const media = h('2026-12-24T23:00:00Z'), justo = conReloj('justo', new Date(media - dura).toISOString(), 1000), antes = conReloj('antes', new Date(media - dura - 1000).toISOString(), 1000);
  for (const x of [justo, antes]) await x.medida.pasar('reserva-1', { una: true }); assert.match(justo.lanzadas[0], /^2026-12-25/); assert.match(antes.lanzadas[0], /^2026-12-24/, 'si cabe entera, no espera'); assert.doesNotMatch(antes.dicho.join(''), /Espera/);
});
test('si aun así cruza la medianoche, se para y no se apunta hasta que alguien la mire', { skip: linux }, async () => {
  const m = conReloj('cruza', '2026-12-24T20:00:00Z', 4 * 3600000); assert.equal(await m.medida.pasar('reserva-1'), 3); assert.equal(m.lanzadas.length, 1); assert.match(m.dicho.at(-1), /PARADA.*cruzó la medianoche de Madrid: empezó el 2026-12-24 y acabó el 2026-12-25/); assert.ok(!existsSync(`${base}/cruza/reserva-1.pasadas.json`));
  await assert.rejects(m.medida.pasar('reserva-1'), /está parada y hay que mirarla/); m.medida.aceptarLaDeAhora('reserva-1'); assert.deepEqual(m.medida.faltan('reserva-1'), ['biblioteca-1']);
});
test('cada pasada se corrige con el reloj de su día, aunque la ronda sea de dos', { skip: linux, timeout: 240000 }, async () => {
  const hoy = diaDeMadrid(), ayer = diaDeMadrid(mediodiaDe(hoy) - DIA), mas = (dia, n) => diaDeMadrid(mediodiaDe(dia) + n * DIA), escrita = (guion, dia) => JSON.parse(JSON.stringify(guion).replace(/\{\{hoy\+(\d+)\}\}/g, (_, n) => mas(dia, Number(n))));
  // P05 tal como lo anotaría un agente ayer, con la fecha escrita; y B03 hecho hoy, que además mira una fecha de hoy.
  const P05 = escrita(ficha('panaderia', 'P05').guion, ayer), B03 = [{ a: 'ir', url: '/prestamos' }, { c: 'texto', hay: mas(hoy, 1).split('-').reverse().join('/') }, { a: 'ir', url: '/' }, ...ficha('biblioteca', 'B03').guion];
  assert.match(JSON.stringify(P05), new RegExp(mas(ayer, 1))); assert.doesNotMatch(JSON.stringify(P05), /hoy/);
  const hecha = (id, dia, pasos, categoria) => { const dir = `${process.env.TESTER_PASADAS}${id}`, a = { id: 'H01', estado: 'nuevo', titulo: 'El suyo', categoria, gravedad: 'grave', esperado: 'x', ocurrido: 'y', guion: { pasos } }; mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/config.json`, JSON.stringify({ id, modo: 'solo' })); writeFileSync(`${dir}/estado.json`, JSON.stringify({ hallazgos: [a] })); writeFileSync(`${dir}/agente.jsonl`, `${JSON.stringify({ ...inicio, timestamp: new Date(mediodiaDe(dia)).toISOString() })}\n`); writeFileSync(`${dir}/informe.json`, JSON.stringify({ agente: { modelos: { 'claude-opus-5-6': 1 } }, cierre: { minutos: 1 }, fallos: [{ id: 'H01' }], fuera: [], vistos: [] })); };
  hecha('p-deayer', ayer, P05, 'concurrencia'); hecha('p-dehoy', hoy, B03, 'estado');
  const navegador = await lanzarNavegador();
  try {
    const [j, conElDeHoy] = await Promise.all([corregirRonda('reserva-1', { 'p-deayer': 'panaderia-1', 'p-dehoy': 'biblioteca-1' }), crearCorrector({ banco, navegador }).corregir('panaderia-1', { pasos: P05 }, 'concurrencia')]);
    assert.deepEqual(Object.values(j.variantes).map((v) => [v.pasada, v.uso.dia, v.avisos[0].que, v.avisos[0].ficha]), [['p-deayer', ayer, 'acierto', 'P05'], ['p-dehoy', hoy, 'acierto', 'B03']]);
    assert.notEqual(conElDeHoy.que, 'acierto', 'con el reloj de hoy dejaría de serlo: si no, esto no prueba nada');
  } finally { await navegador.close(); }
});
