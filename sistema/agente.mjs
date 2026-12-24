// Lanza el agente con «claude -p» y el mismo texto de encargo que el camino manual, en una carpeta vacía y sin nada de la
// persona: ni CLAUDE.md, ni memoria, ni hooks, ni skills, ni servidores MCP. Usa su inicio de sesión normal de Claude Code.
// Cada opción sale de la documentación oficial (code.claude.com/docs: cli-reference, env-vars, hooks y permission-modes):
//   --restricted              solo lee los ajustes que se le pasan aquí, y Read solo ve la carpeta vacía y la de capturas
//   --tools "Bash,Read"       no hay ninguna otra herramienta
//   --strict-mcp-config       ningún servidor MCP; --disable-slash-commands, ninguna skill
//   --permission-mode dontAsk y --permission-prompts none      lo que no esté permitido se deniega sin preguntar
//   el hook PreToolUse        solo deja pasar t.mjs y las capturas (portero.mjs); si falla, deniega
// Al arrancar, Claude Code dice con qué ha arrancado de verdad. Si hay algo de más, no se sigue.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { barras, SISTEMA, WINDOWS } from './enlace.mjs';
import { aparte, matarArbol } from './procesos.mjs';

export const MODELO = 'opus';                                 // un alias de Claude Code: el Opus más nuevo que tenga la cuenta
const VERSION = [2, 1, 295];                                  // la primera con todas las opciones de arriba (la última en llegar fue onFailure)
const HERRAMIENTAS = ['Bash', 'Read'];

// En Windows, npm deja un claude.cmd, que no se puede arrancar sin pasar por cmd.exe: se busca el programa que hay detrás.
export function buscarClaude(rutas = process.env.PATH ?? process.env.Path ?? '') {
  for (const d of rutas.split(path.delimiter).filter(Boolean)) for (const f of WINDOWS ? ['claude.exe', 'node_modules/@anthropic-ai/claude-code/bin/claude.exe'] : ['claude']) if (existsSync(path.join(d, f))) return path.join(d, f);
  return null;
}
const FALTA = 'instálalo como dice el README, entra con «claude» una vez y vuelve a probar';
export async function versionDeClaude(claude = buscarClaude()) {
  if (!claude) throw new Error(`no encuentro Claude Code: ${FALTA}`);
  const h = spawn(claude, ['--version'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); let t = ''; h.stdout.on('data', (x) => { t += x; });
  await new Promise((ok, mal) => { h.on('close', ok); h.on('error', () => mal(new Error(`no se puede ejecutar ${claude}: ${FALTA}`))); });
  const v = /(\d+)\.(\d+)\.(\d+)/.exec(t)?.slice(1).map(Number); if (!v) throw new Error(`Claude Code no dice su versión: ${FALTA}`);
  if ((v[0] - VERSION[0] || v[1] - VERSION[1] || v[2] - VERSION[2]) < 0) throw new Error(`hace falta Claude Code ${VERSION.join('.')} o más nuevo y tienes ${v.join('.')}: actualízalo con «claude update»`);
  return v.join('.');
}

export const argumentos = ({ modelo, ajustes, capturas }) => ['-p', '--restricted', '--tools', HERRAMIENTAS.join(','), '--add-dir', capturas, '--strict-mcp-config', '--disable-slash-commands',
  '--permission-mode', 'dontAsk', '--permission-prompts', 'none', '--settings', ajustes, '--no-session-persistence', '--model', modelo, '--output-format', 'stream-json', '--verbose'];
export const ajustesDe = ({ pasada, agente, capturas, portero = `${SISTEMA}portero.mjs` }) => ({ autoMemoryEnabled: false, hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: process.execPath, args: [portero, pasada, agente, capturas], timeout: 30, onFailure: 'block' }] }] } });

// El entorno de la persona hace falta para su inicio de sesión y su proxy. Se le quita lo que le contaría a este Claude Code
// que es hijo de otro o le daría más carpetas, que es lo que pasa si la orden se lanza desde una conversación de Claude Code.
const DE_OTRA_SESION = /^(CLAUDECODE|CLAUDE_ADDITIONAL_DIRECTORIES|CLAUDE_CODE_(ADDITIONAL_DIRECTORIES_CLAUDE_MD|CHILD_SESSION|SESSION_ID|ENTRYPOINT|SYNC_\w+|MESSAGING_\w+|SHELL_PREFIX|SIMPLE|SAFE_MODE|EFFORT_LEVEL)|BASH_ENV|ENV|NODE_OPTIONS)$/;
export const entornoDe = ({ socket, minutos, de = process.env }) => ({ ...Object.fromEntries(Object.entries(de).filter(([k]) => !DE_OTRA_SESION.test(k))),
  CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', ...(WINDOWS ? { CLAUDE_CODE_USE_POWERSHELL_TOOL: '0' } : {}),
  // Una sola llamada puede llevar muchos pasos, y cada uno esperar hasta un minuto: que no se corte a los dos minutos de fábrica.
  BASH_DEFAULT_TIMEOUT_MS: String(minutos * 60000), BASH_MAX_TIMEOUT_MS: String(minutos * 60000), TESTER_SOCKET: socket });

