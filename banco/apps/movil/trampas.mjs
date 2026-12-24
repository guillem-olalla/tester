// Trampas de «Despensa». El formato está explicado en ../web/trampas.mjs.
const YOGUR = 'listitem ~ "Yogur natural"';
export const TRAMPAS = [
  { id: 'T06', titulo: 'Pasados 6 segundos, un producto borrado ya no se puede recuperar: para eso está «Deshacer»', donde: /^\/(#\/)?$/,
    parche: [{ archivo: 'app.js', de: 'deshacer ? 6000 : 4000', a: 'deshacer ? 600000 : 4000' }],
    queja: [{ a: 'pulsar', en: `button #4 << ${YOGUR}` }, { a: 'esperar', ms: 7000 }, { a: 'pulsar', en: 'button "Deshacer"' }, { c: 'visible', en: YOGUR }] },
  { id: 'T07', titulo: 'Sin conexión la copia queda pendiente, y lo dice', donde: /#\/ajustes/,
    parche: [{ archivo: 'app.js', de: "'Sin conexión: la copia queda pendiente y se guardará cuando vuelva. Tus productos siguen en este móvil.'", a: '`Copia guardada: ${datos.productos.length} productos.`' }],
    queja: [{ a: 'pulsar', en: 'link "Ajustes"' }, { a: 'red', modo: 'cortada' }, { a: 'pulsar', en: 'button "Guardar copia"' }, { c: 'texto', hay: 'Copia guardada' }] },
  { id: 'T08', titulo: 'El nombre no admite más de 40 letras, y el contador lo dice', donde: /#\/(anadir|producto)/,
    parche: [{ archivo: 'app.js', de: 'id="nombre" maxlength="40"', a: 'id="nombre" maxlength="400"' }],
    queja: [{ a: 'pulsar', en: 'link "Añadir"' }, { a: 'teclear', en: 'textbox "Nombre"', texto: '{{a*44}}fin', ritmo: 1 }, { c: 'valor', en: 'textbox "Nombre"', es: '{{a*44}}fin' }] },
  { id: 'T09', titulo: 'El botón de gastar está apagado cuando no queda producto, y pone «No queda»', donde: /^\/(#\/)?$/,
    parche: [{ archivo: 'app.js', de: "${p.cantidad > 0 ? '' : ' disabled'}", a: '' }],
    queja: [{ c: 'activo', en: 'button #1 << listitem ~ "Tomate triturado"' }] },
];
