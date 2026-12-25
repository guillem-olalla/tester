// ¿Los tests de los límites sirven de algo? Copia el repo a un sitio temporal, quita UN control y comprueba que el test
// que lo cubre falla. Si alguno sigue pasando sin su control, ese test no prueba nada y esto se pone en rojo.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { SIN_CLAUDE } from './api-falsa.mjs';
import { IP_FUERA } from './ayuda.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), LIM = 'sistema/motor/limites.mjs', NAV = 'sistema/motor/navegador.mjs', PAS = 'sistema/pasada.mjs', SER = 'sistema/servicio.mjs', PER = 'sistema/permisos.mjs', CIE = 'sistema/cierre.mjs';
const COP = 'sistema/copias.mjs', PRO = 'sistema/procesos.mjs', VIG = 'sistema/vigilante.mjs', AGE = 'sistema/agente.mjs', POR = 'sistema/portero.mjs', PRB = 'sistema/probar.mjs', WINDOWS = process.platform === 'win32';
const CLAUDE = { no: SIN_CLAUDE };                             // el test que lo cubre lanza el Claude Code instalado
const CONTROLES = [
  // [qué se quita, archivo, texto original, texto sin el control, archivo de test, test que tiene que fallar, más cambios, { no: por qué no se puede aquí }]
  ['solo direcciones locales', LIM, "if (!esLocal(url)) throw new Fuera(`solo direcciones de esta máquina, no ${url.hostname}`);", '', 'limites', 'direcciones: solo valen'],
  ['solo http y https', LIM, "if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Fuera(`solo se abre http o https, no ${url.protocol}`);", '', 'limites', 'protocolos'],
  ['rechazo al arrancar', PAS, '  exigirLocal(fabrica);\n', '', 'limites', 'al arrancar se rechaza'],
  ['topes obligatorios y con máximo', PAS, "if (!(conf.acciones > 0 && conf.acciones <= 2000 && conf.minutos > 0 && conf.minutos <= 240)) throw", 'if (false) throw', 'limites', 'al arrancar hacen falta topes'],
  ['solo la copia, no toda la máquina', LIM, '    if (this.admite(url)) return url;\n', '    return url;\n', 'limites', 'el navegador no llega a otra aplicación'],
  ['la comprobación final tampoco sale de la copia', LIM, '    if (this.admite(url)) return url;\n', '    return url;\n', 'cierre', 'la comprobación final tampoco sale'],
  ['los puertos añadidos, solo esos', LIM, 'misma && this.puertos.has(puerto)', 'misma && this.puertos.size', 'limites', 'con --puertos sí se llega'],
  ['sin copia no pasa nada', LIM, 'Boolean(this.copia && puerto', 'Boolean(!this.copia || puerto', 'limites', 'la copia vale con sus tres nombres'],
  ['los puertos bloqueados se dicen', LIM, '    if (LA_MISMA.has(url.hostname)) this.alBloquear(puertoDe(url));\n', '', 'cierre', 'la comprobación final tampoco sale'],
  ['una sesión que no se abre no deja nada', NAV, 'catch (e) { await this.cerrar(); throw e; }', 'catch (e) { throw e; }', 'limites', 'si la sesión no se llega a abrir'],
  ['rechazo en cada navegación', NAV, "const destino = this.puerta.exigir(rellenar(url), aqui);", "const destino = new URL(rellenar(url), aqui);", 'limites', 'navegar hacia fuera'],
  ['bloqueo de peticiones', LIM, "if (!url) { res.writeHead(403, { 'x-tester': 'bloqueada' }); return res.end('Bloqueada por el tester: no es la copia que se prueba'); }", 'if (!url) url = new URL(pet.url);', 'limites', 'la página no puede sacar nada: fetch', [['const url = this.#permitida(pet.url);', 'let url = this.#permitida(pet.url);']]],
  ['bloqueo de websockets', LIM, "if (!url) return cliente.end('HTTP/1.1 403 Forbidden\\r\\n\\r\\n');", 'if (!url) url = new URL(`https://${pet.url}`);', 'limites', 'la página no puede sacar nada: fetch', [['const url = this.#permitida(`https://${pet.url}`);', 'let url = this.#permitida(`https://${pet.url}`);']]],
  ['todo el tráfico por la puerta', NAV, 'this.navegador.newContext({ proxy: { server: this.puerta.direccion }, ', 'this.navegador.newContext({ ', 'limites', 'la página no puede sacar nada: fetch'],
  ['WebRTC sin salida', NAV, "\n    args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--webrtc-ip-handling-policy=disable_non_proxied_udp'] });", ' });', 'limites', 'WebRTC'],
  ['tope de acciones', LIM, 'if (this.gastadas + n > this.acciones) throw new Limite(`tope de acciones alcanzado (${this.acciones})`);', '', 'limites', 'tope de acciones'],
  ['tope de tiempo', LIM, 'if (Date.now() - this.inicio > this.ms) throw new Limite(`tope de tiempo alcanzado (${Math.round(this.ms / 1000)} s)`);', '', 'limites', 'tope de tiempo'],
  ['cada acción gasta', NAV, "this.tope.gastar(a === 'a_la_vez' ? (accion.acciones ?? []).length || 1 : 1);", '', 'limites', 'tope de acciones'],
  ['tope de acciones del cierre', CIE, 'new Tope({ acciones, ms: minutos * 60000 })', 'new Tope({ acciones: 1e9, ms: minutos * 60000 })', 'cierre', 'el cierre tiene su propio tope de acciones'],
  ['tope de tiempo del cierre', CIE, 'new Tope({ acciones, ms: minutos * 60000 })', 'new Tope({ acciones, ms: 1e9 })', 'cierre', 'el cierre tiene su propio tope de tiempo'],
  ['el correo de la cuenta no sale en el informe', CIE, 'const informe = sinCorreo(entero, correos);', 'const informe = entero;', 'cierre', 'el correo de la cuenta no sale'],
  ['permisos del servicio', PER, "return ['--permission', ", "return []; return ['--permission', ", 'aislamiento', 'el servicio no puede leer el banco'],
  ['cada papel, solo sus órdenes', SER, "if (!ORDENES[papelDe(agente)].includes(orden)) throw", 'if (false) throw', 'servicio', 'cada papel solo puede pedir lo suyo'],
  ['las esperas tienen un máximo y se dice', NAV, ' && v <= ESPERA_MAX))', '))', 'motor', 'esperar y plazo llegan'],
  ['la captura de lo visto, solo de las suyas', SER, "if (!/^[\\w-]+\\.png$/.test(archivo) || !existsSync(`${p.dir}/capturas/${archivo}`)) throw", 'if (false) throw', 'servicio', 'lo visto y no repetido va aparte'],
  ['una copia sin uso se suelta', SER, 'finally { await copia.soltar(); }', 'finally { }', 'servicio', 'si la fábrica sabe cerrar una copia'],
  ['sin archivos .env', COP, 'secreto(nombre) || ', '', 'copias', 'un .env no llega a la copia'],
  ['sin enlaces que salgan de la carpeta', COP, 'if (!dentro(real)) {', 'if (false) {', 'copias', 'un enlace que lleva fuera'],
  ['sin las variables de la persona', COP, 'HEREDADAS.includes(WINDOWS ? k.toUpperCase() : k)', 'true', 'copias', 'la aplicación no recibe las variables'],
  ['si otro coge el puerto, se prueba con otro', COP, 'if (!e.puertoDeOtro || !otras) throw e;', 'throw e;', 'copias', 'si otro coge el puerto antes'],
  ['solo tres reintentos', COP, 'const REINTENTOS = 3;', 'const REINTENTOS = 6;', 'copias', 'se reintenta tres veces y no más'],
  ['solo se reintenta por el puerto', COP, 'Boolean(fin) && !cerrada && await ocupado(puerto)', 'true', 'copias', 'si la aplicación falla por otra causa'],
  ['no se usa un puerto donde ya contesta alguien', COP, 'if (!await ocupado(p)) return p;', 'return p;', 'copias', 'un puerto donde ya contesta alguien'],
  ['los hijos de una copia también se cierran', PRO, ...(WINDOWS ? ['  return [...suyos.keys()];', '  return [...suyos.keys()].filter((x) => x === raiz);'] : ['  return [...suyos];', '  return [...suyos].filter((x) => x === raiz);']), 'copias', 'una copia sin uso se cierra con sus hijos'],
  ['no se cierra a quien reutiliza un número', PRO, 'el && el.nacido <= desde + 100', 'el', 'copias', 'en Windows se sigue a los hijos'],
  ['el vigilante cierra lo que quede', VIG, "await Promise.all([...abiertos].filter(([x]) => typeof x === 'number').map(([x, desde]) => matarArbol(x, { desde })));", '', 'copias', 'si matan de golpe a quien lanzó las copias'],
  ['el portero', POR, 'const vale = Boolean(pasada && agente && capturas) && decidir(JSON.parse(t), { pasada, agente, capturas });', 'const vale = true;', 'agente', 'el agente no puede leer archivos', [], CLAUDE],
  ['si el portero falla, se deniega', AGE, ", onFailure: 'block'", '', 'agente', 'si el portero no puede contestar', [], CLAUDE],
  ['los ajustes de la persona no se leen', AGE, "'--restricted', ", '', 'agente', 'al agente no le llega nada', [], CLAUDE],
  ['solo dos herramientas', AGE, "'--tools', HERRAMIENTAS.join(','), ", '', 'agente', 'al agente no le llega nada', [], CLAUDE],
  ['sin servidores MCP', AGE, "'--strict-mcp-config', ", '', 'agente', 'aunque se leyeran los ajustes', [], CLAUDE],
  ['sin skills', AGE, " '--disable-slash-commands',", '', 'agente', 'al agente no le llega nada', [], CLAUDE],
  ['sin CLAUDE.md', AGE, "CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', ", '', 'agente', 'aunque se leyeran los ajustes', [], CLAUDE],
  ['sin permisos de más', AGE, "'dontAsk', '--permission-prompts'", "'acceptEdits', '--permission-prompts'", 'agente', 'al agente no le llega nada', [], CLAUDE],
  ['si arranca con algo de más, no se sigue', AGE, "sobra('servidores MCP', (inicio.mcp_servers ?? []).map((x) => x.name));", '', 'agente', 'si Claude Code arranca con algo de más'],
  ['tope de tiempo del agente', AGE, '(minutos + margen) * 60000)', '1e8)', 'agente', 'si se pasa del tiempo', [], CLAUDE],
  ['al interrumpir se recoge', PRB, "for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', ...(WINDOWS ? ['SIGBREAK'] : [])])", 'for (const s of [])', 'agente', 'si se interrumpe no queda nada', [], { no: SIN_CLAUDE || (WINDOWS && 'Node no puede mandar un Ctrl+C en Windows') }],
];
const copias = []; after(() => { for (const c of copias) borrar(c); });
const borrar = (c) => rmSync(c, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

const correr = (dir, archivo, nombre) => new Promise((ok) => {
  const { NODE_TEST_CONTEXT, ...env } = process.env;           // si no, node:test cree que es un hijo suyo y no corre
  execFile(process.execPath, ['--test', `--test-name-pattern=${nombre}`, `test/${archivo}.test.mjs`], { cwd: dir, env, timeout: 90000 }, (e, salida) => ok({ codigo: e ? e.code ?? 1 : 0, salida, pasan: Number(/^# pass (\d+)/m.exec(salida)?.[1] ?? /pass (\d+)/.exec(salida)?.[1] ?? 0) }));
});
function copiar() {
  const dir = mkdtempSync(`${tmpdir()}/mutacion-`); copias.push(dir);
  // node_modules va copiada y no enlazada: el servicio no puede leer lo que está fuera de su carpeta.
  for (const d of ['sistema', 'banco', 'referencias', 'medir', 'test', 'package.json', 'node_modules']) cpSync(`${RAIZ}${d}`, `${dir}/${d}`, { recursive: true });
  return dir;
}

test('sin quitar nada, esos mismos tests pasan en la copia', { timeout: 400000 }, async () => {
  const dir = copiar(), r = [];
  const cuales = [...new Set(CONTROLES.filter((c) => !c[7]?.no).map((c) => `${c[4]}|${c[5]}`))];
  await Promise.all([0, 1, 2].map(async () => { while (cuales.length) { const k = cuales.shift(); r.push([k, await correr(dir, ...k.split('|'))]); } }));
  for (const [k, x] of r) assert.ok(x.codigo === 0 && x.pasan >= 1, `${k} no pasa en la copia:\n${x.salida.slice(-1500)}`);
});
describe('quitando cada control', { concurrency: 3 }, () => { for (const [nombre, archivo, de, a, prueba, patron, mas = [], { no } = {}] of CONTROLES) {
  const necesitaFuera = /WebRTC|sacar nada/.test(patron) && !IP_FUERA;
  test(`si se quita «${nombre}», su test falla`, { timeout: 100000, skip: no || (necesitaFuera && 'esta máquina no tiene otra dirección') }, async () => {
    const dir = copiar(); let t = readFileSync(`${dir}/${archivo}`, 'utf8');
    for (const [x, y] of [[de, a], ...mas]) { assert.equal(t.split(x).length, 2, `el control ha cambiado de sitio: ${x.slice(0, 60)}`); t = t.replace(x, () => y); }
    writeFileSync(`${dir}/${archivo}`, t);
    const r = await correr(dir, prueba, patron); borrar(dir);
    assert.notEqual(r.codigo, 0, `sin «${nombre}», el test «${patron}» sigue pasando`);
    assert.match(r.salida, /not ok|✖/, r.salida.slice(-800));
    assert.doesNotMatch(r.salida, /SyntaxError|ERR_MODULE_NOT_FOUND/, r.salida.slice(-1200));
  });
} });
