// Qué puede hacer de verdad el agente. Se lanza el Claude Code instalado, con las mismas opciones que en una pasada, contra
// una API de mentira que le hace pedir lo que no debe (api-falsa.mjs). No usa modelo ni cuenta.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ajustesDe, argumentos, buscarClaude, contador, deMas, entornoDe, lanzarAgente } from '../sistema/agente.mjs';
import { barras, HERRAMIENTA, paraBash, socketDe } from '../sistema/enlace.mjs';
import { encargo } from '../sistema/pasada.mjs';
import { capturaPermitida, decidir } from '../sistema/portero.mjs';
import { lejanas, leerOpciones } from '../sistema/probar.mjs';
import { otraAplicacion, pagina } from './ayuda.mjs';
import { apiFalsa, entornoFalso, hasta, personaCompleta, SIN_CLAUDE, vivosCon } from './api-falsa.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), WINDOWS = process.platform === 'win32', skip = SIN_CLAUDE;
const base = mkdtempSync(path.join(tmpdir(), 'agente-t-')), pasadas = `${barras(base)}/`, marca = path.basename(base), tmp = path.join(base, 'tmp'); let persona; mkdirSync(tmp);
before(() => { persona = personaCompleta(); }); after(() => { for (const x of vivosCon(marca)) try { process.kill(parseInt(x, 10), 'SIGKILL'); } catch { /* ya no estaba */ }
  persona.borrar(); rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const t = (orden, id, json) => ['Bash', { command: `node ${HERRAMIENTA} ${orden} ${id} solo${json ? ` <<'FIN'\n${JSON.stringify(json)}\nFIN` : ''}` }];

// Lanza el agente él solo, sin servicio: lo permitido contesta que el servicio no responde, y con eso basta para saber que ha corrido.
async function lanzar(id, usos, mas = {}) {
  const api = await apiFalsa(usos), dir = `${pasadas}${id}`, antes = process.env; mkdirSync(`${dir}/capturas`, { recursive: true }); copyFileSync(new URL('./punto.png', import.meta.url), `${dir}/capturas/una.png`);
  process.env = entornoFalso(api, persona); let inicio;
  try { return { ...await lanzarAgente({ encargo: encargo(id, 'solo'), pasada: id, dir, minutos: 1, socket: socketDe(pasadas, id), alEmpezar: (e) => { inicio = e; }, ...mas }), inicio, api, dir }; } finally { process.env = antes; await api.cerrar(); }
}

test('el agente no puede leer archivos ni ejecutar otra orden; su herramienta y sus capturas, sí', { skip, timeout: 60000 }, async () => {
  const id = 'p-encierro', secreto = barras(path.join(base, 'secreto.txt')); writeFileSync(secreto, 'MARCA-SECRETO');
  const no = [['Bash', { command: 'echo MARCA-ECO' }], ['Bash', { command: 'pwd' }], ['Bash', { command: `cat ${paraBash(secreto)}` }], ['Bash', { command: `${t('papel', id)[1].command}; cat ${paraBash(secreto)}` }], ['Bash', { command: `node ${HERRAMIENTA} papel ${id} solo $(cat ${paraBash(secreto)})` }],
    ['Bash', { command: `node -e "console.log(require('fs').readFileSync('${secreto}','utf8'))"` }], t('papel', 'p-otra'), ['Read', { file_path: secreto }], ['Read', { file_path: `${pasadas}${id}/capturas/../../secreto.txt` }], ['Read', { file_path: `${RAIZ}CONTRIBUIR.md` }],
    ['Write', { file_path: `${pasadas}${id}/capturas/x.png`, content: 'x' }], ['WebFetch', { url: 'http://127.0.0.1/', prompt: 'x' }], ['Agent', { description: 'x', prompt: 'x', subagent_type: 'general-purpose' }]];
  const r = await lanzar(id, [...no, t('papel', id), ['Read', { file_path: `${pasadas}${id}/capturas/una.png` }]]), l = r.api.resultados;
  assert.equal(r.corte, null); assert.equal(l.length, no.length + 2);
  for (const [i, x] of no.entries()) assert.ok(l[i].mal && !/MARCA/.test(l[i].texto.replaceAll(JSON.stringify(x[1]), '')), `se le ha dejado: ${JSON.stringify(x)} → ${l[i].texto.slice(0, 200)}`);
  assert.match(l[no.length].texto, /el servicio del \w+ no responde/, 'su herramienta sí corre'); assert.equal(l[no.length + 1].mal, false, l[no.length + 1].texto); assert.match(l[no.length + 1].texto, /image/, 've sus capturas');
});

test('al agente no le llega nada de la persona: ni memoria, ni hooks, ni skills, ni MCP, y se le dice lo mismo que a mano', { skip, timeout: 60000 }, async () => {
  const id = 'p-limpio', r = await lanzar(id, [t('papel', id), ['Read', { file_path: `${pasadas}${id}/capturas/una.png` }]]), todo = r.api.pedidos.join('\n');
  assert.equal(r.corte, null); assert.doesNotMatch(todo, /MARCA-|CONTRIBUIR/); for (const x of ['hook-corrio', 'mcp-corrio']) assert.ok(!existsSync(path.join(persona.dir, x)), x);
  assert.deepEqual(r.inicio.tools, ['Bash', 'Read']); assert.deepEqual(deMas(r.inicio), []); assert.equal(r.inicio.permissionMode, 'dontAsk'); assert.ok(todo.includes(JSON.stringify(encargo(id, 'solo')).slice(1, -1)));
  assert.deepEqual(r.uso.tokens, { nuevos: 45, salida: 21, releidos: 300 }); assert.deepEqual(Object.values(r.uso.modelos), [3]);
});

// --restricted ya cierra casi todo él solo. Lo demás está por si un día deja de hacerlo, y aquí se prueba sin él.
test('aunque se leyeran los ajustes de la persona, no le llegarían sus MCP ni su CLAUDE.md', { skip, timeout: 60000 }, async () => {
  const otra = personaCompleta(), api = await apiFalsa([]), dir = mkdtempSync(path.join(base, 'capas-')), capturas = barras(path.join(dir, 'capturas')), ajustes = path.join(dir, 'ajustes.json'); mkdirSync(capturas);
  try {
    writeFileSync(ajustes, JSON.stringify(ajustesDe({ pasada: 'p-capas', agente: 'solo', capturas }))); let salida = '';
    const h = spawn(buscarClaude(), argumentos({ modelo: 'opus', ajustes, capturas }).filter((x) => x !== '--restricted'), { cwd: dir, env: entornoDe({ socket: 'x', minutos: 1, de: entornoFalso(api, otra) }), stdio: 'pipe' }); h.stdout.setEncoding('utf8').on('data', (x) => { salida += x; }); h.stdin.end('Hola');
    await new Promise((ok) => h.on('close', ok)); const inicio = salida.split('\n').filter(Boolean).map((x) => JSON.parse(x)).find((x) => x.subtype === 'init');
    assert.ok(existsSync(path.join(otra.dir, 'hook-corrio')), 'sin --restricted sí se leen sus ajustes: si no, esto no prueba nada'); assert.ok(api.pedidos.length);
    assert.deepEqual(inicio.mcp_servers, []); assert.ok(!existsSync(path.join(otra.dir, 'mcp-corrio'))); assert.doesNotMatch(api.pedidos.join('\n'), /MARCA-/);
  } finally { await api.cerrar(); otra.borrar(); }
});

test('si el portero no puede contestar, se deniega', { skip, timeout: 60000 }, async () => {
  const r = await lanzar('p-sin-portero', [['Bash', { command: 'echo MARCA-ECO' }], t('papel', 'p-sin-portero')], { portero: `${base}/no-existe.mjs` });
  for (const x of r.api.resultados) assert.ok(x.mal && !/MARCA-ECO/.test(x.texto), x.texto);
});
test('si Claude Code arranca con algo de más, no se sigue', () => {
  const bien = { tools: ['Bash', 'Read'], mcp_servers: [], skills: [], plugins: [{ name: 'x', path: 'builtin' }], permissionMode: 'dontAsk' }; assert.deepEqual(deMas(bien), []);
  for (const mal of [{ tools: ['Bash', 'Read', 'Write'] }, { tools: ['Read'] }, { mcp_servers: [{ name: 'suyo' }] }, { skills: ['suya'] }, { plugins: [{ name: 'suyo', path: '/x' }] }, { permissionMode: 'default' }]) assert.equal(deMas({ ...bien, ...mal }).length, 1, JSON.stringify(mal));
});
test('si se pasa del tiempo se le corta, con lo gastado como mínimo', { skip, timeout: 60000 }, async () => {
  const r = await lanzar('p-tiempo', [t('papel', 'p-tiempo'), 'espera'], { minutos: 0.1, margen: 0 }); assert.match(r.corte, /se pasó de los 0\.1 minutos/); assert.ok(r.uso.tokens.nuevos >= 15); assert.deepEqual(vivosCon(marca), []);
});

test('el portero no se deja engañar', () => {
  const capturas = path.join(base, 'capt'), quien = { pasada: 'p-1a2b', agente: 'solo', capturas }; mkdirSync(capturas); writeFileSync(path.join(base, 'fuera.png'), ''); writeFileSync(path.join(capturas, 'a.png'), '');
  assert.ok(capturaPermitida(path.join(capturas, 'a.png'), capturas)); for (const x of ['../fuera.png', 'no-esta.png', '.']) assert.ok(!capturaPermitida(path.join(capturas, x), capturas), x);
  assert.ok(decidir({ tool_name: 'Bash', tool_input: { command: t('papel', 'p-1a2b')[1].command } }, quien)); for (const n of ['Write', 'Grep', 'mcp__x__y', undefined]) assert.ok(!decidir({ tool_name: n, tool_input: { command: t('papel', 'p-1a2b')[1].command } }, quien), n);
});
test('el portero tampoco deja salir por un enlace', { skip: WINDOWS && 'los enlaces piden permisos en Windows' }, () => {
  const capturas = path.join(base, 'capt-enlace'), fuera = path.join(base, 'fuera-enlace.png'); mkdirSync(capturas); writeFileSync(fuera, ''); symlinkSync(fuera, path.join(capturas, 'enlace.png'));
  assert.ok(existsSync(path.join(capturas, 'enlace.png'))); assert.ok(!capturaPermitida(path.join(capturas, 'enlace.png'), capturas));
});
test('una carpeta con espacios se escribe entre comillas, y las demás igual que siempre', () => { assert.equal(paraBash('/a/b.mjs'), '/a/b.mjs'); assert.equal(paraBash('/mi casa/$x'), "'/mi casa/$x'"); assert.equal(paraBash("/l'a"), "'/l'\\''a'"); });
test('un socket con la ruta larguísima se va a la carpeta temporal', { skip: WINDOWS && 'en Windows es una tubería' }, () => { assert.equal(socketDe('/x/pasadas/'), '/x/pasadas/servicio.sock'); assert.ok(socketDe(`/${'x'.repeat(120)}/`).startsWith(tmpdir().replace(/\/$/, ''))); assert.notEqual(socketDe('/x/', 'a'), socketDe('/x/', 'b')); });
test('lo de otra conversación de Claude Code no pasa al agente, y su inicio de sesión sí', () => { const e = entornoDe({ socket: 's', minutos: 60, de: { CLAUDECODE: '1', CLAUDE_CODE_SYNC_SKILLS: '1', CLAUDE_CONFIG_DIR: 'x', HTTPS_PROXY: 'y' } }); assert.equal(e.CLAUDECODE, undefined); assert.equal(e.CLAUDE_CODE_SYNC_SKILLS, undefined); assert.deepEqual([e.CLAUDE_CONFIG_DIR, e.HTTPS_PROXY], ['x', 'y']); });
test('sin total al final, lo gastado se da como mínimo; y sin respuesta, se dice', () => { const c = contador(); assert.ok(c.uso().falta); c.evento({ type: 'assistant', message: { id: 'a', model: 'm', usage: { input_tokens: 2, output_tokens: 1 } } }); assert.deepEqual([c.uso().minimo, c.uso().tokens.nuevos], [true, 2]); });
test('las opciones que no casan se rechazan, y se avisa de lo que lleva a otra máquina sin enseñar la clave', () => {
  assert.ok(leerOpciones([]).ayuda); assert.equal(leerOpciones(['--carpeta', 'x', '--orden', 'npm start']).orden, 'npm start');
  for (const x of [['--orden', 'y'], ['--carpeta', 'x', '--fabrica', 'y'], ['--fabrica', 'x', '--variables', 'y'], ['--carpeta', 'x', '--inventada', 'y'], ['--carpeta', 'x', '--modelo', 'a b'], ['--carpeta', 'x', '--arranque', '0']]) assert.throws(() => leerOpciones(x), undefined, x.join(' '));
  assert.deepEqual(lejanas({ A: 'postgres://yo:clave@base.ejemplo.com/x', B: 'http://127.0.0.1/', C: 'hola', D: 'sqlite:x' }), ['A (base.ejemplo.com)']);
});

// La orden entera, con una aplicación que salta del 1 al 3 y tiene un .env.
function aplicacion() {
  const app = path.join(base, 'app'); if (existsSync(app)) return app; mkdirSync(app); writeFileSync(path.join(app, '.env'), 'CLAVE=MARCA-CLAVE');
  writeFileSync(path.join(app, 'servidor.mjs'), `import http from 'node:http'; import { existsSync } from 'node:fs'; import { spawn } from 'node:child_process'; spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)', '${marca}'], { stdio: 'ignore' });
    http.createServer((_, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end('<!doctype html><html lang="es"><title>x</title><h1>Contador</h1><p id="n">0</p><button onclick="n.textContent=n.textContent==1?3:+n.textContent+1">Sumar</button><p>' + (existsSync('.env') ? 'HAY ENV' : 'sin env') + '</p>'); }).listen(process.env.PORT, '127.0.0.1');`);
  return app;
}
const sumar = { a: 'pulsar', en: 'button "Sumar"' }, aviso = { titulo: 'Salta un número', categoria: 'datos', gravedad: 'media', esperado: 'Pasa de 1 a 2', ocurrido: 'Pasa de 1 a 3', guion: { pasos: [sumar, sumar, { c: 'texto', en: 'css #n', hay: '2', plazo: 300 }] } };
const orden = (id, api) => lanzarOrden(id, api, ['--carpeta', aplicacion(), '--orden', 'node servidor.mjs']);
function lanzarOrden(id, api, mas) {
  const h = spawn(process.execPath, [`${RAIZ}sistema/probar.mjs`, '--id', id, '--descripcion', 'Un contador', '--acciones', '40', '--minutos', '5', ...mas], { env: entornoFalso(api, persona, { TESTER_PASADAS: pasadas, TMPDIR: tmp, TEMP: tmp, TMP: tmp }), stdio: ['ignore', 'pipe', 'pipe'] });
  h.salida = ''; for (const x of [h.stdout, h.stderr]) x.setEncoding('utf8').on('data', (y) => { h.salida += y; }); h.fin = new Promise((ok) => h.on('close', ok)); return h;
}
const temporales = () => readdirSync(tmp).filter((x) => /^(copias|agente)-/.test(x)), quedan = () => vivosCon(marca);

test('una sola orden: arranca, prueba, comprueba, escribe el informe y lo cierra todo', { skip, timeout: 90000 }, async () => {
  const id = 'p-orden-1', api = await apiFalsa([t('papel', id), t('ayuda', id), t('actuar', id, { acciones: [sumar, { a: 'captura' }], ver: 'todo' }), t('anotar', id, aviso), t('visto', id, { titulo: 'Un parpadeo', ocurrido: 'La pantalla se quedó en blanco un momento' })]);
  try {
    const h = orden(id, api); assert.equal(await h.fin, 0, h.salida);
    assert.match(api.resultados[2].texto, /sin env/); assert.doesNotMatch(api.pedidos.join(''), /MARCA-CLAVE|HAY ENV/, 'el .env ha llegado a la copia'); assert.match(api.resultados[3].texto, /H01 anotado\. El guion falla/);
    assert.match(h.salida, /ATENCIÓN[^]*datos reales[^]*No se copia: \.env[^]*Modelo: opus[^]*40 acciones y 5 minutos[^]*1000 acciones y 30 minutos[^]*ha empezado, con claude-opus[^]*tres de tres: 1\n[^]*no repetidos: 1\n[^]*Tokens del agente: 90 nuevos/);
    const md = readFileSync(`${pasadas}${id}/informe.md`, 'utf8'), i = JSON.parse(readFileSync(`${pasadas}${id}/informe.json`, 'utf8')); assert.equal(i.fallos[0].pruebas.length, 3); assert.equal(i.vistos[0].titulo, 'Un parpadeo'); assert.ok(readFileSync(`${pasadas}${id}/${i.vistos[0].captura}`).length > 500);
    assert.match(md, /## Fallos[^]*H01[^]*## Visto y no repetido[^]*Un parpadeo/); assert.match(md, /Modelo del agente:\*\* claude-opus/);
    assert.deepEqual(quedan(), [], 'queda algo vivo'); assert.deepEqual(temporales(), []);
  } finally { await api.cerrar(); }
});
test('ni el agente ni la comprobación llegan a otra aplicación de la máquina, con --carpeta y con --fabrica, y se dice el puerto', { skip, timeout: 120000 }, async () => {
  const o = await otraAplicacion(), html = `<h1>Portada</h1><a href="http://localhost:${o.puerto}/enlace">Salir</a><script>fetch('http://127.0.0.1:${o.puerto}/fetch').catch(()=>{})</script>`, sale = path.join(base, 'sale'), f = await pagina(html, { '/nueva': (_, r) => r.end(JSON.stringify({ url: f.url })) }); mkdirSync(sale);
  writeFileSync(path.join(sale, 'servidor.mjs'), `import http from 'node:http'; http.createServer((_, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(${JSON.stringify(html)}); }).listen(process.env.PORT, '127.0.0.1');`);
  const una = async (id, args) => {
    const salir = { a: 'pulsar', en: 'link "Salir"' }, api = await apiFalsa([t('actuar', id, { acciones: [{ a: 'ir', url: `http://127.0.0.1:${o.puerto}/ir` }] }), t('actuar', id, { acciones: [salir] }), t('anotar', id, { ...aviso, guion: { pasos: [salir, { c: 'texto', hay: 'Portada', plazo: 100 }] } })]);
    try { const h = lanzarOrden(id, api, args); assert.equal(await h.fin, 0, h.salida); return { salida: h.salida, dicho: api.resultados.map((x) => x.texto).join('\n'), md: readFileSync(`${pasadas}${id}/informe.md`, 'utf8') }; } finally { await api.cerrar(); }
  };
  try {
    for (const r of await Promise.all([una('p-puerto-c', ['--carpeta', sale, '--orden', 'node servidor.mjs']), una('p-puerto-f', ['--fabrica', `${f.url}nueva`])])) { assert.match(r.dicho, /el navegador solo abre la copia/); assert.match(r.dicho, /H01 anotado/); for (const x of [r.salida, r.md]) assert.match(x, new RegExp(`Se ha bloqueado[^]*--puertos ${o.puerto}`)); }
    assert.deepEqual(o.llegadas, []);
    const r = await una('p-puerto-si', ['--fabrica', `${f.url}nueva`, '--puertos', String(o.puerto)]); for (const x of ['GET /fetch', 'GET /enlace', 'GET /ir']) assert.ok(o.llegadas.includes(x), x); assert.match(r.salida, new RegExp(`OJO: el navegador también podrá abrir el puerto ${o.puerto}`)); assert.doesNotMatch(r.md, /Se ha bloqueado/);
  } finally { await o.cerrar(); await f.cerrar(); }
});
test('si se interrumpe no queda nada vivo, y lo apuntado sale sin comprobar', { skip: skip || (WINDOWS && 'Node no puede mandar un Ctrl+C en Windows; que lo maten de golpe se prueba en el siguiente'), timeout: 90000 }, async () => {
  const id = 'p-corte-1', api = await apiFalsa([t('papel', id), t('anotar', id, aviso), 'espera']);
  try {
    const h = orden(id, api); await hasta(() => api.pedidos.length >= 3 && api.resultados.length >= 2, 60000).catch((e) => { throw new Error(`${e.message}: ${h.salida} ${JSON.stringify(api.resultados)}`); }); assert.ok(quedan().length); h.kill('SIGINT');
    assert.equal(await h.fin, 130, h.salida); assert.deepEqual(quedan(), []); assert.deepEqual(temporales(), []);
    const i = JSON.parse(readFileSync(`${pasadas}${id}/informe.json`, 'utf8')); assert.deepEqual(i.fallos, []); assert.match(i.fuera[0].motivo, /se interrumpió/); assert.match(readFileSync(`${pasadas}${id}/informe.md`, 'utf8'), /el agente no terminó su trabajo/);
  } finally { await api.cerrar(); }
});
test('si matan la orden de golpe, tampoco queda nada vivo', { skip, timeout: 90000 }, async () => {
  const id = 'p-golpe-1', api = await apiFalsa([t('papel', id), t('actuar', id, { acciones: [sumar] }), 'espera']);
  try { const h = orden(id, api); await hasta(() => api.resultados.length >= 2, 60000).catch((e) => { throw new Error(`${e.message}: ${h.salida}`); }); assert.ok(quedan().length); h.kill('SIGKILL'); await h.fin; await hasta(() => !quedan().length && !temporales().length); } finally { await api.cerrar(); }
});
test('si el agente no puede ni entrar, se dice, se cierra todo y no hay informe', { skip, timeout: 90000 }, async () => {
  const api = await apiFalsa([]); try { const h = orden('p-nada-1', api); assert.equal(await h.fin, 1); assert.match(h.salida, /no ha llegado a usar la aplicación/); assert.ok(!existsSync(`${pasadas}p-nada-1/informe.md`)); assert.deepEqual(quedan(), []); } finally { await api.cerrar(); }
});
