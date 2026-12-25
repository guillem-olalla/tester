// El cierre de una pasada en modo «solo»: qué entra en el informe, qué se queda fuera y por qué, su tope, y la cobertura.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { AVISO_SIN_CORREO, cerrarPasada, enTexto } from '../sistema/cierre.mjs';
import { cobertura, coberturaEnTexto, leerPasada, NO_PUEDE_SABER, pantallaDe } from '../sistema/cobertura.mjs';
import { TAPADO, tapar, vecesQueSale } from '../sistema/correo.mjs';
import { lanzarNavegador } from '../sistema/motor/navegador.mjs';
import { configurar, encargo } from '../sistema/pasada.mjs';
import { crearServicio } from '../sistema/servicio.mjs';
import { otraAplicacion, pagina } from './ayuda.mjs';

const dir = `${mkdtempSync(`${tmpdir()}/cierre-`)}/`; let app, navegador, servicio, copias = 0;
before(async () => {
  // Cada copia nueva sube un número: «A ratos» solo se rompe en las impares.
  app = await pagina('', {
    '/nueva': (_, res) => { copias++; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ url: app.url })); },
    '/': (_, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><html lang="es"><title>Prueba</title><nav><a href="/">Inicio</a> <a href="/ayuda">Ayuda</a></nav><main><h1>Cuenta</h1><p id="n">0</p><button onclick="n.textContent=3">Sumar</button>
      <button onclick="r.textContent='${copias % 2 ? 'mal' : 'bien'}'">A ratos</button><p id="r"></p><button>Nadie me toca</button><button disabled>Exportar</button><a href="/ficha/1">Ficha uno</a> <a href="/ficha/2">Ficha dos</a>
      <ul><li><span>Pan</span> <button>Borrar Pan</button></li><li><span>Leche</span> <button>Borrar Leche</button></li></ul></main>`); } });
  navegador = await lanzarNavegador(); servicio = crearServicio(dir);
});
after(async () => { await servicio.cerrar(); await navegador.close(); await app.cerrar(); rmSync(dir, { recursive: true, force: true }); });

const sumar = { a: 'pulsar', en: 'button "Sumar"' }, guion = (...pasos) => ({ pasos });
const aviso = (id, g, mas = {}) => ({ id, titulo: `Aviso ${id}`, categoria: 'datos', gravedad: 'media', esperado: 'pone 1', ocurrido: 'pone 3', guion: g, estado: 'nuevo', historia: [], ...mas });
const SIEMPRE = guion(sumar, { c: 'texto', en: 'css #n', hay: '1', plazo: 200 }), NUNCA = guion({ c: 'texto', hay: 'Cuenta' }), RATOS = guion({ a: 'pulsar', en: 'button "A ratos"' }, { c: 'texto', en: 'css #r', hay: 'bien', plazo: 200 });
function pasada(id, hallazgos, mas = {}) {
  mkdirSync(`${dir}${id}`); writeFileSync(`${dir}${id}/config.json`, JSON.stringify(configurar({ id, fabrica: `${app.url}nueva`, descripcion: 'Una cuenta', ...mas })));
  writeFileSync(`${dir}${id}/estado.json`, JSON.stringify({ gastadas: { solo: 12 }, hallazgos, mapa: null, seguridad: [{ agente: 'solo', texto: 'el correo sale en la dirección' }], n: 0, inicio: 0 }));
  return { dir: `${dir}${id}`, navegador, correos: [], md: () => readFileSync(`${dir}${id}/informe.md`, 'utf8') };
}

test('entra lo que falla tres de tres; lo que falla a ratos, pasa o se retiró sale aparte con su motivo', async () => {
  const p = pasada('p-cierre', [aviso('H01', RATOS), aviso('H02', NUNCA), aviso('H03', SIEMPRE, { ocurrido: 'pone 3 y un &amp; <b>' }), aviso('H04', SIEMPRE, { estado: 'retirado', historia: [{ retirado: 'me equivoqué' }] }), aviso('H05', guion({ a: 'pulsar', en: 'button "No está"' }, { c: 'texto', hay: 'x' }), { gravedad: 'grave' })]);
  const antes = readFileSync(`${p.dir}/estado.json`, 'utf8'), copiasAntes = copias, i = await cerrarPasada(p);
  assert.deepEqual(i.fallos.map((f) => f.id), ['H05', 'H03'], 'lo grave primero, y lo que no se puede hacer cuenta como que falla');
  assert.equal(copias - copiasAntes, 12, 'cuatro avisos, tres veces, cada una en su copia');
  assert.deepEqual(i.fuera.map((f) => f.id), ['H01', 'H02', 'H04'], 'no desaparece ninguno');
  assert.match(i.fuera[0].motivo, /falla a ratos: [12] de 3/); assert.match(i.fuera[1].motivo, /no se reproduce: pasa 3 de 3/); assert.match(i.fuera[2].motivo, /retiró el agente: me equivoqué/);
  assert.equal(i.fallos[1].pruebas.length, 3); assert.ok(readFileSync(`${p.dir}/${i.fallos[1].captura}`).length > 1000); assert.deepEqual(i.fallos[1].dudas, []); assert.match(i.fallos[0].dudas[0], /antes de su última comprobación/);
  assert.equal(readFileSync(`${p.dir}/estado.json`, 'utf8'), antes, 'no toca la cuenta del agente'); assert.deepEqual([i.agente.acciones, i.cierre.acciones], [12, 21], 'seis, tres, seis y seis: las tres veces de cada uno');
  const t = p.md(); for (const x of ['H03 · media · datos · Aviso H03', 'Se esperaba:** pone 1', 'pone 3 y un &amp;amp; &lt;b>', '"pasos"', 'capturas/cierre-H03.png', 'falla a ratos', 'me equivoqué', 'el correo sale en la dirección', 'a propósito', 'lo decide quien lee el informe', 'no en Safari', 'no se ha podido leer: no se ha dado la carpeta', '12 de 450', NO_PUEDE_SABER]) assert.ok(t.includes(x), `al informe le falta «${x}»`);
  assert.deepEqual(JSON.parse(readFileSync(`${p.dir}/informe.json`, 'utf8')), JSON.parse(JSON.stringify(i)));
});

test('lo visto y no repetido sale en su apartado y no cuenta como fallo; sin nada visto, no hay apartado', async () => {
  const p = pasada('p-vistos', [aviso('H01', NUNCA)]), e = JSON.parse(readFileSync(`${p.dir}/estado.json`)); e.vistos = [{ id: 'V01', agente: 'solo', titulo: 'Un parpadeo', ocurrido: 'se quedó en blanco', captura: 'capturas/V01.png' }]; writeFileSync(`${p.dir}/estado.json`, JSON.stringify(e));
  const i = await cerrarPasada(p), [antes, despues] = p.md().split('## Visto y no repetido'); assert.deepEqual(i.fallos, []); assert.match(antes, /\*\*0 fallos\*\*.*Vistos y no repetidos, sin comprobar: 1\./); assert.doesNotMatch(antes, /parpadeo/); assert.match(despues, /no son fallos[^]*V01 · Un parpadeo[^]*se quedó en blanco[^]*capturas\/V01\.png/);
  const q = pasada('p-sin-vistos', []); await cerrarPasada(q); assert.doesNotMatch(q.md(), /no repetido/i);
});

test('la comprobación final tampoco sale de la copia: lo dice, y un guion que pide otra dirección no estropea a los demás', async () => {
  const o = await otraAplicacion(), z = await otraAplicacion(), sale = await pagina('', { '/nueva': (_, res) => res.end(JSON.stringify({ url: sale.url })), '/': (_, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(`<h1>Cuenta</h1><a href="http://localhost:${o.puerto}/enlace">Salir</a><script>fetch('http://127.0.0.1:${o.puerto}/fetch').catch(()=>{})</script>`); } });
  const avisos = [aviso('H01', guion({ a: 'ir', url: `http://127.0.0.1:${z.puerto}/` }, { c: 'texto', hay: 'nada', plazo: 100 })), aviso('H02', guion({ a: 'pulsar', en: 'link "Salir"' }, { c: 'texto', hay: 'nada', plazo: 100 }))];
  try {
    const p = pasada('p-puertos', avisos, { fabrica: `${sale.url}nueva` }), i = await cerrarPasada(p); assert.deepEqual([...o.llegadas, ...z.llegadas], []);
    assert.match(i.fuera[0].motivo, /mal escrito: el navegador solo abre la copia/); assert.deepEqual(i.fallos.map((f) => f.id), ['H02'], 'el segundo se comprueba igual'); assert.deepEqual(i.puertos_bloqueados, [o.puerto, z.puerto].sort((a, b) => a - b)); assert.match(p.md(), new RegExp(`--puertos ${i.puertos_bloqueados.join(',')}`));
    const q = pasada('p-puertos-si', [avisos[1]], { fabrica: `${sale.url}nueva`, puertos: String(o.puerto) }), j = await cerrarPasada(q); assert.ok(o.llegadas.includes('GET /enlace')); assert.deepEqual(j.puertos_bloqueados, []); assert.doesNotMatch(q.md(), /--puertos/);
  } finally { await sale.cerrar(); await o.cerrar(); await z.cerrar(); }
});

