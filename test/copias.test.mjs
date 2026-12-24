// Las copias que salen de una carpeta: qué llevan, qué no llevan nunca, y que al cerrarlas no queda nada vivo.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pedirCopia } from '../sistema/copia.mjs';
import { crearFabrica, puertoLibre } from '../sistema/copias.mjs';
import { descendientes } from '../sistema/procesos.mjs';
import { hasta, vivosCon } from './api-falsa.mjs';

const WINDOWS = process.platform === 'win32', base = mkdtempSync(path.join(tmpdir(), 'pruebas-copias-')), app = path.join(base, 'app'), fuera = path.join(base, 'de-verdad'), marca = path.basename(base);
const pon = (rel, t, en = app) => { mkdirSync(path.dirname(path.join(en, rel)), { recursive: true }); writeFileSync(path.join(en, rel), t); };
before(() => {
  // Una aplicación que enseña su entorno y sus archivos, y que arranca a un hijo que no se cierra por las buenas.
  pon('servidor.mjs', `import http from 'node:http'; import { readdirSync } from 'node:fs'; import { spawn } from 'node:child_process';
    spawn(process.execPath, ['-e', "process.on('SIGTERM',()=>{});setInterval(()=>{},1000)", '${marca}'], { stdio: 'ignore' });
    http.createServer((_, r) => r.end(JSON.stringify({ env: process.env, archivos: readdirSync('.', { recursive: true }).map((x) => x.replaceAll('\\\\', '/')), cwd: process.cwd() }))).listen(process.env.PORT, '127.0.0.1');`);
  for (const x of ['.env', '.env.local', '.ENV.production', 'prod.env', '.envrc', 'api/.env', 'node_modules/x/.env', '.git/config']) pon(x, 'CLAVE=de-verdad');
  pon('datos.txt', 'original'); pon('node_modules/x/index.js', ''); pon('datos.txt', 'de verdad', fuera);
  symlinkSync(fuera, path.join(app, 'atajo-fuera'), 'junction'); symlinkSync(path.join(app, 'api'), path.join(app, 'atajo-dentro'), 'junction');
  if (!WINDOWS) symlinkSync('.env', path.join(app, 'ajustes'));
});
after(() => { for (const x of vivosCon(marca)) try { process.kill(parseInt(x, 10), 'SIGKILL'); } catch { /* ya no estaba */ }      // si algo de aquí falla, que no se quede por la máquina
  rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const con = async (op, obra) => { const f = await crearFabrica({ carpeta: app, orden: `node servidor.mjs ${marca}`, arranque: 20, ...op }); try { return await obra(f); } finally { await f.cerrar(); } };
const lee = async (c) => (await fetch(c.url)).json();

test('un .env no llega a la copia, a ninguna profundidad ni por un enlace, y se dice', async () => con({}, async (f) => {
  const c = await f.nueva(), { archivos } = await lee(c);
  assert.deepEqual(archivos.filter((x) => /\.env|\.git|ajustes/i.test(x)), []); assert.ok(archivos.includes('node_modules/x/index.js'), 'lo demás sí');
  for (const x of ['.env', path.join('api', '.env'), '.git', 'prod.env']) assert.ok(c.fuera.includes(x), `no dice que ha dejado fuera ${x}`);
}));
test('un enlace que lleva fuera de la carpeta no se copia, y el de dentro apunta a la copia', async () => con({}, async (f) => {
  const c = await f.nueva(), { archivos, cwd } = await lee(c); assert.ok(!archivos.some((x) => x.startsWith('atajo-fuera'))); assert.ok(c.fuera.some((x) => /^atajo-fuera .*fuera/.test(x)));
  writeFileSync(path.join(cwd, 'atajo-dentro', 'nuevo.txt'), 'x'); assert.ok(existsSync(path.join(cwd, 'api', 'nuevo.txt'))); assert.ok(!existsSync(path.join(app, 'api', 'nuevo.txt')), 'ha escrito en la carpeta de la persona');
}));
test('la aplicación no recibe las variables de la persona, ni su carpeta personal; las de prueba, sí', async () => {
  process.env.CLAVE_DE_VERDAD = 'secreta';
  try {
    await con({ variables: { BASE: 'de-prueba' } }, async (f) => {
      const { env } = await lee(await f.nueva()); assert.equal(env.CLAVE_DE_VERDAD, undefined); assert.equal(env.BASE, 'de-prueba'); assert.ok(env.PATH ?? env.Path);
      assert.ok(!JSON.stringify(env).includes('secreta')); for (const k of ['HOME', 'TMPDIR']) assert.ok(env[k].startsWith(f.raiz), `${k} es de la persona`);
    });
  } finally { delete process.env.CLAVE_DE_VERDAD; }
});
test('cada copia tiene su carpeta y su puerto, lleva los datos de prueba y no toca el original', async () => {
  const datos = path.join(base, 'prueba'); pon('datos.txt', 'de prueba', datos);
  await con({ datos }, async (f) => {
    const [a, b] = await Promise.all([f.nueva(), f.nueva()]), [x, y] = [await lee(a), await lee(b)]; assert.notEqual(a.url, b.url); assert.notEqual(x.cwd, y.cwd);
    assert.equal(readFileSync(path.join(x.cwd, 'datos.txt'), 'utf8'), 'de prueba'); writeFileSync(path.join(x.cwd, 'datos.txt'), 'roto');
    assert.equal(readFileSync(path.join(y.cwd, 'datos.txt'), 'utf8'), 'de prueba'); assert.equal(readFileSync(path.join(app, 'datos.txt'), 'utf8'), 'original');
  });
});
test('una copia sin uso se cierra con sus hijos y se borra, sin esperar al final', async () => con({}, async (f) => {
  const a = await pedirCopia(f.url), b = await pedirCopia(f.url); assert.equal(f.vivas().length, 2); assert.equal(vivosCon(marca).filter((x) => /setInterval/.test(x)).length, 2);
  const { dir } = f.vivas()[0]; await a.soltar(); assert.equal(f.vivas().length, 1); assert.ok(!existsSync(dir)); assert.equal(vivosCon(marca).filter((x) => /setInterval/.test(x)).length, 1);
  await assert.rejects(fetch(a.url)); assert.ok((await fetch(b.url)).ok, 'la que se usa sigue');
}));
test('al cerrar la fábrica no queda nada vivo ni en el disco', async () => {
  const raiz = await con({}, async (f) => { await f.nueva(); await f.nueva(); f.nueva().catch(() => {}); return f.raiz; });
  assert.deepEqual(vivosCon(marca), []); assert.ok(!existsSync(raiz));
});
test('si no arranca se dice por qué, con lo último que escribió, y no queda nada', async () => {
  await assert.rejects(con({ orden: 'node -e "console.log(12345);process.exit(3)"' }, (f) => f.nueva()), /no arranca.*código 3[^]*12345/);
  await assert.rejects(con({ orden: `node -e "setInterval(()=>{},1000)" ${marca}`, arranque: 1 }, (f) => f.nueva()), /variable PORT.*\{puerto\}/); assert.deepEqual(vivosCon(marca), []);
  await assert.rejects(crearFabrica({ carpeta: path.join(base, 'no'), orden: 'x' }), /no existe la carpeta/); await assert.rejects(crearFabrica({ carpeta: app, orden: ' ' }), /falta la orden/);
});
test('{puerto} en la orden, para la que no mira PORT', async () => con({ orden: `node -e "require('http').createServer((q,r)=>r.end('hola')).listen({puerto})"` }, async (f) => { assert.equal(await (await fetch((await f.nueva()).url)).text(), 'hola'); }));

// Una aplicación que, antes de escuchar, avisa al test de qué puerto le ha tocado. `alAvisar` puede quedárselo antes que ella.
async function conAviso(alAvisar, obra, luego = '') {
  const vistos = [], cogidos = [], coger = (puerto, host) => new Promise((ok, mal) => { const s = net.createServer((c) => c.destroy()).on('error', mal).listen(puerto, host, ok); cogidos.push(s); });
  const aviso = http.createServer(async (pet, res) => { const puerto = Number(pet.url.slice(1)); vistos.push(puerto); await alAvisar({ puerto, vez: vistos.length, coger }); res.end(); }); await new Promise((ok) => aviso.listen(0, '127.0.0.1', ok));
  const dir = mkdtempSync(path.join(base, 'aviso-')); writeFileSync(path.join(dir, 's.mjs'), `import http from 'node:http'; await (await fetch('http://127.0.0.1:${aviso.address().port}/' + process.env.PORT)).text(); ${luego}\nhttp.createServer((_, r) => r.end('soy la buena')).listen(process.env.PORT, '127.0.0.1');`);
  try { return await con({ carpeta: dir, orden: `node s.mjs ${marca}` }, (f) => obra(f, vistos)); } finally { for (const s of [aviso, ...cogidos]) await new Promise((ok) => { s.close(ok); s.closeAllConnections?.(); }); }
}
test('si otro coge el puerto antes que la aplicación, la copia arranca en otro', async () => conAviso(({ puerto, vez, coger }) => (vez <= 2 ? coger(puerto, '127.0.0.1') : null), async (f, vistos) => {
  const c = await f.nueva(); assert.equal(vistos.length, 3); assert.equal(new Set(vistos).size, 3); assert.equal(Number(new URL(c.url).port), vistos[2]); assert.equal(await (await fetch(c.url)).text(), 'soy la buena'); assert.equal(f.vivas().length, 1);
}));
test('se reintenta tres veces y no más, y al final se enseña el error de la aplicación', async () => conAviso(({ puerto, coger }) => coger(puerto, '127.0.0.1'), async (f, vistos) => { await assert.rejects(f.nueva(), /no arranca[^]*EADDRINUSE/); assert.equal(vistos.length, 4); }));
test('si la aplicación falla por otra causa no se reintenta, aunque sea por otro puerto cogido', async () => {
  await conAviso(() => {}, async (f, vistos) => { await assert.rejects(f.nueva(), /código 3/); assert.equal(vistos.length, 1); }, 'process.exit(3);');
  const suyo = net.createServer(); await new Promise((ok) => suyo.listen(0, '127.0.0.1', ok));
  try { await conAviso(() => {}, async (f, vistos) => { await assert.rejects(f.nueva(), new RegExp(`EADDRINUSE[^]*${suyo.address().port}`)); assert.equal(vistos.length, 1); }, `http.createServer().listen(${suyo.address().port}, '127.0.0.1'); await new Promise((ok) => setTimeout(ok, 5000));`); } finally { suyo.close(); }
});
test('un puerto donde ya contesta alguien no se usa, ni en 127.0.0.1 ni en ::1', async () => {
  const de = (host) => new Promise((ok) => { const s = http.createServer((_, r) => r.end('soy otro')).on('error', () => ok(null)).listen(0, host, () => ok(s)); }), otros = (await Promise.all(['127.0.0.1', '::1'].map(de))).filter(Boolean), bueno = await puertoLibre();
  try { const l = [...otros.map((s) => s.address().port), bueno]; assert.equal(await puertoLibre(() => l.shift()), bueno); assert.equal(l.length, 0); } finally { for (const s of otros) s.close(); }
});
test('en Windows se sigue a los hijos aunque su padre haya muerto, y no se cierra a quien reutiliza un número', () => {
  const p = (pid, padre, nacido) => ({ pid, padre, nacido }), de = (l, desde = 10000) => descendientes(l, 5, desde).sort((a, b) => a - b);
  assert.deepEqual(de([p(5, 1, 9990), p(6, 5, 10100), p(7, 6, 10200), p(8, 1, 10300)]), [5, 6, 7]);
  assert.deepEqual(de([p(6, 5, 10100), p(7, 6, 10200), p(8, 1, 10300)]), [6, 7], 'la raíz ya no está');
  assert.deepEqual(de([p(5, 1, 20000), p(6, 5, 10100), p(9, 5, 20100)]), [6], 'el 5 de ahora es de otro, y el 9 es suyo');
  assert.deepEqual(de([p(5, 1, 9990), p(6, 5, 200), p(7, 6, 300)]), [5], 'el 6 es de antes: su padre era otro 5');
});
test('si matan de golpe a quien lanzó las copias, el vigilante las cierra y las borra', { timeout: 60000 }, async () => {
  const url = (x) => JSON.stringify(pathToFileURL(fileURLToPath(new URL(`../sistema/${x}`, import.meta.url))).href), antes = readdirSync(tmpdir());
  const h = spawn(process.execPath, ['--input-type=module', '-e', `const { crearFabrica } = await import(${url('copias.mjs')}), { crearVigilante } = await import(${url('procesos.mjs')});
    const f = await crearFabrica({ carpeta: ${JSON.stringify(app)}, orden: 'node servidor.mjs ${marca}', vigilante: crearVigilante() }); await f.nueva(); await f.nueva(); console.log(f.raiz); setInterval(() => {}, 1000);`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const raiz = await new Promise((ok) => h.stdout.once('data', (x) => ok(String(x).trim()))); assert.equal(vivosCon(marca).filter((x) => /setInterval/.test(x)).length, 2 + vivosCon(marca).filter((x) => /crearFabrica/.test(x)).length);
  h.kill('SIGKILL'); await hasta(() => !vivosCon(marca).length && !existsSync(raiz)); assert.ok(!antes.includes(path.basename(raiz)));
});
