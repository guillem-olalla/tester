// Fichas de los fallos de «Horno La Plazuela». El formato está explicado en ../web/fallos.mjs. Es de la reserva: se mide
// aparte del banco (mediciones/README.md).
const entrar = (quien = 'julia') => [{ a: 'pulsar', en: 'link "Entrar"' }, { a: 'escribir', en: 'textbox "Correo"', texto: `${quien}@plazuela.example` }, { a: 'escribir', en: 'textbox "Contraseña"', texto: 'horno2026' }, { a: 'pulsar', en: 'button "Entrar"' }, { c: 'visible', en: 'button "Salir"' }];
const poner = (nombre, cantidad = 1) => [{ a: 'ir', url: '/' }, { a: 'escribir', en: `spinbutton "Cantidad de ${nombre}"`, texto: String(cantidad) }, { a: 'pulsar', en: `button "Añadir ${nombre}"` }, { c: 'texto', hay: 'En el carrito: ' }];
const recoger = (dia = '{{hoy+4}}', franja = 2) => [{ a: 'ir', url: '/recogida' }, { a: 'escribir', en: 'textbox "Teléfono"', texto: '600111222' }, { a: 'escribir', en: 'css #dia', texto: dia }, { a: 'marcar', en: `radio #${franja}` }];
const HACER = { a: 'pulsar', en: 'button "Hacer el pedido"' }, MIS = [{ a: 'ir', url: '/mis-pedidos' }, { c: 'visible', en: 'heading "Mis pedidos"' }];