test('el cierre tiene su propio tope de acciones, y lo que queda sale sin comprobar', async () => {
  const p = pasada('p-tope-acciones', [aviso('H01', SIEMPRE), aviso('H02', SIEMPRE), aviso('H03', SIEMPRE), aviso('H04', NUNCA, { estado: 'retirado' })]), i = await cerrarPasada({ ...p, acciones: 8 });
  assert.deepEqual(i.fallos.map((f) => f.id), ['H01'], 'tres veces a dos acciones son seis: cabe uno'); assert.ok(i.cierre.acciones <= 8);
  for (const f of i.fuera.slice(0, 2)) assert.match(f.motivo, /sin comprobar: .*tope de acciones/, f.id);
  assert.match(i.fuera[2].motivo, /lo retiró/); assert.match(p.md(), /\*\*H03, Aviso H03:\*\* sin comprobar/);
  await assert.rejects(cerrarPasada({ ...p, acciones: 1e6 }), /tope/); await assert.rejects(cerrarPasada({ ...p, minutos: 0 }), /tope/);
});

test('el cierre tiene su propio tope de tiempo', async () => {
  const lento = guion({ a: 'esperar', ms: 700 }, { a: 'esperar', ms: 10 }, { c: 'texto', hay: 'no está', plazo: 100 }), p = pasada('p-tope-tiempo', [aviso('H01', lento), aviso('H02', lento)]), i = await cerrarPasada({ ...p, minutos: 0.01 });
  assert.deepEqual(i.fallos, []); for (const f of i.fuera) assert.match(f.motivo, /sin comprobar: .*tope de tiempo/); assert.equal(i.fuera.length, 2);
});

