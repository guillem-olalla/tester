// Lo único que escribe en mediciones/, que es público. Al agente le llega el correo de la cuenta cuando se entra en Claude
// Code con suscripción, y podría escribirlo en la aplicación o en un aviso. Antes de guardar se busca en el texto entero; si
// está, no se guarda nada y se para, sin decir el correo: solo en qué archivo iba y cuántas veces. Se busca con la misma
// función con la que el informe lo tapa (sistema/correo.mjs).
// Si la cuenta es de suscripción o no se sabe cuál es, y no se conoce su correo, tampoco se guarda: no se podría mirar.
//   node medir/guardar.mjs      mira todo lo que ya hay en mediciones/, también lo escrito a mano (antes de cada commit)
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { correosDeLaCuenta, vecesQueSale } from '../sistema/correo.mjs';

export const MEDICIONES = fileURLToPath(new URL('../mediciones/', import.meta.url));
export class CorreoDentro extends Error {}

export function crearGuarda({ carpeta = MEDICIONES, correos = correosDeLaCuenta() } = {}) {
  const mirar = (archivo, texto) => { const n = vecesQueSale(`${archivo}\n${texto}`, correos); if (n) throw new CorreoDentro(`el correo de la cuenta sale ${n === 1 ? 'una vez' : `${n} veces`} en ${vecesQueSale(archivo, correos) ? 'el nombre de un archivo' : archivo}: no se guarda nada y hay que parar`); };
  return {
    guardar(archivo, texto) { mirar(archivo, texto); const f = path.join(carpeta, archivo); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, texto); return f; },
    revisar() { let n = 0; for (const f of readdirSync(carpeta, { recursive: true })) if (statSync(path.join(carpeta, f)).isFile()) { mirar(f, readFileSync(path.join(carpeta, f), 'utf8')); n++; } return n; },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(MEDICIONES)) throw new Error('no está mediciones/');
  try { console.log(`${crearGuarda().revisar()} archivos mirados: en ninguno sale el correo de la cuenta`); } catch (e) { console.error(`PARA: ${e.message}`); process.exit(3); }
}
