// Lo que comparten los tests: una página de prueba en esta máquina y un «fuera» de verdad, que es un servidor en una
// dirección que no es de loopback. Si algo llega ahí, el tester ha dejado salir una petición.
import http from 'node:http';
import dgram from 'node:dgram';
import { networkInterfaces } from 'node:os';

export const IP_FUERA = Object.values(networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address;

export async function pagina(html, rutas = {}) {
  const pedidos = [], s = http.createServer((pet, res) => {
    const ruta = pet.url.split('?')[0]; pedidos.push(pet.url);
    if (rutas[ruta]) return rutas[ruta](pet, res);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><html lang="es"><title>Prueba</title>${html}`);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${s.address().port}/`, pedidos, cerrar: () => new Promise((ok) => { s.close(ok); s.closeAllConnections(); }) };
}

export async function fuera() {
  const llegadas = [], s = http.createServer((pet, res) => { llegadas.push(`http ${pet.url}`); res.writeHead(200, { 'access-control-allow-origin': '*' }); res.end('estoy fuera'); });
  s.on('upgrade', (pet, c) => { llegadas.push(`websocket ${pet.url}`); c.destroy(); });
  await new Promise((ok) => s.listen(0, IP_FUERA, ok));
  const u = dgram.createSocket('udp4'); u.on('message', () => llegadas.push('udp'));
  await new Promise((ok) => u.bind(0, IP_FUERA, ok));
  return { host: `${IP_FUERA}:${s.address().port}`, udp: `${IP_FUERA}:${u.address().port}`, llegadas, cerrar: async () => { u.close(); await new Promise((ok) => { s.close(ok); s.closeAllConnections(); }); } };
}

// Otra aplicación de esta misma máquina, en IPv4 y en IPv6 y también por UDP. Cuenta todo lo que le llega, hasta una
// conexión sin petición: no debería recibir nada.
export async function otraAplicacion() {
  const llegadas = [], sitios = ['localhost', '127.0.0.1'], hacer = () => http.createServer((pet, res) => { llegadas.push(`${pet.method} ${pet.url}`); res.writeHead(200, { 'content-type': 'text/html', 'access-control-allow-origin': '*' }); res.end('<h1>Otra</h1><form method="post"><button>Borrar todo</button></form>'); })
    .on('connection', () => llegadas.push('conexión')).on('upgrade', (pet, c) => { llegadas.push(`websocket ${pet.url}`); c.destroy(); });
  const s = hacer(); await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); const { port } = s.address(), todos = [s];
  const seis = hacer(); if (await new Promise((ok) => seis.on('error', () => ok(false)).listen(port, '::1', () => ok(true)))) { todos.push(seis); sitios.push('[::1]'); }
  const u = dgram.createSocket('udp4'); u.on('message', () => llegadas.push('udp')); await new Promise((ok) => u.on('error', ok).bind(port, '127.0.0.1', ok));
  return { puerto: port, sitios, llegadas, cerrar: async () => { u.close(); await Promise.all(todos.map((x) => new Promise((ok) => { x.close(ok); x.closeAllConnections(); }))); } };
}