test('si la aplicación ya no arranca se dice, y una pasada del otro modo no se cierra así', async () => {
  const p = pasada('p-sin-copia', [aviso('H01', SIEMPRE)], { fabrica: 'http://127.0.0.1:9/nueva' }), i = await cerrarPasada(p); assert.match(i.fuera[0].motivo, /sin comprobar: no se ha podido arrancar una copia/);
  await assert.rejects(cerrarPasada(pasada('p-sistema', [], { modo: 'sistema' })), /solo cierra pasadas en modo «solo»/);
  assert.equal(configurar({ id: 'xxxx', fabrica: app.url, descripcion: 'x' }).modo, 'solo', 'es el modo por defecto'); assert.throws(() => configurar({ id: 'xxxx', fabrica: app.url, descripcion: 'x', modo: 'otro' }), /modo/);
});

test('el modelo y los tokens salen del registro del agente, y si no están se dice', async () => {
  const p = pasada('p-modelo', []), r = `${dir}registros`; mkdirSync(r);
  const linea = (id, model, n) => ({ type: 'assistant', message: { id, model, usage: { input_tokens: n, cache_creation_input_tokens: 10, cache_read_input_tokens: 1000, output_tokens: 5 }, content: [] } });
  writeFileSync(`${r}/a.jsonl`, [{ type: 'user', message: { content: encargo('p-modelo', 'solo') } }, linea('m1', 'modelo-de-prueba-1', 1), linea('m1', 'modelo-de-prueba-1', 2), linea('m2', 'modelo-de-prueba-1', 3), linea('m3', '<synthetic>', 0)].map((x) => JSON.stringify(x)).join('\n'));
  writeFileSync(`${r}/b.jsonl`, `${JSON.stringify({ type: 'user', message: { content: encargo('p-otra', 'solo') } })}\n${JSON.stringify(linea('m9', 'modelo-de-otra', 9))}`); writeFileSync(`${r}/c.jsonl`, '{"a medio');
  const i = await cerrarPasada({ ...p, registros: r }); assert.deepEqual(i.agente.modelos, { 'modelo-de-prueba-1': 2 }); assert.deepEqual(i.agente.tokens, { nuevos: 35, salida: 15, releidos: 3000 });
  assert.match(p.md(), /Modelo del agente:\*\* modelo-de-prueba-1\n/);
  await cerrarPasada({ ...pasada('p-ajena', []), registros: r }); assert.match(readFileSync(`${dir}p-ajena/informe.md`, 'utf8'), /no se ha podido leer: en la carpeta de registros no está/);
});

