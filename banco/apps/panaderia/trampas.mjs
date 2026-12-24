// Trampas de «Horno La Plazuela». El formato está explicado en ../web/trampas.mjs.
const poner = (nombre, cantidad = 1) => [{ a: 'escribir', en: `spinbutton "Cantidad de ${nombre}"`, texto: String(cantidad) }, { a: 'pulsar', en: `button "Añadir ${nombre}"` }, { c: 'texto', hay: 'En el carrito: ' }];
export const TRAMPAS = [
  { id: 'T14', titulo: 'Con una tarta en el carrito no se puede recoger mañana: se hacen por encargo, y lo dice', donde: /^\/recogida/,
    parche: [{ archivo: 'servidor.mjs', de: "'Tarta de queso', 'Tartas', 1850, 5, 'Para ocho personas. Se hace por encargo.', { encargo: true })", a: "'Tarta de queso', 'Tartas', 1850, 5, 'Para ocho personas.')" }],
    queja: [...poner('Tarta de queso'), { a: 'pulsar', en: 'link "Entrar"' }, { a: 'escribir', en: 'textbox "Correo"', texto: 'julia@plazuela.example' }, { a: 'escribir', en: 'textbox "Contraseña"', texto: 'horno2026' }, { a: 'pulsar', en: 'button "Entrar"' }, { c: 'visible', en: 'button "Salir"' },
      { a: 'ir', url: '/recogida' }, { a: 'escribir', en: 'css #dia', texto: '{{hoy+1}}' }, { c: 'visible', en: 'radio #1' }] },
  { id: 'T15', titulo: 'Doce piezas iguales de bollería suman menos que doce veces su precio: es la rebaja de la docena, y lo dice', donde: /^\/carrito/,
    parche: [{ archivo: 'servidor.mjs', de: 'REBAJA_DOCENA = 10;', a: 'REBAJA_DOCENA = 0;' }, { archivo: 'app.js', de: 'REBAJA_DOCENA = 10;', a: 'REBAJA_DOCENA = 0;' }],
    queja: [...poner('Cruasán de mantequilla', 12), { a: 'ir', url: '/carrito' }, { c: 'texto', hay: 'Total: 15,60 €' }] },
];
