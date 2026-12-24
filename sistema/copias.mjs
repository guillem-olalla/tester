// Una fábrica de copias a partir de una carpeta y la orden que arranca la aplicación («npm start»). Cada copia sale de una
// carpeta temporal propia, en un puerto libre, y se cierra con todos sus procesos en cuanto deja de usarse.
//   - No se copian los archivos .env ni .git, a ninguna profundidad, ni los enlaces que llevan fuera de la carpeta: por ahí
//     una copia podría leer o escribir en lo que es de verdad.
//   - La aplicación no recibe las variables de entorno de la persona: solo las de HEREDADAS, que hacen falta para arrancar.
//     Su carpeta personal y la temporal son otras, vacías y de esa copia.
//   - Antes de arrancar se mira que en su puerto no contesta nadie, para no dar por buena la aplicación de otro. Si aun así
//     otro se lo queda antes que la aplicación, se empieza de nuevo con otro puerto, hasta tres veces.
//   - Los datos de prueba se dan aparte: `variables` son variables de entorno y `datos` es una carpeta que se pone encima.
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { closeSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as dormir } from 'node:timers/promises';
import { WINDOWS } from './enlace.mjs';
import { aparte, matarArbol } from './procesos.mjs';

const HEREDADAS = WINDOWS
  ? ['PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA', 'COMMONPROGRAMFILES', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']
  : ['PATH', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'SHELL'];
export const secreto = (nombre) => /^\.env|\.env$/i.test(nombre);
const fueraDeLaCopia = (nombre) => secreto(nombre) || nombre === '.git';

// Copia una carpeta. Devuelve lo que ha dejado fuera, para que se pueda decir. Los enlaces de dentro siguen apuntando dentro.
export async function copiarCarpeta(origen, destino) {
  const raiz = realpathSync(origen), fuera = [], dentro = (r) => r === raiz || r.startsWith(raiz + path.sep);
  async function una(de, a) {
    mkdirSync(a, { recursive: true });
    await Promise.all(readdirSync(de, { withFileTypes: true }).map(async (x) => {
      const desde = path.join(de, x.name), hasta = path.join(a, x.name), rel = path.relative(raiz, desde);
      if (fueraDeLaCopia(x.name)) { fuera.push(rel); return; }
      if (x.isSymbolicLink()) {
        let real; try { real = realpathSync(desde); } catch { fuera.push(`${rel} (enlace roto)`); return; }
        if (!dentro(real)) { fuera.push(`${rel} (enlace que lleva fuera de la carpeta)`); return; }
        if (path.relative(raiz, real).split(path.sep).some(fueraDeLaCopia)) { fuera.push(rel); return; }
        const meta = path.join(destino, path.relative(raiz, real)), carpeta = statSync(real).isDirectory();
        if (WINDOWS && !carpeta) return void copyFileSync(real, hasta);        // allí un enlace a un archivo pide permisos de administrador
        rmSync(hasta, { force: true }); symlinkSync(WINDOWS ? meta : path.relative(path.dirname(hasta), meta) || '.', hasta, carpeta ? 'junction' : 'file'); return;
      }
      if (x.isDirectory()) return una(desde, hasta);
      if (x.isFile()) await copyFile(desde, hasta, constants.COPYFILE_FICLONE);  // sin gastar disco donde el sistema sabe hacerlo
    }));
  }
  await una(raiz, destino);
  return fuera.sort();
}

export function entorno({ dir, puerto, variables = {}, de = process.env }) {
  const suyas = Object.fromEntries(Object.entries(de).filter(([k]) => HEREDADAS.includes(WINDOWS ? k.toUpperCase() : k)));
  const casa = path.join(dir, 'casa'), tmp = path.join(dir, 'tmp'); for (const c of [casa, tmp]) mkdirSync(c, { recursive: true });
  if (WINDOWS) for (const [k, c] of [['APPDATA', 'Roaming'], ['LOCALAPPDATA', 'Local']]) { suyas[k] = path.join(casa, 'AppData', c); mkdirSync(suyas[k], { recursive: true }); }
  // BROWSER=none: que un servidor de desarrollo no abra ventanas en el navegador de la persona.
  return { ...suyas, HOME: casa, ...(WINDOWS ? { USERPROFILE: casa } : {}), TMPDIR: tmp, TEMP: tmp, TMP: tmp, BROWSER: 'none', HOST: '127.0.0.1', ...variables, PORT: String(puerto) };
}

// Un puerto es de alguien si contesta o si no se puede coger, en IPv4 o en IPv6. Puede no haber IPv6: eso no lo ocupa nadie.
const contestaAlguien = (puerto, host) => new Promise((ok) => { const c = net.connect({ port: puerto, host }), di = (x) => { c.destroy(); ok(x); }; c.on('connect', () => di(true)).on('error', () => di(false)).setTimeout(1000, () => di(false)); });
const sePuedeCoger = (puerto, host) => new Promise((ok) => { const s = net.createServer().on('error', (e) => ok(e.code === 'EADDRNOTAVAIL' || e.code === 'EAFNOSUPPORT')).listen({ port: puerto, host, exclusive: true }, () => s.close(() => ok(true))); });
async function ocupado(puerto) {
  for (const host of ['127.0.0.1', '::1']) if (await contestaAlguien(puerto, host) || !await sePuedeCoger(puerto, host)) return true;
  return false;
}
// Por debajo de los que reparte el sistema a quien pide «uno cualquiera»: así no se cruza con otros programas que piden el suyo.
const alAzar = () => randomInt(20000, 32768);
export async function puertoLibre(elegir = alAzar) {
  for (let i = 0; i < 100; i++) { const p = elegir(); if (!await ocupado(p)) return p; }
  throw new Error('no encuentro un puerto libre en esta máquina');
}

// Espera a que la aplicación conteste algo, lo que sea. Hay servidores que solo escuchan en ::1.
async function contesta(puerto, plazo, senal) {
  for (const url of [`http://127.0.0.1:${puerto}/`, `http://[::1]:${puerto}/`]) try { const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.any([AbortSignal.timeout(plazo), senal]) }); await r.body?.cancel(); return url; } catch { /* todavía no */ }
  return null;
}

