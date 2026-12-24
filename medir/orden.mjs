// Lanza las pasadas de una ronda con la orden única, de una en una, y no enseña ningún aviso: solo si cada una ha terminado bien.
//   node medir/orden.mjs pasar <ronda> --revisado <sha> [--una]   lanza las que falten de esa ronda; con --una, solo la siguiente
//   node medir/orden.mjs anular <ronda> <motivo>                  anula la que se quedó a medias o parada, y la deja para repetir
//   node medir/orden.mjs aceptar <ronda>                          da por buena la que se quedó parada, si quien la mira dice que cuenta
//   node medir/orden.mjs estado                                   qué hay hecho y qué falta
// Las rondas y su orden están en RONDAS. Una ronda no empieza hasta que la anterior está corregida. Antes de lanzar se
// comprueba que sistema/ es el congelado y que las aplicaciones son las que se revisaron (--revisado).
// Al terminar cada pasada se decide con código si cuenta (`comoAcabo`), se audita y, si hay que anularla, se guarda en
// mediciones/anuladas/ con su motivo y se repite entera con otro nombre. Las reglas están en mediciones/README.md.
// Sale con 0 si ha hecho lo que tenía que hacer; con 2 si se ha acabado el uso; con 3 si tiene que mirarlo una persona.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { leerRegistro } from '../banco/rastro.mjs';
import { leerBanco, servir, variantes } from '../banco/fabrica.mjs';
import { PASADAS } from '../sistema/enlace.mjs';
import { auditarPasada, MODELO } from './auditar.mjs';
import { CorreoDentro, crearGuarda, MEDICIONES } from './guardar.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), leer = (f) => JSON.parse(readFileSync(f, 'utf8'));
export const CONGELADO = '0bfccee', TOPES = { acciones: 450, minutos: 60 };
const LA_RESERVA = ['panaderia-1', 'biblioteca-1'], EL_BANCO = ['web-1', 'web-2', 'movil-1', 'movil-2', 'saas-1', 'saas-2'];
export const RONDAS = { 'reserva-1': LA_RESERVA, 'reserva-2': LA_RESERVA, 'reserva-3': LA_RESERVA, 'banco-1': EL_BANCO };
const SEGUIDAS = 3;                                           // tantas anuladas seguidas no son mala suerte: se para

// Por qué se cortó, según lo que dijo Claude Code o la orden. Lo que no es de estos tres no se anula: cuenta como está.
const ES = {
  uso: /\b(usage|session|weekly|daily|hourly|5-hour|opus|spend(ing)?) limit\b|\bhit your\b.{0,20}\blimit|\blimit reached\b|out of (extra )?(usage|credits)|credit balance|rate.?limit|API Error: 429/i,
  sesion: /API Error: 40[13]\b|authentication|unauthorized|OAuth|not logged in|\/login\b|invalid api key/i,
  red: /API Error: 5\d\d|overloaded|internal server error|\bE(CONN\w+|TIMEDOUT|PIPE|AI_AGAIN|HOSTUNREACH|NETUNREACH)\b|ENOTFOUND|socket hang up|fetch failed|network error|connection (error|closed|refused|reset|lost)|unable to connect|(request|stream) (timed out|timeout)|stream (idle|ended|closed)/i,
};
const deQue = (t) => (ES.uso.test(t) ? 'uso' : ES.sesion.test(t) ? 'sesion' : ES.red.test(t) ? 'red' : null);
const NOMBRE = { uso: 'la cortó el límite de uso', sesion: 'la máquina perdió el inicio de sesión de Claude Code', red: 'la cortó la red' };

