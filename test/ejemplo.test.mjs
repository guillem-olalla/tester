// La aplicación de ejemplo: cada fallo que cuenta ejemplo/README.md está, y lo demás funciona.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crearFabrica } from '../sistema/copias.mjs';
import { ejecutar } from '../sistema/motor/guion.mjs';
import { Tope } from '../sistema/motor/limites.mjs';
import { lanzarNavegador } from '../sistema/motor/navegador.mjs';
import { DELATA } from '../medir/auditar.mjs';

const APP = fileURLToPath(new URL('../ejemplo/app/', import.meta.url)); let navegador, fabrica;
before(async () => { navegador = await lanzarNavegador(); fabrica = await crearFabrica({ carpeta: APP, orden: 'node servidor.mjs' }); });
after(async () => { await navegador.close(); await fabrica.cerrar(); });
const correr = async (...pasos) => { const c = await fabrica.nueva(); try { return await ejecutar({ navegador, url: c.url, guion: { pasos }, tope: new Tope({ acciones: 50, ms: 60000 }) }); } finally { await fabrica.cerrarCopia(c.id); } };
const en = 'textbox "Concepto"', gasto = (importe) => [{ a: 'escribir', en, texto: 'Pan' }, { a: 'escribir', en: 'textbox "Importe en euros"', texto: importe }], ANADIR = { a: 'pulsar', en: 'button "Añadir gasto"' };

const FALLOS = {
  'un importe con coma pierde los céntimos': [4, [...gasto('12,50'), ANADIR, { c: 'texto', hay: '12,50 €', en: 'row ~ "Pan"' }]],
  'un doble toque lo apunta dos veces': [4, [...gasto('3'), { ...ANADIR, veces: 2 }, { c: 'cuantos', en: 'row ~ "Pan"', son: 1 }]],
  'dice que se ha guardado aunque el servidor falle': [5, [...gasto('3'), { a: 'red', modo: 'error', ruta: '/api/gastos' }, ANADIR, { c: 'texto', no_hay: 'Gasto guardado' }]],
  'en un móvil no se llega a «Borrar»': [2, [{ a: 'pantalla', ancho: 375, alto: 667 }, { c: 'alcanzable', en: 'button "Borrar Bombillas"' }]],
};
for (const [nombre, [paso, pasos]] of Object.entries(FALLOS)) test(nombre, async () => { const r = await correr(...pasos); assert.equal(r.resultado, 'falla', JSON.stringify(r).slice(0, 400)); assert.equal(r.paso, paso, r.motivo); });

test('lo demás funciona: apuntar, borrar, saldos y accesibilidad', async () => {
  const r = await correr({ c: 'axe' }, ...gasto('3'), ANADIR, { c: 'texto', hay: '3,00 €', en: 'row ~ "Pan"' }, { a: 'pulsar', en: 'button "Borrar Pan"' }, { c: 'no_visible', en: 'row ~ "Pan"' }, { a: 'pulsar', en: 'link "Saldos"' }, { c: 'texto', hay: '96,59 €' }, { c: 'texto', hay: 'A Bruno le deben 22,40 €' }, { c: 'axe' }, { c: 'sin_errores' });
  assert.equal(r.resultado, 'pasa', `${r.paso}: ${r.motivo}`);
});
test('nada de lo que ve el agente le cuenta que hay fallos', () => { for (const f of ['package.json', 'servidor.mjs', 'publico/index.html', 'publico/app.js', 'publico/estilo.css']) { const t = readFileSync(`${APP}${f}`, 'utf8'); assert.doesNotMatch(t, DELATA, f); assert.doesNotMatch(t, /fallo|bug|\berror a|ejemplo/i, f); } });
