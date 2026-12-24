const main = document.getElementById('contenido');
const $ = (s, d = document) => d.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euros = (n) => `${n} €`;
const fecha = (f) => f.split('-').reverse().join('/');
const CATEGORIAS = ['Cocina', 'Imagen', 'Manualidades', 'Movimiento', 'Música', 'Naturaleza', 'Oficios'];
const FALLO = 'No hemos podido conectar. Comprueba tu conexión y vuelve a intentarlo.';
const titulo = (t) => { document.title = `${t} · Talleres del Barrio`; };
async function pedir(ruta, datos) {
  const r = await fetch(ruta, datos ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) } : undefined);
  if (!r.ok && r.status !== 422 && r.status !== 404) throw new Error(`respuesta ${r.status}`);
  return { ok: r.ok, estado: r.status, datos: await r.json() };
}
function mostrarErrores(form, errores) {
  form.querySelectorAll('.error').forEach((e) => e.remove());
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  for (const [campo, texto] of Object.entries(errores)) {
    const c = form.elements[campo], p = document.createElement('p');
    p.className = 'error'; p.setAttribute('role', 'alert'); p.textContent = texto;
    c.setAttribute('aria-invalid', 'true');
    c.closest('.campo').append(p);
  }
  form.querySelector('[aria-invalid]')?.focus();
}

// ---------- Catálogo ----------
let turno = 0;
function catalogo() {
  titulo('Talleres');
  main.innerHTML = `<h1>Talleres</h1>
    <form class="filtros" role="search"><div><label for="q">Buscar</label><input id="q" type="search" autocomplete="off" aria-describedby="pista-q"><p class="pista" id="pista-q">Con o sin tildes, da igual.</p></div>
    <div><label for="cat">Categoría</label><select id="cat"><option value="">Todas</option>${CATEGORIAS.map((c) => `<option>${c}</option>`).join('')}</select></div>
    <div><label for="orden">Ordenar por</label><select id="orden"><option value="">Novedades</option><option value="precio">Precio, de menor a mayor</option><option value="titulo">Título</option></select></div>
    <button type="button" class="suave" id="quitar">Quitar filtros</button></form>
    <p id="resumen" role="status"></p><ul class="tarjetas" id="lista"></ul>
    <div class="paginas"><button type="button" class="suave" id="anterior">Anterior</button><span id="pagina"></span><button type="button" class="suave" id="siguiente">Siguiente</button></div>`;
  const leer = () => new URLSearchParams(location.search);
  const ir = (cambios) => {
    const p = leer(); if (!('p' in cambios)) p.delete('p');
    for (const [k, v] of Object.entries(cambios)) v ? p.set(k, v) : p.delete(k);
    history[cambios.q !== undefined && leer().has('q') ? 'replaceState' : 'pushState'](null, '', `/${p.size ? `?${p}` : ''}`);
    cargar();
  };
  async function cargar(volver) {
    const p = leer(), mio = ++turno;
    if (volver || document.activeElement !== $('#q')) $('#q').value = p.get('q') ?? '';
    $('#cat').value = p.get('cat') ?? ''; $('#orden').value = p.get('orden') ?? '';
    $('#resumen').textContent = 'Buscando…';
    let r;
    try { r = (await pedir(`/api/talleres?${p}`)).datos; } catch { if (mio === turno) { $('#resumen').textContent = FALLO; $('#lista').innerHTML = ''; } return; }
    if (mio !== turno || !$('#lista')) return;
    $('#resumen').textContent = r.total ? `${r.total} talleres` : 'No hay talleres con esa búsqueda. Prueba con otra palabra o quita los filtros.';
    $('#lista').innerHTML = r.talleres.map((t) => `<li><h2><a href="/taller/${t.id}">${esc(t.titulo)}</a></h2><p>${esc(t.categoria)} · ${euros(t.precio)}</p><p>${t.libres ? 'Quedan plazas' : 'Completo'}</p></li>`).join('');
    $('#pagina').textContent = `Página ${r.pagina} de ${r.paginas}`;
    $('#anterior').disabled = r.pagina === 1; $('#siguiente').disabled = r.pagina === r.paginas;
    $('#anterior').onclick = () => ir({ p: r.pagina - 1 > 1 ? r.pagina - 1 : '' }); $('#siguiente').onclick = () => ir({ p: r.pagina + 1 });
  }
  $('.filtros').onsubmit = (e) => e.preventDefault();
  $('#q').oninput = (e) => ir({ q: e.target.value });
  $('#cat').onchange = (e) => ir({ cat: e.target.value });
  $('#orden').onchange = (e) => ir({ orden: e.target.value });
  $('#quitar').onclick = () => { $('#q').value = ''; ir({ q: '', cat: '', orden: '' }); };
  window.onpopstate = () => cargar(true);
  cargar();
}

