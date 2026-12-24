// Cómo se encuentran el servicio, la herramienta del agente y quien dirige: dónde están las pasadas, por dónde se habla y
// cómo se escribe la ruta de la herramienta. Los tres lo leen de aquí para que no puedan decir cosas distintas.
//   - En Linux y macOS se habla por un socket, que es un archivo de la carpeta de pasadas. En Windows, por una tubería con
//     nombre. Ninguno de los dos es un puerto: el navegador que maneja el agente no puede llegar hasta aquí.
//   - Las rutas que ve un agente llevan siempre «/». En Windows las escribe dentro de un JSON y en Git Bash, y ahí una «\»
//     se come la letra siguiente.
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const WINDOWS = process.platform === 'win32';
export const barras = (ruta) => (WINDOWS ? ruta.replaceAll('\\', '/') : ruta);
export const SISTEMA = barras(fileURLToPath(new URL('./', import.meta.url)));
export const PASADAS = barras(process.env.TESTER_PASADAS ?? fileURLToPath(new URL('../pasadas/', import.meta.url)));

// Con comillas solo si la carpeta las necesita (un espacio, un paréntesis).
export const paraBash = (ruta) => (/^[\p{L}\p{N}_./:@%+=,~-]+$/u.test(ruta) && !ruta.startsWith('~') ? ruta : `'${ruta.replaceAll("'", "'\\''")}'`);
export const HERRAMIENTA = paraBash(`${SISTEMA}t.mjs`);

const MAX_SOCKET = 100;                                       // macOS corta el nombre de un socket a los 104 bytes, y Linux a los 108
// `propio` distingue el de una pasada que tiene su servicio para ella sola, para que dos a la vez no se pisen.
export function socketDe(pasadas = PASADAS, propio = '') {
  const huella = createHash('sha1').update(`${WINDOWS ? pasadas.toLowerCase() : pasadas}|${propio}`).digest('hex').slice(0, 16);
  if (WINDOWS) return `\\\\.\\pipe\\pasadas-${huella}`;
  const ruta = `${pasadas}${propio ? huella : 'servicio'}.sock`;
  return Buffer.byteLength(ruta) <= MAX_SOCKET ? ruta : `${tmpdir().replace(/\/$/, '')}/${huella}.sock`;
}
