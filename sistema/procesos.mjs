// Cerrar un proceso con todos sus hijos, en los tres sistemas, y el vigilante que lo hace aunque quien los arrancó muera de
// golpe (vigilante.mjs). Un proceso que la aplicación separe a propósito y deje huérfano, como un demonio que cambia de
// sesión o un contenedor de Docker, no se puede seguir: eso lo dice el README.
import { execFile, spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WINDOWS } from './enlace.mjs';

const correr = (orden, args) => new Promise((ok) => execFile(orden, args, { windowsHide: true, maxBuffer: 1 << 26 }, (_, salida) => ok(String(salida ?? ''))));
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

// [{ pid, padre, grupo, sesion }] de lo que está vivo. Un zombi ya ha terminado: no cuenta.
async function tabla() {
  if (process.platform === 'linux') return readdirSync('/proc').filter((x) => /^\d+$/.test(x)).flatMap((x) => {
    let t; try { t = readFileSync(`/proc/${x}/stat`, 'utf8'); } catch { return []; }
    const [estado, padre, grupo, sesion] = t.slice(t.lastIndexOf(')') + 2).split(' ');
    return estado === 'Z' ? [] : [{ pid: Number(x), padre: Number(padre), grupo: Number(grupo), sesion: Number(sesion) }];
  });
  return (await correr('ps', ['-A', '-o', 'pid=,ppid=,pgid=,stat='])).split('\n').map((l) => l.trim().split(/\s+/)).filter((x) => x.length === 4 && !x[3].startsWith('Z')).map(([pid, padre, grupo]) => ({ pid: Number(pid), padre: Number(padre), grupo: Number(grupo) }));
}

// El proceso, sus descendientes y todo lo que siga en su grupo o en su sesión, aunque su padre ya no esté.
async function familia(raiz) {
  const todos = await tabla(), suyos = new Set(todos.filter((p) => p.pid === raiz || p.grupo === raiz || p.sesion === raiz).map((p) => p.pid));
  for (let antes = -1; antes !== suyos.size;) { antes = suyos.size; for (const p of todos) if (suyos.has(p.padre) || suyos.has(p.grupo)) suyos.add(p.pid); }
  suyos.delete(process.pid);
  return [...suyos];
}
const avisar = (pids, senal) => { for (const p of pids) try { process.kill(p, senal); } catch { /* ya no estaba */ } };

// `raiz` tiene que haberse arrancado con aparte(): en Linux y macOS es la cabeza de su propio grupo.
export async function matarArbol(raiz, plazo = 2000) {
  if (WINDOWS) return void await correr('taskkill', ['/PID', String(raiz), '/T', '/F']);
  const hasta = Date.now() + plazo; let quedan = await familia(raiz);
  avisar(quedan, 'SIGTERM');
  while (quedan.length && Date.now() < hasta) { await dormir(50); const vivos = await familia(raiz), ids = new Set((await tabla()).map((p) => p.pid)); quedan = [...new Set([...vivos, ...quedan.filter((p) => ids.has(p))])]; }
  avisar(quedan, 'SIGKILL');
}

// Un proceso en su propio grupo, para que un Ctrl+C no le llegue antes de tiempo y para poder cerrarlo entero.
export const aparte = { detached: !WINDOWS, windowsHide: true };

// Se le van diciendo los procesos y las carpetas que hay abiertos. Si esta entrada se corta, los cierra y los borra él.
export function crearVigilante() {
  const h = spawn(process.execPath, [fileURLToPath(new URL('vigilante.mjs', import.meta.url))], { stdio: ['pipe', 'ignore', 'ignore'], detached: true, windowsHide: true });
  h.stdin.on('error', () => {}); h.unref(); h.stdin.unref?.();
  const decir = (x) => h.stdin.write(`${JSON.stringify(x)}\n`);
  return { pid: h.pid, abre: (x) => decir({ abre: x }), cierra: (x) => decir({ cierra: x }), fin: () => new Promise((ok) => { h.ref(); h.on('exit', ok); h.stdin.end(); }) };
}