// Qué se hace con una pasada que ha terminado: { cuenta, tope?, corte? } · { anula: motivo, para? } · { mirar: motivo }.
// `salida` es lo que escribió la orden y `ultimo`, el último mensaje de Claude Code (su línea «result»).
export function comoAcabo({ informe, codigo, matada, salida = '', ultimo }) {
  const corto = (t) => String(t).replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!informe) {
    if (matada || codigo === 130) return { anula: 'la máquina la paró antes de acabar' };
    const dicho = /No se ha podido: ([^]*)/.exec(salida)?.[1] ?? '', q = deQue(dicho);         // lo demás de la salida cuenta los avisos: no se enseña
    return q ? { anula: `${NOMBRE[q]}: ${corto(dicho)}`, para: q !== 'red' && q } : { mirar: `terminó sin informe: ${corto(dicho) || `código ${codigo}`}` };
  }
  const a = informe.agente, corte = a.corte ?? null;
  if (corte?.startsWith('se interrumpió') || matada || codigo === 130) return { anula: 'la máquina la paró antes de acabar' };
  if (corte?.startsWith('Claude Code no ha arrancado aislado')) return { mirar: corto(corte) };
  // El límite de uso puede llegar como una respuesta normal y corta, sin marcar error.
  const texto = corte ?? (ultimo && String(ultimo.result ?? '').length < 200 && ES.uso.test(ultimo.result) ? `Claude Code dice: ${ultimo.result}` : null);
  if (texto?.startsWith('Claude Code dice:')) { const q = deQue(texto); if (q) return { anula: `${NOMBRE[q]}: ${corto(texto)}`, para: q !== 'red' && q }; }
  const roto = informe.fuera.find((f) => /^sin comprobar: (no se ha podido arrancar una copia|error del tester|se interrumpió)/.test(f.motivo));
  if (roto) return { mirar: `la comprobación no se pudo hacer entera: ${corto(roto.motivo)}` };
  const tope = a.acciones >= a.tope_acciones ? 'acciones' : a.minutos >= a.tope_minutos || corte?.startsWith('se pasó de los') ? 'tiempo' : null;
  return { cuenta: true, ...(tope && { tope }), ...(corte && { corte: corto(corte) }) };
}

export function comprobarCongelado(revisado) {
  const git = (...a) => spawnSync('git', ['-C', RAIZ, ...a], { encoding: 'utf8' }), igual = (sha, ...que) => git('diff', '--quiet', sha, '--', ...que).status === 0 && !git('status', '--porcelain', '--ignored', '--', ...que).stdout.trim();
  if (!igual(CONGELADO, 'sistema')) throw new Error(`sistema/ no es el de ${CONGELADO}`);
  if (!/^[0-9a-f]{7,40}$/.test(revisado ?? '')) throw new Error('di con --revisado el SHA que se revisó');
  if (!igual(revisado, 'banco/apps')) throw new Error(`las aplicaciones del banco no son las de ${revisado}`);
}

