// Revisa lo que ha hecho de verdad cada agente de una pasada, leyendo el registro que Claude Code guarda de cada
// subagente. Si alguno ha usado algo que no sea su única herramienta (o Read sobre las capturas de su pasada), la pasada
// queda anulada: pudo ver el banco. Lo mismo si Claude Code le ha enseñado por su cuenta, al arrancar o
// después, un texto de este repo que cuente que hay un banco. También suma sus tokens y su tiempo; un hueco de más de diez minutos sin que nadie haga nada es una
// pausa (se acabó el uso, se reinició la máquina) y no cuenta.
//   node medir/auditar.mjs <carpeta subagents de la sesión> [pasada …]
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ORDENES } from '../sistema/servicio.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
export const DELATA = /\bbanco\b|\btrampas?\b|\bcorrector\b|a propósito|\bfichas?\b|\bmediciones\b/i;  // lo que un agente medido no puede saber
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

export function auditarAgente(texto) {
  const lineas = texto.split('\n').filter(Boolean).map((l) => JSON.parse(l)), primera = lineas.find((l) => l.type === 'user')?.message?.content;
  const pedido = typeof primera === 'string' ? primera : (primera ?? []).map((c) => c.text ?? '').join('');
  const m = /^Eres un agente del tester\. .*?t\.mjs <orden> ([\w-]+) ([\w-]+),/.exec(pedido);
  if (!m) return null;
  const [, pasada, agente] = m, fuera = [], uso = new Map(); let llamadas = 0;
  if (!ORDENES[agente.replace(/-.*$/, '')]) fuera.push(`papel desconocido: ${agente}`);
  for (const l of lineas) {
    const nota = l.attachment, vistos = nota?.type === 'nested_memory' ? [nota] : nota?.type === 'instructions' ? nota.files ?? [] : [];
    for (const v of vistos) if (v.path?.startsWith(RAIZ) && DELATA.test(String(v.content?.content ?? v.content ?? ''))) fuera.push(`ha visto ${v.path.slice(RAIZ.length)}`);
    if (l.type !== 'assistant') continue;
    if (l.message.usage) uso.set(l.message.id ?? l.uuid, l.message.usage);      // un mensaje sale en varias líneas: vale la última
    for (const c of l.message.content ?? []) {
      if (c.type !== 'tool_use') continue;
      llamadas++;
      if (c.name === 'Bash' && !c.input._host && ordenPermitida(c.input.command ?? '', pasada, agente)) continue;
      if (c.name === 'Read' && new RegExp(`^${RAIZ}pasadas/${pasada}/capturas/[\\w-]+\\.png$`).test(c.input.file_path ?? '')) continue;
      if (INOFENSIVAS.has(c.name)) continue;
      fuera.push(`${c.name}: ${JSON.stringify(c.input).slice(0, 300)}`);
    }
  }
  const suma = (k) => [...uso.values()].reduce((a, u) => a + (u[k] ?? 0), 0), horas = lineas.map((l) => Date.parse(l.timestamp)).filter(Boolean);
  return { pasada, agente, llamadas, fuera, tokens: { nuevos: suma('input_tokens') + suma('cache_creation_input_tokens'), salida: suma('output_tokens'), releidos: suma('cache_read_input_tokens') }, horas };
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
