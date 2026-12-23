// Despensa: app de móvil instalable que funciona sin conexión. Datos inventados. Los productos viven en el móvil
// (localStorage); el servidor solo sirve los archivos y guarda la copia de seguridad en memoria.
const json = (cuerpo, estado = 200) => ({ estado, tipo: 'application/json', cuerpo: JSON.stringify(cuerpo) });

export function crear({ archivos }) {
  let copia = null;
  return async ({ metodo, ruta, cuerpo }) => {
    if (ruta === '/api/copia') {
      if (metodo === 'POST') { copia = { productos: cuerpo.productos ?? [], cuando: new Date().toISOString() }; return json({ ok: true, cuando: copia.cuando }); }
      return copia ? json(copia) : json({ error: 'No hay copia' }, 404);
    }
    if (ruta === '/') return { archivo: 'index.html' };
    return archivos[ruta.slice(1)] ? { archivo: ruta.slice(1) } : { estado: 404, cuerpo: 'No existe' };
  };
}