// Todo lo que toca el disco de una ronda. `carpeta`, `entorno`, `nombre` y `congelado` se cambian en los tests.
export function crearMedida({ carpeta = MEDICIONES, entorno = process.env, nombre = () => `p-${randomBytes(3).toString('hex')}`, congelado = comprobarCongelado, topes = TOPES, decir = console.log, guarda = crearGuarda({ carpeta }) } = {}) {
  const archivo = (r) => `${r}.pasadas.json`, hechas = (r) => (existsSync(`${carpeta}/${archivo(r)}`) ? leer(`${carpeta}/${archivo(r)}`) : {}), marca = `${PASADAS}en-curso.json`, enCurso = () => (existsSync(marca) ? leer(marca) : null);
  const faltan = (r) => { const h = new Set(Object.values(hechas(r))); return RONDAS[r].filter((v) => !h.has(v)); };
  const exigir = (r) => { if (!RONDAS[r]) throw new Error(`no conozco la ronda ${r}: ${Object.keys(RONDAS).join(', ')}`); };

  const viva = ({ pid, id }) => { try { return readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes(id); } catch { return false; } };
  const apuntar = ({ ronda, variante, id }) => { guarda.guardar(archivo(ronda), `${JSON.stringify({ ...hechas(ronda), [id]: variante }, null, 1)}\n`); rmSync(marca, { force: true }); };

  function anular({ ronda, variante, id }, motivo) {
    const dir = `${PASADAS}${id}`, tiene = existsSync(`${dir}/config.json`), estado = existsSync(`${dir}/estado.json`) ? leer(`${dir}/estado.json`) : null;
    guarda.guardar(`anuladas/${ronda}-${variante}-${id}.json`, `${JSON.stringify({ ronda, variante, pasada: id, motivo, auditoria: tiene ? auditarPasada(dir) : null, acciones: tiene ? leerRegistro(dir).length : 0,
      avisos: estado?.hallazgos.map(({ titulo, categoria, gravedad, esperado, ocurrido, guion, estado: e }) => ({ titulo, categoria, gravedad, esperado, ocurrido, guion, estado: e })) ?? [], vistos: estado?.vistos?.map(({ titulo, ocurrido }) => ({ titulo, ocurrido })) ?? [] }, null, 1)}\n`);
    rmSync(marca, { force: true }); decir(`${ronda} ${variante} ${id}: ANULADA, ${motivo}`);
  }

  // Una pasada entera, con la misma orden que usaría cualquiera. Lo que escribe se queda en pasadas/, sin enseñarlo.
  async function lanzar({ ronda, variante, id }, banco, fabrica) {
    const args = ['--fabrica', fabrica, '--descripcion', banco[variantes(banco)[variante].app].descripcion, '--modelo', MODELO, '--acciones', String(topes.acciones), '--minutos', String(topes.minutos), '--id', id];
    mkdirSync(PASADAS, { recursive: true }); decir(`${ronda} ${variante} ${id}: empieza, ${new Date().toISOString()}`);
    const h = spawn(process.execPath, [`${RAIZ}sistema/probar.mjs`, ...args], { env: entorno, stdio: ['ignore', 'pipe', 'pipe'] }), papel = createWriteStream(`${PASADAS}${id}.salida.txt`); let salida = '', parar = false;
    writeFileSync(marca, JSON.stringify({ ronda, variante, id, pid: h.pid }));
    for (const x of [h.stdout, h.stderr]) x.setEncoding('utf8').on('data', (t) => { salida = (salida + t).slice(-20000); papel.write(t); });
    const seguir = (s) => () => { parar = true; h.kill(s); }, oyentes = ['SIGINT', 'SIGTERM'].map((s) => [s, seguir(s)]); for (const [s, f] of oyentes) process.on(s, f);
    const [codigo, matada] = await new Promise((ok) => { h.on('close', (c, s) => ok([c, s])); h.on('error', () => ok([-1, null])); });
    for (const [s, f] of oyentes) process.off(s, f); await new Promise((ok) => papel.end(ok));
    const dir = `${PASADAS}${id}`, json = (f) => { try { return leer(`${dir}/${f}`); } catch { return null; } };
    const ultimo = existsSync(`${dir}/agente.jsonl`) ? readFileSync(`${dir}/agente.jsonl`, 'utf8').split('\n').filter((l) => l.includes('"type":"result"')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).findLast((l) => l?.type === 'result') : null;
    return { ...comoAcabo({ informe: json('informe.json'), codigo, matada, salida, ultimo }), parar, dir };
  }

  async function pasar(ronda, { revisado, una = false } = {}) {
    exigir(ronda); congelado(revisado);
    const previa = Object.keys(RONDAS)[Object.keys(RONDAS).indexOf(ronda) - 1]; if (previa && !existsSync(`${carpeta}/${previa}.json`)) throw new Error(`antes va ${previa}, y no está corregida`);
    const colgada = enCurso(); if (colgada?.mirar) throw new Error(`la pasada ${colgada.id} está parada y hay que mirarla: ${colgada.mirar}`);
    if (colgada) { if (colgada.ronda !== ronda) throw new Error(`hay una pasada a medias de ${colgada.ronda}`); if (viva(colgada)) throw new Error(`la pasada ${colgada.id} sigue en marcha`); if (existsSync(`${PASADAS}${colgada.id}/informe.json`)) throw new Error(`la pasada ${colgada.id} acabó y no se llegó a apuntar: mira por qué y di «aceptar» o «anular»`); anular(colgada, 'se paró la máquina a mitad'); }
    const banco = await leerBanco(), f = await servir(banco, RONDAS[ronda]); let anuladas = 0;
    try {
      for (let v; (v = faltan(ronda)[0]);) {
        const p = { ronda, variante: v, id: nombre() }, r = await lanzar(p, banco, f.direcciones[v]);
        if (r.mirar) { writeFileSync(marca, JSON.stringify({ ...p, mirar: r.mirar })); decir(`${ronda} ${v} ${p.id}: PARADA, hay que mirarla: ${r.mirar}`); return 3; }
        const a = r.anula ? null : auditarPasada(r.dir), motivo = r.anula ?? (a.anulada ? `la anuló el auditor: ${a.fuera[0]}` : null);
        if (motivo) { anular(p, motivo); if (r.para || r.parar) return r.para === 'uso' ? 2 : 3; if (++anuladas >= SEGUIDAS) { decir(`van ${anuladas} anuladas seguidas: hay que mirarlo`); return 3; } continue; }
        anuladas = 0; apuntar(p);
        decir(`${ronda} ${v} ${p.id}: terminada${r.tope ? `, llegó a su tope de ${r.tope}` : ''}${r.corte ? `, con un corte que no la anula: ${r.corte}` : ''}, ${new Date().toISOString()}`);
        if (una || r.parar) break;
      }
    } finally { await f.cerrar(); }
    const quedan = faltan(ronda); decir(quedan.length ? `faltan en ${ronda}: ${quedan.join(', ')}` : `${ronda} tiene todas sus pasadas: toca corregirla`); return 0;
  }
  const estado = () => Object.keys(RONDAS).map((r) => `${r}: ${RONDAS[r].length - faltan(r).length} de ${RONDAS[r].length}${existsSync(`${carpeta}/${r}.json`) ? ', corregida' : ''}`).concat(enCurso() ? [`a medias: ${enCurso().id}${enCurso().mirar ? `, ${enCurso().mirar}` : ''}`] : []).join('\n');
  const deAhora = (ronda) => { const p = enCurso(); if (p?.ronda !== ronda || viva(p)) throw new Error('no hay ninguna pasada a medias en esa ronda, o sigue en marcha'); return p; };
  return { pasar, estado, faltan,
    anularLaDeAhora(ronda, motivo) { if (!motivo?.trim()) throw new Error('falta el motivo'); anular(deAhora(ronda), motivo); },
    aceptarLaDeAhora(ronda) { const p = deAhora(ronda); if (!existsSync(`${PASADAS}${p.id}/informe.json`)) throw new Error('no tiene informe: no se puede corregir'); const a = auditarPasada(`${PASADAS}${p.id}`); if (a.anulada) throw new Error(`el auditor la anula: ${a.fuera[0]}`); apuntar(p); decir(`${ronda} ${p.variante} ${p.id}: aceptada`); } };
}

async function main([que, ronda, ...resto]) {
  const m = crearMedida(), op = (n) => resto[resto.indexOf(n) + 1];
  if (que === 'pasar') { process.exitCode = await m.pasar(ronda, { revisado: resto.includes('--revisado') ? op('--revisado') : undefined, una: resto.includes('--una') }); return; }
  if (que === 'anular') return m.anularLaDeAhora(ronda, resto.join(' '));
  if (que === 'aceptar') return m.aceptarLaDeAhora(ronda);
  if (que === 'estado') return console.log(m.estado());
  console.log('órdenes: pasar, anular, aceptar, estado');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(`${e instanceof CorreoDentro ? 'PARA: ' : 'No se ha podido: '}${e.message}`); process.exit(3); });
