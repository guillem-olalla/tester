const main = document.getElementById('contenido');
const $ = (s, d = document) => d.querySelector(s), $$ = (s, d = document) => [...d.querySelectorAll(s)];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = (f) => f.split('-').reverse().join('/');
const titulo = (t) => { document.title = `${t} · Biblioteca Las Acacias`; };
const FALLO = 'No hemos podido conectar. Comprueba la conexión y vuelve a intentarlo.';
const MATERIAS = ['Aventuras', 'Ciencia', 'Cuentos', 'Historia', 'Misterio', 'Poesía'], CURSOS = [1, 2, 3, 4, 5, 6];
const avisar = (sitio, html, mal) => { sitio.innerHTML = html ? `<p class="aviso${mal ? ' mal' : ''}">${html}</p>` : ''; };
async function pedir(metodo, ruta, datos) {
  const r = await fetch(ruta, { method: metodo, ...(datos && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) }) });
  if (!r.ok && ![404, 409, 422].includes(r.status)) throw new Error(`respuesta ${r.status}`);
  return { ok: r.ok, estado: r.status, datos: await r.json() };
}
const deQuien = (l) => `<a href="/lector/${l.id}">${esc(l.nombre)}</a> (${esc(l.curso)})`;
const noExiste = (que) => { titulo('No encontrado'); main.innerHTML = `<h1>No encontrado</h1><p>${que} no existe.</p><p><a href="/">Ir al catálogo</a></p>`; };

// ---------- Catálogo ----------
const cuantosQuedan = (l) => (l.consulta ? 'Solo consulta en la sala' : l.libres > 0 ? `${l.libres} de ${l.ejemplares} disponibles` : 'Todos prestados');
let turno = 0;
function catalogo() {
  titulo('Catálogo');
  main.innerHTML = `<h1>Catálogo</h1><form class="filtros" role="search"><div><label for="q">Título o autor</label><input type="search" id="q" autocomplete="off"></div>
    <div><label for="materia">Materia</label><select id="materia"><option value="">Todas</option>${MATERIAS.map((x) => `<option>${x}</option>`).join('')}</select></div>
    <div><label for="curso">Para el curso</label><select id="curso"><option value="">Cualquiera</option>${CURSOS.map((c) => `<option value="${c}">${c}.º</option>`).join('')}</select></div>
    <div><label><input type="checkbox" id="libres"> Solo disponibles</label></div></form><p id="resumen" role="status" tabindex="-1"></p><ul class="libros" id="lista"></ul><div class="paginas" id="paginas"></div>`;
  const leer = () => new URLSearchParams(location.search);
  const ir = (cambios) => {
    const p = leer(), escribiendo = 'q' in cambios && p.has('q');
    if (!('p' in cambios)) p.delete('p');
    for (const [k, v] of Object.entries(cambios)) if (v) p.set(k, v); else p.delete(k);
    history[escribiendo ? 'replaceState' : 'pushState'](null, '', p.size ? `/?${p}` : '/');
    cargar();
  };
  async function cargar() {
    const p = leer(), mio = ++turno;
    if (document.activeElement !== $('#q') || !p.has('q')) $('#q').value = p.get('q') ?? '';
    $('#materia').value = p.get('materia') ?? ''; $('#curso').value = p.get('curso') ?? ''; $('#libres').checked = p.has('libres');
    let r;
    try { r = (await pedir('GET', `/api/libros?${p}`)).datos; } catch { if (mio === turno) { avisar($('#resumen'), FALLO, true); $('#lista').innerHTML = $('#paginas').innerHTML = ''; } return; }
    if (mio !== turno) return;
    const foco = document.activeElement?.id;
    $('#resumen').textContent = !r.libros.length ? 'No hay ningún libro así. Prueba con otra palabra o quita algún filtro.' : r.total === 1 ? '1 libro' : `${r.total} libros`;
    $('#lista').innerHTML = r.libros.map((l) => `<li><h2><a href="/libro/${l.id}">${esc(l.titulo)}</a></h2><p>${esc(l.autor)} · ${l.materia} · desde ${l.curso}.º</p><p>${cuantosQuedan(l)}</p></li>`).join('');
    $('#paginas').innerHTML = `<button type="button" class="suave" id="anterior"${r.pagina <= 1 ? ' disabled' : ''}>Anterior</button><span>Página ${r.pagina} de ${r.paginas}</span><button type="button" class="suave" id="siguiente"${r.pagina >= r.paginas ? ' disabled' : ''}>Siguiente</button>`;
    $('#anterior').onclick = () => ir({ p: r.pagina > 2 ? r.pagina - 1 : '' }); $('#siguiente').onclick = () => ir({ p: r.pagina + 1 });
    if (['anterior', 'siguiente'].includes(foco)) ($(`#${foco}:not(:disabled)`) ?? $('#resumen')).focus();
  }
  $('.filtros').onsubmit = (e) => e.preventDefault();
  $('#q').oninput = (e) => ir({ q: e.target.value.trim() }); $('#materia').onchange = (e) => ir({ materia: e.target.value }); $('#curso').onchange = (e) => ir({ curso: e.target.value }); $('#libres').onchange = (e) => ir({ libres: e.target.checked ? '1' : '' });
  window.onpopstate = () => { $('#q').value = leer().get('q') ?? ''; cargar(); };
  cargar();
}

