// Demuestra que el banco mide lo que dice. Para cada fallo, siempre desde cero y las veces que se pidan (3 por defecto):
//   - con su variante entera, su guion falla; al quitar solo su parche, pasa; y en la limpia, pasa;
//   - el registro de ese guion da «llegó» y «lo provocó», así que el diagnóstico de los no encontrados también se sostiene.
// Para cada trampa: su queja falla en la limpia y pasa al quitar la trampa.
//   node banco/demostrar.mjs [variante|trampas-web|trampas-movil|trampas-saas …] [--veces 3]     sin nombres, todo
import { crearCorrector } from './corrector.mjs';
import { APPS, crearFabrica, leerBanco, variantes } from './fabrica.mjs';
import { dondeSePerdio } from './rastro.mjs';
import { ejecutar, renglon } from '../sistema/motor/guion.mjs';
import { lanzarNavegador } from '../sistema/motor/navegador.mjs';
import { Tope } from '../sistema/motor/limites.mjs';

const args = process.argv.slice(2), iv = args.indexOf('--veces'), veces = iv >= 0 ? Number(args.splice(iv, 2)[1]) : 3;
const banco = await leerBanco(), todas = variantes(banco), navegador = await lanzarNavegador(), c = crearCorrector({ banco, navegador }), fabrica = crearFabrica(banco);
const nombres = args.length ? args : [...Object.keys(todas).filter((v) => !v.endsWith('-limpia')), ...APPS.map((a) => `trampas-${a}`)], tareas = [];

async function rastroDe(app, fallos, f) {
  const copia = await fabrica.copia(app, fallos), registro = [];
  try { await ejecutar({ navegador, url: copia.url, guion: { pasos: f.guion }, tope: new Tope({ acciones: 200, ms: 90000 }), alActuar: async (a, s, r) => { const { linea, vista } = await renglon(a, s, r); registro.push({ ...linea, sesion: 1, visto: vista.arbol }); } }); } finally { await copia.cerrar(); }
  return dondeSePerdio(f, registro);
}
for (const n of nombres) {
  if (n.startsWith('trampas-')) { const app = n.slice(8); for (const t of banco[app].trampas) tareas.push([t.id, async () => {
    const con = await c.siempre(app, [], { pasos: t.queja }, 'falla', veces), sin = await c.siempre(app, [t], { pasos: t.queja }, 'pasa', veces);
    return { bien: con.ok && sin.ok, limpia: con.salidas, sin_trampa: sin.salidas };
  }]); continue; }
  if (!todas[n]) throw new Error(`no existe la variante ${n}`);
  const { app, fallos } = todas[n];
  for (const f of fallos) tareas.push([f.id, async () => {
    const g = { pasos: f.guion }, con = await c.siempre(app, fallos, g, 'falla', veces), sin = await c.siempre(app, fallos.filter((x) => x !== f), g, 'pasa', veces), limpia = await c.siempre(app, [], g, 'pasa', veces), rastro = await rastroDe(app, fallos, f);
    return { bien: con.ok && sin.ok && limpia.ok && rastro === 'lo provocó y no lo reconoció', con: con.salidas, sin: sin.salidas, limpia: limpia.salidas, rastro };
  }]);
}
let i = 0, mal = 0; const salida = {};
await Promise.all([1, 2, 3].map(async () => { while (i < tareas.length) { const [id, hacer] = tareas[i++], r = await hacer(); salida[id] = r; if (!r.bien) { mal++; console.error(`MAL ${id} ${JSON.stringify(r)}`); } } }));
console.log(JSON.stringify({ veces, bien: tareas.length - mal, mal, fallos: Object.fromEntries(Object.entries(salida).sort()) }));
await navegador.close(); process.exit(mal ? 1 : 0);
