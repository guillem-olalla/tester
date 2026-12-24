// Qué se le dice al tester (DESCRIPCION) y qué hay de verdad en la aplicación (INVENTARIO), para medir la cobertura:
// pantallas por su dirección, controles por cómo salen en la pantalla y estados por el texto que los distingue.
// test/inventario.test.mjs comprueba en la variante limpia que todo lo que se apunta aquí existe y se puede alcanzar.
export const DESCRIPCION = 'Web de un centro cívico. Sirve para buscar talleres, ver su ficha, reservar plaza, consultar y cancelar reservas y escribir al centro. No hace falta cuenta.';
export const INVENTARIO = {
  pantallas: { catalogo: /^\/($|\?)/, ficha: /^\/taller\//, reservar: /^\/reservar\/\d/, hecha: /^\/reservar\/hecha/, reserva: /^\/reserva\//, 'mis-reservas': /^\/mis-reservas/, contacto: /^\/contacto/, ayuda: /^\/ayuda/ },
  controles: { catalogo: ['searchbox "Buscar"', 'combobox "Categoría"', 'combobox "Ordenar por"', 'button "Quitar filtros"', 'button "Anterior"', 'button "Siguiente"', 'link "Cerámica'], ficha: ['link "Reservar plaza"', 'button "Consultar plazas libres"', 'link "Volver a los talleres"'],
    reservar: ['Nombre y apellidos', 'Correo', 'Teléfono', 'Día que vienes', 'Plazas', 'Comentario', 'Acepto las normas', 'button "Reservar"'], hecha: ['link "Ver mi reserva"'], reserva: ['button "Cancelar reserva"', 'button "Sí, cancelar"', 'button "No, la mantengo"'],
    'mis-reservas': ['Correo con el que reservaste', 'button "Buscar mis reservas"'], contacto: ['textbox "Nombre"', 'textbox "Correo"', 'textbox "Mensaje"', 'button "Enviar mensaje"'] },
  estados: { 'sin resultados': /No hay talleres con esa búsqueda/, 'taller completo': /No quedan plazas: por eso/, 'consulta lenta': /Quedan \d+ plazas libres/, 'errores de la reserva': /Escribe tu nombre|Elige una fecha|Escribe un correo/, 'reserva cancelada': /Reserva cancelada/, 'sin reservas': /No hay reservas con ese correo/, 'mensaje enviado': /Mensaje enviado/, 'fallo de red': /No hemos podido/, 'no existe': /no existe\./ },
};
