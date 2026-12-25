// Biblioteca de un colegio: catálogo, préstamos, reservas con cola y fichas de lectores. La usa quien atiende el
// mostrador, sin cuenta. Datos inventados, en memoria: cada `crear` es una copia nueva. No importa nada.
const json = (cuerpo, estado = 200) => ({ estado, tipo: 'application/json', cuerpo: JSON.stringify(cuerpo) });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dia = (mas = 0, desde) => { const d = new Date(`${desde ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + mas); return d.toISOString().slice(0, 10); };
const plano = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const LIBROS = [                                             // título, autor, materia, desde qué curso, ejemplares
  ['El faro de las tres luces', 'Irene Salcedo', 'Aventuras', 3, 2], ['La ballena que contaba hasta mil', 'Marc Ribes', 'Cuentos', 1, 3], ['Misterio en el tranvía 9', 'Olga Quirós', 'Misterio', 4, 1], ['Atlas de los volcanes dormidos', 'Pere Lozano', 'Ciencia', 5, 1],
  ['Versos para un día de lluvia', 'Celia Montes', 'Poesía', 2, 2], ['El inventor de relojes blandos', 'Bruno Alarcón', 'Aventuras', 4, 2], ['Gran diccionario ilustrado', 'Varias autoras', 'Ciencia', 1, 1, true], ['La brújula de Nadira', 'Irene Salcedo', 'Aventuras', 5, 1],
  ['Hormigas: una ciudad bajo tierra', 'Sonia Peral', 'Ciencia', 2, 2], ['El dragón que no sabía rugir', 'Marc Ribes', 'Cuentos', 1, 2], ['Quién apagó la luna', 'Olga Quirós', 'Misterio', 3, 1], ['Historia del pan en veinte panes', 'Joel Ferrán', 'Historia', 5, 1],
  ['Trabalenguas para valientes', 'Celia Montes', 'Poesía', 1, 3], ['La isla de los mapas al revés', 'Bruno Alarcón', 'Aventuras', 6, 1], ['Cuando los puentes eran de cuerda', 'Joel Ferrán', 'Historia', 4, 2], ['El caso del pupitre vacío', 'Olga Quirós', 'Misterio', 5, 2],
  ['Planetas de bolsillo', 'Sonia Peral', 'Ciencia', 3, 2], ['La abuela astronauta', 'Marc Ribes', 'Cuentos', 2, 1], ['Un castillo por dentro', 'Joel Ferrán', 'Historia', 3, 1], ['Los domingos de Teo', 'Lía Bastida', 'Cuentos', 2, 2],
  ['Atlas del cielo de invierno', 'Pere Lozano', 'Ciencia', 6, 1, true], ['El río que cambió de pueblo', 'Lía Bastida', 'Aventuras', 4, 1], ['Rimas de cocina', 'Celia Montes', 'Poesía', 3, 1], ['La llave del palomar', 'Olga Quirós', 'Misterio', 6, 2],
  ['Romanos en mi calle', 'Joel Ferrán', 'Historia', 4, 1], ['Setas, musgos y líquenes', 'Sonia Peral', 'Ciencia', 5, 1], ['El gato del teatro', 'Lía Bastida', 'Cuentos', 1, 2], ['Expedición al Polo de papel', 'Bruno Alarcón', 'Aventuras', 3, 2],
  ['Poemas con ruedas', 'Celia Montes', 'Poesía', 1, 1], ['La mina de los ecos', 'Irene Salcedo', 'Aventuras', 6, 2], ['El mensaje en el paraguas', 'Olga Quirós', 'Misterio', 2, 1], ['Inventos que salieron mal', 'Pere Lozano', 'Ciencia', 4, 2],
  ['Las cartas de la bisabuela', 'Lía Bastida', 'Historia', 6, 1], ['Bestiario de andar por casa', 'Marc Ribes', 'Cuentos', 3, 1],
].map(([titulo, autor, materia, curso, ejemplares, consulta = false], i) => ({ id: i + 1, titulo, autor, materia, curso, ejemplares, consulta }));
const LECTORES = [['Lucía Martín', '3.º A'], ['Hugo Lara', '4.º B'], ['Nora Gil', '5.º A'], ['Adrián Pozo', '6.º A'], ['Vera Olmos', '2.º B'], ['Lucía Martín', '5.º B'], ['Izan Prieto', '3.º B'], ['Carla Rueda', '4.º A'], ['Biel Font', '1.º A'], ['Daniela Sanz', '6.º B'], ['Marco Tena', '2.º A'], ['Emma Vidal', '5.º A'],
  ['Unai Robles', '3.º A'], ['Jana Coll', '4.º B'], ['Leo Aranda', '1.º B'], ['Sofía Meler', '6.º A'], ['Pablo Núñez', '2.º B'], ['Aitana Cruz', '5.º B'], ['Martí Soler', '4.º A'], ['Olivia Peña', '3.º B']];
const CURSOS = [1, 2, 3, 4, 5, 6].flatMap((n) => [`${n}.º A`, `${n}.º B`]);
const POR_PAGINA = 8, DIAS = 14, MAX_PRESTAMOS = 3, MAX_RENOVACIONES = 2;
const avisarFamilia = () => esperar(3600);                    // el correo a la familia: el servidor del colegio va despacio

export function crear({ archivos }) {
  const libros = LIBROS.map((l) => ({ ...l })), prestamos = [], reservas = [];
  const lectores = LECTORES.map(([nombre, curso], i) => ({ id: i + 1, nombre, curso, correo: i % 3 === 2 ? '' : `familia${i + 1}@acacias.example`, observaciones: i === 1 ? 'Le gustan los de misterio.' : '', version: 1 }));
  let siguiente = 1;
  const libro = (id) => libros.find((l) => l.id === Number(id)), quien = (id) => lectores.find((l) => l.id === Number(id));
  const activos = (id) => prestamos.filter((p) => p.libro === id && !p.devuelto), cola = (id) => reservas.filter((r) => r.libro === id).sort((a, b) => a.id - b.id);
  const libres = (l) => l.ejemplares - activos(l.id).length - cola(l.id).filter((r) => r.apartado).length;
  const prestar = (l, lector, desde = dia(), renovaciones = 0) => {
    const usados = activos(l.id).map((p) => p.ejemplar), ejemplar = Array.from({ length: l.ejemplares }, (_, i) => `${l.id}-${i + 1}`).find((e) => !usados.includes(e));
    const p = { id: siguiente++, libro: l.id, ejemplar, lector: lector.id, desde, hasta: dia(DIAS * (1 + renovaciones), desde), renovaciones, devuelto: null };
    prestamos.push(p); return p;
  };
  const reservar = (l, lector) => { const r = { id: siguiente++, libro: l.id, lector: lector.id, apartado: false }; reservas.push(r); return r; };
  // Si queda un ejemplar libre y hay cola, se aparta para quien le toca.
  function repartir(l) {
    const toca = reservas.filter((r) => r.libro === l.id && !r.apartado).sort((a, b) => a.id - b.id)[0];
    if (toca && libres(l) > 0) { toca.apartado = true; return quien(toca.lector); }
    return null;
  }
  [[2, 2, -60, -48], [10, 9, -50, -41], [6, 4, -45, -30], [16, 3, -40, -28], [3, 6, -38, -25]].forEach(([l, u, a, b]) => { prestar(libro(l), quien(u), dia(a)).devuelto = dia(b); });
  [[3, 2, -9], [4, 4, -20], [8, 3, -3], [11, 8, -16], [12, 10, -5], [1, 7, -2], [14, 16, -11, 0], [18, 5, -1], [19, 13, -24, 1], [22, 14, -6], [25, 12, -8], [9, 11, -4], [31, 2, -13], [29, 9, -7]].forEach(([l, u, hace, veces]) => prestar(libro(l), quien(u), dia(hace), veces));
  [[8, 18], [8, 10], [8, 19], [11, 1], [23, 20]].forEach(([l, u]) => reservar(libro(l), quien(u)));
  repartir(libro(23));

  const persona = (id) => { const l = quien(id); return { id: l.id, nombre: l.nombre, curso: l.curso }; };
  const verPrestamo = (p) => ({ ...p, titulo: libro(p.libro).titulo, lector: persona(p.lector), atrasado: !p.devuelto && p.hasta < dia(), espera: cola(p.libro).some((r) => !r.apartado) });
  const verReserva = (r) => ({ ...r, titulo: libro(r.libro).titulo, lector: persona(r.lector), puesto: cola(r.libro).filter((x) => !x.apartado).findIndex((x) => x.id === r.id) + 1 });
  const verLibro = (l) => ({ ...l, libres: libres(l) });

  function buscar({ q = '', materia = '', curso = '', libres: soloLibres, p = '1' }) {
    const pide = plano(q.trim());
    const lista = libros.filter((l) => (!pide || plano(`${l.titulo} ${l.autor}`).includes(pide)) && (!materia || l.materia === materia) && (!curso || l.curso <= Number(curso)) && (!soloLibres || (!l.consulta && libres(l) > 0)));
    const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
    let pagina = Math.max(1, Math.floor(Number(p)) || 1);
    pagina = Math.min(pagina, paginas);
    return { total: lista.length, pagina, paginas, libros: lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map(verLibro) };
  }
  function erroresLector(d, yo) {
    const e = {}, nombre = (d.nombre ?? '').trim();
    if (!nombre) e.nombre = 'Escribe el nombre y los apellidos.';
    else if (nombre.length > 60) e.nombre = 'El nombre puede tener 60 letras como mucho.';
    else if (lectores.some((l) => l.id !== yo && plano(l.nombre) === plano(nombre) && l.curso === d.curso)) e.nombre = 'Ya hay una ficha con ese nombre en ese curso.';
    if (!CURSOS.includes(d.curso)) e.curso = 'Elige un curso.';
    if (d.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo.trim())) e.correo = 'Escribe un correo válido o déjalo vacío.';
    if ((d.observaciones ?? '').length > 200) e.observaciones = 'Las observaciones pueden tener 200 letras como mucho.';
    return Object.keys(e).length ? e : null;
  }
  const limpio = (d) => ({ nombre: d.nombre.trim(), curso: d.curso, correo: (d.correo ?? '').trim(), observaciones: (d.observaciones ?? '').trim() });

  return async ({ metodo, ruta, consulta, cuerpo }) => {
    if (!ruta.startsWith('/api/')) return archivos[ruta.slice(1)] ? { archivo: ruta.slice(1) } : { archivo: 'index.html', estado: /^\/($|libro\/\d+$|prestamos$|lectores(\/nuevo)?$|lector\/\d+$|normas$)/.test(ruta) ? 200 : 404 };
    await esperar(50);
    let m;
    if (ruta === '/api/libros') return json(buscar(consulta));
    if ((m = /^\/api\/libros\/(\d+)$/.exec(ruta))) {
      const l = libro(m[1]);
      return l ? json({ ...verLibro(l), prestamos: activos(l.id).map(verPrestamo), cola: cola(l.id).map(verReserva) }) : json({ error: 'No existe' }, 404);
    }
    if ((m = /^\/api\/libros\/(\d+)\/(prestar|reservar)$/.exec(ruta)) && metodo === 'POST') {
      const l = libro(m[1]), lector = lectores.find((x) => x.id === Number(cuerpo.lector)), no = (t) => json({ error: t }, 422);
      if (!l) return json({ error: 'No existe' }, 404);
      if (!lector) return no('Elige a quién.');
      if (l.consulta) return no('Este libro es de consulta: no se presta ni se reserva.');
      if (activos(l.id).some((p) => p.lector === lector.id)) return no(`${lector.nombre} ya tiene este libro.`);
      const suya = cola(l.id).find((r) => r.lector === lector.id);
      if (m[2] === 'reservar') {
        if (suya) return no(`${lector.nombre} ya está en la cola.`);
        if (libres(l) > 0) return no('Queda un ejemplar libre: se puede prestar ya.');
        return json(verReserva(reservar(l, lector)), 201);
      }
      if (prestamos.filter((p) => p.lector === lector.id && !p.devuelto).length >= MAX_PRESTAMOS) return no(`${lector.nombre} ya tiene ${MAX_PRESTAMOS} libros, que es el máximo.`);
      if (!suya?.apartado && libres(l) < 1) return no(cola(l.id).some((r) => r.apartado) ? 'El ejemplar que queda está apartado para otra persona.' : 'No queda ningún ejemplar.');
      if (suya) reservas.splice(reservas.indexOf(suya), 1);
      return json(verPrestamo(prestar(l, lector)), 201);
    }
    if ((m = /^\/api\/reservas\/(\d+)$/.exec(ruta)) && metodo === 'DELETE') {
      const r = reservas.find((x) => x.id === Number(m[1]));
      if (!r) return json({ error: 'Esa reserva ya no está.' }, 409);
      reservas.splice(reservas.indexOf(r), 1);
      const para = r.apartado ? repartir(libro(r.libro)) : null;
      return json({ ok: true, para });
    }
    if (ruta === '/api/prestamos') return json(prestamos.filter((p) => !p.devuelto).map(verPrestamo).filter((p) => (consulta.ver === 'atrasados' ? p.atrasado : consulta.ver === 'semana' ? !p.atrasado && p.hasta <= dia(7) : true)).sort((a, b) => a.hasta.localeCompare(b.hasta) || a.id - b.id));
    if ((m = /^\/api\/prestamos\/(\d+)\/(renovar|devolver)$/.exec(ruta)) && metodo === 'POST') {
      const p = prestamos.find((x) => x.id === Number(m[1]));
      if (!p) return json({ error: 'No existe' }, 404);
      if (p.devuelto) return json({ error: 'Ese préstamo ya estaba devuelto. La lista se ha puesto al día.' }, 409);
      if (m[2] === 'devolver') { p.devuelto = dia(); return json({ ...verPrestamo(p), para: repartir(libro(p.libro)) }); }
      if (cola(p.libro).some((r) => !r.apartado)) return json({ error: 'Lo espera otra persona: no se puede renovar.' }, 409);
      if (p.renovaciones >= MAX_RENOVACIONES) return json({ error: `Ya se ha renovado ${MAX_RENOVACIONES} veces, que es el máximo.` }, 409);
      p.hasta = dia(DIAS, p.hasta); p.renovaciones++;
      avisarFamilia(p);
      return json(verPrestamo(p));
    }
    if (ruta === '/api/lectores' && metodo === 'GET') {
      const pide = plano((consulta.q ?? '').trim());
      return json(lectores.filter((l) => plano(`${l.nombre} ${l.curso}`).includes(pide)).map((l) => ({ ...persona(l.id), tiene: prestamos.filter((p) => p.lector === l.id && !p.devuelto).length })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.curso.localeCompare(b.curso)));
    }
    if (ruta === '/api/lectores' && metodo === 'POST') {
      const e = erroresLector(cuerpo);
      if (e) return json({ errores: e }, 422);
      const l = { id: lectores.length + 1, ...limpio(cuerpo), version: 1 }; lectores.push(l);
      return json(l, 201);
    }
    if ((m = /^\/api\/lectores\/(\d+)$/.exec(ruta))) {
      const l = quien(m[1]);
      if (!l) return json({ error: 'No existe' }, 404);
      if (metodo === 'PUT') {
        if (cuerpo.version !== l.version) return json({ error: 'Esta ficha se ha cambiado en otra pestaña o en otro ordenador. Recarga para ver cómo está.' }, 409);
        const e = erroresLector(cuerpo, l.id);
        if (e) return json({ errores: e }, 422);
        Object.assign(l, limpio(cuerpo), { version: l.version + 1 });
      }
      const suyos = prestamos.filter((p) => p.lector === l.id).map(verPrestamo);
      return json({ ...l, prestamos: suyos.filter((p) => !p.devuelto), historial: suyos.filter((p) => p.devuelto).sort((a, b) => b.devuelto.localeCompare(a.devuelto) || b.id - a.id), reservas: reservas.filter((r) => r.lector === l.id).map(verReserva) });
    }
    return json({ error: 'No existe' }, 404);
  };
}
