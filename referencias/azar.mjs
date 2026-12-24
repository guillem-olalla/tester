// Referencia 1: pulsar al azar. Un mono con semilla que toca lo que ve, escribe cosas raras, corta la red, cambia de
// tamaño y vuelve atrás, con el mismo tope de acciones que el tester. No entiende nada: solo avisa de lo que un programa
// puede ver solo (errores, colgados, lentitud, axe y lo que no cabe). Escribe una pasada con el mismo formato.
//   node referencias/azar.mjs <id de pasada> <semilla>      la pasada se crea antes con pasada.mjs nueva … --modo solo
import { lanzarNavegador, Imposible } from '../sistema/motor/navegador.mjs';
import { Limite } from '../sistema/motor/limites.mjs';
import { Pasada } from '../sistema/servicio.mjs';
import { PASADAS } from '../sistema/pasada.mjs';

export function dado(semilla) {                                 // mulberry32
  let a = semilla >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const TEXTOS = ['', ' ', 'a', 'Ana Ruiz', 'ana@ejemplo.com', '0', '-1', '7', '1,5', '999999', '{{x*60}}', '{{x*400}}', 'ñandú café', '🥑🍕', '<b>&"\'', '((', '%_*', 'null', '600111222'];
const FECHAS = ['{{hoy}}', '{{hoy-1}}', '{{hoy+7}}', '1900-01-01', '2099-12-31'], HORAS = ['00:00', '09:00', '23:59'];
const REINICIO = 30;                                            // un guion admite 40 pasos: se empieza de nuevo antes

// Los controles de la pantalla, con el nombre que usa un guion.
export function controles(arbol) {
  const cuenta = new Map(), salen = [];
  for (const l of arbol.split('\n')) {
    const m = /^\s*- (button|link|textbox|searchbox|combobox|checkbox|spinbutton)(?: ("(?:[^"\\]|\\.)*"))?(.*)$/.exec(l);
    if (!m) continue;
    const k = m[2] ? `${m[1]} ${m[2]}` : m[1], n = (cuenta.get(k) ?? 0) + 1; cuenta.set(k, n);
    if (!m[3].includes('[disabled]')) salen.push({ papel: m[1], k, n });
  }
  return salen.map(({ papel, k, n }) => ({ papel, en: cuenta.get(k) > 1 ? `${k} #${n}` : k }));
}

export async function alAzar(p, semilla) {
  const azar = dado(semilla), uno = (l) => l[Math.floor(azar() * l.length)], vistos = new Set();
  let s = await p.sesion('solo', true), pasos = [], van = 0;
  const avisar = (clave, categoria, gravedad, titulo, comprueba) => {
    if (vistos.has(clave)) return; vistos.add(clave);
    p.estado.hallazgos.push({ id: `H${String(p.estado.hallazgos.length + 1).padStart(2, '0')}`, agente: 'solo', titulo, categoria, gravedad, esperado: 'nada de esto', ocurrido: titulo, guion: { pasos: [...pasos, comprueba] }, estado: 'nuevo', ronda: 1, historia: [] });
  };
  try {
    for (;;) {
      if (pasos.length >= REINICIO) { s = await p.sesion('solo', true); pasos = []; }
      const c = uno(controles(s.ultimaVista.arbol)), t = azar(); let a;
      if (t < 0.03) a = { a: 'atras' }; else if (t < 0.06) a = { a: 'recargar' };
      else if (t < 0.09) a = { a: 'red', modo: s.puerta.red.modo === 'normal' ? uno(['cortada', 'error']) : 'normal' };
      else if (t < 0.12) a = { a: 'pantalla', ancho: uno([320, 375, 768, 1280]), alto: 667 };
      else if (!c) a = { a: 'ir', url: '/' };
      else if (['textbox', 'searchbox', 'spinbutton'].includes(c.papel)) {
        const tipo = await s.pagina.locator(`${{ textbox: 'input,textarea', searchbox: 'input', spinbutton: 'input' }[c.papel]}`).evaluateAll((l, n) => l.find((e) => [e.labels?.[0]?.innerText, e.getAttribute('aria-label')].some((x) => x && n.includes(x.trim())))?.type, c.en).catch(() => '');
        a = { a: 'escribir', en: c.en, texto: tipo === 'date' ? uno(FECHAS) : tipo === 'time' ? uno(HORAS) : tipo === 'number' ? uno(['0', '-1', '7', '1', '999999']) : uno(TEXTOS) };
      } else if (c.papel === 'combobox') { const o = [...s.ultimaVista.arbol.matchAll(/- option "((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]); a = o.length ? { a: 'elegir', en: c.en, opcion: uno(o) } : { a: 'pulsar', en: c.en }; }
      else a = { a: 'pulsar', en: c.en, ...(azar() < 0.2 ? { veces: 2 } : {}) };
      const antes = s.sucesos.length; let r;
      try { r = await s.hacer(a); } catch (e) { if (!(e instanceof Imposible)) throw e; r = { ms: 0, imposible: e.message }; }
      await p.registrar('solo', `solo/${s.numero}`)(a, s, r); van++;
      if (r.imposible) { if (!s.pagina) { s = await p.sesion('solo', true); pasos = []; } continue; }
      pasos.push(a);
      for (const x of s.sucesos.slice(antes)) if (x.tipo === 'error') avisar(x.texto, 'bloqueos', 'grave', x.texto, { c: 'sin_errores' });
      if (r.ms > 1000 && s.puerta.red.modo === 'normal') avisar(`lento ${a.a} ${a.en}`, 'rendimiento', 'media', `Tarda ${r.ms} ms: ${a.a} ${a.en ?? ''}`, { c: 'tarda_menos', ms: 1000 });
      if (van % 5 === 0 && s.puerta.red.modo === 'normal') {
        for (const v of await s.axe().catch(() => [])) avisar(`axe ${v.regla}`, 'accesibilidad', 'media', `${v.regla}: ${v.ayuda}`, { c: 'axe', regla: v.regla });
        for (const e of await s.encaje().catch(() => [])) { if (e.tipo === 'desborde') avisar(`desborde ${s.ultimaVista.url.split('?')[0]}`, 'movil', 'media', e.texto, { c: 'sin_desborde' }); else if (e.en) avisar(`fuera ${s.ultimaVista.url.split('?')[0]}`, 'movil', 'media', e.texto, { c: 'alcanzable', en: e.en }); }
      }
      if (van % 20 === 0) p.guardar();
    }
  } catch (e) { if (!(e instanceof Limite)) throw e; }
  p.guardar();
  return { acciones: van, avisos: p.estado.hallazgos.length };
}

if (process.argv[1]?.endsWith('azar.mjs')) {
  const [id, semilla] = process.argv.slice(2), navegador = await lanzarNavegador(), t = Date.now(), p = new Pasada(`${PASADAS}${id}`, navegador);
  const r = await alAzar(p, Number(semilla));
  console.log(JSON.stringify({ id, semilla: Number(semilla), ...r, segundos: Math.round((Date.now() - t) / 1000) })); await navegador.close(); process.exit(0);
}
