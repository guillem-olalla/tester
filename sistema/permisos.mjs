// Con qué permisos corre el servicio del tester: Node solo le deja leer su propia carpeta, el navegador y las pasadas, y
// escribir en las pasadas. Aunque un agente encontrara la forma de pedirle un archivo del banco o del disco, el proceso
// no puede leerlo. test/aislamiento.test.mjs lo comprueba con estos mismos permisos.
import { fileURLToPath } from 'node:url';
import { realpathSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { barras, SISTEMA } from './enlace.mjs';

const RAIZ = barras(fileURLToPath(new URL('..', import.meta.url)));
export { SISTEMA };
// Donde guarda Playwright los navegadores en cada sistema, si nadie le dice otra cosa.
const DE_FABRICA = { win32: `${process.env.LOCALAPPDATA ?? `${homedir()}/AppData/Local`}/ms-playwright`, darwin: `${homedir()}/Library/Caches/ms-playwright` };
const NAVEGADORES = barras(process.env.PLAYWRIGHT_BROWSERS_PATH ?? DE_FABRICA[process.platform] ?? `${homedir()}/.cache/ms-playwright`);
// Lo que Playwright mira al cargar para saber en qué Linux está. No hay nada del banco ahí.
const DEL_SISTEMA = process.platform !== 'linux' ? [] : ['/proc/sys/fs/binfmt_misc/WSLInterop', '/proc/version', '/proc/self/cgroup', '/etc/os-release', '/usr/lib/os-release', '/etc/lsb-release', '/.dockerenv', '/run/.containerenv', '/run/WSL', '/dev/shm'];

export function permisos(pasadas) {
  const leer = [SISTEMA, `${RAIZ}node_modules/`, `${RAIZ}package.json`, NAVEGADORES, pasadas, ...DEL_SISTEMA];
  if (existsSync(NAVEGADORES)) leer.push(realpathSync(NAVEGADORES));
  return ['--permission', '--no-warnings', '--allow-child-process', ...leer.map((r) => `--allow-fs-read=${r}`), `--allow-fs-write=${pasadas}`];
}
