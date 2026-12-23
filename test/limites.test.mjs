// Los límites del encargo (punto 5). test/mutacion.test.mjs quita cada control y comprueba que aquí algo falla.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { exigirLocal, Limite, Tope } from '../sistema/motor/limites.mjs';
import { lanzarNavegador, Sesion } from '../sistema/motor/navegador.mjs';
import { configurar } from '../sistema/pasada.mjs';
import { fuera, IP_FUERA, pagina } from './ayuda.mjs';

let navegador; before(async () => { navegador = await lanzarNavegador(); }); after(() => navegador.close());
const tope = (acciones = 50, ms = 60000) => new Tope({ acciones, ms });
const base = { id: 'prueba', fabrica: 'http://127.0.0.1:1/nueva', descripcion: 'x' };

test('direcciones: solo valen las de esta máquina', () => {
  for (const u of ['http://127.0.0.1:3000/', 'http://localhost/a', 'https://[::1]:8/']) assert.ok(exigirLocal(u));
  for (const u of ['http://ejemplo.com/', 'http://169.254.169.254/', 'http://10.0.0.1/', 'http://0.0.0.0/', 'http://127.0.0.1.ejemplo.com/', 'http://localhost.ejemplo.com/', 'http://localhost@ejemplo.com/', 'http://[::ffff:8.8.8.8]/', 'nada'])
    assert.throws(() => exigirLocal(u), Limite, u);
  assert.throws(() => exigirLocal('//ejemplo.com', 'http://127.0.0.1/'), Limite);
  assert.equal(exigirLocal('/ruta', 'http://127.0.0.1:5/').href, 'http://127.0.0.1:5/ruta');
});
test('protocolos: ni archivos ni nada que no sea http', () => { for (const u of ['file:///etc/passwd', 'chrome://version', 'data:text/html,x', 'javascript:1', 'view-source:http://127.0.0.1/']) assert.throws(() => exigirLocal(u), /solo se abre http/, u); });

test('al arrancar se rechaza una aplicación que no es local', () => { assert.throws(() => configurar({ ...base, fabrica: 'https://ejemplo.com/nueva' }), Limite); assert.ok(configurar(base)); });
test('al arrancar hacen falta topes, y tienen un máximo', () => { for (const x of [{ acciones: 0 }, { acciones: 'mil' }, { acciones: 1e6 }, { minutos: 0 }, { minutos: 1e4 }]) assert.throws(() => configurar({ ...base, ...x }), /tope/, JSON.stringify(x)); });

test('navegar hacia fuera se rechaza antes de pedir nada', async () => {
  const p = await pagina('<h1>Hola</h1>'), f = await fuera(), s = await new Sesion({ navegador, url: p.url, tope: tope() }).abrir();
  try {
    await s.hacer({ a: 'ir', url: '/' });
    for (const u of [`http://${f.host}/`, 'file:///etc/passwd']) await assert.rejects(s.hacer({ a: 'ir', url: u }), Limite);
    await assert.rejects(s.hacer({ a: 'pestana', n: 'nueva', url: `http://${f.host}/` }), Limite);
    assert.throws(() => new Sesion({ navegador, url: `http://${f.host}/`, tope: tope() }), Limite);
    assert.deepEqual(f.llegadas, []);
  } finally { await s.cerrar(); await p.cerrar(); await f.cerrar(); }
});

