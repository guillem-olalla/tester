// Pide una copia recién arrancada de la aplicación. La fábrica contesta {"url":…} y, si sabe cerrarla, también
// {"cerrar":…}: una dirección a la que se avisa cuando la copia ya no se usa. Sin «cerrar», la copia es cosa de la fábrica.
import { exigirLocal } from './motor/limites.mjs';

export async function pedirCopia(fabrica) {
  const r = await fetch(fabrica, { method: 'POST' });
  if (!r.ok) throw new Error(`responde ${r.status}`);
  const { url, cerrar } = await r.json(), adonde = cerrar ? exigirLocal(cerrar).href : null;
  return { url: exigirLocal(url).href, soltar: async () => { if (adonde) await fetch(adonde, { method: 'POST' }).catch(() => {}); } };
}
