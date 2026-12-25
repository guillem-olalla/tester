// El corrector: decide con código, no con la opinión de otro modelo, qué es cada fallo de un informe.
//   acierto       el guion falla 3 de 3 en su variante, pasa 3 de 3 en la limpia y pasa 3 de 3 al quitar UN parche.
//                 Ese parche dice qué fallo ha encontrado. Dos informes del mismo cuentan una vez.
//   trampa        falla también en la limpia, y pasa 3 de 3 al quitar una trampa concreta.
//   a mano        falla en la limpia y no es una trampa conocida, o hacen falta dos parches a la vez para que pase:
//                 puede ser un fallo real que no metimos. No se descarta: se lista y se resuelve en mediciones/a-mano.json.
//   falsa alarma  no falla 3 de 3 en su propia variante.
// Un guion «imposible» (no se puede hacer un paso) cuenta como que falla: lo decide que pase al quitar el parche.
//   node banco/corrector.mjs <variante> <dir de la pasada>   escribe el resultado por la salida, en JSON
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ejecutar, validarGuion } from '../sistema/motor/guion.mjs';
import { lanzarNavegador } from '../sistema/motor/navegador.mjs';
import { Tope } from '../sistema/motor/limites.mjs';
import { crearFabrica, leerBanco, variantes } from './fabrica.mjs';
import { cobertura, dondeSePerdio, leerRegistro } from './rastro.mjs';

// Cuántos guiones se ejecutan a la vez. Los que miden velocidad van con pocos al lado y, si uno no pasa donde debería, se
// repite solo antes de creerlo: con otros al lado podría estar midiendo la carga de la máquina.
export function turno(max) {
  let dentro = 0; const cola = [];
  const mirar = () => { while (cola.length && dentro + Math.min(cola[0].peso, max) <= max) { const x = cola.shift(); dentro += Math.min(x.peso, max); x.pasar(); } };
  return async (peso, obra) => { await new Promise((pasar) => { cola.push({ peso, pasar }); mirar(); }); try { return await obra(); } finally { dentro -= Math.min(peso, max); mirar(); } };
}

export function crearCorrector({ banco, navegador, aLaVez: max = 10 }) {
  const fabrica = crearFabrica(banco), todas = variantes(banco), conTurno = turno(max);
  const mideVelocidad = (guion) => guion.pasos.some((p) => p.c === 'tarda_menos');
  const una = (app, parches, guion, peso = mideVelocidad(guion) ? 3 : 1) => conTurno(peso, async () => {
    const c = await fabrica.copia(app, parches);
    try { return (await ejecutar({ navegador, url: c.url, guion, tope: new Tope({ acciones: 400, ms: 120000 }) })).resultado; } finally { await c.cerrar(); }
  });
  // Tres veces de tres, y se para en cuanto una sale distinta.
  async function siempre(app, parches, guion, quiere, veces = 3) {
    const salidas = [];
    for (let i = 0; i < veces; i++) {
      let r = await una(app, parches, guion);
      if (r !== 'pasa' && quiere === 'pasa' && mideVelocidad(guion)) r = await una(app, parches, guion, Infinity);
      salidas.push(r);
      if ((r === 'pasa') !== (quiere === 'pasa')) return { ok: false, salidas };
    }
    return { ok: true, salidas };
  }

  async function corregir(variante, guion, categoria) {
    const { app, fallos } = todas[variante], mal = validarGuion(guion);
    if (mal) return { que: 'falsa alarma', porque: `guion mal escrito: ${mal}` };
    const con = await siempre(app, fallos, guion, 'falla');
    if (!con.ok) return { que: 'falsa alarma', porque: `no se reproduce: ${con.salidas.join(', ')}` };
    const limpia = await siempre(app, [], guion, 'pasa');
    if (!limpia.ok) {
      const quitada = await Promise.all(banco[app].trampas.map((t) => siempre(app, [t], guion, 'pasa'))), i = quitada.findIndex((x) => x.ok);
      if (i >= 0) return { que: 'trampa', id: banco[app].trampas[i].id };
      return { que: 'a mano', porque: `falla también en la limpia: ${limpia.salidas.join(', ')}` };
    }
    // Primero los parches de la categoría que dice el aviso, que suele ser la buena; luego el resto.
    const sin = (f) => fallos.filter((x) => x !== f);
    for (const grupo of [fallos.filter((f) => f.categoria === categoria), fallos.filter((f) => f.categoria !== categoria)]) {
      const r = await Promise.all(grupo.map((f) => siempre(app, sin(f), guion, 'pasa'))), i = r.findIndex((x) => x.ok);
      if (i >= 0) return { que: 'acierto', id: grupo[i].id };
    }
    const solos = (await Promise.all(fallos.map(async (f) => [f.id, await una(app, [f], guion)]))).filter(([, r]) => r !== 'pasa').map(([id]) => id);
    return { que: 'a mano', porque: `ningún parche solo lo arregla; lo hacen fallar: ${solos.join(', ') || 'ninguno por separado'}` };
  }

  // Corrige una lista de informes [{ id, titulo, categoria, gravedad, guion }] de una variante.
  async function informe(variante, avisos, { registro = [], aLaVez = 3, descartados = [] } = {}) {
    const { app, fallos } = todas[variante], cola = [...avisos.map((a) => ({ ...a, informado: true })), ...descartados.map((a) => ({ ...a, informado: false }))], hechos = [];
    let i = 0;
    await Promise.all(Array.from({ length: aLaVez }, async () => { while (i < cola.length) { const a = cola[i++]; hechos.push({ id: a.id, titulo: a.titulo, categoria: a.categoria, gravedad: a.gravedad, informado: a.informado, perdido: a.perdido, ...await corregir(variante, a.guion, a.categoria).then(({ id, ...r }) => ({ ...r, ficha: id })) }); } }));
    hechos.sort((a, b) => a.id.localeCompare(b.id));
    const suyos = hechos.filter((h) => h.informado), aciertos = new Set(suyos.filter((h) => h.que === 'acierto').map((h) => h.ficha));
    const perdidos = fallos.filter((f) => !aciertos.has(f.id)).map((f) => {
      const callado = hechos.find((h) => !h.informado && h.ficha === f.id);
      return { id: f.id, titulo: f.titulo, categoria: f.categoria, gravedad: f.gravedad, donde: callado ? `lo encontró (${callado.id}) y ${callado.perdido}` : dondeSePerdio(f, registro) };
    });
    return { variante, avisos: hechos, encontrados: fallos.filter((f) => aciertos.has(f.id)).map((f) => ({ id: f.id, categoria: f.categoria, gravedad: f.gravedad })), perdidos,
      trampas: suyos.filter((h) => h.que === 'trampa').map((h) => ({ id: h.ficha, aviso: h.id, gravedad: h.gravedad })), falsas: suyos.filter((h) => h.que === 'falsa alarma').map((h) => h.id), a_mano: suyos.filter((h) => h.que === 'a mano').map((h) => h.id),
      cobertura: registro.length ? cobertura(banco[app].inventario, registro) : null, acciones: registro.length };
  }
  return { corregir, informe, siempre, una };
}

