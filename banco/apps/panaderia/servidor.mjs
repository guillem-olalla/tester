// Horno La Plazuela: pedidos de una panadería, con cuentas de cliente y de obrador. Datos inventados, en memoria: cada
// `crear` es una copia nueva. No importa nada, porque la fábrica lo carga desde la memoria. El dinero va en céntimos.
const json = (cuerpo, estado = 200, cabeceras) => ({ estado, tipo: 'application/json', cuerpo: JSON.stringify(cuerpo), cabeceras });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dia = (mas = 0) => { const d = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + mas); return d.toISOString().slice(0, 10); };
const P = (id, nombre, familia, precio, quedan, texto, mas = {}) => ({ id, nombre, familia, precio, quedan, texto, ...mas });
const PRODUCTOS = [
  P(1, 'Barra de cuarto', 'Panes', 95, 60, 'Harina de trigo, miga blanca y corteza fina.'),
  P(2, 'Hogaza de centeno', 'Panes', 420, 8, 'Un kilo. Aguanta tierna cuatro días.'),
  P(3, 'Pan de molde integral', 'Panes', 310, 12, 'Cortado o entero, como prefieras: dilo en las notas.'),
  P(4, 'Chapata de aceite', 'Panes', 145, 25, 'Miga abierta y aceite de oliva.'),
  P(5, 'Pan sin sal', 'Panes', 120, 10, 'La barra de siempre, sin sal añadida.'),
  P(6, 'Cruasán de mantequilla', 'Bollería', 130, 48, 'Hojaldrado de un día para otro.'),
  P(7, 'Ensaimada pequeña', 'Bollería', 150, 36, 'Con azúcar glas por encima.'),
  P(8, 'Napolitana de chocolate', 'Bollería', 165, 30, 'Dos barritas de chocolate negro.'),
  P(9, 'Caracola de canela', 'Bollería', 170, 0, 'Con pasas y canela.'),
  P(10, 'Magdalena de limón', 'Bollería', 85, 60, 'Con ralladura de limón.'),
  P(11, 'Tarta de queso', 'Tartas', 1850, 5, 'Para ocho personas. Se hace por encargo.', { encargo: true }),
  P(12, 'Tarta de manzana', 'Tartas', 1600, 6, 'Para ocho personas. Se hace por encargo.', { encargo: true }),
  P(13, 'Empanada de atún', 'Salado', 1240, 7, 'Entera, de cuatro raciones.'),
  P(14, 'Coca de verduras', 'Salado', 380, 14, 'Pimiento, cebolla y berenjena.'),
  P(15, 'Rosquilletas con semillas', 'Salado', 240, 20, 'Bolsa de doscientos gramos.'),
  P(16, 'Quiche de puerros', 'Salado', 980, 6, 'Para cuatro personas.'),
];
const FRANJAS = ['08:00 a 09:30', '09:30 a 11:00', '11:00 a 12:30', '12:30 a 14:00', '17:00 a 19:00'], CUPO = 4;
const ESTADOS = ['Recibido', 'En el horno', 'Listo', 'Entregado'];
const REBAJA_DOCENA = 10;                                     // por ciento, desde doce piezas iguales de bollería
const importe = (p, cantidad) => (p.familia === 'Bollería' && cantidad >= 12 ? Math.round(p.precio * cantidad * (100 - REBAJA_DOCENA) / 100) : p.precio * cantidad);

