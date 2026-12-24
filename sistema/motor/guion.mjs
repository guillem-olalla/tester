// Un guion es una lista de pasos en JSON: acciones («a») y comprobaciones («c»). No es código: no puede leer archivos ni
// salir a la red, así que lo que escribe un agente se puede ejecutar sin miedo. Empieza siempre en la portada de una
// copia recién arrancada. «pasa» = todo se cumple; «falla» = una comprobación no; «imposible» = una acción no se pudo hacer.
import { esperaDeMas, Sesion, NOMBRES_ACCIONES, NOMBRES_COMPROBACIONES } from './navegador.mjs';
import { Fuera } from './limites.mjs';
import { analizar, SelectorMalo } from './selector.mjs';

export const MAX_PASOS = 40;

export function validarGuion(guion) {
  if (!Array.isArray(guion?.pasos) || !guion.pasos.length) return 'el guion necesita «pasos»';
  if (guion.pasos.length > MAX_PASOS) return `como mucho ${MAX_PASOS} pasos`;
  if (!guion.pasos.some((p) => p.c)) return 'el guion necesita al menos una comprobación («c») con lo que se espera';
  for (const [i, p] of guion.pasos.entries()) {
    if (p?.a ? !NOMBRES_ACCIONES.includes(p.a) : !NOMBRES_COMPROBACIONES.includes(p?.c)) return `paso ${i + 1}: no existe «${p?.a ?? p?.c}»`;
    const demas = esperaDeMas(p); if (demas) return `paso ${i + 1}: ${demas}`;
    try { for (const x of [p, ...(p.acciones ?? [])]) if (x.en !== undefined) analizar(x.en); } catch (e) { return `paso ${i + 1}: ${e.message}`; }
  }
  return null;
}

// Lo que se apunta de cada acción: qué se hizo, dónde, en qué condiciones y qué pasó.
export async function renglon(accion, s, r) {
  const vista = await s.instantanea(60000);
  const linea = { ...accion, n: undefined, pestana_pedida: accion.a === 'pestana' ? accion.n : undefined, antes: s.antes ?? '', url: vista.url, red: s.puerta.red.modo, ancho: s.pagina?.viewportSize()?.width,
    pestanas: s.pestanas.length, ms: r.ms, imposible: r.imposible, sucesos: s.sucesos.slice(s.vistos ?? 0) };
  delete linea.n; s.vistos = s.sucesos.length; s.antes = vista.url; s.ultimaVista = vista;
  return { linea, vista };
}

// Ejecuta el guion una vez en `url`. `alActuar(accion, sesion, resultado)` recibe cada acción, para el registro.
export async function ejecutar({ navegador, url, guion, tope, alActuar, captura, puertos, alBloquear }) {
  const sesion = await new Sesion({ navegador, url, tope, ancho: guion.ancho ?? 1280, puertos, alBloquear }).abrir();
  let i = -1;
  const paso = async (p) => {
    let r;
    try { r = await sesion.hacer(p); } catch (e) { await alActuar?.(p, sesion, { imposible: e.message }); throw e; }
    await alActuar?.(p, sesion, r);
  };
  try {
    await paso({ a: 'ir', url });
    for (i = 0; i < guion.pasos.length; i++) {
      const p = guion.pasos[i];
      if (p.a) { await paso(p); continue; }
      const motivo = await sesion.comprobar(p);
      if (motivo) {
        if (captura) await sesion.captura(captura).catch(() => {});
        return { resultado: 'falla', paso: i + 1, motivo, pantalla: await sesion.instantanea(20000), sucesos: sesion.sucesos };
      }
    }
    return { resultado: 'pasa', sucesos: sesion.sucesos };
  } catch (e) {
    if (e.constructor.name === 'Limite') throw e;
    if (captura) await sesion.captura(captura).catch(() => {});
    return { resultado: 'imposible', paso: i + 1, motivo: e.message, malEscrito: e instanceof SelectorMalo || e instanceof Fuera, pantalla: await sesion.instantanea(20000), sucesos: sesion.sucesos };
  } finally { await sesion.cerrar(); }
}
