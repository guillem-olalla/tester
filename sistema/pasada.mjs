#!/usr/bin/env node
// Lo que usa quien dirige una pasada (Guillem o la sesión que él lanza). Los agentes no lo usan.
//   node sistema/pasada.mjs servicio                       arranca el servicio con sus permisos (déjalo en segundo plano)
//   node sistema/pasada.mjs nueva <id> --fabrica <url> --descripcion <texto> [--acciones 450] [--minutos 60] [--modo sistema|solo]
//   node sistema/pasada.mjs encargo <id> <agente>          el texto exacto con el que se lanza cada subagente
//   node sistema/pasada.mjs medir <id>                     las mediciones sin modelo, con el mapa ya hecho
//   node sistema/pasada.mjs estado <id>                    por dónde va
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { exigirLocal } from './motor/limites.mjs';
import { permisos, SISTEMA } from './permisos.mjs';

export const PASADAS = process.env.TESTER_PASADAS ?? fileURLToPath(new URL('../pasadas/', import.meta.url));
export const PARTES = { 'rompedor-1': 'funciones', 'rompedor-2': 'estado', 'rompedor-3': 'pantalla' };
// Cómo se reparte el tope entre papeles. Lo que sobra de uno queda para el validador, que no tiene parte propia: comprueba cada aviso tres veces.
const REPARTO = { explorador: 0.12, medidor: 0.11, 'rompedor-1': 0.2, 'rompedor-2': 0.2, 'rompedor-3': 0.1 };

export function configurar({ id, fabrica, descripcion, acciones = 450, minutos = 60, modo = 'sistema' }) {
  if (!/^[\w-]{4,60}$/.test(id ?? '')) throw new Error('el identificador lleva de 4 a 60 letras, números o guiones');
  exigirLocal(fabrica);
  if (!descripcion?.trim()) throw new Error('falta la descripción: para qué sirve la aplicación');
  const conf = { id, fabrica, descripcion, acciones: Number(acciones), minutos: Number(minutos), modo };
  if (!(conf.acciones > 0 && conf.acciones <= 2000 && conf.minutos > 0 && conf.minutos <= 240)) throw new Error('el tope va de 1 a 2000 acciones y de 1 a 240 minutos');
  if (modo === 'sistema') { conf.partes = PARTES; conf.reparto = Object.fromEntries(Object.entries(REPARTO).map(([k, v]) => [k, Math.floor(conf.acciones * v)])); }
  return conf;
}

export const encargo = (id, agente) => `Eres un agente del tester. Trabajas solo con este comando, por Bash: node ${SISTEMA}t.mjs <orden> ${id} ${agente}, con el JSON por la entrada (<<'FIN' … FIN), un comando por llamada y sin tuberías ni nada más. Empieza por la orden «papel» y haz lo que dice. No leas archivos, no busques el código y no uses ninguna otra herramienta (solo Read para ver tus propias capturas): si lo haces, la pasada se anula.`;

export const pedir = (orden, pasada, agente, datos = {}) => new Promise((ok, mal) => {
  const p = http.request({ socketPath: process.env.TESTER_SOCKET ?? `${PASADAS}tester.sock`, method: 'POST' }, (r) => { let t = ''; r.setEncoding('utf8'); r.on('data', (x) => { t += x; }); r.on('end', () => ok(t)); });
  p.on('error', mal); p.end(JSON.stringify({ orden, pasada, agente, datos }));
});

async function main([que, id, ...resto]) {
  const op = Object.fromEntries(resto.flatMap((x, i) => (x.startsWith('--') ? [[x.slice(2), resto[i + 1]]] : [])));
  if (que === 'servicio') {
    mkdirSync(`${PASADAS}tmp`, { recursive: true });
    const h = spawn(process.execPath, [...permisos(PASADAS), `${SISTEMA}servicio.mjs`, PASADAS], { stdio: 'inherit', env: { ...process.env, TMPDIR: `${PASADAS}tmp` } });
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => h.kill(s));
    return new Promise((ok) => h.on('exit', ok));
  }
  if (que === 'nueva') {
    const conf = configurar({ id, ...op });
    if (existsSync(`${PASADAS}${id}`)) throw new Error('ya existe una pasada con ese nombre');
    mkdirSync(`${PASADAS}${id}`, { recursive: true }); writeFileSync(`${PASADAS}${id}/config.json`, JSON.stringify(conf, null, 1));
    return console.log(`pasada ${id}: ${conf.acciones} acciones, ${conf.minutos} minutos`);
  }
  if (que === 'encargo') return console.log(encargo(id, resto[0]));
  if (que === 'medir') return console.log(await pedir('medir_mapa', id, 'medidor'));
  if (que === 'cerrar') return console.log(await pedir('cerrar', id));
  if (que === 'estado') {
    const e = JSON.parse(readFileSync(`${PASADAS}${id}/estado.json`, 'utf8')), cuenta = {};
    for (const h of e.hallazgos) cuenta[h.estado] = (cuenta[h.estado] ?? 0) + 1;
    return console.log(JSON.stringify({ gastadas: e.gastadas, pantallas: e.mapa?.pantallas.length ?? 0, hallazgos: cuenta, informe: e.informe?.fallos.length }));
  }
  console.log('órdenes: servicio, nueva, encargo, medir, estado, cerrar');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
