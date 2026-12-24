// Cuadrante: SaaS de turnos con registro, dos roles, alta en tres pasos y borrado. Datos inventados, en memoria.
const json = (cuerpo, estado = 200, cabeceras) => ({ estado, tipo: 'application/json', cuerpo: JSON.stringify(cuerpo), cabeceras });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dia = (mas = 0) => { const d = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + mas); return d.toISOString().slice(0, 10); };
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TURNOS = ['Horno, primera hornada', 'Mostrador, mañana', 'Reparto en furgoneta', 'Mostrador, tarde', 'Obrador, masas', 'Limpieza a fondo'];

export function crear({ archivos }) {
  let n = 1;
  const id = () => n++, sesiones = new Map(), empresas = new Map(), usuarios = new Map();
  const alta = (empresa, nombre, correo, clave, rol, estado = 'Activo') => { const u = { id: id(), empresa, nombre, correo, clave, rol, telefono: '', estado }; usuarios.set(u.id, u); return u; };
  empresas.set(1, { id: 1, nombre: 'Panadería La Espiga', turnos: [] });
  const equipo = [['Ana Robles', 'ana@espiga.example', 'administrador'], ['Leo Marín', 'leo@espiga.example', 'miembro'], ['Sara Peña', 'sara@espiga.example', 'miembro'],
    ['Hugo Lara', 'hugo@espiga.example', 'miembro'], ['Marta Gil', 'marta@espiga.example', 'miembro']].map(([a, b, c]) => alta(1, a, b, 'turnos2026', c));
  for (let i = 0; i < 24; i++) empresas.get(1).turnos.push({ id: 101 + i, titulo: TURNOS[i % 6], fecha: dia(i - 2), inicio: ['05:00', '08:00', '09:30', '14:00', '16:00', '19:00'][i % 6], fin: ['11:00', '14:00', '13:00', '20:00', '21:30', '22:00'][i % 6], personas: [equipo[i % 5].id, equipo[(i + 2) % 5].id], notas: '', version: 1 });

  function errores(t, empresa) {
    const e = {}, titulo = (t.titulo ?? '').trim();
    if (!titulo) e.titulo = 'Escribe un título.';
    else if (titulo.length > 60) e.titulo = 'El título puede tener 60 letras como mucho.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.fecha ?? '')) e.fecha = 'Elige un día.';
    else if (t.fecha < dia()) e.fecha = 'Elige un día de hoy en adelante.';
    if (!/^\d{2}:\d{2}$/.test(t.inicio ?? '')) e.inicio = 'Elige la hora de inicio.';
    if (!/^\d{2}:\d{2}$/.test(t.fin ?? '')) e.fin = 'Elige la hora de fin.';
    else if (!e.inicio && t.fin <= t.inicio) e.fin = 'La hora de fin tiene que ser posterior a la de inicio. Un turno de noche se parte en dos.';
    if ((t.notas ?? '').length > 500) e.notas = 'Las notas pueden tener 500 letras como mucho.';
    if (t.personas && !t.personas.every((p) => usuarios.get(p)?.empresa === empresa.id)) e.personas = 'Hay una persona que ya no está en el equipo.';
    return e;
  }
  const publico = (u) => ({ id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol, telefono: u.telefono, estado: u.estado, empresa: empresas.get(u.empresa).nombre });
  const conNombres = (t) => ({ ...t, nombres: t.personas.map((p) => usuarios.get(p)?.nombre ?? 'Ya no está') });

  return async ({ metodo, ruta, consulta, cuerpo, galletas }) => {
    if (!ruta.startsWith('/api/')) return archivos[ruta.slice(1)] ? { archivo: ruta.slice(1) } : { archivo: 'index.html' };
    await esperar(70);
    const entrar = (u) => { const s = `s${Math.random().toString(36).slice(2)}`; sesiones.set(s, u.id); return json(publico(u), 200, { 'set-cookie': `sesion=${s}; Path=/; HttpOnly; SameSite=Lax` }); };
    if (ruta === '/api/entrar') {
      const u = [...usuarios.values()].find((x) => x.correo === (cuerpo.correo ?? '').trim().toLowerCase() && x.clave === cuerpo.clave && x.estado === 'Activo');
      return u ? entrar(u) : json({ errores: { clave: 'El correo o la contraseña no son correctos.' } }, 422);
    }
    if (ruta === '/api/registro') {
      const e = {}, correo = (cuerpo.correo ?? '').trim().toLowerCase();
      if (!cuerpo.nombre?.trim()) e.nombre = 'Escribe tu nombre.';
      if (!cuerpo.empresa?.trim()) e.empresa = 'Escribe el nombre de tu empresa.';
      if (!CORREO.test(correo)) e.correo = 'Escribe un correo válido.'; else if ([...usuarios.values()].some((u) => u.correo === correo)) e.correo = 'Ya hay una cuenta con ese correo.';
      if ((cuerpo.clave ?? '').length < 8) e.clave = 'La contraseña necesita 8 letras o más.'; else if (cuerpo.clave !== cuerpo.repetir) e.repetir = 'Las dos contraseñas no son iguales.';
      if (Object.keys(e).length) return json({ errores: e }, 422);
      const empresa = { id: id() + 1000, nombre: cuerpo.empresa.trim(), turnos: [] }; empresas.set(empresa.id, empresa);
      return entrar(alta(empresa.id, cuerpo.nombre.trim(), correo, cuerpo.clave, 'administrador'));
    }
    if (ruta === '/api/salir') { sesiones.delete(galletas.sesion); return json({ ok: true }, 200, { 'set-cookie': 'sesion=; Path=/; Max-Age=0' }); }

    const yo = usuarios.get(sesiones.get(galletas.sesion));
    if (!yo) return json({ error: 'Sesión caducada' }, 401);
    const empresa = empresas.get(yo.empresa), admin = yo.rol === 'administrador', gente = () => [...usuarios.values()].filter((u) => u.empresa === empresa.id);
    const prohibido = json({ error: 'Solo los administradores pueden hacer esto.' }, 403);
    let m;
    if (ruta === '/api/yo') return json(publico(yo));
    if (ruta === '/api/perfil' && metodo === 'PUT') {
      const e = {};
      if (!cuerpo.nombre?.trim()) e.nombre = 'Escribe tu nombre.';
      if (cuerpo.telefono && !/^[+\d][\d\s]{8,15}$/.test(cuerpo.telefono)) e.telefono = 'Escribe un teléfono de 9 cifras o déjalo vacío.';
      if (Object.keys(e).length) return json({ errores: e }, 422);
      yo.nombre = cuerpo.nombre.trim();
      yo.telefono = (cuerpo.telefono ?? '').trim();
      return json(publico(yo));
    }
    if (ruta === '/api/turnos' && metodo === 'GET') {
      const lista = empresa.turnos.filter((t) => consulta.mios !== '1' || t.personas.includes(yo.id)).sort((a, b) => (a.fecha + a.inicio).localeCompare(b.fecha + b.inicio) || a.id - b.id);
      const paginas = Math.max(1, Math.ceil(lista.length / 10)), p = Math.min(Math.max(1, Number(consulta.p) || 1), paginas);
      return json({ total: lista.length, pagina: p, paginas, turnos: lista.slice((p - 1) * 10, (p - 1) * 10 + 10).map(conNombres) });
    }
    if (ruta === '/api/turnos' && metodo === 'POST') {
      if (!admin) return prohibido;
      const e = errores(cuerpo, empresa);
      if (cuerpo.soloValidar || Object.keys(e).length) return Object.keys(e).length ? json({ errores: e }, 422) : json({ ok: true });
      const t = { id: 200 + id(), titulo: cuerpo.titulo.trim(), fecha: cuerpo.fecha, inicio: cuerpo.inicio, fin: cuerpo.fin, personas: cuerpo.personas ?? [], notas: cuerpo.notas ?? '', version: 1 };
      empresa.turnos.push(t); return json(conNombres(t), 201);
    }
    if ((m = /^\/api\/turnos\/(\d+)$/.exec(ruta))) {
      const t = empresa.turnos.find((x) => x.id === Number(m[1]));
      if (metodo === 'DELETE') {
        if (!admin) return prohibido;
        await esperar(150);
        if (!empresa.turnos.some((x) => x.id === Number(m[1]))) return json({ error: 'No existe' }, 404);
        empresa.turnos.splice(empresa.turnos.findIndex((x) => x.id === Number(m[1])), 1);
        return json({ ok: true });
      }
      if (!t) return json({ error: 'No existe' }, 404);
      if (metodo === 'GET') return json(conNombres(t));
      if (!admin) return prohibido;
      if (t.fecha < dia()) return json({ errores: { fecha: 'Un turno pasado no se puede cambiar.' } }, 422);
      if (cuerpo.version !== t.version) return json({ error: 'Conflicto' }, 409);
      const e = errores(cuerpo, empresa);
      if (Object.keys(e).length) return json({ errores: e }, 422);
      Object.assign(t, { titulo: cuerpo.titulo.trim(), fecha: cuerpo.fecha, inicio: cuerpo.inicio, fin: cuerpo.fin, notas: cuerpo.notas ?? '', version: t.version + 1 });
      return json(conNombres(t));
    }
    if ((m = /^\/api\/personas\/(\d+)$/.exec(ruta))) { await esperar(60); const u = gente().find((x) => x.id === Number(m[1])); return u ? json(publico(u)) : json({ error: 'No existe' }, 404); }
    if (ruta === '/api/equipo' && metodo === 'GET') return json(gente().map(publico));
    if (ruta === '/api/equipo' && metodo === 'POST') {
      if (!admin) return prohibido;
      const correo = (cuerpo.correo ?? '').trim().toLowerCase();
      if (!CORREO.test(correo)) return json({ errores: { correo: 'Escribe un correo válido.' } }, 422);
      if ([...usuarios.values()].some((u) => u.correo === correo)) return json({ errores: { correo: 'Esa persona ya está en el equipo.' } }, 422);
      return json(publico(alta(empresa.id, correo.split('@')[0], correo, '', cuerpo.rol === 'administrador' ? 'administrador' : 'miembro', 'Invitado')), 201);
    }
    if ((m = /^\/api\/equipo\/(\d+)$/.exec(ruta))) {
      if (!admin) return prohibido;
      const u = gente().find((x) => x.id === Number(m[1])), otros = gente().filter((x) => x.rol === 'administrador' && x.estado === 'Activo' && x.id !== Number(m[1]));
      if (!u) return json({ error: 'No existe' }, 404);
      if (u.rol === 'administrador' && !otros.length && (metodo === 'DELETE' || cuerpo.rol !== 'administrador')) return json({ error: 'Es la única persona que administra.' }, 409);
      if (metodo === 'DELETE') { usuarios.delete(u.id); empresa.turnos.forEach((t) => { t.personas = t.personas.filter((p) => p !== u.id); }); } else u.rol = cuerpo.rol;
      return json({ ok: true });
    }
    return json({ error: 'No existe' }, 404);
  };
}
