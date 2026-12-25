// Cierra una pasada en modo «solo», sin modelo: ejecuta tres veces cada guion que el agente no retiró, siempre en una copia
// recién arrancada, y escribe informe.md e informe.json en la carpeta de la pasada.
//   - Entra en el informe lo que falla tres de tres. Un guion que no se puede completar (el botón está tapado, no aparece)
//     cuenta como que falla, igual que al medir el tester; si está mal escrito, no.
//   - Todo lo demás sale aparte con su motivo, también lo que retiró el agente. Nada desaparece en silencio.
//   - Lo que el agente vio y no supo repetir («visto») va en su propio apartado: nadie lo ha comprobado y no cuenta como fallo.
//   - No gasta las acciones del agente ni toca su estado ni su registro. Tiene su propio tope de acciones y de tiempo; lo
//     que quede al alcanzarlo sale como «sin comprobar».
// Si se interrumpe (`senal`), lo que falte sale también como «sin comprobar» y el informe se escribe igual.
// El correo de la cuenta se tapa al escribir el informe, con los avisos ya comprobados (correo.mjs). Si no se sabe cuál es, el
// informe se escribe igual y se avisa.
// Los guiones van de uno en uno: con otros al lado, los que miden velocidad medirían la carga de la máquina.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cobertura, coberturaEnTexto, leerPasada, literal } from './cobertura.mjs';
import { pedirCopia } from './copia.mjs';
import { correosDeLaCuenta, tapar } from './correo.mjs';
import { ejecutar, validarGuion } from './motor/guion.mjs';
import { avisoPuertos, exigirLocal, Limite, Tope } from './motor/limites.mjs';
import { lanzarNavegador } from './motor/navegador.mjs';
import { usoDe } from './registros.mjs';

export const VECES = 3, TOPE = { acciones: 1000, minutos: 30 };
export const AVISO_DECIDE = 'Que un fallo se repita no dice que haya que arreglarlo: puede ser algo hecho a propósito o una mejora que la aplicación no promete. Eso lo decide quien lee el informe.';
export const AVISO_CHROMIUM = 'Probado solo en Chromium, no en Safari.';
export const AVISO_VISTO = 'Lo vio el agente y no supo repetirlo. No está comprobado: no son fallos, son sitios donde mirar.';
export const AVISO_SIN_CORREO = 'OJO: no he podido saber cuál es el correo de tu cuenta de Claude, así que no he mirado si sale en el informe. Míralo antes de compartirlo.';
const GRAVEDADES = ['grave', 'media', 'leve'], INTERRUMPIDO = 'sin comprobar: se interrumpió la pasada';

// Qué ha pasado con un aviso: { entra, motivo, pruebas }.
async function comprobar({ h, conf, tope, navegador, captura, senal, alBloquear }) {
  const mal = validarGuion(h.guion), pruebas = []; if (mal) return { motivo: `el guion está mal escrito: ${mal}`, pruebas };
  for (let i = 0; i < VECES; i++) {
    if (senal?.aborted) return { motivo: INTERRUMPIDO, pruebas };
    let copia; try { copia = await pedirCopia(conf.fabrica); } catch (e) { return { motivo: `sin comprobar: no se ha podido arrancar una copia de la aplicación (${e.message})`, pruebas }; }
    try {
      const r = await ejecutar({ navegador, url: copia.url, guion: h.guion, tope, puertos: conf.puertos, alBloquear, captura: pruebas.some((x) => x.resultado !== 'pasa') ? undefined : captura });
      pruebas.push({ resultado: r.resultado, paso: r.paso, motivo: r.motivo });
      if (r.malEscrito) return { motivo: `el guion está mal escrito: ${r.motivo}`, pruebas };
    } catch (e) { if (senal?.aborted) return { motivo: INTERRUMPIDO, pruebas }; return { motivo: `sin comprobar: ${e instanceof Limite ? `se alcanzó el tope del cierre, ${e.message}` : `error del tester, no de la aplicación: ${e.message}`}`, limite: e instanceof Limite, pruebas }; } finally { await copia.soltar(); }
  }
  const fallan = pruebas.filter((x) => x.resultado !== 'pasa').length;
  if (fallan === VECES) return { entra: true, pruebas };
  return { motivo: fallan ? `falla a ratos: ${fallan} de ${VECES}` : `no se reproduce: pasa ${VECES} de ${VECES}`, pruebas };
}

// Lo que conviene saber antes de creerse un guion que falla.
function dudas(h, pruebas) {
  const l = [], ultima = h.guion.pasos.findLastIndex((p) => p.c) + 1, pasos = [...new Set(pruebas.map((x) => x.paso))];
  if (pasos.length > 1) l.push(`no se para siempre en el mismo paso (${pasos.join(', ')})`);
  if (pasos.some((n) => n < ultima)) l.push('se para antes de su última comprobación: mira en la captura si lo que falla es esto u otra cosa');
  return l;
}

