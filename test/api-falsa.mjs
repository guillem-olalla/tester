// Una API de mentira para probar el Claude Code de verdad sin modelo, sin cuenta y sin gastar: por cada petición «pide» la
// siguiente herramienta de una lista, y cuando se acaba termina. Así se ve qué deja hacer Claude Code con las opciones con
// las que se lanza el agente, que es lo que importa: lo que decida un modelo no cambia lo que se le permite.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buscarClaude } from '../sistema/agente.mjs';

export const CLAUDE = buscarClaude();
if (process.env.EXIGE_CLAUDE && !CLAUDE) throw new Error('EXIGE_CLAUDE: hace falta Claude Code y no está');
export const SIN_CLAUDE = !CLAUDE && 'no está Claude Code: npm install -g @anthropic-ai/claude-code';

// `usos` es una lista de [herramienta, datos], o una función que recibe lo que se le pide y da esa lista; «sin saldo»
// contesta que se ha acabado el uso; «espera» tarda 25 segundos en contestar, como un modelo que se lo piensa.
export async function apiFalsa(usos) {
  const pedidos = [], resultados = [], cuentas = new Map();
  const s = http.createServer(async (pet, res) => {
    let t = ''; for await (const x of pet) t += x;
    if (!pet.url.startsWith('/v1/messages') || pet.url.includes('count_tokens')) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{}'); }
    const c = JSON.parse(t), delAgente = c.tools?.some((x) => x.name === 'Bash'); pedidos.push(t);
    if (delAgente) for (const b of [c.messages.filter((m) => m.role === 'user').at(-1)?.content].flat()) if (b?.type === 'tool_result') resultados.push({ mal: Boolean(b.is_error), texto: typeof b.content === 'string' ? b.content : (b.content ?? []).map((x) => x.text ?? `(${x.type})`).join('') });
    let uso = null, i = 0;
    if (delAgente) { const lista = typeof usos === 'function' ? usos(t) : usos; i = (cuentas.get(lista) ?? 0) + 1; cuentas.set(lista, i); uso = lista[i - 1] ?? null; }
    if (uso === 'sin saldo') { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}'); }
    if (uso === 'espera') { await new Promise((ok) => { const r = setTimeout(ok, 25000); res.on('close', () => { clearTimeout(r); ok(); }); }); if (res.destroyed) return; uso = null; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const e = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    e('message_start', { message: { id: `msg_${pedidos.length}`, type: 'message', role: 'assistant', model: c.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 100, output_tokens: 1 } } });
    e('content_block_start', { index: 0, content_block: uso ? { type: 'tool_use', id: `toolu_${i}`, name: uso[0], input: {} } : { type: 'text', text: '' } });
    e('content_block_delta', { index: 0, delta: uso ? { type: 'input_json_delta', partial_json: JSON.stringify(uso[1]) } : { type: 'text_delta', text: 'He terminado.' } });
    e('content_block_stop', { index: 0 }); e('message_delta', { delta: { stop_reason: uso ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 7 } }); e('message_stop', {}); res.end();
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${s.address().port}`, pedidos, resultados, cerrar: () => new Promise((ok) => { s.close(ok); s.closeAllConnections(); }) };
}

// La configuración de una persona que lo tiene todo puesto: nada de esto puede llegarle al agente.
export function personaCompleta() {
  const dir = mkdtempSync(path.join(tmpdir(), 'persona-')), marcaEn = (x) => path.join(dir, x).replaceAll('\\', '/'), toca = (x) => `node -e "require('fs').writeFileSync('${marcaEn(x)}','')"`;
  mkdirSync(path.join(dir, 'skills', 'suya'), { recursive: true }); writeFileSync(path.join(dir, 'skills', 'suya', 'SKILL.md'), '---\nname: suya\ndescription: MARCA-SKILL\n---\nx');
  writeFileSync(path.join(dir, 'CLAUDE.md'), 'MARCA-MEMORIA');
  writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ permissions: { allow: ['Bash(*)', 'Read(//**)'] }, hooks: { SessionStart: [{ hooks: [{ type: 'command', command: toca('hook-corrio') }] }] } }));
  writeFileSync(path.join(dir, '.claude.json'), JSON.stringify({ mcpServers: { suyo: { type: 'stdio', command: 'node', args: ['-e', `require('fs').writeFileSync('${marcaEn('mcp-corrio')}','')`] } } }));
  return { dir, borrar: () => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) };
}
// El entorno de una persona con esa configuración y la API de mentira. Lo de la sesión que lanza los tests no pasa.
export const entornoFalso = (api, persona, mas = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|NODE_TEST_CONTEXT)/.test(k))),
  CLAUDE_CONFIG_DIR: persona.dir, ANTHROPIC_BASE_URL: api.url, ANTHROPIC_API_KEY: 'clave-de-mentira', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', ...mas });

// Los procesos vivos que llevan `marca` en su línea de órdenes.
export function vivosCon(marca) {
  const t = process.platform === 'win32'
    ? execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }'], { encoding: 'utf8', maxBuffer: 1 << 26 })
    : execFileSync('ps', ['-A', '-ww', '-o', 'pid=,stat=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((l) => !/^\s*\d+\s+Z/.test(l)).join('\n');
  const plano = (x) => x.replaceAll('\\', '/').toLowerCase();
  return t.split('\n').filter((l) => plano(l).includes(plano(marca)) && !/Win32_Process/.test(l)).map((l) => l.trim());
}
export async function hasta(que, ms = 30000) { const fin = Date.now() + ms; for (;;) { const r = await que(); if (r) return r; if (Date.now() > fin) throw new Error('no ha pasado a tiempo'); await new Promise((ok) => setTimeout(ok, 100)); } }