test('cobertura de una pasada de verdad: lo visto y no usado se lista, lo usado no, y lo desactivado va aparte', async () => {
  const id = 'p-cobertura'; mkdirSync(`${dir}${id}`); writeFileSync(`${dir}${id}/config.json`, JSON.stringify(configurar({ id, fabrica: `${app.url}nueva`, descripcion: 'Una cuenta' })));
  await servicio.atender({ orden: 'actuar', pasada: id, agente: 'solo', datos: { acciones: [sumar, { a: 'pulsar', en: 'button ~ "Borrar" << listitem ~ "Leche"' }, { a: 'pulsar', en: 'link "Ficha dos"' }, { a: 'ir', url: '/ficha/7' }] } });
  const c = cobertura(leerPasada(`${dir}${id}`)), portada = c.pantallas.find((x) => x.pantalla === '/');
  assert.deepEqual(portada.nunca_usados, ['botón «A ratos»', 'botón «Nadie me toca»']); assert.deepEqual(portada.siempre_desactivados, ['botón «Exportar»']);
  assert.deepEqual(portada.controles_usados.sort(), ['botón «Borrar …»', 'botón «Sumar»', 'enlaces a /ficha/{n}']); assert.deepEqual([portada.vistos, portada.usados, portada.desactivados], [6, 3, 1]);
  assert.deepEqual(c.comunes.nunca_usados, ['enlace «Inicio»', 'enlace «Ayuda»']); assert.deepEqual(c.pantallas.map((x) => [x.pantalla, x.direcciones]), [['/', 1], ['/ficha/{n}', 2]]);
  const t = coberturaEnTexto(c), [, nunca] = t.split('### Controles que nunca'); assert.ok(t.includes(NO_PUEDE_SABER)); assert.ok(nunca.split('### ')[0].includes('Nadie me toca')); assert.ok(!nunca.includes('Sumar'));
});

test('las pantallas que solo cambian en un número o identificador son la misma', () => {
  for (const [u, p] of [['/', '/'], ['/#/', '/'], ['/taller/4?p=2', '/taller/{n}'], ['/reserva/TB-0009', '/reserva/{n}'], ['/u/9f1c2d3e-aaaa-4bbb-8ccc-123456789abc/', '/u/{n}'], ['/informe-2025', '/informe-{n}'], ['/#/producto/my0gxrl', '/#/producto/{n}'], ['/turnos/nuevo', '/turnos/nuevo'], ['/a#seccion', '/a']]) assert.equal(pantallaDe(u), p, u);
});

test('cobertura de una pantalla que se guarda antes de pintarse: sus controles no pasan a la siguiente', () => {
  const d = `${dir}p-tarde`, r = (n, a, en, antes, url, pantalla) => ({ n, sesion: 's', a, en, antes, url, pantalla }); mkdirSync(`${d}/pantallas`, { recursive: true });
  writeFileSync(`${d}/pantallas/a.txt`, '- main:\n  - button "Uno"\n  - button "Dos"'); writeFileSync(`${d}/pantallas/a2.txt`, '- main:\n  - button "Dos"'); writeFileSync(`${d}/pantallas/b.txt`, "- main:\n  - 'button \"Guardar: ya\"'");
  writeFileSync(`${d}/registro.jsonl`, [r(1, 'ir', undefined, '', '/#/uno', 'a'), r(2, 'pulsar', 'button "Uno"', '/#/uno', '/#/uno', 'a'), r(3, 'ir', undefined, '/#/uno', '/#/dos', 'a'), r(4, 'pulsar', 'button "Guardar: ya"', '/#/dos', '/#/dos', 'b'), r(5, 'ir', undefined, '/#/dos', '/#/uno', 'a'), r(6, 'ir', undefined, '/#/uno', '/#/dos', 'a2')].map((x) => JSON.stringify(x)).join('\n'));
  const [uno, dos] = cobertura(leerPasada(d)).pantallas; assert.deepEqual(uno.nunca_usados, ['botón «Dos»']); assert.deepEqual([dos.vistos, dos.controles_usados], [1, ['botón «Guardar: ya»']]);
});

