// Lee el registro de una pasada y dice, sin opinar, hasta dónde llegó: qué parte de la aplicación visitó y, de cada
// fallo no encontrado, dónde se perdió. Trabaja con lo que apunta `llego` y `provoco` en cada ficha.
import { existsSync, readFileSync } from 'node:fs';
import { rellenar } from '../sistema/motor/navegador.mjs';

export function leerRegistro(dir) {
  if (!existsSync(`${dir}/registro.jsonl`)) return [];
  const vistas = new Map(), ver = (h) => { if (!vistas.has(h)) vistas.set(h, existsSync(`${dir}/pantallas/${h}.txt`) ? readFileSync(`${dir}/pantallas/${h}.txt`, 'utf8') : ''); return vistas.get(h); };
  return readFileSync(`${dir}/registro.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => !l.intencion).map((l) => ({ ...l, visto: ver(l.pantalla) }));
}

const casa = (patron, valor) => (patron instanceof RegExp ? patron.test(String(valor ?? '')) : patron === valor);

export function cumple(m, r, previas = []) {
  if (r.imposible && m.a && !m.imposible) return false;
  const subs = r.a === 'a_la_vez' ? r.acciones ?? [] : [];
  if (m.a !== undefined && !casa(m.a, r.a)) return false;
  if (m.en && !casa(m.en, r.en) && !subs.some((s) => casa(m.en, s.en))) return false;
  if (m.texto && !casa(m.texto, r.texto) && !casa(m.texto, r.texto === undefined ? '' : rellenar(r.texto))) return false;
  if (m.largo && [...rellenar(r.texto ?? '')].length !== m.largo) return false;
  if (m.url && !casa(m.url, r.url)) return false;
  if (m.antes && !casa(m.antes, r.antes)) return false;
  if (m.red && !casa(m.red, r.red)) return false;
  if (m.anchoMax && !(r.ancho <= m.anchoMax)) return false;
  if (m.veces && !((r.veces ?? 1) >= m.veces || subs.length >= m.veces)) return false;
  if (m.nueva && r.pestana_pedida !== 'nueva') return false;
  if (m.pestanasMin && !(r.pestanas >= m.pestanasMin)) return false;
  if (m.visto && !casa(m.visto, r.visto)) return false;
  if (m.suceso && !(r.sucesos ?? []).some((s) => casa(m.suceso, s.texto))) return false;
  if (m.finAntes) { const i = [...previas].reverse().find((p) => /inicio|empieza/i.test(p.en ?? '')); if (!i || !(r.texto <= i.texto)) return false; }
  return true;
}

// ¿Hay alguna sesión en la que se cumplan todos, en ese orden?
export function enOrden(registro, pasos) {
  const sesiones = Map.groupBy(registro, (r) => r.sesion);
  for (const l of sesiones.values()) { let i = 0; const previas = []; for (const r of l) { if (cumple(pasos[i], r, previas)) i++; previas.push(r); if (i === pasos.length) return true; } }
  return false;
}

export function dondeSePerdio(fallo, registro) {
  if (!registro.some((r) => casa(fallo.llego, r.url))) return 'no llegó';
  return enOrden(registro, fallo.provoco) ? 'lo provocó y no lo reconoció' : 'llegó y no lo provocó';
}

export function cobertura(inventario, registro) {
  const pantallas = {}, controles = {}, usados = {}, estados = {};
  for (const [n, re] of Object.entries(inventario.pantallas)) pantallas[n] = registro.some((r) => re.test(r.url));
  for (const [n, lista] of Object.entries(inventario.controles)) for (const c of lista) {
    const aqui = registro.filter((r) => inventario.pantallas[n].test(r.url)), alli = registro.filter((r) => inventario.pantallas[n].test(r.antes ?? ''));
    controles[`${n} · ${c}`] = aqui.some((r) => r.visto.includes(c));
    const nombre = /"([^"]+)/.exec(c)?.[1] ?? c;
    usados[`${n} · ${c}`] = alli.some((r) => !r.imposible && (String(r.en ?? '').includes(nombre) || (r.acciones ?? []).some((x) => String(x.en).includes(nombre))));
  }
  for (const [n, re] of Object.entries(inventario.estados)) estados[n] = registro.some((r) => re.test(r.visto));
  const cuenta = (o) => ({ visitados: Object.values(o).filter(Boolean).length, hay: Object.keys(o).length, faltan: Object.keys(o).filter((k) => !o[k]) });
  return { pantallas: cuenta(pantallas), controles: cuenta(controles), controles_usados: cuenta(usados), estados: cuenta(estados) };
}
