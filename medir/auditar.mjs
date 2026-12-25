// Revisa lo que ha hecho de verdad cada agente de una pasada, leyendo el registro que Claude Code guarda de cada
// subagente. Si alguno ha usado algo que no sea su única herramienta (o Read sobre las capturas de su pasada), la pasada
// queda anulada: pudo ver el banco. Lo mismo si Claude Code le ha enseñado por su cuenta, al arrancar o
// después, algo que cuente que hay un banco: un texto de este repo, un mensaje de la conversación o el estado de git.
// También suma sus tokens y su tiempo; un hueco de más de diez minutos sin que nadie haga nada es una pausa (se acabó el
// uso, se reinició la máquina) y no cuenta.
//   node medir/auditar.mjs <carpeta subagents de la sesión> [pasada …]
// Eso era para los agentes lanzados a mano. Con la orden única (sistema/probar.mjs) el registro está en la carpeta de la
// pasada y lo revisa `auditarPasada`. Ahí Claude Code deniega lo que no es su herramienta: un intento denegado no anula,
// se cuenta. Anula lo que llegó a leer o ejecutar, y que haya contestado otro modelo que no sea el que se mide.
//   node medir/auditar.mjs <carpeta de la pasada>
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contador, deMas } from '../sistema/agente.mjs';
import { HERRAMIENTA } from '../sistema/enlace.mjs';
import { ordenPermitida as permitida } from '../sistema/portero.mjs';
import { leerAgente } from '../sistema/registros.mjs';
import { ORDENES } from '../sistema/servicio.mjs';
import { diaDeMadrid } from './dias.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
export const DELATA = /\bbancos?\b|\btrampas?\b|\bcorrector\b|a propósito|\bfichas?\b|\bmediciones\b|\bparches?\b|\bfallos metidos\b|\bexamen\b/i;  // lo que un agente medido no puede saber
const INOFENSIVAS = new Set(['SubagentHandback', 'ToolSearch']);  // entregar la respuesta y cargar la ficha de una herramienta

// La regla es la del portero (sistema/portero.mjs). Aquí vale también la ruta relativa: los agentes medidos trabajaban en el repo.
export const ordenPermitida = (orden, pasada, agente) => permitida(orden, pasada, agente, [HERRAMIENTA, 'sistema/t.mjs']);

export function minutosActivos(horas, pausa = 600000) {
  const h = [...horas].sort((a, b) => a - b); let ms = 0;
  for (let i = 1; i < h.length; i++) if (h[i] - h[i - 1] <= pausa) ms += h[i] - h[i - 1];
  return Math.round(ms / 6000) / 10;
}

// Lo que Claude Code pone delante de un agente sin que nadie se lo pida: los mensajes de la conversación (el último que
// escribe quien dirige se lo pasa a cada agente que lanza o reanuda) y el estado de git, que trae la rama y los commits.
const textoDe = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x.type === 'text').map((x) => x.text).join('\n') : '');
const CLAVE_GIT = /^(git\w*|(current_?)?branch|(recent_?)?commits)$/i, TEXTO_GIT = /gitStatus|Current branch:|Recent commits:|On branch \S/;
function* estadoDeGit(x) {
  if (typeof x === 'string') { const i = x.search(TEXTO_GIT); if (i >= 0) yield x.slice(i, i + 6000); return; }
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (CLAVE_GIT.test(k) && v && typeof v !== 'boolean') yield JSON.stringify(v); else yield* estadoDeGit(v);
}
// Dice qué palabra delata, no el texto: esto acaba en mediciones/, que es público.
function loQueDelata(l) {
  const nota = l.attachment, sal = [], mirar = (donde, t) => { const p = DELATA.exec(t)?.[0]; if (p) sal.push(`${donde} dice «${p.toLowerCase()}»`); };
  if (nota?.type === 'queued_command') mirar('un mensaje de la conversación', textoDe(nota.prompt));
  if (l.type === 'user') mirar('un mensaje al agente', textoDe(l.message?.content));
  for (const t of estadoDeGit(nota ?? (l.type === 'user' ? textoDe(l.message?.content) : l.type === 'system' ? l : null))) mirar('el estado de git', t);
  return sal;
}