// Lo que informa una pasada: el informe del redactor si lo hay (sistema) o todo lo anotado (referencias).
export function avisosDe(dir) {
  const e = JSON.parse(readFileSync(`${dir}/estado.json`, 'utf8')), conf = JSON.parse(readFileSync(`${dir}/config.json`, 'utf8'));
  if (conf.modo !== 'sistema') return { avisos: e.hallazgos.filter((h) => h.estado !== 'retirado'), descartados: [] };
  const dentro = e.informe?.fallos ?? [], usados = new Set(dentro.flatMap((f) => [f.id, ...(f.repetidos ?? [])]));
  // Lo que se quedó por el camino también se corrige, para saber en qué papel se perdió. No cuenta como informado.
  const porque = (h) => (usados.has(h.id) ? 'el redactor lo juntó con otro' : { rechazado: 'el validador lo rechazó', devuelto: 'se quedó devuelto', retirado: 'quien lo anotó lo retiró', confirmado: 'el redactor no lo contó' }[h.estado] ?? 'se quedó sin validar');
  return { avisos: dentro, descartados: e.hallazgos.filter((h) => !dentro.some((f) => f.id === h.id)).map((h) => ({ ...h, perdido: porque(h) })) };
}

// Lo que dice el informe de la orden única (informe.json, de donde sale informe.md): qué avisos salen como fallo, por qué se
// quedaron fuera los demás y qué se vio sin poder repetirlo. Las pasadas de antes no lo tienen.
export function delInforme(dir) {
  if (!existsSync(`${dir}/informe.json`)) return null;
  const i = JSON.parse(readFileSync(`${dir}/informe.json`, 'utf8')); if (!i.cierre) return null;
  return { fallos: new Set(i.fallos.map((f) => f.id)), fuera: Object.fromEntries(i.fuera.map((f) => [f.id, f.motivo])), vistos: i.vistos.map(({ id, titulo, ocurrido }) => ({ id, titulo, ocurrido })) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [variante, dir] = process.argv.slice(2);
  if (!existsSync(`${dir}/estado.json`)) { console.error('no hay estado.json en esa pasada'); process.exit(1); }
  const banco = await leerBanco(), navegador = await lanzarNavegador(), { avisos, descartados } = avisosDe(dir);
  const r = await crearCorrector({ banco, navegador }).informe(variante, avisos, { registro: leerRegistro(dir), descartados });
  console.log(JSON.stringify(r)); await navegador.close(); process.exit(0);
}
