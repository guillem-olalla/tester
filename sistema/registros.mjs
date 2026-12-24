// Lee el registro que Claude Code guarda de cada subagente (un .jsonl por agente, en la carpeta «subagents» de la
// sesión): qué pasada y qué agente era, con qué modelo respondió de verdad y cuántos tokens gastó. Lo usan el informe
// de cierre (cierre.mjs) y el auditor de las mediciones.
import { existsSync, readdirSync, readFileSync } from 'node:fs';

export function leerAgente(texto) {
  const lineas = texto.split('\n').filter(Boolean).map((l) => JSON.parse(l)), primera = lineas.find((l) => l.type === 'user')?.message?.content;
  const pedido = typeof primera === 'string' ? primera : (primera ?? []).map((c) => c.text ?? '').join('');
  const m = /^Eres un agente del tester\. .*?t\.mjs'? <orden> ([\w-]+) ([\w-]+),/.exec(pedido);
  if (!m) return null;
  const uso = new Map(), modelos = {};
  for (const l of lineas) {
    if (l.type !== 'assistant') continue;
    const id = l.message.id ?? l.uuid, modelo = l.message.model;
    // «<synthetic>» no es un modelo: son avisos que escribe el propio Claude Code.
    if (modelo && !modelo.startsWith('<')) (modelos[modelo] ??= new Set()).add(id);
    if (l.message.usage) uso.set(id, l.message.usage);         // un mensaje sale en varias líneas: vale la última
  }
  const suma = (k) => [...uso.values()].reduce((a, u) => a + (u[k] ?? 0), 0);
  return { pasada: m[1], agente: m[2], lineas, modelos: Object.fromEntries(Object.entries(modelos).map(([k, v]) => [k, v.size])),
    tokens: { nuevos: suma('input_tokens') + suma('cache_creation_input_tokens'), salida: suma('output_tokens'), releidos: suma('cache_read_input_tokens') }, horas: lineas.map((l) => Date.parse(l.timestamp)).filter(Boolean) };
}

// El modelo y los tokens de una pasada, o por qué no se han podido leer. Nunca los supone.
export function usoDe(carpeta, pasada, agente = 'solo') {
  if (!carpeta) return { falta: 'no se ha dado la carpeta de registros' };
  if (!existsSync(carpeta)) return { falta: 'la carpeta de registros no existe' };
  const suyos = [];
  for (const f of readdirSync(carpeta).filter((x) => x.endsWith('.jsonl'))) {
    let a; try { a = leerAgente(readFileSync(`${carpeta}/${f}`, 'utf8')); } catch { continue; }   // a medio escribir, o de otra cosa
    if (a?.pasada === pasada && a.agente === agente) suyos.push(a);
  }
  if (!suyos.length) return { falta: 'en la carpeta de registros no está el de esta pasada' };
  const tokens = { nuevos: 0, salida: 0, releidos: 0 }, modelos = {};
  for (const a of suyos) { for (const k in tokens) tokens[k] += a.tokens[k]; for (const [m, n] of Object.entries(a.modelos)) modelos[m] = (modelos[m] ?? 0) + n; }
  return { modelos, tokens };
}
