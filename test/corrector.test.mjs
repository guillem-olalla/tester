// El corrector decide con código. Aquí se le dan informes de los que ya se sabe la respuesta.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { leerBanco, variantes } from '../banco/fabrica.mjs';
import { crearCorrector, turno } from '../banco/corrector.mjs';
import { cobertura, dondeSePerdio } from '../banco/rastro.mjs';
import { lanzarNavegador } from '../sistema/motor/navegador.mjs';

const banco = await leerBanco(), v = variantes(banco)['web-1'], [f, g] = v.fallos, t = banco.web.trampas[1]; let navegador, c;
before(async () => { navegador = await lanzarNavegador(); c = crearCorrector({ banco, navegador }); }); after(() => navegador.close());

test('acierto, repetido, falsa alarma, trampa, a mano y mal escrito', { timeout: 100000 }, async () => {
  const pasa = { pasos: [{ c: 'visible', en: 'main' }] }, enTodas = { pasos: [{ c: 'texto', hay: 'esto no lo pone en ningún sitio', plazo: 300 }] };
  const dos = { pasos: [...f.guion.slice(0, -1), f.guion.at(-1)] };
  const r = await c.informe('web-1', [{ id: 'H1', gravedad: 'media', guion: { pasos: f.guion } }, { id: 'H2', gravedad: 'grave', guion: dos }, { id: 'H3', guion: pasa }, { id: 'H4', gravedad: 'grave', guion: { pasos: t.queja } }, { id: 'H5', guion: enTodas }, { id: 'H6', guion: { pasos: [{ a: 'volar' }] } }],
    { aLaVez: 4, descartados: [{ id: 'H7', perdido: 'el validador lo rechazó', guion: { pasos: g.guion } }] });
  const que = Object.fromEntries(r.avisos.map((x) => [x.id, `${x.que} ${x.ficha ?? ''}`.trim()]));
  assert.deepEqual(que, { H1: `acierto ${f.id}`, H2: `acierto ${f.id}`, H3: 'falsa alarma', H4: `trampa ${t.id}`, H5: 'a mano', H6: 'falsa alarma', H7: `acierto ${g.id}` });
  assert.deepEqual(r.encontrados.map((x) => x.id), [f.id], 'dos avisos del mismo fallo cuentan una vez, y un descartado no cuenta');
  assert.deepEqual([r.falsas, r.a_mano, r.trampas], [['H3', 'H6'], ['H5'], [{ id: t.id, aviso: 'H4', gravedad: 'grave' }]]);
  assert.equal(r.encontrados.length + r.perdidos.length, v.fallos.length);
  assert.equal(r.perdidos.find((x) => x.id === g.id).donde, 'lo encontró (H7) y el validador lo rechazó');
});

test('el turno: nunca más de la cuenta, y lo que mide velocidad corre solo', async () => {
  const t = turno(3); let dentro = 0, tope = 0, solo = true; const obra = (peso) => t(peso, async () => { dentro++; tope = Math.max(tope, dentro); if (peso > 1 && dentro > 1) solo = false; await new Promise((ok) => setTimeout(ok, 10)); if (peso > 1 && dentro > 1) solo = false; dentro--; });
  await Promise.all([1, 1, Infinity, 1, 1, 1, 1, Infinity, 1].map(obra)); assert.equal(tope, 3); assert.ok(solo); assert.equal(dentro, 0);
  await assert.rejects(t(1, async () => { throw new Error('x'); })); await t(3, async () => {});
});

test('dónde se perdió: no llegó, llegó sin provocarlo, o lo provocó', () => {
  const h = { llego: /^\/taller\//, provoco: [{ a: 'pulsar', en: /borrar/i }, { a: 'recargar' }] }, r = (sesion, url, a, en) => ({ sesion, url, a, en, visto: '' });
  assert.equal(dondeSePerdio(h, [r(1, '/', 'ir')]), 'no llegó');
  assert.equal(dondeSePerdio(h, [r(1, '/taller/1', 'recargar'), r(1, '/taller/1', 'pulsar', 'button "Borrar"')]), 'llegó y no lo provocó', 'el orden cuenta');
  assert.equal(dondeSePerdio(h, [r(1, '/taller/1', 'pulsar', 'button "Borrar"'), r(2, '/taller/1', 'recargar')]), 'llegó y no lo provocó', 'en sesiones distintas no vale');
  assert.equal(dondeSePerdio(h, [r(1, '/taller/1', 'pulsar', 'button "Borrar"'), r(1, '/taller/1', 'recargar')]), 'lo provocó y no lo reconoció');
});

test('la cobertura cuenta sobre lo que existe, no sobre lo visitado', () => {
  const r = cobertura(banco.web.inventario, [{ sesion: 1, url: '/', antes: '', a: 'ir', visto: '' }]);
  assert.equal(r.pantallas.visitados, 1); assert.ok(r.pantallas.hay >= 6 && r.controles.hay >= 20 && r.estados.hay >= 5); assert.equal(r.controles.visitados, 0);
  assert.equal(cobertura(banco.web.inventario, []).pantallas.visitados, 0);
});