// ---------- Ficha ----------
async function ficha(id) {
  const { ok, datos: t } = await pedir(`/api/talleres/${id}`);
  if (!ok) return noExiste('Ese taller');
  const profesor = t.profesor ? t.profesor.toUpperCase() : 'Sin profesor fijo: lo lleva el grupo';
  titulo(t.titulo);
  main.innerHTML = `<div class="ficha-cabecera"><h1>${esc(t.titulo)}</h1>
    ${t.libres ? `<a class="boton" href="/reservar/${t.id}">Reservar plaza</a>` : '<p class="aviso"><strong>Completo.</strong> No quedan plazas: por eso no se puede reservar. La próxima edición sale en marzo.</p>'}</div>
    <p>${esc(t.texto)}</p>
    <dl><dt>Categoría</dt><dd>${esc(t.categoria)}</dd><dt>Profesor</dt><dd>${esc(profesor)}</dd><dt>Precio por plaza</dt><dd>${euros(t.precio)}</dd></dl>
    <p><button type="button" class="suave" id="plazas">Consultar plazas libres</button></p><p id="libres" role="status"></p>
    <h2>Opiniones</h2>${t.opiniones.length ? `<ul>${t.opiniones.map(([q, o]) => `<li><strong>${esc(q)}:</strong> ${esc(o)}</li>`).join('')}</ul>` : '<p>Todavía no hay opiniones.</p>'}
    <p><a href="/">Volver a los talleres</a></p>`;
  $('#plazas').onclick = async (e) => {
    const boton = e.target; boton.disabled = true;
    $('#libres').textContent = 'Preguntando a la secretaría. Suele tardar unos 5 segundos…';
    try { $('#libres').textContent = `Quedan ${(await pedir(`/api/talleres/${id}/plazas`)).datos.libres} plazas libres.`; } catch { $('#libres').textContent = FALLO; }
    boton.disabled = false;
  };
}

