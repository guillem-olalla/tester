#!/usr/bin/env node
// Todo con una orden: arranca las copias, lanza el agente, comprueba sus avisos, escribe el informe y lo cierra todo, también
// si algo falla o se interrumpe. El camino manual, paso a paso, es pasada.mjs.
const USO = `Con una carpeta y la orden que arranca la aplicación:
  node sistema/probar.mjs --carpeta ../mi-app --orden "npm start"
Con tu propia fábrica de copias (una dirección que arranca una y devuelve {"url":…}):
  node sistema/probar.mjs --fabrica http://127.0.0.1:3999/nueva --descripcion "Para qué sirve"

  --descripcion <texto>   para qué sirve la aplicación: es lo único que se le cuenta al agente. Si falta, la del package.json
  --modelo <nombre>       el modelo del agente: un alias (opus, sonnet, haiku) o un nombre completo. Por defecto, opus
  --acciones <n>          tope de acciones del agente. Por defecto, 450
  --minutos <n>           tope de tiempo del agente. Por defecto, 60
  --variables <archivo>   variables de entorno de prueba para la aplicación, con el formato NOMBRE=valor
  --datos <carpeta>       archivos de prueba que se ponen encima de cada copia
  --puertos <lista>       otros puertos de esta máquina que necesite la aplicación, como --puertos 4000,5000. Por defecto,
                          ninguno: el navegador solo abre la copia
  --arranque <segundos>   cuánto se espera a que arranque una copia. Por defecto, 60
  --id <nombre>           el nombre de la pasada, que es su carpeta dentro de pasadas/

La aplicación tiene que escuchar en el puerto de la variable PORT. Si no la mira, pon {puerto} en la orden:
  --orden "npx vite --port {puerto}"`;
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { lanzarAgente, MODELO, versionDeClaude } from './agente.mjs';
import { cerrarPasada, TOPE } from './cierre.mjs';
import { pedirCopia } from './copia.mjs';
import { crearFabrica } from './copias.mjs';
import { PASADAS, socketDe, WINDOWS } from './enlace.mjs';
import { avisoPuertos, esLocal } from './motor/limites.mjs';
import { arrancarServicio, configurar, encargo, pedir } from './pasada.mjs';
import { aparte, crearVigilante, matarArbol } from './procesos.mjs';

export const AVISO = `ATENCIÓN: el agente borra, rompe y escribe cualquier cosa en la aplicación. No puede apuntar a datos reales:
ni a una base de datos, ni a una API, ni a una cuenta de verdad. Las copias no llevan tus .env ni tus variables de
entorno, pero todo lo demás de la carpeta se copia, también un archivo de claves con otro nombre, como un JSON de
credenciales, y la aplicación lo usará. Lo mismo si el código trae escrita la dirección de un servicio real.`;

const OPCIONES = Object.fromEntries(['carpeta', 'orden', 'fabrica', 'descripcion', 'modelo', 'acciones', 'minutos', 'variables', 'datos', 'arranque', 'puertos', 'id'].map((x) => [x, { type: 'string' }]));
export function leerOpciones(args) {
  const { values: op } = parseArgs({ args, options: { ...OPCIONES, ayuda: { type: 'boolean' }, help: { type: 'boolean' } } });
  if (op.ayuda || op.help || !args.length) return { ayuda: true };
  if (Boolean(op.fabrica) === Boolean(op.carpeta)) throw new Error('di de dónde salen las copias: --carpeta con --orden, o --fabrica');
  if (op.fabrica) for (const x of ['orden', 'variables', 'datos', 'arranque']) if (op[x] !== undefined) throw new Error(`--${x} va con --carpeta, no con --fabrica`);
  if (op.arranque !== undefined && !(Number(op.arranque) >= 1 && Number(op.arranque) <= 600)) throw new Error('--arranque va de 1 a 600 segundos');
  if (op.modelo !== undefined && !/^[\w.:/@[\]-]+$/.test(op.modelo)) throw new Error('ese nombre de modelo no vale');
  return op;
}
const deSuPaquete = (carpeta) => { try { return JSON.parse(readFileSync(path.join(carpeta, 'package.json'), 'utf8')).description; } catch { return ''; } };
export function leerVariables(archivo) { if (!existsSync(archivo)) throw new Error(`no existe el archivo de --variables: ${archivo}`); return { ...parseEnv(readFileSync(archivo, 'utf8')) }; }
// Las variables de prueba que llevan a otra máquina, sin enseñar su valor, que puede traer una contraseña.
export const lejanas = (variables) => Object.entries(variables).flatMap(([k, v]) => { let u; try { u = new URL(v); } catch { return []; } return u.hostname && !esLocal(u) ? [`${k} (${u.hostname})`] : []; });

