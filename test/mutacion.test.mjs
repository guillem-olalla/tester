// ¿Los tests de los límites sirven de algo? Copia el repo a un sitio temporal, quita UN control y comprueba que el test
// que lo cubre falla. Si alguno sigue pasando sin su control, ese test no prueba nada y esto se pone en rojo.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { IP_FUERA } from './ayuda.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), LIM = 'sistema/motor/limites.mjs', NAV = 'sistema/motor/navegador.mjs', PAS = 'sistema/pasada.mjs', SER = 'sistema/servicio.mjs', PER = 'sistema/permisos.mjs', CIE = 'sistema/cierre.mjs';
const CONTROLES = [
  // [qué se quita, archivo, texto original, texto sin el control, archivo de test, test que tiene que fallar]
  ['solo direcciones locales', LIM, "if (!esLocal(url)) throw new Limite(`solo direcciones de esta máquina, no ${url.hostname}`);", '', 'limites', 'direcciones: solo valen'],
  ['solo http y https', LIM, "if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Limite(`solo se abre http o https, no ${url.protocol}`);", '', 'limites', 'protocolos'],
  ['rechazo al arrancar', PAS, '  exigirLocal(fabrica);\n', '', 'limites', 'al arrancar se rechaza'],
  ['topes obligatorios y con máximo', PAS, "if (!(conf.acciones > 0 && conf.acciones <= 2000 && conf.minutos > 0 && conf.minutos <= 240)) throw", 'if (false) throw', 'limites', 'al arrancar hacen falta topes'],
  ['rechazo en cada navegación', NAV, "const destino = exigirLocal(rellenar(url), p.url().startsWith('http') ? p.url() : this.base);", "const destino = new URL(rellenar(url), p.url().startsWith('http') ? p.url() : this.base);", 'limites', 'navegar hacia fuera'],
  ['bloqueo de peticiones', LIM, "if (!url) { res.writeHead(403, { 'x-tester': 'bloqueada' }); return res.end('Bloqueada por el tester: no es local'); }", 'if (!url) url = new URL(pet.url);', 'limites', 'la página no puede sacar nada: fetch', [['const url = this.#permitida(pet.url);', 'let url = this.#permitida(pet.url);']]],
  ['bloqueo de websockets', LIM, "if (!url) return cliente.end('HTTP/1.1 403 Forbidden\\r\\n\\r\\n');", 'if (!url) url = new URL(`https://${pet.url}`);', 'limites', 'la página no puede sacar nada: fetch', [['const url = this.#permitida(`https://${pet.url}`);', 'let url = this.#permitida(`https://${pet.url}`);']]],
  ['todo el tráfico por la puerta', NAV, 'this.navegador.newContext({ proxy: { server: this.puerta.direccion }, ', 'this.navegador.newContext({ ', 'limites', 'la página no puede sacar nada: fetch'],
  ['WebRTC sin salida', NAV, "\n    args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--webrtc-ip-handling-policy=disable_non_proxied_udp'] });", ' });', 'limites', 'WebRTC'],
  ['tope de acciones', LIM, 'if (this.gastadas + n > this.acciones) throw new Limite(`tope de acciones alcanzado (${this.acciones})`);', '', 'limites', 'tope de acciones'],
  ['tope de tiempo', LIM, 'if (Date.now() - this.inicio > this.ms) throw new Limite(`tope de tiempo alcanzado (${Math.round(this.ms / 1000)} s)`);', '', 'limites', 'tope de tiempo'],
  ['cada acción gasta', NAV, "this.tope.gastar(a === 'a_la_vez' ? (accion.acciones ?? []).length || 1 : 1);", '', 'limites', 'tope de acciones'],
  ['tope de acciones del cierre', CIE, 'new Tope({ acciones, ms: minutos * 60000 })', 'new Tope({ acciones: 1e9, ms: minutos * 60000 })', 'cierre', 'el cierre tiene su propio tope de acciones'],
  ['tope de tiempo del cierre', CIE, 'new Tope({ acciones, ms: minutos * 60000 })', 'new Tope({ acciones, ms: 1e9 })', 'cierre', 'el cierre tiene su propio tope de tiempo'],
  ['permisos del servicio', PER, "return ['--permission', ", "return []; return ['--permission', ", 'aislamiento', 'el servicio no puede leer el banco'],
  ['cada papel, solo sus órdenes', SER, "if (!ORDENES[papelDe(agente)].includes(orden)) throw", 'if (false) throw', 'servicio', 'cada papel solo puede pedir lo suyo'],
];
const copias = []; after(() => { for (const c of copias) rmSync(c, { recursive: true, force: true }); });

const correr = (dir, archivo, nombre) => new Promise((ok) => {
  const { NODE_TEST_CONTEXT, ...env } = process.env;           // si no, node:test cree que es un hijo suyo y no corre
  execFile(process.execPath, ['--test', `--test-name-pattern=${nombre}`, `test/${archivo}.test.mjs`], { cwd: dir, env, timeout: 90000 }, (e, salida) => ok({ codigo: e ? e.code ?? 1 : 0, salida, pasan: Number(/^# pass (\d+)/m.exec(salida)?.[1] ?? /pass (\d+)/.exec(salida)?.[1] ?? 0) }));
});
function copiar() {
  const dir = mkdtempSync(`${tmpdir()}/mutacion-`); copias.push(dir);
  for (const d of ['sistema', 'banco', 'referencias', 'medir', 'test', 'package.json']) cpSync(`${RAIZ}${d}`, `${dir}/${d}`, { recursive: true });
  symlinkSync(`${RAIZ}node_modules`, `${dir}/node_modules`);
  return dir;
}

test('sin quitar nada, esos mismos tests pasan en la copia', { timeout: 100000 }, async () => {
  const dir = copiar();
  const r = await Promise.all([...new Set(CONTROLES.map((c) => `${c[4]}|${c[5]}`))].map(async (k) => [k, await correr(dir, ...k.split('|'))]));
  for (const [k, x] of r) assert.ok(x.codigo === 0 && x.pasan >= 1, `${k} no pasa en la copia:\n${x.salida.slice(-1500)}`);
});
for (const [nombre, archivo, de, a, prueba, patron, mas = []] of CONTROLES) {
  const necesitaFuera = /WebRTC|sacar nada/.test(patron) && !IP_FUERA;
  test(`si se quita «${nombre}», su test falla`, { timeout: 100000, skip: necesitaFuera && 'esta máquina no tiene otra dirección' }, async () => {
    const dir = copiar(); let t = readFileSync(`${dir}/${archivo}`, 'utf8');
    for (const [x, y] of [[de, a], ...mas]) { assert.equal(t.split(x).length, 2, `el control ha cambiado de sitio: ${x.slice(0, 60)}`); t = t.replace(x, () => y); }
    writeFileSync(`${dir}/${archivo}`, t);
    const r = await correr(dir, prueba, patron);
    assert.notEqual(r.codigo, 0, `sin «${nombre}», el test «${patron}» sigue pasando`);
    assert.match(r.salida, /not ok|✖/, r.salida.slice(-800));
    assert.doesNotMatch(r.salida, /SyntaxError|ERR_MODULE_NOT_FOUND/, r.salida.slice(-1200));
  });
}