// El informe con el correo de la cuenta tapado. Un guion tapado ya no se puede repetir tal cual, y se marca.
function sinCorreo(informe, correos) {
  const t = tapar(informe, correos);
  for (const k of ['fallos', 'fuera']) t[k].forEach((f, n) => { if (JSON.stringify(f.guion) !== JSON.stringify(informe[k][n].guion)) f.guion_tapado = true; });
  return t;
}

// `correos` y `avisar` se cambian en los tests.
export async function cerrarPasada({ dir, acciones = TOPE.acciones, minutos = TOPE.minutos, registros, uso, corte, senal, navegador: prestado, correos, avisar = console.error }) {
  const conf = JSON.parse(readFileSync(`${dir}/config.json`, 'utf8'));
  if (conf.modo !== 'solo') throw new Error('esta orden solo cierra pasadas en modo «solo»');
  if (!existsSync(`${dir}/estado.json`)) throw new Error('el agente todavía no ha hecho nada en esta pasada');
  if (!(acciones > 0 && acciones <= 5000 && minutos > 0 && minutos <= 240)) throw new Error('el tope del cierre va de 1 a 5000 acciones y hasta 240 minutos');
  exigirLocal(conf.fabrica);
  const estado = JSON.parse(readFileSync(`${dir}/estado.json`, 'utf8')), registro = leerPasada(dir), inicio = Date.now();
  const tope = new Tope({ acciones, ms: minutos * 60000 }), navegador = prestado ?? await lanzarNavegador();
  const fallos = [], fuera = [], bloqueados = new Set(estado.puertos_bloqueados), alBloquear = (puerto) => bloqueados.add(puerto); let agotado = null;
  const cortar = () => { navegador.close().catch(() => {}); }; senal?.addEventListener('abort', cortar);     // así no espera a que acabe el guion que va
  mkdirSync(`${dir}/capturas`, { recursive: true });
  try {
    for (const h of estado.hallazgos) {
      const ficha = { id: h.id, titulo: h.titulo, categoria: h.categoria, gravedad: h.gravedad, esperado: h.esperado, ocurrido: h.ocurrido, guion: h.guion };
      if (h.estado === 'retirado') { fuera.push({ ...ficha, motivo: `lo retiró el agente: ${h.historia?.at(-1)?.retirado || 'no dijo por qué'}`, pruebas: [] }); continue; }
      if (senal?.aborted) agotado = INTERRUMPIDO;
      if (agotado) { fuera.push({ ...ficha, motivo: agotado, pruebas: [] }); continue; }
      const captura = `capturas/cierre-${h.id}.png`; rmSync(`${dir}/${captura}`, { force: true });
      const r = await comprobar({ h, conf, tope, navegador, captura: `${dir}/${captura}`, senal, alBloquear });
      if (r.limite) agotado = r.motivo;
      if (r.entra) fallos.push({ ...ficha, medido: r.pruebas[0], pruebas: r.pruebas, dudas: dudas(h, r.pruebas), captura: existsSync(`${dir}/${captura}`) ? captura : null }); else fuera.push({ ...ficha, motivo: r.motivo, pruebas: r.pruebas });
    }
  } finally { senal?.removeEventListener('abort', cortar); if (!prestado) await navegador.close(); }
  fallos.sort((a, b) => GRAVEDADES.indexOf(a.gravedad) - GRAVEDADES.indexOf(b.gravedad) || a.id.localeCompare(b.id));
  const entero = { pasada: conf.id, aplicacion: conf.descripcion, avisos: [AVISO_DECIDE, AVISO_CHROMIUM],
    agente: { ...(uso ?? usoDe(registros, conf.id)), corte, acciones: Object.values(estado.gastadas).reduce((a, b) => a + b, 0), tope_acciones: conf.acciones, minutos: Math.round((registro.at(-1)?.t ?? 0) / 6000) / 10, tope_minutos: conf.minutos },
    cierre: { acciones: tope.gastadas, tope_acciones: acciones, minutos: Math.round((Date.now() - inicio) / 6000) / 10, tope_minutos: minutos },
    puertos_bloqueados: [...bloqueados].sort((a, b) => a - b), fallos, vistos: estado.vistos ?? [], fuera, seguridad: estado.seguridad.map((x) => x.texto), cobertura: cobertura(registro) };
  if (!correos) try { correos = correosDeLaCuenta(); } catch { correos = []; avisar(AVISO_SIN_CORREO); }
  const informe = sinCorreo(entero, correos);
  writeFileSync(`${dir}/informe.json`, JSON.stringify(informe, null, 1)); writeFileSync(`${dir}/informe.md`, enTexto(informe));
  return informe;
}

