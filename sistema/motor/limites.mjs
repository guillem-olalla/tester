// Los límites del tester, en código (encargo, punto 5). Todo lo que sale del navegador pasa por aquí:
//   - exigirLocal: solo direcciones de esta máquina. Se usa al arrancar y dentro de la puerta.
//   - Puerta: el proxy por el que va TODO el tráfico de una sesión del navegador (páginas, service workers,
//     websockets). Solo deja pasar lo que va a la copia que se prueba y a los puertos que la persona haya añadido, y
//     rechaza y apunta el resto. Cada navegación que se pide pasa antes por la misma regla. También simula la red lenta, cortada o con error.
//   - Tope: acciones y tiempo máximos de una pasada. Se cuenta antes de actuar, así que nunca se pasa.
// test/limites.test.mjs prueba cada uno, y test/mutacion.mjs comprueba que esa prueba falla si se quita el control.
import http from 'node:http';
import net from 'node:net';

export class Limite extends Error {}
export class Fuera extends Limite {}                          // una dirección que no se puede abrir: no se ha agotado nada

export function esLocal(url) {
  const anfitrion = url.hostname.toLowerCase();
  return anfitrion === 'localhost' || anfitrion === '[::1]' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(anfitrion);
}

export function exigirLocal(direccion, base) {
  let url;
  try { url = new URL(direccion, base); } catch { throw new Fuera(`dirección no válida: ${String(direccion).slice(0, 80)}`); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Fuera(`solo se abre http o https, no ${url.protocol}`);
  if (!esLocal(url)) throw new Fuera(`solo direcciones de esta máquina, no ${url.hostname}`);
  return url;
}

// Los puertos de --puertos: «4000,5000».
export function leerPuertos(t) {
  const l = String(t ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (l.some((x) => !/^\d{1,5}$/.test(x) || Number(x) < 1 || Number(x) > 65535)) throw new Error(`--puertos lleva números de puerto separados por comas, por ejemplo --puertos 4000,5000, y no «${t}»`);
  return [...new Set(l.map(Number))];
}
export const avisoPuertos = (l) => `Se ha bloqueado lo que iba a ${l.length === 1 ? 'otro puerto' : 'otros puertos'} de esta máquina: ${l.join(', ')}. El navegador solo abre la copia que se prueba. Si tu aplicación necesita ${l.length === 1 ? 'ese puerto' : 'alguno'}, repite con --puertos ${l.join(',')}`;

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

// localhost, 127.0.0.1 y [::1] son la misma máquina: lo que distingue a una aplicación de otra es el puerto.
const LA_MISMA = new Set(['localhost', '127.0.0.1', '[::1]']), puertoDe = (url) => Number(url.port || (url.protocol === 'https:' ? 443 : 80));

// `url` es la de la copia y `puertos`, los que ha añadido la persona. Sin copia no pasa nada. `alBloquear(puerto)` se llama
// cuando algo pide un puerto local que no está, para poder decirlo.
export class Puerta {
  constructor({ url, puertos = [], alBloquear = () => {} } = {}) {
    this.red = NORMAL; this.bloqueadas = []; this.conexiones = new Set(); this.copia = url ? exigirLocal(url) : null; this.puertos = new Set(puertos); this.alBloquear = alBloquear;
  }

  admite(url) {
    const puerto = puertoDe(url), misma = LA_MISMA.has(url.hostname);
    return (misma && this.puertos.has(puerto)) || Boolean(this.copia && puerto === puertoDe(this.copia) && (url.hostname === this.copia.hostname || (misma && LA_MISMA.has(this.copia.hostname))));
  }

  exigir(direccion, base) {
    const url = exigirLocal(direccion, base);
    if (this.admite(url)) return url;
    if (LA_MISMA.has(url.hostname)) this.alBloquear(puertoDe(url));
    throw new Fuera(`el navegador solo abre la copia que se prueba, y ${url.hostname}:${puertoDe(url)} es otra cosa`);
  }

  async abrir() {
    this.servidor = http.createServer((pet, res) => this.#http(pet, res));
    this.servidor.on('connect', (pet, cliente, cabeza) => this.#tunel(pet, cliente, cabeza));
    this.servidor.on('connection', (s) => { this.conexiones.add(s); s.on('close', () => this.conexiones.delete(s)); });
    this.servidor.keepAliveTimeout = 60000;
    await new Promise((ok) => this.servidor.listen(0, '127.0.0.1', ok));
    this.direccion = `http://127.0.0.1:${this.servidor.address().port}`;
    return this;
  }

  async cerrar() { for (const s of this.conexiones) s.destroy(); if (this.servidor) await new Promise((ok) => this.servidor.close(ok)); }

  ponerRed(red) { this.red = red ?? NORMAL; }
  #afecta(ruta) { return this.red.modo !== 'normal' && (!this.red.ruta || ruta.includes(this.red.ruta)); }

  #permitida(direccion) {
    try { return this.exigir(direccion); } catch { this.bloqueadas.push(String(direccion).slice(0, 200)); return null; }
  }

  #http(pet, res) {
    const url = this.#permitida(pet.url);
    if (!url) { res.writeHead(403, { 'x-tester': 'bloqueada' }); return res.end('Bloqueada por el tester: no es la copia que se prueba'); }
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
