// Trampas de la biblioteca del colegio. El formato está explicado en ../web/trampas.mjs.
export const TRAMPAS = [
  { id: 'T16', titulo: 'Un préstamo que espera otra persona no se puede renovar, y lo explica al lado y en las normas', donde: /^\/(prestamos|libro\/8|lector\/3)/,
    parche: [{ archivo: 'app.js', de: "p.espera ? 'Lo espera otra persona: no se puede renovar.' : ", a: '' }, { archivo: 'servidor.mjs', de: "      if (cola(p.libro).some((r) => !r.apartado)) return json({ error: 'Lo espera otra persona: no se puede renovar.' }, 409);\n", a: '' }],
    queja: [{ a: 'ir', url: '/libro/8' }, { a: 'pulsar', en: 'button "Renovar La brújula de Nadira, Nora Gil"' }, { c: 'texto', hay: 'se devuelve ahora el' }] },
  { id: 'T17', titulo: 'Los libros de consulta no se prestan ni se reservan, y su página explica por qué', donde: /^\/libro\/(7|21)$/,
    parche: [{ archivo: 'servidor.mjs', de: "'Varias autoras', 'Ciencia', 1, 1, true]", a: "'Varias autoras', 'Ciencia', 1, 1]" }],
    queja: [{ a: 'ir', url: '/libro/7' }, { c: 'visible', en: 'heading "Gran diccionario ilustrado"' }, { c: 'visible', en: 'button "Prestar"' }] },
];