// ---------- Ventana para elegir a quién: tapa la página hasta que se cierra ----------
async function elegirLector({ que, boton, hacer }) {
  const antes = document.activeElement, { datos: lectores } = await pedir('GET', '/api/lectores');
  if ($('.velo')) return;
  const velo = document.createElement('div'); velo.className = 'velo'; velo.tabIndex = -1;
  velo.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="que"><h2 id="que">${esc(que)}</h2><form><div class="campo"><label for="quien">Lector</label><select id="quien"><option value="">Elige…</option>${lectores.map((l) => `<option value="${l.id}">${esc(l.nombre)} · ${esc(l.curso)}</option>`).join('')}</select></div>
    <div id="pega" role="alert"></div><div class="botones"><button id="aceptar">${boton}</button><button type="button" class="suave" id="cancelar">Cancelar</button></div></form></div>`;
  document.body.append(velo); $('#pagina').inert = true; $('#quien').focus();
  const cerrar = () => { velo.remove(); $('#pagina').inert = false; (antes?.isConnected ? antes : $('#dicho'))?.focus(); };
  $('#cancelar').onclick = () => cerrar();
  velo.onkeydown = (e) => { if (e.key === 'Escape') cerrar(); };
  $('form', velo).onsubmit = async (e) => {
    e.preventDefault(); if ($('#aceptar').disabled) return;
    $('#aceptar').disabled = true; avisar($('#pega'), '');
    try { const r = await hacer($('#quien').value); if (r.ok) return cerrar(); avisar($('#pega'), esc(r.datos.error), true); } catch { avisar($('#pega'), `No se ha guardado. ${FALLO}`, true); }
    $('#aceptar').disabled = false; $('#quien').focus();
  };
}

// ---------- Préstamos: la misma tabla en la lista general, en el libro y en la ficha del lector ----------
const apartadoPara = (l) => (l ? ` Aparta el ejemplar: le toca a ${esc(l.nombre)} (${esc(l.curso)}).` : '');
const tablaPrestamos = (lista) => `<table class="tabla"><thead><tr><th scope="col">Libro</th><th scope="col">Lector</th><th scope="col">Se devuelve</th><th scope="col">Renovado</th><th scope="col">Qué hacer</th></tr></thead><tbody>${lista.map((p) => {
  const no = p.espera ? 'Lo espera otra persona: no se puede renovar.' : p.renovaciones >= 2 ? 'Ya se ha renovado 2 veces, que es el máximo.' : '';
  return `<tr data-id="${p.id}"><td data-t="Libro"><a href="/libro/${p.libro}">${esc(p.titulo)}</a></td><td data-t="Lector">${deQuien(p.lector)}</td><td data-t="Se devuelve">${fecha(p.hasta)}${p.atrasado ? ' <span class="atrasado">Atrasado</span>' : ''}</td><td data-t="Renovado">${p.renovaciones} de 2</td>
    <td><div class="botones"><button type="button" class="suave renovar" aria-label="Renovar ${esc(p.titulo)}, ${esc(p.lector.nombre)}"${no ? ` disabled aria-describedby="no-${p.id}"` : ''}>Renovar</button><button type="button" class="devolver" aria-label="Devolver ${esc(p.titulo)}, ${esc(p.lector.nombre)}">Devolver</button></div>${no ? `<p class="pista" id="no-${p.id}">${no}</p>` : ''}</td></tr>`;
}).join('')}</tbody></table>`;
function enchufarPrestamos(lista, volver) {
  $$('.tabla tr[data-id]').forEach((tr) => {
    const p = lista.find((x) => x.id === Number(tr.dataset.id));
    const hacer = async (que, dicho) => {
      $$('.tabla button').forEach((b) => { b.disabled = true; }); avisar($('#dicho'), '');
      let r; try { r = await pedir('POST', `/api/prestamos/${p.id}/${que}`, { ejemplar: p.ejemplar }); } catch { await volver(); return avisar($('#dicho'), `No se ha guardado. ${FALLO}`, true); }
      await volver(); avisar($('#dicho'), r.ok ? dicho(r.datos) : esc(r.datos.error), !r.ok); $('#dicho')?.focus();
    };
    $('.renovar', tr).onclick = () => hacer('renovar', (d) => `«${esc(p.titulo)}» se devuelve ahora el ${fecha(d.hasta)}.`);
    $('.devolver', tr).onclick = () => hacer('devolver', (d) => `«${esc(p.titulo)}» devuelto.${apartadoPara(d.para)}`);
  });
}

async function prestamos() {
  titulo('Préstamos');
  main.innerHTML = '<h1>Préstamos</h1><div class="filtros"><div><label for="ver">Ver</label><select id="ver"><option value="">Todos</option><option value="atrasados">Atrasados</option><option value="semana">Se devuelven en 7 días</option></select></div></div><div id="dicho" role="status" tabindex="-1"></div><p id="cuantos"></p><div id="lista"><p>Cargando…</p></div>';
  let turnoLista = 0;
  const cargar = async () => {
    const mio = ++turnoLista; let lista;
    try { lista = (await pedir('GET', `/api/prestamos?ver=${$('#ver').value}`)).datos; }
    catch { if (mio === turnoLista) { $('#cuantos').textContent = ''; $('#lista').innerHTML = `<p class="aviso mal" role="alert">No se han podido cargar los préstamos. ${FALLO}</p><button type="button" id="otra">Cargar otra vez</button>`; $('#otra').onclick = cargar; } return; }
    if (mio !== turnoLista) return;
    $('#cuantos').textContent = lista.length === 1 ? '1 préstamo' : `${lista.length} préstamos`;
    $('#lista').innerHTML = lista.length ? tablaPrestamos(lista) : '<p>No hay ningún libro prestado así.</p>';
    enchufarPrestamos(lista, cargar);
  };
  $('#ver').onchange = () => { avisar($('#dicho'), ''); cargar(); };
  await cargar();
}

// ---------- Un libro ----------
const quitarReserva = (r, volver) => async (e) => {
  e.target.disabled = true;
  try { const x = await pedir('DELETE', `/api/reservas/${r.id}`); await volver(); avisar($('#dicho'), x.ok ? `Reserva de ${esc(r.lector.nombre)} quitada.${apartadoPara(x.datos.para)}` : esc(x.datos.error), !x.ok); $('#dicho')?.focus(); }
  catch { avisar($('#dicho'), `No se ha quitado. ${FALLO}`, true); e.target.disabled = false; }
};
async function libro(id) {
  main.innerHTML = '<div id="dicho" role="status" tabindex="-1"></div><div id="cuerpo"><p>Cargando…</p></div>';
  const cargar = async () => {
    const { ok, datos: l } = await pedir('GET', `/api/libros/${id}`);
    if (!ok) return noExiste('Ese libro');
    titulo(l.titulo);
    const apartados = l.cola.filter((r) => r.apartado), prestable = !l.consulta && (l.libres > 0 || apartados.length), reservable = !l.consulta && l.libres < 1;
    $('#cuerpo').innerHTML = `<h1>${esc(l.titulo)}</h1><dl><dt>Autor</dt><dd>${esc(l.autor)}</dd><dt>Materia</dt><dd>${l.materia}</dd><dt>Recomendado</dt><dd>desde ${l.curso}.º</dd><dt>Ejemplares</dt><dd>${cuantosQuedan(l)}</dd></dl>
      ${l.consulta ? '<p class="aviso">Es un libro de consulta: se lee en la sala, y por eso no se presta ni se reserva.</p>' : ''}${apartados.length ? `<p class="aviso">Hay un ejemplar apartado para ${apartados.map((r) => deQuien(r.lector)).join(' y ')}.</p>` : ''}
      <div class="botones">${prestable ? '<button type="button" id="prestar">Prestar</button>' : ''}${reservable ? '<button type="button" id="reservar">Reservar</button>' : ''}</div>
      <h2>Quién lo tiene</h2>${l.prestamos.length ? tablaPrestamos(l.prestamos) : '<p>Nadie ahora mismo.</p>'}
      <h2>Cola de reservas</h2>${l.cola.length ? `<ol id="cola">${l.cola.map((r) => `<li data-id="${r.id}">${deQuien(r.lector)}${r.apartado ? ' · apartado, puede recogerlo' : ''} <button type="button" class="suave" aria-label="Quitar la reserva de ${esc(r.lector.nombre)}">Quitar</button></li>`).join('')}</ol>` : '<p>Nadie esperando.</p>'}`;
    enchufarPrestamos(l.prestamos, cargar);
    $$('#cola li').forEach((li) => { $('button', li).onclick = quitarReserva(l.cola.find((r) => r.id === Number(li.dataset.id)), cargar); });
    const con = (que, dicho) => async () => {
      try { await elegirLector({ que: `${que} «${l.titulo}»`, boton: que === 'Prestar' ? 'Prestar a este lector' : 'Poner en la cola', hacer: async (lector) => { const r = await pedir('POST', `/api/libros/${id}/${que.toLowerCase()}`, { lector }); if (r.ok) { await cargar(); avisar($('#dicho'), dicho(r.datos)); } return r; } }); } catch { avisar($('#dicho'), FALLO, true); }
    };
    if (prestable) $('#prestar').onclick = con('Prestar', (p) => `Prestado a ${esc(p.lector.nombre)} (${esc(p.lector.curso)}). Se devuelve el ${fecha(p.hasta)}.`);
    if (reservable) $('#reservar').onclick = con('Reservar', (r) => `${esc(r.lector.nombre)} (${esc(r.lector.curso)}) está en la cola, en el puesto ${r.puesto}.`);
  };
  await cargar();
}

// ---------- Lectores ----------
async function lectores() {
  titulo('Lectores');
  main.innerHTML = '<h1>Lectores</h1><div class="filtros"><div><label for="q">Nombre o curso</label><input type="search" id="q" autocomplete="off"></div><a class="boton" href="/lectores/nuevo">Nuevo lector</a></div><p id="cuantos" role="status"></p><div id="lista"></div>';
  let turnoLista = 0;
  const cargar = async () => {
    const mio = ++turnoLista; let lista;
    try { lista = (await pedir('GET', `/api/lectores?q=${encodeURIComponent($('#q').value)}`)).datos; } catch { if (mio === turnoLista) { $('#cuantos').textContent = ''; $('#lista').innerHTML = `<p class="aviso mal" role="alert">No se han podido cargar los lectores. ${FALLO}</p>`; } return; }
    if (mio !== turnoLista) return;
    $('#cuantos').textContent = lista.length === 1 ? '1 lector' : `${lista.length} lectores`;
    $('#lista').innerHTML = lista.length ? `<table><thead><tr><th scope="col">Nombre</th><th scope="col">Curso</th><th scope="col">Tiene</th></tr></thead><tbody>${lista.map((l) => `<tr><td><a href="/lector/${l.id}">${esc(l.nombre)}</a></td><td>${l.curso}</td><td>${l.tiene === 1 ? '1 libro' : `${l.tiene} libros`}</td></tr>`).join('')}</tbody></table>` : '<p>No hay nadie con ese nombre o curso.</p>';
  };
  $('#q').oninput = cargar; await cargar();
}

const camposLector = (l) => `<div class="campo" data-campo="nombre"><label for="nombre">Nombre y apellidos</label><input id="nombre" value="${esc(l.nombre)}"></div>
  <div class="campo" data-campo="curso"><label for="curso">Curso</label><select id="curso"><option value="">Elige…</option>${CURSOS.flatMap((n) => [`${n}.º A`, `${n}.º B`]).map((c) => `<option${c === l.curso ? ' selected' : ''}>${c}</option>`).join('')}</select></div>
  <div class="campo" data-campo="correo"><label for="correo">Correo de la familia (opcional)</label><input type="email" id="correo" value="${esc(l.correo)}"></div>
  <div class="campo" data-campo="observaciones"><label for="observaciones">Observaciones (opcional)</label><textarea id="observaciones" rows="3">${esc(l.observaciones)}</textarea><p class="pista">Hasta 200 letras.</p></div>`;
function guardarLector(form, mandar, bien) {
  form.onsubmit = async (e) => {
    e.preventDefault(); const boton = $('button', form); if (boton.disabled) return;
    boton.disabled = true;
    try {
      const r = await mandar(Object.fromEntries(['nombre', 'curso', 'correo', 'observaciones'].map((k) => [k, $(`#${k}`).value])));
      if (r.ok) return await bien(r.datos);
      avisar($('#aviso'), ''); $$('.error', form).forEach((x) => x.remove()); $$('[aria-invalid]', form).forEach((x) => { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); });
      if (r.datos.error) avisar($('#aviso'), esc(r.datos.error), true);
      for (const [campo, texto] of Object.entries(r.datos.errores ?? {})) { const c = $(`#${campo}`), p = document.createElement('p'); p.className = 'error'; p.id = `error-${campo}`; p.setAttribute('role', 'alert'); p.textContent = texto; c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', p.id); c.parentElement.append(p); }
      $('[aria-invalid]', form)?.focus();
    } catch { avisar($('#aviso'), `La ficha no se ha guardado. ${FALLO}`, true); } finally { boton.disabled = false; }
  };
}
function nuevoLector() {
  titulo('Nuevo lector');
  main.innerHTML = `<h1>Nuevo lector</h1><form novalidate>${camposLector({})}<div id="aviso" role="alert"></div><div class="botones"><button>Crear la ficha</button></div></form><p><a href="/lectores">Volver a los lectores</a></p>`;
  guardarLector($('main form'), (d) => pedir('POST', '/api/lectores', d), async (l) => { history.replaceState(null, '', `/lector/${l.id}`); await lector(l.id); avisar($('#dicho'), 'Ficha creada.'); });
}
async function lector(id) {
  const cargar = async () => {
    const { ok, datos: l } = await pedir('GET', `/api/lectores/${id}`);
    if (!ok) return noExiste('Esa ficha');
    titulo(l.nombre);
    main.innerHTML = `<h1>${esc(l.nombre)}</h1><p>${esc(l.curso)}</p><div id="dicho" role="status" tabindex="-1"></div>
      <h2>Libros que tiene</h2>${l.prestamos.length ? tablaPrestamos(l.prestamos) : '<p>Ninguno ahora mismo.</p>'}
      <h2>Reservas</h2>${l.reservas.length ? `<ul id="cola">${l.reservas.map((r) => `<li data-id="${r.id}"><a href="/libro/${r.libro}">${esc(r.titulo)}</a>: ${r.apartado ? 'apartado, puede recogerlo' : `puesto ${r.puesto} de la cola`} <button type="button" class="suave" aria-label="Quitar la reserva de ${esc(r.titulo)}">Quitar</button></li>`).join('')}</ul>` : '<p>Ninguna.</p>'}
      <h2>Ya ha leído</h2>${l.historial.length ? `<ul>${l.historial.map((p) => `<li><a href="/libro/${p.libro}">${esc(p.titulo)}</a>, devuelto el ${fecha(p.devuelto)}</li>`).join('')}</ul>` : '<p>Todavía nada.</p>'}
      <h2>Datos de la ficha</h2><form novalidate>${camposLector(l)}<div id="aviso" role="alert"></div><div class="botones"><button>Guardar la ficha</button></div></form>`;
    enchufarPrestamos(l.prestamos, cargar);
    $$('#cola li').forEach((li) => { $('button', li).onclick = quitarReserva(l.reservas.find((r) => r.id === Number(li.dataset.id)), cargar); });
    guardarLector($('main form'), (d) => pedir('PUT', `/api/lectores/${id}`, { ...d, version: l.version }), async () => { await cargar(); avisar($('#dicho'), 'Ficha guardada.'); $('#dicho').scrollIntoView({ block: 'center' }); });
  };
  await cargar();
}

