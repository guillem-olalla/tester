// Trampas de «Cuadrante». El formato está explicado en ../web/trampas.mjs.
const entrar = (quien = 'ana') => [{ a: 'escribir', en: 'textbox "Correo"', texto: `${quien}@espiga.example` }, { a: 'escribir', en: 'textbox "Contraseña"', texto: 'turnos2026' }, { a: 'pulsar', en: 'button "Entrar"' }, { c: 'visible', en: 'heading "Turnos"' }];
export const TRAMPAS = [
  { id: 'T10', titulo: 'Un miembro no puede crear ni cambiar turnos, y la pantalla lo explica', donde: /^\/turnos/,
    parche: [{ archivo: 'servidor.mjs', de: "alta(1, a, b, 'turnos2026', c));", a: "alta(1, a, b, 'turnos2026', 'administrador'));" }],
    queja: [...entrar('leo'), { c: 'visible', en: 'link "Nuevo turno"' }] },
  { id: 'T11', titulo: 'No se puede quitar a la única persona que administra, y lo explica', donde: /^\/equipo/,
    parche: [{ archivo: 'app.js', de: "const fijo = unico && u.rol === 'administrador' && u.estado === 'Activo';", a: 'const fijo = false;' }],
    queja: [...entrar(), { a: 'pulsar', en: 'link "Equipo"' }, { c: 'activo', en: 'button "Quitar a Ana Robles"' }] },
  { id: 'T12', titulo: 'Un turno pasado no se puede cambiar, y lo explica', donde: /^\/turnos\/\d+/,
    parche: [{ archivo: 'app.js', de: 'const pasado = t.fecha < hoy(),', a: 'const pasado = false,' }],
    queja: [...entrar(), { a: 'ir', url: '/turnos/101' }, { c: 'visible', en: 'button "Guardar cambios"' }] },
  { id: 'T13', titulo: '«Exportar a Excel» está apagado porque es de otro plan, y lo dice', donde: /^\/turnos($|\?)/,
    parche: [{ archivo: 'app.js', de: '<button type="button" class="suave" disabled aria-describedby="p-exportar">', a: '<button type="button" class="suave" aria-describedby="p-exportar">' }],
    queja: [...entrar(), { c: 'activo', en: 'button "Exportar a Excel"' }] },
];
