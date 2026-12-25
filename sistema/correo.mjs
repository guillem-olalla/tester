// El correo de la cuenta: cuál es, cuántas veces sale en un texto y cómo se tapa. Claude Code se lo pasa al agente cuando se
// entra con suscripción, y puede acabar en un aviso o en la aplicación. Lo usan el informe, que lo tapa (cierre.mjs), y
// medir/guardar.mjs, que se niega a guardarlo. Aquí no se escribe nunca: ni en pantalla, ni en un error.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { buscarClaude } from './agente.mjs';
import { WINDOWS } from './enlace.mjs';

export const TAPADO = '[correo de la cuenta]';

// Dónde lo tiene Claude Code: en la variable de una sesión en la nube, en su configuración y en lo que dice él mismo. Con
// clave de API puede no haber ninguno. Si no se sabe si lo hay, es un error: quien llama decide si sigue.
export function correosDeLaCuenta(entorno = process.env, claude = buscarClaude(entorno.PATH ?? entorno.Path)) {
  const l = [entorno.CLAUDE_CODE_USER_EMAIL], casa = (WINDOWS && entorno.USERPROFILE) || entorno.HOME || homedir(); let conClave = false;
  for (const f of [entorno.CLAUDE_CONFIG_DIR && path.join(entorno.CLAUDE_CONFIG_DIR, '.claude.json'), path.join(casa, '.claude.json')]) try { l.push(JSON.parse(readFileSync(f, 'utf8')).oauthAccount?.emailAddress); } catch { /* no está */ }
  if (claude) try { const r = JSON.parse(spawnSync(claude, ['auth', 'status'], { env: entorno, cwd: tmpdir(), encoding: 'utf8', timeout: 15000, windowsHide: true }).stdout); l.push(r.email); conClave = r.loggedIn === true && /api.?key/i.test(r.authMethod ?? ''); } catch { /* no lo dice */ }
  const correos = [...new Set(l.filter((x) => /^[^@\s]+@[^@\s]+$/.test(x ?? '')).map((x) => x.toLowerCase()))];
  if (!correos.length && !conClave) throw new Error('no sé cuál es el correo de la cuenta, así que no puedo mirar si va en lo que se guarda: entra con «claude» y vuelve a probar');
  return correos;
}

// La arroba, el punto y los demás signos pueden ir escritos de otra forma: en una dirección (%40), en un JSON (\u0040) o en
// HTML (&#64;, &#x40;, &commat;).
function signo(c) {
  if (/[a-z0-9]/i.test(c)) return c;
  const n = c.codePointAt(0), hex = n.toString(16), porciento = n < 128 ? `%${hex.padStart(2, '0')}` : encodeURIComponent(c);
  return `(?:${c.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')}|${porciento}|\\\\+u${hex.padStart(4, '0')}|&#0*${n};|&#x0*${hex};${c === '@' ? '|&commat;' : ''})`;
}
// Los textos del informe pueden venir recortados. Un correo cortado por el dominio, al final del texto o ante la marca del
// recorte, también cuenta.
function patron(correos) {
  const l = [...correos].sort((a, b) => b.length - a.length).map((c) => { const i = c.lastIndexOf('@') + 1; return [c.slice(0, i), c.slice(i)].map((x) => [...x].map(signo)); });
  return new RegExp([...l.map(([usuario, dominio]) => [...usuario, ...dominio].join('')),
    ...l.map(([usuario, dominio]) => `${usuario.join('')}${dominio.reduceRight((resto, x) => `(?:${x}${resto})?`, '')}(?=["'»…\\\\]|$)`)].join('|'), 'gi');
}
export const vecesQueSale = (texto, correos) => (correos.length ? [...String(texto).matchAll(patron(correos))].length : 0);

// Lo tapa en todos los textos de un objeto, también en los nombres de sus campos. Devuelve otro: el que recibe no cambia.
export function tapar(x, correos) {
  if (!correos.length) return x;
  const p = patron(correos), ver = (y) => (typeof y === 'string' ? y.replace(p, TAPADO) : Array.isArray(y) ? y.map(ver) : y && typeof y === 'object' ? Object.fromEntries(Object.entries(y).map(([k, v]) => [ver(k), ver(v)])) : y);
  return ver(x);
}