const num = (n) => n.toLocaleString('es-ES'), dosCifras = (n) => String(n).padStart(2, '0');
const nombreDeHoy = (d = new Date()) => `prueba-${d.getFullYear()}${dosCifras(d.getMonth() + 1)}${dosCifras(d.getDate())}-${[d.getHours(), d.getMinutes(), d.getSeconds()].map(dosCifras).join('')}`;

export async function probar(op, { decir = console.log, senal } = {}) {
  const variables = op.variables ? leerVariables(op.variables) : {}, modelo = op.modelo ?? MODELO, id = op.id ?? nombreDeHoy(), dir = `${PASADAS}${id}`;
  const descripcion = op.descripcion ?? ((op.carpeta && deSuPaquete(op.carpeta)) || 'Una aplicación web. Mira en su portada para qué sirve.');
  const tope = { ...(op.acciones && { acciones: op.acciones }), ...(op.minutos && { minutos: op.minutos }), ...(op.puertos && { puertos: op.puertos }) };
  const conf = configurar({ id, fabrica: op.fabrica ?? 'http://127.0.0.1/', descripcion, ...tope });   // antes de arrancar nada, que los topes valgan
  if (existsSync(dir)) throw new Error(`ya existe una pasada que se llama ${id}`);
  const version = await versionDeClaude(), cierres = [], interrumpida = () => senal?.aborted;
  decir(`${AVISO}\n`);
  for (const x of lejanas(variables)) decir(`OJO: la variable de prueba ${x} lleva a otra máquina. Si eso es de verdad, para ahora.\n`);
  if (conf.puertos.length) decir(`OJO: el navegador también podrá abrir ${conf.puertos.length === 1 ? 'el puerto' : 'los puertos'} ${conf.puertos.join(', ')} de esta máquina. Lo que haya ahí no es una copia: el agente puede cambiarlo o borrarlo.\n`);
  try {
    const vigilante = crearVigilante(); cierres.push(() => vigilante.fin());
    if (op.carpeta) {
      const f = await crearFabrica({ carpeta: op.carpeta, orden: op.orden, variables, datos: op.datos, arranque: Number(op.arranque ?? 60), vigilante }); cierres.push(() => f.cerrar()); conf.fabrica = f.url;
      const cortar = () => f.cerrar(); senal?.addEventListener('abort', cortar); cierres.push(() => senal?.removeEventListener('abort', cortar));
      const c = await f.nueva(); await f.cerrarCopia(c.id);       // si no arranca, que se sepa antes de gastar nada
      if (c.fuera.length) decir(`No se copia: ${c.fuera.slice(0, 8).join(', ')}${c.fuera.length > 8 ? ` y ${c.fuera.length - 8} más` : ''}. Si la aplicación necesita variables, dáselas de prueba con --variables.\n`);
    } else await (await pedirCopia(op.fabrica).catch((e) => { throw new Error(`la fábrica no da una copia: ${e.message}`); })).soltar();
    if (interrumpida()) return { interrumpida: true };

    decir(`Aplicación: ${descripcion}\nModelo: ${modelo}, con Claude Code ${version}\nTopes del agente: ${conf.acciones} acciones y ${conf.minutos} minutos\nTopes de la comprobación, que no usa modelo: ${TOPE.acciones} acciones y ${TOPE.minutos} minutos\n`);
    mkdirSync(`${dir}/capturas`, { recursive: true }); writeFileSync(`${dir}/config.json`, JSON.stringify(conf, null, 1));
    const socket = socketDe(PASADAS, id), s = arrancarServicio(socket, { stdio: ['ignore', 'pipe', 'inherit'], ...aparte }), desde = Date.now(); vigilante.abre(s.pid);
    const parado = new Promise((ok) => s.on('exit', ok));
    cierres.push(async () => { await matarArbol(s.pid, { plazo: 5000, desde }); await parado; vigilante.cierra(s.pid); if (!WINDOWS) rmSync(socket, { force: true }); });
    await new Promise((ok, mal) => { let t = ''; s.stdout.on('data', (x) => { t += x; if (t.includes('listo')) ok(); }); parado.then((c) => mal(new Error(`el servicio no ha arrancado (código ${c})`))); });

    const estado = () => { try { return JSON.parse(readFileSync(`${dir}/estado.json`, 'utf8')); } catch { return null; } }, gastadas = (e) => Object.values(e?.gastadas ?? {}).reduce((a, b) => a + b, 0);
    let dicho = -1; const cadaPoco = setInterval(() => { const e = estado(), n = gastadas(e); if (e && n !== dicho) { dicho = n; decir(`  ${n} acciones de ${conf.acciones} · ${e.hallazgos.length} avisos`); } }, 30000);
    let r;
    try {
      r = await lanzarAgente({ encargo: encargo(id, 'solo'), pasada: id, dir, modelo, minutos: conf.minutos, socket, senal, vigilante,
        alEmpezar: (e) => decir(`El agente ha empezado, con ${e.model}.${e.apiKeySource && e.apiKeySource !== 'none' ? ` Ojo: paga la clave de ${e.apiKeySource}, no tu suscripción.` : ''}`) });
    } finally { clearInterval(cadaPoco); }
    await pedir('cerrar', id, undefined, {}, socket).catch(() => {});    // que suelte los navegadores y la copia del agente

    const t = r.uso.tokens, gasto = t ? `Tokens del agente: ${r.uso.minimo ? 'al menos ' : ''}${num(t.nuevos)} nuevos, ${num(t.salida)} de salida y ${num(t.releidos)} releídos` : `Tokens del agente: no se saben, ${r.uso.falta}`;
    if (!estado()) { decir(gasto); if (interrumpida()) return { interrumpida: true }; throw new Error(`el agente no ha llegado a usar la aplicación. ${r.corte ?? 'Terminó sin hacer nada'}`); }
    if (r.corte) decir(`El agente no ha terminado: ${r.corte}.`);
    if (!interrumpida()) decir('Comprobando cada aviso tres veces, sin modelo…');
    const i = await cerrarPasada({ dir, uso: r.uso, corte: r.corte ?? undefined, senal });
    decir(`\nFallos que se repiten tres de tres: ${i.fallos.length}\nVistos y no repetidos: ${i.vistos.length}\nAvisos que se quedan fuera, con su motivo: ${i.fuera.length}\n${gasto}${i.puertos_bloqueados.length ? `\n${avisoPuertos(i.puertos_bloqueados)}.` : ''}\nInforme: ${path.resolve(dir, 'informe.md')}`);
    return { informe: i, dir, corte: r.corte, interrumpida: interrumpida() };
  } catch (e) { if (interrumpida()) return { interrumpida: true }; throw e; } finally { for (const c of cierres.reverse()) try { await c(); } catch (e) { decir(`Al cerrar: ${e.message}`); } }
}

async function main(args) {
  const op = leerOpciones(args); if (op.ayuda) return console.log(USO);
  const corte = new AbortController();
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', ...(WINDOWS ? ['SIGBREAK'] : [])]) process.on(s, () => {
    if (corte.signal.aborted) process.exit(130);               // a la segunda no se espera: recoge el vigilante
    console.log('\nCerrando. Lo que el agente haya apuntado sale en el informe, sin comprobar…'); corte.abort();
  });
  const r = await probar(op, { senal: corte.signal });
  process.exitCode = r.interrumpida ? 130 : r.corte ? 1 : 0;
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2)).catch((e) => { console.error(`No se ha podido: ${e.message}`); process.exitCode = 1; });
