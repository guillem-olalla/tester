#!/usr/bin/env node
// La única herramienta de un agente del tester: node t.mjs <orden> <pasada> <agente> <<'FIN' {…json…} FIN
// Manda el pedido al servicio y enseña la respuesta. No hace nada más.
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const [orden, pasada, agente] = process.argv.slice(2);
if (!orden || !pasada || !agente) { console.log('uso: node t.mjs <orden> <pasada> <agente>  (y el JSON por la entrada)'); process.exit(1); }
// El JSON llega de golpe con <<'FIN'. Si en medio segundo no hay nada, la orden no lo llevaba.
const entrada = process.stdin.isTTY ? '' : await new Promise((ok) => {
  let t = ''; const reloj = setTimeout(() => ok(t), 500);
  process.stdin.setEncoding('utf8').on('data', (x) => { clearTimeout(reloj); t += x; }).on('end', () => { clearTimeout(reloj); ok(t); });
});
process.stdin.destroy(); process.stdout.on('error', () => {});  // si quien lee se va antes, no es un error
let datos = {};
try { if (entrada.trim()) datos = JSON.parse(entrada); } catch (e) { console.log(`No: el JSON está mal escrito: ${e.message}`); process.exit(1); }
const pet = http.request({ socketPath: process.env.TESTER_SOCKET ?? fileURLToPath(new URL('../pasadas/tester.sock', import.meta.url)), method: 'POST' }, (r) => { r.setEncoding('utf8'); r.on('data', (t) => process.stdout.write(t)); r.on('end', () => process.stdout.write('\n')); });
pet.on('error', (e) => { console.log(`el servicio del tester no responde: ${e.code}`); process.exitCode = 1; });
pet.end(JSON.stringify({ orden, pasada, agente, datos }));