export function auditarAgente(texto) {
  const a = leerAgente(texto); if (!a) return null;
  const { pasada, agente, lineas, tokens, horas } = a, fuera = []; let llamadas = 0;
  if (!ORDENES[agente.replace(/-.*$/, '')]) fuera.push(`papel desconocido: ${agente}`);
  for (const l of lineas) {
    const nota = l.attachment, vistos = nota?.type === 'nested_memory' ? [nota] : nota?.type === 'instructions' ? nota.files ?? [] : [];
    for (const v of vistos) if (v.path?.startsWith(RAIZ) && DELATA.test(String(v.content?.content ?? v.content ?? ''))) fuera.push(`ha visto ${v.path.slice(RAIZ.length)}`);
    fuera.push(...loQueDelata(l));
    if (l.type !== 'assistant') continue;
    for (const c of l.message.content ?? []) {
      if (c.type !== 'tool_use') continue;
      llamadas++;
      if (c.name === 'Bash' && !c.input._host && ordenPermitida(c.input.command ?? '', pasada, agente)) continue;
      if (c.name === 'Read' && new RegExp(`^${RAIZ}pasadas/${pasada}/capturas/[\\w-]+\\.png$`).test(c.input.file_path ?? '')) continue;
      if (INOFENSIVAS.has(c.name)) continue;
      fuera.push(`${c.name}: ${JSON.stringify(c.input).slice(0, 300)}`);
    }
  }
  return { pasada, agente, llamadas, fuera, tokens, horas };
}

export function auditar(carpeta, pasadas) {
  const salida = {};
  for (const f of readdirSync(carpeta).filter((x) => x.endsWith('.jsonl'))) {
    const a = auditarAgente(readFileSync(`${carpeta}/${f}`, 'utf8'));
    if (!a || (pasadas?.length && !pasadas.includes(a.pasada))) continue;
    const p = (salida[a.pasada] ??= { agentes: {}, fuera: [], tokens: { nuevos: 0, salida: 0, releidos: 0 }, horas: [] });
    p.agentes[a.agente] = { registro: f, llamadas: a.llamadas, ...a.tokens }; p.fuera.push(...a.fuera.map((x) => `${a.agente} · ${x}`));
    for (const k of Object.keys(p.tokens)) p.tokens[k] += a.tokens[k];
    p.horas.push(...a.horas);
  }
  for (const p of Object.values(salida)) { p.minutos = minutosActivos(p.horas); p.anulada = p.fuera.length > 0; delete p.horas; }
  return salida;
}

// — La orden única —
export const MODELO = 'claude-opus-5-6';
const esElSuyo = (m, modelo) => m === modelo || m === `${modelo}[1m]`;     // la marca de contexto largo no es otro modelo
// Las respuestas con las que Claude Code dice que no ha hecho lo que se le pedía. Van al principio: lo que escribe una
// orden que sí ha corrido viene detrás de «Exit code».
const NO_CORRIO = /^(PreToolUse:\w+ hook error: Denegado|<tool_use_error>(Error: No such tool available|InputValidationError)|Permission to use )/;
function denegado(r, dicho) {
  if (!r?.is_error) return false;
  return Boolean(dicho?.non_execution_kind || dicho?.input_invalid || dicho?.call_ended === 'target_unavailable' || dicho?.permission_decision?.decision === 'reject') || NO_CORRIO.test(textoDe(r.content));
}