// ---------- Reservar ----------
async function reservar(id) {
  const { ok, datos: t } = await pedir(`/api/talleres/${id}`);
  if (!ok) return noExiste('Ese taller');
  titulo(`Reservar ${t.titulo}`);
  if (!t.libres) { main.innerHTML = `<h1>${esc(t.titulo)}</h1><p class="aviso"><strong>Completo.</strong> No quedan plazas: por eso no se puede reservar.</p>`; return; }
  main.innerHTML = `<h1>Reservar: ${esc(t.titulo)}</h1><p>${euros(t.precio)} por plaza.</p>
    <form novalidate>
    <div class="campo"><label for="nombre">Nombre y apellidos</label><input id="nombre" name="nombre" autocomplete="name"></div>
    <div class="campo"><label for="correo">Correo</label><input id="correo" name="correo" type="email" autocomplete="email"></div>
    <div class="campo"><label for="telefono">Teléfono (opcional)</label><input id="telefono" name="telefono" type="tel" autocomplete="tel"></div>
    <div class="campo"><label for="fecha">Día que vienes</label><input id="fecha" name="fecha" type="date"></div>
    <div class="campo"><label for="plazas">Plazas</label><input id="plazas" name="plazas" type="number" value="1" aria-describedby="pista-plazas"><p class="pista" id="pista-plazas">De 1 a 6 plazas por reserva. Si sois más, escríbenos desde Contacto.</p></div>
    <div class="campo"><label for="comentario">Comentario (opcional)</label><textarea id="comentario" name="comentario" rows="3" aria-describedby="pista-com"></textarea><p class="pista" id="pista-com">Hasta 300 letras.</p></div>
    <div class="campo"><label><input type="checkbox" name="normas" id="normas"> Acepto las normas del centro</label></div>
    <button type="submit" id="enviar" disabled>Reservar</button><p class="pista" id="porque">Marca la casilla de las normas para poder reservar.</p></form><div id="aviso" role="alert"></div>`;
  const form = $('form'), boton = $('#enviar');
  form.normas.onchange = () => { boton.disabled = !form.normas.checked; $('#porque').hidden = form.normas.checked; };
  let enviando = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (enviando) return;
    enviando = true; boton.disabled = true; boton.textContent = 'Reservando…'; $('#aviso').innerHTML = '';
    const d = Object.fromEntries(new FormData(form)); d.normas = form.normas.checked; d.taller = t.id;
    const terminar = (r) => {
      titulo('Reserva hecha');
      main.innerHTML = `<h1>Reserva hecha</h1><p class="aviso">Te esperamos, ${esc(d.nombre.trim())}.${r.codigo ? ` Tu código es <strong>${esc(r.codigo)}</strong>.` : ''}</p><p>${r.codigo ? `<a href="/reserva/${esc(r.codigo)}">Ver mi reserva</a>` : ''}</p>`;
      history.replaceState(null, '', '/reservar/hecha');
    };
    try {
      const r = await pedir('/api/reservas', d);
      if (r.ok) return terminar(r.datos);
      mostrarErrores(form, r.datos.errores ?? {});
    } catch { $('#aviso').innerHTML = '<p class="aviso mal">No hemos podido hacer la reserva y no se ha guardado nada. Vuelve a intentarlo.</p>'; }
    enviando = false; boton.disabled = false; boton.textContent = 'Reservar';
  };
}

// ---------- Mi reserva ----------
async function reserva(codigo) {
  const { ok, datos: r } = await pedir(`/api/reservas/${codigo}`);
  if (!ok) return noExiste('Esa reserva');
  titulo(`Reserva ${r.codigo}`);
  const pintar = () => {
    main.innerHTML = `<h1>Reserva ${esc(r.codigo)}</h1><dl><dt>Estado</dt><dd>${r.estado}</dd><dt>Taller</dt><dd>${esc(r.titulo)}</dd><dt>Nombre</dt><dd>${esc(r.nombre)}</dd><dt>Día</dt><dd>${fecha(r.fecha)}</dd>
      <dt>Plazas</dt><dd>${r.plazas}</dd><dt>Total</dt><dd>${euros(r.total)}</dd><dt>Comentario</dt><dd>${esc(r.comentario) || 'Sin comentario'}</dd></dl><div id="acciones"></div><p><a href="/mis-reservas">Mis reservas</a></p>`;
    if (r.estado !== 'Activa') return;
    $('#acciones').innerHTML = '<button type="button" class="suave" id="cancelar">Cancelar reserva</button>';
    $('#cancelar').onclick = () => {
      $('#acciones').innerHTML = '<p class="aviso">¿Seguro que quieres cancelarla?</p><button type="button" id="si">Sí, cancelar</button> <button type="button" class="suave" id="no">No, la mantengo</button>';
      $('#si').focus(); $('#no').onclick = pintar;
      $('#si').onclick = async () => {
        try { await pedir(`/api/reservas/${codigo}/cancelar`, {}); r.estado = 'Cancelada'; pintar(); $('#acciones').innerHTML = '<p class="aviso" role="status">Reserva cancelada.</p>'; }
        catch { $('#acciones').insertAdjacentHTML('beforeend', `<p class="aviso mal" role="alert">${FALLO}</p>`); }
      };
    };
  };
  pintar();
}