// Lo que ha cargado Claude Code y no debería. Lo que trae él de serie no es de la persona.
export function deMas(inicio) {
  const l = [], sobra = (que, x) => { if (x.length) l.push(`${que}: ${x.join(', ')}`); };
  sobra('herramientas', (inicio.tools ?? []).filter((x) => ![...HERRAMIENTAS, 'EndConversation'].includes(x)));
  sobra('servidores MCP', (inicio.mcp_servers ?? []).map((x) => x.name)); sobra('skills', inicio.skills ?? []);
  sobra('plugins', (inicio.plugins ?? []).filter((x) => x.path !== 'builtin').map((x) => x.name));
  if (inicio.permissionMode !== 'dontAsk') l.push(`permisos: ${inicio.permissionMode}`);
  if (!(inicio.tools ?? []).includes('Bash')) l.push('falta la herramienta Bash (en Windows la trae Git for Windows)');
  return l;
}

// Suma lo que cuentan los eventos. El total bueno viene al final; si el agente se corta antes, lo que se sabe es un mínimo.
export function contador() {
  const modelos = {}, usos = new Map(); let total = null;
  return {
    evento(e) {
      if (e.type === 'assistant' && e.message?.model && !e.message.model.startsWith('<')) { (modelos[e.message.model] ??= new Set()).add(e.message.id); if (e.message.usage) usos.set(e.message.id, e.message.usage); }
      if (e.type === 'result') total = e;
    },
    uso() {
      const m = Object.fromEntries(Object.entries(modelos).map(([k, v]) => [k, v.size])), porModelo = Object.values(total?.modelUsage ?? {}), suma = (l, k) => l.reduce((a, x) => a + (x[k] ?? 0), 0);
      if (porModelo.length) return { modelos: m, tokens: { nuevos: suma(porModelo, 'inputTokens') + suma(porModelo, 'cacheCreationInputTokens'), salida: suma(porModelo, 'outputTokens'), releidos: suma(porModelo, 'cacheReadInputTokens') } };
      const l = [...usos.values()]; if (!l.length) return { falta: 'el agente no llegó a contestar' };
      return { modelos: m, minimo: true, tokens: { nuevos: suma(l, 'input_tokens') + suma(l, 'cache_creation_input_tokens'), salida: suma(l, 'output_tokens'), releidos: suma(l, 'cache_read_input_tokens') } };
    },
  };
}

// Devuelve { uso, corte }: `corte` es por qué no terminó, si no terminó. `senal` lo interrumpe.
export async function lanzarAgente({ encargo, pasada, agente = 'solo', dir, modelo = MODELO, minutos, socket, senal, vigilante, claude = buscarClaude(), alEmpezar = () => {}, margen = 3, portero }) {
  const raiz = mkdtempSync(path.join(tmpdir(), 'agente-')), vacia = path.join(raiz, 'vacia'), ajustes = path.join(raiz, 'ajustes.json'), capturas = barras(path.resolve(dir, 'capturas')); vigilante?.abre(raiz);
  mkdirSync(vacia); mkdirSync(capturas, { recursive: true }); writeFileSync(ajustes, JSON.stringify(ajustesDe({ pasada, agente, capturas, portero })));
  const h = spawn(claude, argumentos({ modelo, ajustes, capturas }), { cwd: vacia, env: entornoDe({ socket, minutos }), stdio: 'pipe', ...aparte }), desde = Date.now();
  if (h.pid) vigilante?.abre(h.pid);
  const cuenta = contador(), registro = createWriteStream(`${dir}/agente.jsonl`); let corte = null, final = null, errores = '', resto = '', empezado = false, parando = null;
  // Primero se le pide que acabe, para que cuente lo que ha gastado; si no hace caso, se cierra a la fuerza.
  const parar = (motivo) => { corte ??= motivo; parando ??= (async () => { if (WINDOWS || h.exitCode !== null) return matarArbol(h.pid, { desde }); h.kill('SIGINT'); await new Promise((ok) => { const r = setTimeout(ok, 5000); h.on('exit', () => { clearTimeout(r); ok(); }); }); await matarArbol(h.pid, { desde }); })(); };
  const alCortar = () => parar('se interrumpió la pasada'); if (senal?.aborted) alCortar(); senal?.addEventListener('abort', alCortar);
  const reloj = setTimeout(() => parar(`se pasó de los ${minutos} minutos`), (minutos + margen) * 60000);
  h.stdin.on('error', () => {}); h.stdin.end(encargo); h.stderr.on('data', (x) => { errores = (errores + x).slice(-2000); });
  h.stdout.setEncoding('utf8').on('data', (x) => {
    registro.write(x); const lineas = (resto + x).split('\n'); resto = lineas.pop();
    for (const l of lineas) {
      let e; try { e = JSON.parse(l); } catch { continue; }
      cuenta.evento(e); if (e.type === 'result') final = e;
      if (e.type === 'system' && e.subtype === 'init' && !empezado) { empezado = true; const sobra = deMas(e); if (sobra.length) parar(`Claude Code no ha arrancado aislado (${sobra.join('; ')})`); else alEmpezar(e); }
    }
  });
  const codigo = await new Promise((ok) => { h.on('close', ok); h.on('exit', (c) => setTimeout(ok, 2000, c)); h.on('error', (e) => { errores += e.message; ok(-1); }); });
  clearTimeout(reloj); senal?.removeEventListener('abort', alCortar); await parando; if (h.pid) { await matarArbol(h.pid, { desde }); vigilante?.cierra(h.pid); }
  await new Promise((ok) => registro.end(ok)); rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); vigilante?.cierra(raiz);
  if (!corte && (codigo !== 0 || final?.is_error || !final)) corte = `Claude Code dice: ${String(final?.result ?? errores.trim() ?? '').replace(/\s+/g, ' ').slice(0, 400) || `código ${codigo}`}`;
  return { uso: cuenta.uso(), corte };
}