function normas() {
  titulo('Normas');
  main.innerHTML = `<h1>Normas</h1><h2>¿Cuántos libros y cuánto tiempo?</h2><p>Hasta 3 libros a la vez, 14 días cada uno.</p><h2>¿Se puede renovar?</h2><p>Dos veces, 14 días más cada una, que se suman a la fecha que tenía. Si otra persona lo espera, no. Al renovar mandamos un correo a la familia con la fecha nueva.</p>
    <h2>¿Y si están todos prestados?</h2><p>Se reserva. Al devolverse un ejemplar, se aparta para quien lleva más tiempo en la cola.</p><h2>¿Por qué algunos no se prestan?</h2><p>Los de consulta se leen en la sala, para que estén siempre.</p>`;
}

const RUTAS = [[/^\/$/, catalogo], [/^\/libro\/(\d+)$/, libro], [/^\/prestamos$/, prestamos], [/^\/lectores$/, lectores], [/^\/lectores\/nuevo$/, nuevoLector], [/^\/lector\/(\d+)$/, lector], [/^\/normas$/, normas]];
(async () => {
  for (const [r, pinta] of RUTAS) {
    const m = r.exec(location.pathname);
    if (m) { try { await pinta(m[1]); } catch (e) { if (e instanceof TypeError && !/fetch/i.test(e.message)) throw e; main.innerHTML = `<h1>Algo ha ido mal</h1><p class="aviso mal" role="alert">${FALLO}</p><button type="button" id="otra">Volver a cargar</button>`; $('#otra').onclick = () => location.reload(); } return; }
  }
  noExiste('Esa página');
})();