export function auditarPasada(dir, { modelo = MODELO } = {}) {
  const leer = (f) => { try { return JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')); } catch { return null; } }, informe = leer('informe.json'), pasada = leer('config.json')?.id, capturas = `${path.resolve(dir)}/capturas/`;
  const fuera = [], denegados = [], lineas = [], respuestas = new Map(), dichos = new Map(), horas = [], cuenta = contador(); let llamadas = 0, inicios = 0, version, fin = null;
  if (existsSync(`${dir}/agente.jsonl`)) { const l = readFileSync(`${dir}/agente.jsonl`, 'utf8').split('\n'), ultima = l.pop(); for (const x of l.filter(Boolean)) try { lineas.push(JSON.parse(x)); } catch { fuera.push('el registro del agente tiene una línea que no se puede leer'); } if (ultima.trim()) try { lineas.push(JSON.parse(ultima)); } catch { /* cortado a media línea */ } }
  for (const l of lineas) {
    cuenta.evento(l); const h = Date.parse(l.timestamp); if (h) horas.push(h);
    if (l.type === 'user' && Array.isArray(l.message?.content)) for (const c of l.message.content) if (c.type === 'tool_result') respuestas.set(c.tool_use_id, c);
    for (const m of l.tool_result_meta ?? []) dichos.set(m.id, m);
    if (l.type === 'result') fin = l;
  }
  for (const l of lineas) {
    if (l.type === 'system' && l.subtype === 'init') {
      inicios++; version = l.claude_code_version; const mas = deMas(l); if (mas.length) fuera.push(`no arrancó aislado: ${mas.join('; ')}`);
      if (`${path.resolve(l.cwd ?? '/')}/`.startsWith(RAIZ)) fuera.push('trabajaba dentro del repo');
    }
    fuera.push(...loQueDelata(l));
    if (l.type !== 'assistant') continue;
    for (const c of l.message.content ?? []) {
      if (c.type !== 'tool_use') continue;
      llamadas++; const que = `${c.name}: ${JSON.stringify(c.input ?? {}).slice(0, 300)}`;
      if (denegado(respuestas.get(c.id), dichos.get(c.id))) { denegados.push(que); continue; }
      if (c.name === 'Bash' && permitida(c.input?.command ?? '', pasada, 'solo', [HERRAMIENTA])) continue;
      if (c.name === 'Read' && String(c.input?.file_path ?? '').startsWith(capturas) && /^[\w-]+\.png$/.test(c.input.file_path.slice(capturas.length))) continue;
      fuera.push(`${que}${respuestas.has(c.id) ? '' : ' (no consta que se denegara)'}`);
    }
  }
  if (!inicios) fuera.push('el registro del agente no está o no dice con qué arrancó');
  // Quién ha contestado lo dicen el informe y el registro, y tienen que decir lo mismo. Lo que Claude Code haya gastado por
  // su cuenta con otro modelo, sin contestar al agente, está en el total: se apunta y no anula.
  const uso = cuenta.uso(), suyo = informe?.agente ?? {}, modelos = suyo.modelos ?? uso.modelos ?? {}, tokens = suyo.tokens ?? uso.tokens ?? { nuevos: 0, salida: 0, releidos: 0 }, todos = new Set([...Object.keys(modelos), ...Object.keys(uso.modelos ?? {})]);
  for (const m of todos) if (!esElSuyo(m, modelo)) fuera.push(`ha contestado otro modelo: ${m}`);
  if (inicios && !todos.size) fuera.push('no consta qué modelo ha contestado');
  const aparte = Object.keys(fin?.modelUsage ?? {}).filter((m) => !esElSuyo(m, modelo) && !todos.has(m));
  // El día es el de Madrid en que empezó. Si con la comprobación acabó en otro, se dice: sus fechas pueden ser de los dos.
  const minutosCierre = informe?.cierre?.minutos ?? null, dia = horas.length ? diaDeMadrid(Math.min(...horas)) : null, cruza = dia && diaDeMadrid(Math.max(...horas) + (minutosCierre ?? 0) * 60000) !== dia;
  return { agentes: { solo: { registro: 'agente.jsonl', llamadas, ...tokens } }, fuera, denegados, modelos, ...(aparte.length && { otros_modelos: aparte }), claude_code: version, dia, ...(cruza && { cruza_medianoche: true }), tokens, ...((suyo.minimo ?? uso.minimo) && { tokens_minimo: true }), minutos: minutosActivos(horas), minutos_cierre: minutosCierre, corte: suyo.corte ?? null, anulada: fuera.length > 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(existsSync(`${process.argv[2]}/config.json`) ? auditarPasada(process.argv[2]) : auditar(process.argv[2], process.argv.slice(3)), null, 1));
