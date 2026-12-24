// Corrige con el reloj del día de la pasada: las aplicaciones del banco mueven sus datos con la fecha, y un guion que nombra
// un control por su día («lun, 21 dic») solo vale ese día. Adelanta o atrasa el reloj de Node y el del navegador:
//   RELOJ_DIA=2026-12-24 node --import ./medir/reloj.mjs …      empieza en el mediodía de ese día, en Madrid
//   RELOJ_HORAS=-24 node --import ./medir/reloj.mjs …           lo mueve tantas horas
// Las rondas de la orden única no lo necesitan a mano: medir/ronda.mjs corrige cada día en un proceso aparte con RELOJ_DIA.
import { chromium } from 'playwright';
import { mediodiaDe } from './dias.mjs';
const { RELOJ_DIA: dia, RELOJ_HORAS: horas } = process.env;
const ms = dia ? mediodiaDe(dia) - Date.now() : Number(horas ?? 0) * 3600000;
if (!Number.isFinite(ms)) throw new Error('RELOJ_HORAS tiene que ser un número');
const mueve = (d) => { const R = Date, F = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + d); } static now() { return R.now() + d; } }; globalThis.Date = F; };
if (ms) {
  mueve(ms);
  const lanza = chromium.launch.bind(chromium);
  chromium.launch = async (...a) => { const n = await lanza(...a), nuevo = n.newContext.bind(n); n.newContext = async (...b) => { const c = await nuevo(...b); await c.addInitScript(`(${mueve})(${ms})`); return c; }; return n; };
}
