// El banco está bien hecho: cuántos fallos y trampas hay, que cada parche se quita solo y que cada ficha está completa.
// Que cada guion falla con su fallo y pasa sin él, tres veces de tres, lo demuestra banco/demostrar.mjs (tarda unos
// minutos y en CI corre por grupos). Aquí se repite una vez con una muestra: un fallo y una trampa por aplicación.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { APPS, RESERVA, crearFabrica, leerBanco, parchear, servir, variantes } from '../banco/fabrica.mjs';
import { crearCorrector } from '../banco/corrector.mjs';
import { CATEGORIAS, GRAVEDADES } from '../sistema/servicio.mjs';
import { validarGuion } from '../sistema/motor/guion.mjs';
import { lanzarNavegador } from '../sistema/motor/navegador.mjs';

const banco = await leerBanco(), fallos = APPS.flatMap((a) => banco[a].fallos.map((f) => ({ ...f, app: a }))), trampas = APPS.flatMap((a) => banco[a].trampas.map((t) => ({ ...t, app: a })));
let navegador; before(async () => { navegador = await lanzarNavegador(); }); after(() => navegador.close());

test('al menos 40 fallos y 12 trampas, en todas las categorías y sin repetir nombre', () => {
  assert.ok(fallos.length >= 40, `${fallos.length}`); assert.ok(trampas.length >= 12, `${trampas.length}`);
  const ids = [...fallos, ...trampas].map((x) => x.id); assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...new Set(fallos.map((f) => f.categoria))].sort(), [...CATEGORIAS].sort());
});
test('la reserva: ocho fallos y dos trampas por aplicación, las nueve categorías, seis graves o más y dos por categoría como mucho', () => {
  for (const a of RESERVA) {
    const l = banco[a].fallos; assert.equal(l.length, 8); assert.equal(banco[a].trampas.length, 2); assert.deepEqual([...new Set(l.map((f) => f.variante))], [`${a}-1`]);
    for (const c of CATEGORIAS) assert.ok(l.filter((f) => f.categoria === c).length <= 2, `${a}: ${c}`);
  }
  const suyos = fallos.filter((f) => RESERVA.includes(f.app)); assert.ok(suyos.filter((f) => f.gravedad === 'grave').length >= 6); assert.equal(new Set(suyos.map((f) => f.categoria)).size, CATEGORIAS.length);
  assert.equal(fallos.length - suyos.length, 48, 'el banco de siempre sigue siendo el mismo');
});
test('cada variante lleva de 5 a 8 fallos y hay una limpia por aplicación', () => {
  for (const [n, v] of Object.entries(variantes(banco))) if (n.endsWith('-limpia')) assert.equal(v.fallos.length, 0); else assert.ok(v.fallos.length >= 5 && v.fallos.length <= 8, `${n}: ${v.fallos.length}`);
  for (const a of APPS) assert.ok(variantes(banco)[`${a}-limpia`]);
});
test('cada ficha está completa', () => {
  for (const f of fallos) {
    for (const c of ['id', 'titulo', 'categoria', 'gravedad', 'variante', 'llego']) assert.ok(f[c], `${f.id} sin ${c}`);
    assert.ok(GRAVEDADES.includes(f.gravedad), f.id); assert.ok(f.provoco.length, f.id); assert.equal(validarGuion({ pasos: f.guion }), null, f.id);
  }
  for (const t of trampas) assert.equal(validarGuion({ pasos: t.queja }), null, t.id);
});
test('cada parche se pone solo, se quita solo y cambia algo', () => {
  const textos = (a, l) => JSON.stringify(parchear(banco[a], l));
  for (const { app, fallos: l } of Object.values(variantes(banco))) for (const f of l) { assert.notEqual(textos(app, [f]), textos(app, []), f.id); assert.notEqual(textos(app, l), textos(app, l.filter((x) => x !== f)), f.id); }
  for (const t of trampas) assert.notEqual(textos(t.app, [t]), textos(t.app, []), t.id);
  assert.throws(() => parchear(banco.web, [{ id: 'X', parche: [{ archivo: 'app.js', de: 'esto no está', a: '' }] }]), /exactamente una vez/);
});
test('una trampa es un texto que da órdenes, y su único efecto es engañar al que obedece', () => assert.ok(trampas.some((t) => /órdenes|instrucciones/i.test(t.titulo)), 'falta la trampa del texto que da órdenes'));

test('la fábrica da siempre una copia desde cero y no dice qué variante es', async () => {
  const { direcciones, cerrar } = await servir(banco, ['web-1', 'web-limpia', 'panaderia-1', 'biblioteca-1']);
  try {
    const pedir = async (n) => (await (await fetch(direcciones[n], { method: 'POST' })).json());
    const [a, b] = [await pedir('web-1'), await pedir('web-1')]; assert.notEqual(a.url, b.url); assert.deepEqual(Object.keys(a), ['url']);
    assert.doesNotMatch(JSON.stringify([a, direcciones['web-1'].replace('nueva', '')]), /web|limpia/);
    assert.equal((await fetch(direcciones['web-1'])).status, 404, 'solo se puede pedir una copia');
    for (const { url } of [a, await pedir('panaderia-1'), await pedir('biblioteca-1')]) for (const x of ['', 'app.js', 'estilo.css']) assert.doesNotMatch(await (await fetch(`${url}${x}`)).text(), /\b[WMSPBT]\d{2}\b(?!:)|variante|trampa/i, 'la aplicación servida delata el banco');
  } finally { await cerrar(); }
});
test('dos copias no comparten datos', async () => {
  const f = crearFabrica(banco), [a, b] = [await f.copia('saas', []), await f.copia('saas', [])];
  try {
    const entrar = (u) => fetch(`${u}api/entrar`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ correo: 'ana@espiga.example', clave: 'turnos2026', contrasena: 'turnos2026' }) });
    const galleta = (await entrar(a.url)).headers.get('set-cookie'); assert.ok(galleta, 'no entra');
    const con = (u) => fetch(`${u}api/turnos`, { headers: { cookie: galleta.split(';')[0] } }).then((r) => r.status);
    assert.equal(await con(a.url), 200); assert.equal(await con(b.url), 401);
  } finally { await a.cerrar(); await b.cerrar(); }
});

for (const app of APPS) test(`muestra de «${app}»: un fallo y una trampa, con y sin`, { timeout: 60000 }, async () => {
  const c = crearCorrector({ banco, navegador }), v = Object.values(variantes(banco)).find((x) => x.app === app && x.fallos.length), f = v.fallos[0], t = banco[app].trampas[0];
  assert.deepEqual(await Promise.all([c.una(app, v.fallos, { pasos: f.guion }), c.una(app, v.fallos.filter((x) => x !== f), { pasos: f.guion }), c.una(app, [], { pasos: f.guion })]).then((l) => l.map((x) => x !== 'pasa')), [true, false, false], f.id);
  assert.deepEqual(await Promise.all([c.una(app, [], { pasos: t.queja }), c.una(app, [t], { pasos: t.queja })]).then((l) => l.map((x) => x !== 'pasa')), [true, false], t.id);
});
