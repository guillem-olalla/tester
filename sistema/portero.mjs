// El portero del agente: Claude Code le pregunta antes de cada herramienta (un hook PreToolUse que pone agente.mjs) y solo
// deja pasar dos cosas: llamar a t.mjs con la pasada y el papel de este agente, y mirar las capturas de su pasada. Todo lo
// demás se deniega sin preguntar a nadie. Hace falta aunque Claude Code ya vaya en modo «dontAsk»: ese modo deja pasar por
// su cuenta las órdenes que solo leen, como «cat» o «ls». Si el portero falla, Claude Code deniega (onFailure: block).
//   node sistema/portero.mjs <pasada> <agente> <carpeta de capturas>     recibe la petición en JSON por la entrada
// medir/auditar.mjs usa la misma regla para revisar después lo que hicieron los agentes medidos.
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HERRAMIENTA } from './enlace.mjs';

// Una orden de Bash vale si solo hay llamadas a t.mjs de esta pasada y este agente, con el JSON entre comillas ('FIN'): así
// Bash no mira lo que lleva dentro.
export function ordenPermitida(orden, pasada, agente, herramientas = [HERRAMIENTA]) {
  const lineas = String(orden).split('\n'); let i = 0, hay = 0;
  while (i < lineas.length) {
    const l = lineas[i++].trim(); if (!l) continue;
    const h = herramientas.find((x) => l.startsWith(`node ${x} `)); if (!h) return false;
    const m = /^([a-z_]+) (\S+) (\S+?)(?:\s*<<\s*'(\w+)')?(?: 2>&1)?$/.exec(l.slice(`node ${h} `.length));
    if (!m || m[2] !== pasada || m[3] !== agente) return false;
    hay++;
    if (m[4]) { while (i < lineas.length && lineas[i] !== m[4]) i++; if (i >= lineas.length) return false; i++; }
  }
  return hay > 0;
}

// La ruta se resuelve de verdad: ni «..» ni un enlace sacan de la carpeta de capturas.
export function capturaPermitida(archivo, capturas) {
  if (typeof archivo !== 'string' || !/^[\w-]+\.png$/.test(path.basename(archivo))) return false;
  try { return path.dirname(realpathSync(archivo)) === realpathSync(capturas); } catch { return false; }
}

export function decidir({ tool_name: nombre, tool_input: datos = {} }, { pasada, agente, capturas }) {
  if (nombre === 'Bash') return ordenPermitida(datos.command ?? '', pasada, agente);
  if (nombre === 'Read') return capturaPermitida(datos.file_path, capturas);
  return false;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [pasada, agente, capturas] = process.argv.slice(2);
  let t = ''; for await (const x of process.stdin.setEncoding('utf8')) t += x;
  const vale = Boolean(pasada && agente && capturas) && decidir(JSON.parse(t), { pasada, agente, capturas });
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: vale ? 'allow' : 'deny',
    permissionDecisionReason: vale ? 'es su herramienta' : `Denegado: solo puedes usar «node ${HERRAMIENTA} <orden> ${pasada} ${agente}» y Read sobre tus capturas.` } }));
}