function misReservas() {
  titulo('Mis reservas');
  main.innerHTML = '<h1>Mis reservas</h1><form novalidate><div class="campo"><label for="correo">Correo con el que reservaste</label><input id="correo" name="correo" type="email"></div><button>Buscar mis reservas</button></form><div id="salida" role="status"></div>';
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    const correo = $('#correo').value.trim();
    if (!correo) return mostrarErrores($('form'), { correo: 'Escribe tu correo.' });
    mostrarErrores($('form'), {});
    try {
      const { datos } = await pedir(`/api/reservas?correo=${encodeURIComponent(correo)}`);
      $('#salida').innerHTML = datos.length ? `<h2>${datos.length === 1 ? '1 reserva' : `${datos.length} reservas`}</h2><ul>${datos.map((r) => `<li><a href="/reserva/${esc(r.codigo)}">${esc(r.codigo)}</a>: ${esc(r.titulo)}, ${fecha(r.fecha)}, ${r.plazas} plazas. ${r.estado}</li>`).join('')}</ul>` : '<p>No hay reservas con ese correo.</p>';
    } catch { $('#salida').textContent = FALLO; }
  };
}

function contacto() {
  titulo('Contacto');
  main.innerHTML = `<h1>Contacto</h1><form novalidate><div class="campo"><label for="nombre">Nombre</label><input id="nombre" name="nombre"></div><div class="campo"><label for="correo">Correo</label><input id="correo" name="correo" type="email"></div>
    <div class="campo"><label for="mensaje">Mensaje</label><textarea id="mensaje" name="mensaje" rows="5"></textarea><p class="pista">Hasta 1000 letras.</p></div><button>Enviar mensaje</button></form><div id="aviso" role="alert"></div>`;
  let enviando = false;
  $('form').onsubmit = async (e) => {
    e.preventDefault(); if (enviando) return; enviando = true;
    try {
      const r = await pedir('/api/mensajes', Object.fromEntries(new FormData(e.target)));
      if (r.ok) main.innerHTML = '<h1>Mensaje enviado</h1><p class="aviso">Gracias. Contestamos en dos días laborables.</p>';
      else mostrarErrores(e.target, r.datos.errores);
    } catch { $('#aviso').innerHTML = `<p class="aviso mal">El mensaje no se ha enviado. ${FALLO}</p>`; }
    enviando = false;
  };
}

function ayuda() {
  titulo('Ayuda');
  main.innerHTML = `<h1>Ayuda</h1><h2>¿Cuántas plazas puedo reservar?</h2><p>De 1 a 6 en cada reserva.</p><h2>¿Puedo cancelar?</h2><p>Sí, desde tu reserva, y las plazas quedan libres para otra persona.</p>
    <h2>¿Qué pasa si un taller está completo?</h2><p>No se puede reservar hasta la próxima edición.</p><h2>¿Puedo reservar para un día que ya ha pasado?</h2><p>No: solo de hoy en adelante.</p>`;
}
const noExiste = (que) => { titulo('No encontrado'); main.innerHTML = `<h1>No encontrado</h1><p>${que} no existe.</p><p><a href="/">Ir a los talleres</a></p>`; };

const RUTAS = [[/^\/$/, catalogo], [/^\/taller\/(\d+)$/, ficha], [/^\/reservar\/(\d+)$/, reservar], [/^\/reserva\/([\w-]+)$/, reserva], [/^\/mis-reservas$/, misReservas], [/^\/contacto$/, contacto], [/^\/ayuda$/, ayuda]];
(async () => {
  for (const [r, pinta] of RUTAS) {
    const m = r.exec(location.pathname);
    if (m) { try { await pinta(m[1]); } catch (e) { if (e instanceof TypeError && !/fetch/i.test(e.message)) throw e; main.innerHTML = `<h1>Algo ha ido mal</h1><p class="aviso mal" role="alert">${FALLO}</p>`; } return; }
  }
  noExiste('Esa página');
})();