export function crear({ archivos }) {
  const productos = PRODUCTOS.map((p) => ({ ...p })), pedidos = [], sesiones = new Map(), hechos = new Map();
  const usuarios = [['julia', 'Julia Serra', 'cliente'], ['tomas', 'Tomás Rey', 'cliente'], ['obrador', 'Obrador', 'obrador']].map(([q, nombre, rol]) => ({ correo: `${q}@plazuela.example`, clave: 'horno2026', nombre, rol }));
  const producto = (id) => productos.find((p) => p.id === Number(id));
  const totalDe = (lineas) => lineas.reduce((t, l) => t + importe(producto(l.producto), l.cantidad), 0);
  let siguiente = 101;
  const apuntar = (cliente, correo, d, franja, lineas, estado = 'Recibido', notas = '', telefono = '600000000') => {
    const p = { codigo: `PD-${siguiente++}`, cliente, correo, dia: d, franja, lineas, notas, telefono, estado, total: totalDe(lineas), version: 1 };
    pedidos.push(p); return p;
  };
  const l = (...pares) => pares.map(([id, cantidad]) => ({ producto: id, cantidad }));
  apuntar('Julia Serra', 'julia@plazuela.example', dia(-3), FRANJAS[1], l([6, 6], [1, 2]), 'Entregado');
  apuntar('Julia Serra', 'julia@plazuela.example', dia(1), FRANJAS[0], l([13, 1]), 'En el horno', 'Poco hecha, por favor.');
  apuntar('Julia Serra', 'julia@plazuela.example', dia(3), FRANJAS[2], l([2, 1], [10, 4]));
  apuntar('Tomás Rey', 'tomas@plazuela.example', dia(2), FRANJAS[3], l([14, 2]));
  const vecinos = [['Carmen Olmo', [4, 2], 'Alergia a los frutos secos: en una bolsa aparte.'], ['Ramón Vila', [1, 4], ''], ['Elisa Prado', [7, 6], ''], ['Nadia Costa', [15, 2], ''], ['Gabriel Luna', [3, 1], 'Cortado fino.'], ['Irene Pons', [8, 4], ''], ['Félix Mora', [16, 1], 'Alergia al huevo: avisar si la masa lleva.']];
  vecinos.forEach(([n, par, notas], i) => apuntar(n, '', dia(1), i < 4 ? FRANJAS[1] : FRANJAS[2], l(par), i === 1 ? 'En el horno' : 'Recibido', notas));

  const huecos = (d, franja, menos) => CUPO - pedidos.filter((p) => p.dia === d && p.franja === franja && p.estado !== 'Anulado' && p.codigo !== menos).length;
  const deVuelta = (lineas) => lineas.forEach((x) => { producto(x.producto).quedan += x.cantidad; });
  const sacar = (lineas) => lineas.forEach((x) => { producto(x.producto).quedan -= x.cantidad; });

  // `antes`, si se cambia un pedido: lo suyo ya está apartado y su hueco ya es suyo.
  function errores(c, antes) {
    const e = {}, lineas = Array.isArray(c.lineas) ? c.lineas : [];
    if (!lineas.length) e.pedido = antes ? 'Deja al menos un producto. Si ya no lo quieres, anula el pedido.' : 'El carrito está vacío.';
    for (const x of lineas) {
      const p = producto(x.producto), tope = p ? p.quedan + (antes?.lineas.find((y) => y.producto === p.id)?.cantidad ?? 0) : 0;
      if (!p || !Number.isInteger(x.cantidad) || x.cantidad < 1) e.pedido ??= 'Hay una cantidad que no vale: pon un número entero, de 1 en adelante.';
      else if (x.cantidad > tope) e.pedido ??= tope ? `Solo quedan ${tope} de «${p.nombre}». Baja la cantidad.` : `«${p.nombre}» se ha agotado. Quítalo para seguir.`;
    }
    if (!/^[+\d][\d\s]{8,15}$/.test((c.telefono ?? '').trim())) e.telefono = 'Escribe un teléfono de 9 cifras, por si hay que avisarte.';
    const encargo = lineas.some((x) => producto(x.producto)?.encargo), desde = dia(encargo ? 2 : 1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.dia ?? '')) e.dia = 'Elige el día de recogida.';
    else if (c.dia < desde) e.dia = encargo ? 'Las tartas se hacen por encargo y necesitan 2 días.' : 'Los pedidos se recogen a partir de mañana.';
    else if (c.dia > dia(7)) e.dia = 'Como mucho, con una semana de antelación.';
    else if (!FRANJAS.includes(c.franja)) e.franja = 'Elige una franja.';
    else if (huecos(c.dia, c.franja, antes?.codigo) < 1) e.franja = 'Esa franja se acaba de completar. Elige otra.';
    if ((c.notas ?? '').length > 200) e.notas = 'Las notas pueden tener 200 letras como mucho.';
    return Object.keys(e).length ? e : null;
  }
  const lineasDe = (c) => c.lineas.map((x) => ({ producto: Number(x.producto), cantidad: x.cantidad }));
  const conNombres = (p) => ({ ...p, correo: undefined, lineas: p.lineas.map((x) => ({ ...x, nombre: producto(x.producto).nombre, importe: importe(producto(x.producto), x.cantidad) })) });

  return async ({ metodo, ruta, consulta, cuerpo, galletas }) => {
    if (!ruta.startsWith('/api/')) return archivos[ruta.slice(1)] ? { archivo: ruta.slice(1) } : { archivo: 'index.html', estado: /^\/($|entrar$|carrito$|recogida$|mis-pedidos$|pedido\/[\w-]+(\/cambiar)?$|obrador(\/existencias)?$|informacion$)/.test(ruta) ? 200 : 404 };
    await esperar(50);
    let m;
    const yo = usuarios.find((u) => u.correo === sesiones.get(galletas.sesion));
    if (ruta === '/api/productos') return json(productos);
    if (ruta === '/api/franjas') return json(FRANJAS.map((nombre) => ({ nombre, huecos: Math.max(0, huecos(consulta.dia, nombre, consulta.menos)) })));
    if (ruta === '/api/yo') return json(yo ? { nombre: yo.nombre, rol: yo.rol } : null);
    if (ruta === '/api/entrar') {
      const u = usuarios.find((x) => x.correo === (cuerpo.correo ?? '').trim().toLowerCase() && x.clave === cuerpo.clave);
      if (!u) return json({ errores: { clave: 'El correo o la contraseña no son correctos.' } }, 422);
      const s = `s${Math.random().toString(36).slice(2)}`; sesiones.set(s, u.correo);
      return json({ nombre: u.nombre, rol: u.rol }, 200, { 'set-cookie': `sesion=${s}; Path=/; HttpOnly; SameSite=Lax` });
    }
    if (ruta === '/api/salir') { sesiones.delete(galletas.sesion); return json({ ok: true }, 200, { 'set-cookie': 'sesion=; Path=/; Max-Age=0' }); }
    if (!yo) return json({ error: 'Sesión caducada' }, 401);

    if (ruta === '/api/pedidos' && metodo === 'GET') return json(pedidos.filter((p) => p.correo === yo.correo).sort((a, b) => b.dia.localeCompare(a.dia) || b.codigo.localeCompare(a.codigo)).map(conNombres));
    if (ruta === '/api/pedidos' && metodo === 'POST') {
      if (yo.rol !== 'cliente') return json({ errores: { pedido: 'Con la cuenta del obrador no se hacen pedidos.' } }, 422);
      const repetido = () => hechos.get(`${yo.correo} ${cuerpo.clave}`);         // el mismo envío puede llegar dos veces
      if (repetido()) return json(conNombres(repetido()));
      let e = errores(cuerpo);
      if (e) return json({ errores: e }, 422);
      await esperar(180);                                                           // se manda a la impresora del obrador
      if (repetido()) return json(conNombres(repetido()));
      e = errores(cuerpo);                                                          // mientras tanto ha podido entrar otro
      if (e) return json({ errores: e }, 422);
      const p = apuntar(yo.nombre, yo.correo, cuerpo.dia, cuerpo.franja, lineasDe(cuerpo), 'Recibido', (cuerpo.notas ?? '').trim(), cuerpo.telefono.trim());
      sacar(p.lineas); hechos.set(`${yo.correo} ${cuerpo.clave}`, p);
      return json(conNombres(p), 201);
    }
    if ((m = /^\/api\/pedidos\/([\w-]+)(\/anular)?$/.exec(ruta))) {
      const p = pedidos.find((x) => x.codigo === m[1] && x.correo === yo.correo);
      if (!p) return json({ error: 'No existe' }, 404);
      if (metodo === 'GET') return json(conNombres(p));
      if (p.estado !== 'Recibido') return json({ error: p.estado === 'Anulado' ? 'Este pedido ya está anulado.' : `El pedido está «${p.estado}» y ya no se puede cambiar ni anular.` }, 409);
      if (m[2]) {
        p.estado = 'Anulado'; p.version++;
        deVuelta(p.lineas);
        return json(conNombres(p));
      }
      if (cuerpo.version !== p.version) return json({ error: 'Este pedido se ha cambiado en otra pestaña o en otro móvil. Recarga para ver cómo está.' }, 409);
      const e = errores(cuerpo, p);
      if (e) return json({ errores: e }, 422);
      deVuelta(p.lineas);
      Object.assign(p, { lineas: lineasDe(cuerpo), dia: cuerpo.dia, franja: cuerpo.franja, notas: (cuerpo.notas ?? '').trim(), telefono: cuerpo.telefono.trim(), version: p.version + 1 });
      p.total = totalDe(p.lineas);
      sacar(p.lineas);
      return json(conNombres(p));
    }

    if (yo.rol !== 'obrador') return json({ error: 'Solo para el obrador.' }, 403);
    if (ruta === '/api/obrador') return json(pedidos.filter((p) => p.dia === consulta.dia && p.estado !== 'Anulado').sort((a, b) => a.franja.localeCompare(b.franja) || a.codigo.localeCompare(b.codigo)).map(conNombres));
    if ((m = /^\/api\/obrador\/pedidos\/([\w-]+)$/.exec(ruta)) && metodo === 'PUT') {
      const p = pedidos.find((x) => x.codigo === m[1]);
      if (!p) return json({ error: 'No existe' }, 404);
      if (p.estado !== cuerpo.de) return json({ error: `El pedido ${p.codigo} ha cambiado mientras tanto: está «${p.estado}».` }, 409);
      if (Math.abs(ESTADOS.indexOf(cuerpo.a) - ESTADOS.indexOf(p.estado)) !== 1 || !ESTADOS.includes(cuerpo.a)) return json({ error: 'Ese cambio de estado no se puede hacer.' }, 409);
      p.estado = cuerpo.a; p.version++;
      return json(conNombres(p));
    }
    if ((m = /^\/api\/obrador\/productos\/(\d+)$/.exec(ruta)) && metodo === 'PUT') {
      const p = producto(m[1]);
      if (!p) return json({ error: 'No existe' }, 404);
      if (!Number.isInteger(cuerpo.quedan) || cuerpo.quedan < 0 || cuerpo.quedan > 500) return json({ error: 'Pon un número entero, de 0 a 500.' }, 422);
      if (cuerpo.antes !== p.quedan) return json({ error: `Mientras tanto han cambiado: ahora quedan ${p.quedan}.`, quedan: p.quedan }, 409);
      p.quedan = cuerpo.quedan;
      return json(p);
    }
    return json({ error: 'No existe' }, 404);
  };
}