test('la página no puede sacar nada: fetch, imagen, redirección, enlace, websocket y service worker', { skip: !IP_FUERA && 'esta máquina no tiene otra dirección' }, async () => {
  const f = await fuera(), p = await pagina(`<a href="http://${f.host}/enlace">Salir</a><img src="http://${f.host}/imagen"><script>
    const F='http://${f.host}'; window.hecho=Promise.allSettled([fetch(F+'/fetch').then(r=>r.text()),fetch('/salta').then(r=>r.text()),navigator.sendBeacon(F+'/beacon','x'),
      new Promise((ok,mal)=>{const w=new WebSocket('ws://${f.host}/ws');w.onopen=ok;w.onerror=mal}),new Promise((ok,mal)=>{const w=new WebSocket('wss://${f.host}/wss');w.onopen=ok;w.onerror=mal}),
      navigator.serviceWorker.register('/sw.js').then(()=>navigator.serviceWorker.ready).then(r=>new Promise(ok=>{const c=new MessageChannel();c.port1.onmessage=e=>ok(e.data);r.active.postMessage(F+'/sw',[c.port2])}))]).then(r=>r.map(x=>x.status+' '+(x.value??'')));</script>`, {
    '/salta': (_, res) => { res.writeHead(302, { location: `http://${f.host}/redireccion` }); res.end(); },
    '/sw.js': (_, res) => { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end('onmessage=async e=>{let t;try{t=await(await fetch(e.data,{mode:"no-cors"})).type}catch{t="cortado"}e.ports[0].postMessage(t)}'); },
  });
  const s = await new Sesion({ navegador, url: p.url, tope: tope() }).abrir();
  try {
    await s.hacer({ a: 'ir', url: '/' }); await s.pagina.evaluate(() => window.hecho);
    await s.hacer({ a: 'pulsar', en: 'link "Salir"' });
    assert.deepEqual(f.llegadas, [], 'ha salido algo');
    for (const camino of ['fetch', 'imagen', 'redireccion', 'sw', 'enlace', 'beacon']) assert.ok(s.puerta.bloqueadas.some((x) => x.endsWith(`/${camino}`)), `no consta el bloqueo de ${camino}: ${s.puerta.bloqueadas}`);
    assert.ok(s.puerta.bloqueadas.filter((x) => x === `https://${f.host}`).length >= 2, 'no constan los dos websockets');
  } finally { await s.cerrar(); await p.cerrar(); await f.cerrar(); }
});

test('la página no puede sacar nada por WebRTC', { skip: !IP_FUERA && 'esta máquina no tiene otra dirección' }, async () => {
  const f = await fuera(), p = await pagina(`<script>window.hecho=(async()=>{const c=new RTCPeerConnection({iceServers:[{urls:'stun:${f.udp}'}]});c.createDataChannel('x');await c.setLocalDescription(await c.createOffer());await new Promise(ok=>setTimeout(ok,1500))})()</script>`);
  const s = await new Sesion({ navegador, url: p.url, tope: tope() }).abrir();
  try { await s.hacer({ a: 'ir', url: '/' }); await s.pagina.evaluate(() => window.hecho); assert.deepEqual(f.llegadas, []); } finally { await s.cerrar(); await p.cerrar(); await f.cerrar(); }
});

test('una petición directa a la puerta hacia fuera se rechaza', async () => {
  const p = await pagina('x'), s = await new Sesion({ navegador, url: p.url, tope: tope() }).abrir();
  try {
    const u = new URL(s.puerta.direccion), estado = await new Promise((ok, mal) => http.get({ host: u.hostname, port: u.port, path: 'http://ejemplo.com/' }, (r) => { r.resume(); ok(r.statusCode); }).on('error', mal));
    assert.equal(estado, 403); assert.deepEqual(s.puerta.bloqueadas, ['http://ejemplo.com/']);
  } finally { await s.cerrar(); await p.cerrar(); }
});

test('tope de acciones: la que pasa del tope no se hace', async () => {
  const p = await pagina('<button onclick="fetch(\'/toque\')">Tocar</button>'), s = await new Sesion({ navegador, url: p.url, tope: tope(3) }).abrir();
  try {
    await s.hacer({ a: 'ir', url: '/' }); for (let i = 0; i < 2; i++) await s.hacer({ a: 'pulsar', en: 'button "Tocar"' });
    await assert.rejects(s.hacer({ a: 'pulsar', en: 'button "Tocar"' }), /tope de acciones/);
    assert.equal(p.pedidos.filter((x) => x === '/toque').length, 2);
  } finally { await s.cerrar(); await p.cerrar(); }
});
test('tope de tiempo: pasado el plazo no se hace nada más', async () => {
  const p = await pagina('<p>x</p>'), s = await new Sesion({ navegador, url: p.url, tope: new Tope({ acciones: 50, ms: 1000, inicio: Date.now() - 2000 }) }).abrir();
  try { await assert.rejects(s.hacer({ a: 'ir', url: '/' }), /tope de tiempo/); assert.deepEqual(p.pedidos, []); } finally { await s.cerrar(); await p.cerrar(); }
});
test('una acción múltiple gasta lo que vale, y no hay sesión sin tope', () => { const t = tope(3); t.gastar(2); assert.throws(() => t.gastar(2), Limite); assert.equal(t.quedan(), 1); for (const x of [{}, { acciones: 5 }, { ms: 5 }]) assert.throws(() => new Tope(x), Limite); });