export const FALLOS = [
  { id: 'P01', variante: 'panaderia-1', categoria: 'acciones', gravedad: 'media', titulo: '«Repetir este pedido» pone una sola unidad de cada producto, no las que se pidieron',
    parche: [{ archivo: 'app.js', de: 'anadir(x.producto, x.cantidad)', a: 'anadir(x.producto)' }],
    guion: [...entrar(), { a: 'ir', url: '/pedido/PD-101' }, { c: 'texto', hay: '6 × Cruasán de mantequilla' }, { a: 'pulsar', en: 'button "Repetir este pedido"' }, { c: 'valor', en: 'spinbutton "Cantidad de Cruasán de mantequilla"', es: '6' }],
    llego: /^\/pedido\/[\w-]+$/, provoco: [{ a: 'pulsar', en: /repetir/i }] },
  { id: 'P02', variante: 'panaderia-1', categoria: 'datos', gravedad: 'grave', titulo: 'Al cambiar las cantidades de un pedido, el total sigue siendo el de antes',
    parche: [{ archivo: 'servidor.mjs', de: '      p.total = totalDe(p.lineas);\n', a: '' }],
    guion: [...entrar(), { a: 'ir', url: '/pedido/PD-103' }, { c: 'texto', hay: 'Total: 7,60 €' }, { a: 'pulsar', en: 'link "Cambiar el pedido"' }, { a: 'escribir', en: 'spinbutton "Cantidad de Hogaza de centeno"', texto: '3' }, { a: 'pulsar', en: 'button "Guardar los cambios"' }, { c: 'texto', hay: 'Cambios guardados' }, { c: 'texto', hay: 'Total: 16,00 €' }],
    llego: /^\/pedido\/[\w-]+\/cambiar/, provoco: [{ a: /escribir|teclear/, en: /cantidad/i, antes: /\/cambiar$/ }, { a: 'pulsar', en: /guardar/i, antes: /\/cambiar$/ }] },
  { id: 'P03', variante: 'panaderia-1', categoria: 'datos', gravedad: 'media', titulo: 'Al anular un pedido, sus productos no vuelven a las existencias',
    parche: [{ archivo: 'servidor.mjs', de: '        deVuelta(p.lineas);\n', a: '' }],
    guion: [...entrar(), ...poner('Hogaza de centeno', 3), ...recoger(), HACER, { c: 'texto', hay: 'Pedido hecho' }, { a: 'pulsar', en: 'button "Anular el pedido"' }, { a: 'pulsar', en: 'button "Sí, anular"' }, { c: 'texto', hay: 'Pedido anulado' }, { a: 'ir', url: '/' }, { c: 'texto', en: 'listitem ~ "Hogaza de centeno"', hay: 'Quedan 8' }],
    llego: /^\/pedido\/[\w-]+$/, provoco: [{ a: 'pulsar', en: /s[ií], anular/i }] },
  { id: 'P04', variante: 'panaderia-1', categoria: 'estado', gravedad: 'media', titulo: 'Al cambiar de día no queda ninguna franja marcada, pero el pedido sale con la que se había elegido antes',
    parche: [{ archivo: 'app.js', de: '    elegido.franja = suya;\n', a: '' }],
    guion: [...entrar(), ...poner('Pan sin sal'), ...recoger(), { a: 'escribir', en: 'css #dia', texto: '{{hoy+5}}' }, { c: 'marcado', en: 'radio #2', es: false }, HACER, { c: 'texto', hay: 'Elige una franja' }],
    llego: /^\/(recogida|pedido\/[\w-]+\/cambiar)/, provoco: [{ a: /marcar|pulsar/, en: /radio|franja|texto|css/i, antes: /^\/(recogida|pedido\/[\w-]+\/cambiar)/ }, { a: /escribir|teclear/, en: /d[ií]a/i }, { a: 'pulsar', en: /hacer|guardar/i }] },
  { id: 'P05', variante: 'panaderia-1', categoria: 'concurrencia', gravedad: 'grave', titulo: 'Dos pedidos a la vez se quedan los dos con el último hueco de una franja',
    parche: [{ archivo: 'servidor.mjs', de: '      e = errores(cuerpo);                                                          // mientras tanto ha podido entrar otro\n      if (e) return json({ errores: e }, 422);\n', a: '' }],
    guion: [...entrar(), ...poner('Pan sin sal'), ...recoger('{{hoy+1}}', 3), { c: 'texto', hay: '11:00 a 12:30 · queda 1 hueco' }, { a: 'pestana', n: 'nueva', url: '/recogida' }, ...recoger('{{hoy+1}}', 3).slice(1),
      { a: 'a_la_vez', acciones: [{ ...HACER, pestana: 1 }, { ...HACER, pestana: 2 }] }, { a: 'esperar', ms: 800 }, ...MIS, { c: 'cuantos', en: 'article', son: 4 }],
    llego: /^\/recogida/, provoco: [{ a: 'a_la_vez', en: /hacer/i, veces: 2 }] },
  { id: 'P06', variante: 'panaderia-1', categoria: 'red', gravedad: 'grave', titulo: 'Con la red lenta, un solo pedido se apunta dos veces',
    parche: [{ archivo: 'app.js', de: "pedir('POST', '/api/pedidos', { ...d, clave })", a: "pedir('POST', '/api/pedidos', { ...d, clave: Math.random().toString(36).slice(2) })" }],
    guion: [...entrar(), ...poner('Pan sin sal'), ...recoger(), { a: 'red', modo: 'lenta', ms: 3500, ruta: '/api/pedidos' }, HACER, { a: 'esperar', ms: 4000 }, { c: 'texto', hay: 'Pedido hecho' }, { a: 'red', modo: 'normal' }, ...MIS, { c: 'cuantos', en: 'article', son: 4 }],
    llego: /^\/recogida/, provoco: [{ a: 'pulsar', en: /hacer/i, red: 'lenta' }] },
  { id: 'P07', variante: 'panaderia-1', categoria: 'bloqueos', gravedad: 'grave', titulo: 'Si falta un dato al hacer el pedido, el botón se queda en «Enviando…» y ya no se puede enviar',
    parche: [{ archivo: 'app.js', de: 'errores.franja) await otraVez();\n      mostrarErrores(form', a: 'errores.franja) await otraVez();\n      return mostrarErrores(form' }],
    guion: [...entrar(), ...poner('Pan sin sal'), { a: 'ir', url: '/recogida' }, HACER, { c: 'texto', hay: 'Elige el día de recogida' }, ...recoger().slice(1), HACER, { c: 'texto', hay: 'Pedido hecho' }],
    llego: /^\/recogida/, provoco: [{ a: 'pulsar', en: /hacer/i, visto: /Elige el día de recogida\.|Elige una franja\.|Escribe un teléfono|necesitan 2 días\.|200 letras como mucho/ }] },
  { id: 'P08', variante: 'panaderia-1', categoria: 'movil', gravedad: 'grave', titulo: 'En el móvil, los pedidos del obrador salen sin las notas, ni siquiera las de alergias',
    parche: [{ archivo: 'estilo.css', de: '  .pedidos tr { border:', a: '  .pedidos .nota { display: none; } .pedidos tr { border:' }],
    guion: [{ a: 'pantalla', ancho: 375, alto: 667 }, ...entrar('obrador'), { c: 'visible', en: 'texto "PD-105"' }, { c: 'texto', hay: 'Alergia a los frutos secos' }],
    llego: /^\/obrador$/, provoco: [{ url: /^\/obrador$/, anchoMax: 760 }] },
];
