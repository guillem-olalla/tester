// Lo único que escribe en mediciones/, que es público. Al agente le llega el correo de la cuenta cuando se entra en Claude
// Code con suscripción, y podría escribirlo en la aplicación o en un aviso. Antes de guardar se busca en el texto entero; si
// está, no se guarda nada y se para, sin decir el correo: solo en qué archivo iba y cuántas veces.
// Si la cuenta es de suscripción o no se sabe cuál es, y no se conoce su correo, tampoco se guarda: no se podría mirar.
//   node medir/guardar.mjs      mira todo lo que ya hay en mediciones/, también lo escrito a mano (antes de cada commit)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buscarClaude } from '../sistema/agente.mjs';

export const MEDICIONES = fileURLToPath(new URL('../mediciones/', import.meta.url));
export class CorreoDentro extends Error {}

// Dónde lo tiene Claude Code: en la variable de una sesión en la nube, en su configuración y en lo que dice él mismo.
export function correosDeLaCuenta(entorno = process.env, claude = buscarClaude(entorno.PATH ?? entorno.Path)) {
  const l = [entorno.CLAUDE_CODE_USER_EMAIL]; let conClave = false;
  for (const f of [entorno.CLAUDE_CONFIG_DIR && path.join(entorno.CLAUDE_CONFIG_DIR, '.claude.json'), path.join(entorno.HOME ?? homedir(), '.claude.json')]) try { l.push(JSON.parse(readFileSync(f, 'utf8')).oauthAccount?.emailAddress); } catch { /* no está */ }
  if (claude) try { const r = JSON.parse(spawnSync(claude, ['auth', 'status'], { env: entorno, cwd: tmpdir(), encoding: 'utf8', timeout: 30000 }).stdout); l.push(r.email); conClave = r.loggedIn === true && /api.?key/i.test(r.authMethod ?? ''); } catch { /* no lo dice */ }
  const correos = [...new Set(l.filter((x) => /^[^@\s]+@[^@\s]+$/.test(x ?? '')).map((x) => x.toLowerCase()))];
  if (!correos.length && !conClave) throw new Error('no sé cuál es el correo de la cuenta, así que no puedo mirar si va en lo que se guarda: entra con «claude» y vuelve a probar');
  return correos;
}

// Una arroba también puede ir escrita de otra forma: en una dirección, en un JSON o en HTML.
const llano = (t) => String(t).replace(/%40|\\u0040|&#64;|&#x40;|&commat;/gi, '@').toLowerCase();
export const vecesQueSale = (texto, correos) => { const t = llano(texto); return correos.reduce((n, c) => n + t.split(llano(c)).length - 1, 0); };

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