test('la orden informe cierra desde la línea de comandos', () => {
  pasada('p-orden', [aviso('H01', NUNCA)], { fabrica: 'http://127.0.0.1:9/nueva' });
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../sistema/pasada.mjs', import.meta.url)), 'informe', 'p-orden'], { env: { ...process.env, TESTER_PASADAS: dir }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /en el informe: 0 · fuera, con su motivo: 1 · .*informe\.md/);
});

// — El correo de la cuenta. Aquí siempre uno inventado —
const CORREO = 'nadia.prueba+uno@inventado.example', FORMAS = { tal_cual: CORREO, mayusculas: CORREO.toUpperCase(), direccion: encodeURIComponent(CORREO), json: CORREO.replace('@', '\\u0040'), decimal: CORREO.replace('@', '&#64;'), hexadecimal: CORREO.replace('@', '&#x40;'), con_nombre: CORREO.replace('@', '&commat;'), todo: CORREO.replace(/[^a-z]/g, (c) => `&#x${c.codePointAt(0).toString(16).toUpperCase()};`) };
const queda = (t) => /nadia|inventado/i.test(t);
test('el correo de la cuenta no sale en el informe, esté donde esté y se escriba como se escriba', async () => {
  const lleno = Object.values(FORMAS).join(' y '), guionCon = guion({ a: 'ir', url: `/?de=${FORMAS.direccion}` }, { c: 'texto', hay: lleno, plazo: 100 });
  const p = pasada('p-correo', [aviso('H01', guionCon, { titulo: `Sale ${lleno}`, esperado: lleno, ocurrido: lleno }), aviso('H02', guion({ c: 'texto', hay: 'Cuenta' }, { c: 'texto', no_hay: CORREO }), { titulo: CORREO }), aviso('H03', SIEMPRE, { estado: 'retirado', historia: [{ retirado: `era ${CORREO}` }] }), aviso('H04', SIEMPRE)], { descripcion: `La cuenta de ${CORREO}` });
  const estado = JSON.parse(readFileSync(`${p.dir}/estado.json`, 'utf8')); estado.vistos = [{ id: 'V01', titulo: lleno, ocurrido: lleno, captura: 'capturas/x.png' }]; estado.seguridad = [{ texto: lleno }]; writeFileSync(`${p.dir}/estado.json`, JSON.stringify(estado));
  writeFileSync(`${p.dir}/registro.jsonl`, `${JSON.stringify({ t: 1, agente: 'solo', accion: { a: 'ir', url: `/${FORMAS.direccion}` }, url: `/${FORMAS.direccion}?de=${CORREO}`, resultado: 'hecho' })}\n`);
  const i = await cerrarPasada({ ...p, correos: [CORREO], corte: `Claude Code dice: ${CORREO}` }), md = p.md(), json = readFileSync(`${p.dir}/informe.json`, 'utf8');
  for (const [n, t] of [['informe.md', md], ['informe.json', json], ['lo que devuelve', JSON.stringify(i)]]) { assert.ok(!queda(t), `sale en ${n}`); assert.equal(vecesQueSale(t, [CORREO]), 0); }
  assert.equal(i.fallos.find((f) => f.id === 'H01').titulo, `Sale ${Object.keys(FORMAS).map(() => TAPADO).join(' y ')}`); assert.equal(i.vistos[0].ocurrido, Object.keys(FORMAS).map(() => TAPADO).join(' y '));
  assert.equal(app.pedidos.filter((x) => x.toLowerCase() === `/?de=${FORMAS.direccion}`.toLowerCase()).length, 3, 'se comprueba con el guion de verdad, y se tapa después');
  assert.deepEqual([i.fallos.map((f) => [f.id, f.guion_tapado]), i.fuera.map((f) => [f.id, f.guion_tapado])], [[['H01', true], ['H04', undefined]], [['H02', true], ['H03', undefined]]]);
  const [de1, de4] = md.split('### H04'); assert.match(de1, /este guion no se puede repetir tal cual/); assert.doesNotMatch(de4.split('## Avisos')[0], /tal cual/); assert.match(md, /\*\*H02, .*no se puede repetir tal cual/);
  assert.ok(queda(readFileSync(`${p.dir}/estado.json`, 'utf8')), 'lo del agente no se toca');
});
test('el correo recortado también se tapa, y otro que se le parece no', () => {
  const c = [CORREO], corta = CORREO.slice(0, -5);
  assert.deepEqual(tapar([`pone «Hola, ${corta}»`, `button "${corta}…"`, corta, CORREO.slice(0, CORREO.indexOf('@') + 1)], c), [`pone «Hola, ${TAPADO}»`, `button "${TAPADO}…"`, TAPADO, TAPADO]);
  const otros = ['julia@plazuela.example', 'nadia.prueba+uno@otro.example', 'nadia.prueba+uno', 'nadiaXprueba+uno@inventado.example', 'nadia.prueba+uno@inventado y más']; assert.deepEqual(tapar(otros, c), otros);
  assert.deepEqual(tapar({ [CORREO]: 1, x: [null, 2, undefined] }, c), { [TAPADO]: 1, x: [null, 2, undefined] });
  assert.equal(vecesQueSale(JSON.stringify({ a: FORMAS.json, b: CORREO, c: corta }), c), 3);
});
test('sin el correo dentro, el informe sale igual', async () => {
  const p = pasada('p-sin-correo', [aviso('H01', SIEMPRE, { ocurrido: 'sale julia@plazuela.example' }), aviso('H02', NUNCA)]), i = await cerrarPasada({ ...p, correos: [CORREO] });
  assert.deepEqual(tapar(i, [CORREO]), i); assert.equal(p.md(), enTexto(i)); assert.doesNotMatch(p.md() + JSON.stringify(i), /tapado|tal cual|correo de la cuenta/); assert.match(p.md(), /julia@plazuela\.example/);
  assert.deepEqual(Object.keys(i.fallos[0]), ['id', 'titulo', 'categoria', 'gravedad', 'esperado', 'ocurrido', 'guion', 'medido', 'pruebas', 'dudas', 'captura']); assert.deepEqual(Object.keys(i), ['pasada', 'aplicacion', 'avisos', 'agente', 'cierre', 'puertos_bloqueados', 'fallos', 'vistos', 'fuera', 'seguridad', 'cobertura']);
});
test('el correo se busca solo; si no se sabe cuál es, el informe se escribe igual y se avisa', () => {
  const casa = mkdtempSync(`${tmpdir()}/sin-cuenta-`), cerrar = (id, env) => {
    const p = pasada(id, [aviso('H01', SIEMPRE, { titulo: CORREO, estado: 'retirado' })]);
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { cerrarPasada } from ${JSON.stringify(new URL('../sistema/cierre.mjs', import.meta.url).href)}; await cerrarPasada({ dir: ${JSON.stringify(p.dir)}, navegador: {} });`], { encoding: 'utf8', env: { ...process.env, PATH: '', Path: '', HOME: casa, USERPROFILE: casa, CLAUDE_CONFIG_DIR: '', CLAUDE_CODE_USER_EMAIL: '', ...env } });
    assert.equal(r.status, 0, r.stderr); assert.ok(!queda(r.stdout + r.stderr), 'el correo no se dice'); return { dicho: r.stderr, md: p.md() };
  };
  try {
    const no = cerrar('p-no-se-sabe', {}); assert.ok(no.dicho.includes(AVISO_SIN_CORREO)); assert.match(no.md, /H01/);
    const si = cerrar('p-se-sabe', { CLAUDE_CODE_USER_EMAIL: CORREO }); assert.equal(si.dicho, ''); assert.ok(!queda(si.md)); assert.ok(si.md.includes(TAPADO));
  } finally { rmSync(casa, { recursive: true, force: true }); }
});