const num = (n) => n.toLocaleString('es-ES'), cuantos = (n, que) => `${n} ${que}${n === 1 ? '' : 's'}`, linea = (t) => literal(t).replace(/\s+/g, ' ').trim();
export function enTexto(i) {
  const a = i.agente, modelos = Object.entries(a.modelos ?? {}), l = ['# Informe del tester', '', i.aplicacion, '', `**${cuantos(i.fallos.length, 'fallo')}** que se ${i.fallos.length === 1 ? 'repite' : 'repiten'} tres de tres. Fuera del informe, con su motivo: ${cuantos(i.fuera.length, 'aviso')}.${i.vistos.length ? ` Vistos y no repetidos, sin comprobar: ${i.vistos.length}.` : ''}`, '', ...i.avisos.map((x) => `- ${x}`), ''];
  l.push('## Cómo se hizo', '', `- **Modelo del agente:** ${modelos.length ? modelos.map(([m, n]) => (modelos.length > 1 ? `${m} (${n} respuestas)` : m)).join(', ') : `no se ha podido leer: ${a.falta ?? 'su registro no lo dice'}`}`,
    `- **Acciones del agente:** ${a.acciones} de ${a.tope_acciones}`, `- **Tiempo del agente:** ${num(a.minutos)} minutos de ${a.tope_minutos}`,
    `- **Tokens:** ${a.tokens ? `${a.minimo ? 'al menos ' : ''}${num(a.tokens.nuevos)} nuevos, ${num(a.tokens.salida)} de salida y ${num(a.tokens.releidos)} releídos` : `no se han podido leer: ${a.falta}`}`,
    `- **Comprobación sin modelo:** ${i.cierre.acciones} acciones de ${i.cierre.tope_acciones} y ${num(i.cierre.minutos)} minutos de ${i.cierre.tope_minutos}`, '', '## Fallos', '');
  if (a.corte) l.splice(l.indexOf('## Fallos'), 0, `**Ojo:** el agente no terminó su trabajo: ${linea(a.corte)}. Este informe sale de lo que dejó apuntado.`, '');
  if (i.puertos_bloqueados.length) l.splice(l.indexOf('## Fallos'), 0, `**Ojo:** ${avisoPuertos(i.puertos_bloqueados)}.`, '');
  if (!i.fallos.length) l.push('Ninguno.', '');
  for (const f of i.fallos) {
    const m = f.medido;
    l.push(`### ${f.id} · ${f.gravedad} · ${f.categoria} · ${linea(f.titulo)}`, '', `**Se esperaba:** ${linea(f.esperado)}`, '', `**Pasó, según el agente:** ${linea(f.ocurrido)}`, '', `**Comprobado tres de tres:** ${m.resultado === 'falla' ? 'no se cumple' : 'no se puede hacer'} el paso ${m.paso} de ${f.guion.pasos.length}: ${linea(m.motivo)}`, '');
    if (f.dudas.length) l.push(`**Ojo:** ${f.dudas.join('; ')}.`, '');
    l.push(f.captura ? `![${f.id}](${f.captura})` : 'Sin captura: no se pudo hacer.', '', '**Guion** (falla ahora; al arreglarlo tiene que pasar)', '', '```json', JSON.stringify(f.guion), '```', '');
    if (f.guion_tapado) l.push('**Ojo:** este guion no se puede repetir tal cual: llevaba el correo de la cuenta y aquí va tapado. Para repetirlo, pon en su lugar un correo de prueba.', '');
  }
  if (i.vistos.length) l.push('## Visto y no repetido', '', AVISO_VISTO, '', ...i.vistos.flatMap((v) => [`### ${v.id} · ${linea(v.titulo)}`, '', `**Qué pasó, según el agente:** ${linea(v.ocurrido)}`, '', `![${v.id}](${v.captura})`, '']));
  l.push('## Avisos que se quedan fuera', '', ...(i.fuera.length ? i.fuera.map((f) => `- **${f.id}, ${linea(f.titulo)}:** ${linea(f.motivo)}.${f.guion_tapado ? ' Su guion, en informe.json, no se puede repetir tal cual: llevaba el correo de la cuenta y va tapado.' : ''}`) : ['- Ninguno.']), '');
  l.push('## Visto de seguridad, sin probar', '', ...(i.seguridad.length ? i.seguridad.map((x) => `- ${linea(x)}`) : ['- Nada. El tester no la busca.']), '', coberturaEnTexto(i.cobertura));
  return `${l.join('\n').trimEnd()}\n`;
}