const REINTENTOS = 3;
export async function crearFabrica({ carpeta, orden, variables, datos, arranque = 60, vigilante }) {
  for (const [que, c] of [['carpeta', carpeta], ['datos', datos]]) if (c !== undefined && !(existsSync(c) && lstatSync(realpathSync(c)).isDirectory())) throw new Error(`no existe la carpeta de --${que}: ${c}`);
  if (!orden?.trim()) throw new Error('falta la orden que arranca la aplicación, por ejemplo --orden "npm start"');
  const raiz = mkdtempSync(path.join(tmpdir(), 'copias-')), vivas = new Map(), enCurso = new Set(); let n = 0, cerrada = false;
  vigilante?.abre(raiz);
  if (path.resolve(raiz).startsWith(realpathSync(carpeta) + path.sep) || realpathSync(raiz).startsWith(realpathSync(carpeta) + path.sep)) { rmSync(raiz, { recursive: true, force: true }); throw new Error('la carpeta de la aplicación contiene la carpeta temporal del sistema: elige una más concreta'); }

  async function insistir() { for (let otras = REINTENTOS; ; otras--) try { return await arrancar(); } catch (e) { if (!e.puertoDeOtro || !otras) throw e; } }
  function nueva() { const p = insistir(); enCurso.add(p); p.catch(() => {}).finally(() => enCurso.delete(p)); return p; }
  async function arrancar() {
    if (cerrada) throw new Error('la fábrica ya está cerrada');
    const id = String(++n), dir = path.join(raiz, id), app = path.join(dir, path.basename(realpathSync(carpeta)) || 'app'), registro = path.join(dir, 'salida.log');
    const c = { id, dir, fuera: await copiarCarpeta(carpeta, app) }; if (datos) await copiarCarpeta(datos, app);
    const puerto = await puertoLibre(); if (cerrada) throw new Error('la fábrica ya está cerrada');
    const salida = openSync(registro, 'a');
    // La entrada se deja abierta: hay servidores de desarrollo que se apagan si se les cierra.
    const hijo = spawn(orden.replaceAll('{puerto}', String(puerto)), { shell: true, cwd: app, env: entorno({ dir, puerto, variables }), stdio: ['pipe', salida, salida], ...aparte });
    closeSync(salida); hijo.stdin.on('error', () => {}); c.pid = hijo.pid; c.desde = Date.now(); vivas.set(id, c); if (c.pid) vigilante?.abre(c.pid);
    let fin = null; const parado = new AbortController(), acabar = (x) => { fin ??= x; parado.abort(); };      // si se cierra, no se sigue esperando a que conteste
    hijo.on('exit', (codigo, senal) => acabar(`se ha cerrado al arrancar (${senal ?? `código ${codigo}`})`)); hijo.on('error', (e) => acabar(e.message));
    const hasta = Date.now() + arranque * 1000;
    while (!fin && !cerrada && Date.now() < hasta) { c.url = await contesta(puerto, Math.max(1000, hasta - Date.now()), parado.signal); if (c.url) break; await dormir(100); }
    if (!c.url || fin || cerrada) {
      const porque = cerrada ? 'se ha interrumpido' : fin, ultimo = existsSync(registro) ? readFileSync(registro, 'utf8').trim().split('\n').slice(-15).join('\n') : '';
      await cerrarCopia(id);                                   // lo suyo ya no está: si el puerto sigue cogido, es de otro
      const puertoDeOtro = Boolean(fin) && !cerrada && await ocupado(puerto);
      throw Object.assign(new Error(`la aplicación no arranca con «${orden}»: ${porque ?? `en ${arranque} segundos no ha contestado en el puerto ${puerto}. Tiene que escuchar en el de la variable PORT; si no la mira, pon {puerto} en la orden, por ejemplo --orden "npx vite --port {puerto}"`}${ultimo ? `\nLo último que ha escrito:\n${ultimo}` : ''}`), { puertoDeOtro });
    }
    return c;
  }
  async function cerrarCopia(id) {
    const c = vivas.get(id); if (!c) return; vivas.delete(id);
    if (c.pid) { await matarArbol(c.pid, { desde: c.desde }); vigilante?.cierra(c.pid); }
    try { rmSync(c.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* la borra el cierre de la fábrica o el vigilante */ }
  }

  const servidor = http.createServer(async (pet, res) => {
    const contestar = (estado, x) => { res.writeHead(estado, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)); }, cierre = /^\/cerrar\/(\d+)$/.exec(pet.url);
    if (pet.method !== 'POST') return contestar(405, { error: 'solo POST' });
    if (cierre) { await cerrarCopia(cierre[1]); return contestar(200, {}); }
    if (pet.url !== '/nueva') return contestar(404, {});
    try { const c = await nueva(); contestar(200, { url: c.url, cerrar: `${base}/cerrar/${c.id}` }); } catch (e) { contestar(500, { error: e.message }); }
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  return { url: `${base}/nueva`, raiz, nueva, cerrarCopia, vivas: () => [...vivas.values()].map(({ id, pid, url, dir }) => ({ id, pid, url, dir })),
    async cerrar() {
      cerrada = true; await Promise.all([...vivas.keys()].map(cerrarCopia)); await Promise.allSettled([...enCurso]);
      await new Promise((ok) => { servidor.close(ok); servidor.closeAllConnections(); });
      rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); vigilante?.cierra(raiz);
    } };
}
