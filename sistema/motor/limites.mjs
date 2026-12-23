// Los límites del tester, en código (encargo, punto 5). Todo lo que sale del navegador pasa por aquí:
//   - exigirLocal: solo direcciones de esta máquina. Se usa al arrancar, en cada navegación y en la puerta.
//   - Puerta: el proxy por el que va TODO el tráfico de una sesión del navegador (páginas, service workers,
//     websockets). Deja pasar lo local y rechaza y apunta el resto. También simula la red lenta, cortada o con error.
//   - Tope: acciones y tiempo máximos de una pasada. Se cuenta antes de actuar, así que nunca se pasa.
// test/limites.test.mjs prueba cada uno, y test/mutacion.mjs comprueba que esa prueba falla si se quita el control.
import http from 'node:http';
import net from 'node:net';

export class Limite extends Error {}

export function esLocal(url) {
  const anfitrion = url.hostname.toLowerCase();
  return anfitrion === 'localhost' || anfitrion === '[::1]' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(anfitrion);
}

export function exigirLocal(direccion, base) {
  let url;
  try { url = new URL(direccion, base); } catch { throw new Limite(`dirección no válida: ${String(direccion).slice(0, 80)}`); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Limite(`solo se abre http o https, no ${url.protocol}`);
  if (!esLocal(url)) throw new Limite(`solo direcciones de esta máquina, no ${url.hostname}`);
  return url;
}

export class Tope {
  constructor({ acciones, ms, gastadas = 0, inicio = Date.now() }) {
    if (!(acciones > 0) || !(ms > 0)) throw new Limite('toda pasada necesita un tope de acciones y de tiempo');
    Object.assign(this, { acciones, ms, gastadas, inicio });
  }
  quedan() { return this.acciones - this.gastadas; }
  gastar(n = 1) {
    if (Date.now() - this.inicio > this.ms) throw new Limite(`tope de tiempo alcanzado (${Math.round(this.ms / 1000)} s)`);
    if (this.gastadas + n > this.acciones) throw new Limite(`tope de acciones alcanzado (${this.acciones})`);
    this.gastadas += n;
  }
}

const NORMAL = { modo: 'normal' };

export class Puerta {
  constructor() { this.red = NORMAL; this.bloqueadas = []; this.conexiones = new Set(); }

  async abrir() {
    this.servidor = http.createServer((pet, res) => this.#http(pet, res));
    this.servidor.on('connect', (pet, cliente, cabeza) => this.#tunel(pet, cliente, cabeza));
    this.servidor.on('connection', (s) => { this.conexiones.add(s); s.on('close', () => this.conexiones.delete(s)); });
    this.servidor.keepAliveTimeout = 60000;
    await new Promise((ok) => this.servidor.listen(0, '127.0.0.1', ok));
    this.direccion = `http://127.0.0.1:${this.servidor.address().port}`;
    return this;
  }

  async cerrar() { for (const s of this.conexiones) s.destroy(); await new Promise((ok) => this.servidor.close(ok)); }

  ponerRed(red) { this.red = red ?? NORMAL; }
  #afecta(ruta) { return this.red.modo !== 'normal' && (!this.red.ruta || ruta.includes(this.red.ruta)); }

  #permitida(direccion) {
    try { return exigirLocal(direccion); } catch { this.bloqueadas.push(String(direccion).slice(0, 200)); return null; }
  }

  #http(pet, res) {
    const url = this.#permitida(pet.url);
    if (!url) { res.writeHead(403, { 'x-tester': 'bloqueada' }); return res.end('Bloqueada por el tester: no es local'); }
    const afecta = this.#afecta(url.pathname + url.search);
    if (afecta && this.red.modo === 'cortada') return pet.socket.destroy();
    if (afecta && this.red.modo === 'error') {
      pet.resume();
      res.writeHead(this.red.codigo ?? 500, { 'content-type': 'text/plain' });
      return res.end('error simulado');
    }
    const enviar = () => {
      const cabeceras = { ...pet.headers };
      delete cabeceras['proxy-connection'];
      const destino = http.request({ host: url.hostname.replace(/^\[|\]$/g, ''), port: url.port || 80, method: pet.method,
        path: url.pathname + url.search, headers: cabeceras }, (r) => { res.writeHead(r.statusCode, r.rawHeaders); r.pipe(res); });
      destino.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      res.on('close', () => destino.destroy());
      pet.pipe(destino);
    };
    if (afecta && this.red.modo === 'lenta') setTimeout(enviar, this.red.ms ?? 3000); else enviar();
  }

  #tunel(pet, cliente, cabeza) {                              // https y websockets
    const url = this.#permitida(`https://${pet.url}`);
    cliente.on('error', () => {});
    if (!url) return cliente.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    if (this.#afecta('') && this.red.modo !== 'lenta') return cliente.destroy();
    const destino = net.connect(Number(url.port || 443), url.hostname.replace(/^\[|\]$/g, ''), () => {
      cliente.write('HTTP/1.1 200 OK\r\n\r\n');
      if (cabeza.length) destino.write(cabeza);
      destino.pipe(cliente); cliente.pipe(destino);
    });
    destino.on('error', () => cliente.destroy());
    cliente.on('close', () => destino.destroy());
  }
}
