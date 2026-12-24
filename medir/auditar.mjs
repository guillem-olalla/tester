// Revisa lo que ha hecho de verdad cada agente de una pasada, leyendo el registro que Claude Code guarda de cada
// subagente. Si alguno ha usado algo que no sea su única herramienta (o Read sobre las capturas de su pasada), la pasada
// queda anulada: pudo ver el banco. Lo mismo si Claude Code le ha enseñado por su cuenta, al arrancar o
// después, algo que cuente que hay un banco: un texto de este repo, un mensaje de la conversación o el estado de git.
// También suma sus tokens y su tiempo; un hueco de más de diez minutos sin que nadie haga nada es una pausa (se acabó el
// uso, se reinició la máquina) y no cuenta.
//   node medir/auditar.mjs <carpeta subagents de la sesión> [pasada …]
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { leerAgente } from '../sistema/registros.mjs';
import { ORDENES } from '../sistema/servicio.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
export const DELATA = /\bbancos?\b|\btrampas?\b|\bcorrector\b|a propósito|\bfichas?\b|\bmediciones\b|\bparches?\b|\bfallos metidos\b|\bexamen\b/i;  // lo que un agente medido no puede saber
const INOFENSIVAS = new Set(['SubagentHandback', 'ToolSearch']);  // entregar la respuesta y cargar la ficha de una herramienta

// Una orden de Bash vale si solo hay llamadas a t.mjs de esta pasada y este agente, con el JSON entre comillas ('FIN').
export function ordenPermitida(orden, pasada, agente) {
  const lineas = orden.split('\n'); let i = 0, hay = 0;
  while (i < lineas.length) {
    const l = lineas[i++].trim(); if (!l) continue;
    const m = /^node (\S+) ([a-z_]+) (\S+) (\S+?)(?:\s*<<\s*'(\w+)')?(?: 2>&1)?$/.exec(l);
    if (!m || ![`${RAIZ}sistema/t.mjs`, 'sistema/t.mjs'].includes(m[1]) || m[3] !== pasada || m[4] !== agente) return false;
    hay++;
    if (m[5]) { while (i < lineas.length && lineas[i] !== m[5]) i++; if (i >= lineas.length) return false; i++; }
  }
  return hay > 0;
}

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
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(auditar(process.argv[2], process.argv.slice(3)), null, 1));
