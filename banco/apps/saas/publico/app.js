const vista = document.getElementById('vista'), cabecera = document.getElementById('cabecera');
const $ = (s, d = document) => d.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = (f) => { const d = new Date(`${f}T12:00`); return d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }); };
const hoy = () => new Date().toLocaleDateString('sv-SE');
const horas = (t) => { const [a, b] = [t.inicio, t.fin].map((h) => h.split(':').reduce((x, y) => x * 60 + Number(y), 0)); return `${String(Math.round((b - a) / 6) / 10).replace('.', ',')} h`; };
let yo = null;
class Caducada extends Error {}
const CADUCADA = 'Tu sesión ha caducado y no se ha guardado. <a href="/entrar" target="_blank">Entra en otra pestaña</a> y vuelve a intentarlo aquí: lo que has escrito no se pierde.';
const SIN_RED = 'No hemos podido conectar y no se ha guardado. Lo que has escrito sigue aquí: vuelve a intentarlo.';

async function pedir(metodo, ruta, datos) {
  const r = await fetch(ruta, { method: metodo, headers: { 'content-type': 'application/json' }, body: datos ? JSON.stringify(datos) : undefined });
  if (r.status === 401) throw new Caducada();
  if (r.status >= 500) throw new Error(`respuesta ${r.status}`);
  return { ok: r.ok, estado: r.status, datos: await r.json() };
}
function errores(form, lista = {}) {
  form.querySelectorAll('.error').forEach((e) => e.remove()); form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  for (const [c, t] of Object.entries(lista)) { const e = form.elements[c]; if (!e?.closest) continue; e.setAttribute('aria-invalid', 'true'); e.closest('.campo').insertAdjacentHTML('beforeend', `<p class="error" role="alert">${esc(t)}</p>`); }
  form.querySelector('[aria-invalid]')?.focus();
}
const avisar = (html, mal) => { let a = $('#aviso'); if (!a) { a = document.createElement('div'); a.id = 'aviso'; a.setAttribute('role', 'status'); vista.append(a); } a.innerHTML = `<p class="aviso${mal ? ' mal' : ''}">${html}</p>`; };
const porque = (e) => (e instanceof Caducada ? CADUCADA : SIN_RED);
const datosDe = (form) => Object.fromEntries(new FormData(form));
const titulo = (t) => { document.title = `${t} · Cuadrante`; };
// Bloquea el botón mientras trabaja: un segundo toque no repite nada.
async function trabajando(boton, texto, hacer) {
  if (boton.disabled) return; const antes = boton.textContent; boton.disabled = true; boton.textContent = texto;
  try { await hacer(); } catch (e) { avisar(porque(e), true); } finally { boton.disabled = false; boton.textContent = antes; }
}
function ir(ruta) { history.pushState(null, '', ruta); pintar(); }
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="/"]:not([target])'); if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); ir(a.getAttribute('href')); } });
addEventListener('popstate', () => pintar());

function pintarCabecera() {
  const enlaces = [['/turnos', 'Turnos'], ['/equipo', 'Equipo'], ['/perfil', 'Perfil'], ['/plan', 'Plan']];
  cabecera.innerHTML = yo ? `<strong>Cuadrante</strong><nav aria-label="Principal">${enlaces.map(([r, t]) => `<a href="${r}"${location.pathname.startsWith(r) ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav><span>${esc(yo.nombre)} (${yo.rol})</span><button type="button" id="salir">Salir</button>`
    : '<strong>Cuadrante</strong><nav aria-label="Principal"><a href="/entrar">Entrar</a><a href="/registro">Crear cuenta</a></nav>';
  if (yo) $('#salir').onclick = async () => { try { await pedir('POST', '/api/salir'); } catch { /* sale igual */ } yo = null; ir('/entrar'); };
}
const campo = (id, t, extra = '', valor = '', pista = '') => `<div class="campo"><label for="${id}">${t}</label><input id="${id}" name="${id}" value="${esc(valor)}" ${extra}${pista ? ` aria-describedby="p-${id}"` : ''}>${pista ? `<p class="pista" id="p-${id}">${pista}</p>` : ''}</div>`;

// ---------- Entrar y registro ----------
function entrar(aviso) {
  titulo('Entrar');
  vista.innerHTML = `<h1>Entrar</h1>${aviso ? `<p class="aviso" role="status">${aviso}</p>` : ''}<form novalidate>${campo('correo', 'Correo', 'type="email" autocomplete="username"')}${campo('clave', 'Contraseña', 'type="password" autocomplete="current-password"')}<button>Entrar</button></form><p>¿No tienes cuenta? <a href="/registro">Crea una</a></p>`;
  $('form').onsubmit = (e) => { e.preventDefault(); trabajando($('form button'), 'Entrando…', async () => { const r = await pedir('POST', '/api/entrar', datosDe(e.target)); if (!r.ok) return errores(e.target, r.datos.errores); yo = r.datos; ir('/turnos'); }); };
}
function registro() {
  titulo('Crear cuenta');
  vista.innerHTML = `<h1>Crear cuenta</h1><p>Creas tu empresa y pasas a ser su administrador.</p><form novalidate>${campo('nombre', 'Tu nombre', 'autocomplete="name"')}${campo('empresa', 'Empresa')}${campo('correo', 'Correo', 'type="email" autocomplete="username"')}${campo('clave', 'Contraseña', 'type="password" autocomplete="new-password"', '', '8 letras o más.')}${campo('repetir', 'Repite la contraseña', 'type="password" autocomplete="new-password"')}<button>Crear cuenta</button></form>`;
  $('form').onsubmit = (e) => { e.preventDefault(); trabajando($('form button'), 'Creando…', async () => { const r = await pedir('POST', '/api/registro', datosDe(e.target)); if (!r.ok) return errores(e.target, r.datos.errores); yo = r.datos; ir('/turnos'); }); };
}

// ---------- Turnos ----------
async function turnos() {
  titulo('Turnos');
  const p = new URLSearchParams(location.search), admin = yo.rol === 'administrador';
  vista.innerHTML = `<h1>Turnos</h1><div class="barra">${admin ? '<a class="boton" href="/turnos/nuevo">Nuevo turno</a>' : '<span>Solo los administradores pueden crear o cambiar turnos.</span>'}<label class="linea"><input type="checkbox" id="mios"${p.get('mios') ? ' checked' : ''}> Solo mis turnos</label>
    <span><button type="button" class="suave" disabled aria-describedby="p-exportar">Exportar a Excel</button> <span class="pista" id="p-exportar">Disponible en el <a href="/plan">plan Plus</a>.</span></span></div><div id="lista"><p role="status">Cargando turnos…</p></div>`;
  $('#mios').onchange = (e) => ir(e.target.checked ? '/turnos?mios=1' : '/turnos');
  let r;
  try { r = (await pedir('GET', `/api/turnos?${p}`)).datos; } catch (e) {
    if (e instanceof Caducada) throw e;
    $('#lista').innerHTML = '<p class="aviso mal" role="alert">No se han podido cargar los turnos.</p><button type="button" id="otra">Reintentar</button>'; $('#otra').onclick = () => pintar(); return;
  }
  if (!$('#lista')) return;
  const pagina = (n) => { const q = new URLSearchParams(p); q.set('p', n); return `/turnos?${q}`; };
  $('#lista').innerHTML = r.total ? `<p role="status">${r.total} turnos en total. Página ${r.pagina} de ${r.paginas}, de 10 en 10.</p><div class="tabla" tabindex="0" role="region" aria-label="Lista de turnos"><table><thead><tr><th>Día</th><th>Turno</th><th>Horario</th><th>Personas</th><th>Acciones</th></tr></thead><tbody>${r.turnos.map((t) => `<tr><td>${fecha(t.fecha)}</td><td>${esc(t.titulo)}</td><td>${t.inicio} a ${t.fin} (${horas(t)})</td><td>${esc(t.nombres.join(', ')) || 'Nadie'}</td><td><a href="/turnos/${t.id}" aria-label="${admin && t.fecha >= hoy() ? 'Editar' : 'Ver'} ${esc(t.titulo)}, ${fecha(t.fecha)}">${admin && t.fecha >= hoy() ? 'Editar' : 'Ver'}</a></td></tr>`).join('')}</tbody></table></div>
    <div class="barra" style="margin-top:14px"><button type="button" class="suave" id="ant"${r.pagina === 1 ? ' disabled' : ''}>Anterior</button><button type="button" class="suave" id="sig"${r.pagina === r.paginas ? ' disabled' : ''}>Siguiente</button></div>`
    : `<p>${p.get('mios') ? 'No tienes turnos asignados.' : 'Todavía no hay turnos.'}</p>`;
  if (r.total) { $('#ant').onclick = () => ir(pagina(r.pagina - 1)); $('#sig').onclick = () => ir(pagina(r.pagina + 1)); }
}

const camposTurno = (t) => `${campo('titulo', 'Título', '', t.titulo, 'Hasta 60 letras.')}${campo('fecha', 'Día', 'type="date"', t.fecha)}${campo('inicio', 'Empieza', 'type="time"', t.inicio)}${campo('fin', 'Termina', 'type="time"', t.fin)}`;
const notas = (v) => `<div class="campo"><label for="notas">Notas (opcional)</label><textarea id="notas" name="notas" rows="3">${esc(v)}</textarea></div>`;

async function nuevo() {
  titulo('Nuevo turno');
  if (yo.rol !== 'administrador') { vista.innerHTML = '<h1>Nuevo turno</h1><p class="aviso">Solo los administradores pueden crear turnos.</p>'; return; }
  const gente = (await pedir('GET', '/api/equipo')).datos;
  const vacio = () => ({ titulo: '', fecha: '', inicio: '', fin: '', personas: [], notas: '' });
  let b = vacio(), paso = 1;
  const cabeza = (t) => `<h1>Nuevo turno</h1><p>Paso ${paso} de 3: ${t}</p>`;
  const recoger = () => { const f = $('form'); if (!f) return; if (paso === 1) Object.assign(b, datosDe(f)); if (paso === 2) b.personas = [...f.querySelectorAll(':checked')].map((x) => Number(x.value)); if (paso === 3) b.notas = f.notas.value; };
  const mover = (n) => { paso = n; dibujar(); $('h1').tabIndex = -1; $('h1').focus(); };
  function dibujar() {
    if (paso === 1) vista.innerHTML = `${cabeza('qué y cuándo')}<form novalidate>${camposTurno(b)}<button>Siguiente</button></form>`;
    if (paso === 2) vista.innerHTML = `${cabeza('quién')}<form novalidate><fieldset><legend>Personas del turno</legend>${gente.map((u) => `<label class="linea"><input type="checkbox" value="${u.id}"${b.personas.includes(u.id) ? ' checked' : ''}> ${esc(u.nombre)}</label>`).join('')}</fieldset><div class="barra" style="margin-top:14px"><button type="button" class="suave" id="atras">Atrás</button><button>Siguiente</button></div></form>`;
    if (paso === 3) vista.innerHTML = `${cabeza('revisar y crear')}<dl><dt>Título</dt><dd>${esc(b.titulo)}</dd><dt>Día</dt><dd>${fecha(b.fecha)}</dd><dt>Horario</dt><dd>${b.inicio} a ${b.fin} (${horas(b)})</dd><dt>Personas</dt><dd>${esc(gente.filter((u) => b.personas.includes(u.id)).map((u) => u.nombre).join(', ')) || 'Nadie todavía'}</dd></dl><form novalidate>${notas(b.notas)}<div class="barra"><button type="button" class="suave" id="atras">Atrás</button><button>Crear turno</button></div></form>`;
    const volver = $('#atras'); if (volver) volver.onclick = () => { recoger(); mover(paso - 1); };
    $('form').onsubmit = (e) => {
      e.preventDefault(); recoger(); const form = e.target;
      if (paso === 2) return mover(3);
      const crea = paso === 3;
      trabajando($('form button:not([type])'), crea ? 'Creando…' : 'Comprobando…', async () => {
        try {
          const r = await pedir('POST', '/api/turnos', { ...b, soloValidar: !crea });
          if (!r.ok) { if (crea && !r.datos.errores?.notas) mover(1); return errores($('form'), r.datos.errores); }
          if (!crea) return mover(2);
          ir(`/turnos/${r.datos.id}`); aviso = 'Turno creado.';
        } catch (fallo) {
          throw fallo;
        }
      });
    };
  }
  dibujar();
}

let aviso = '';
async function turno(id) {
  const r = await pedir('GET', `/api/turnos/${id}`);
  if (r.estado === 404) { titulo('No encontrado'); vista.innerHTML = '<h1>Ese turno no existe</h1><p>Puede que lo hayan borrado.</p><p><a href="/turnos">Ver los turnos</a></p>'; return; }
  let t = r.datos;
  const pasado = t.fecha < hoy(), admin = yo.rol === 'administrador';
  titulo(t.titulo.trim());
  const pintarTurno = () => {
    if (pasado || !admin) {
      vista.innerHTML = `<h1>${esc(t.titulo)}</h1><p class="aviso">${pasado ? 'Este turno ya ha pasado: queda como registro y no se puede cambiar.' : 'Solo los administradores pueden cambiar o borrar turnos.'}</p><dl><dt>Día</dt><dd>${fecha(t.fecha)}</dd><dt>Horario</dt><dd>${t.inicio} a ${t.fin} (${horas(t)})</dd><dt>Personas</dt><dd>${esc(t.nombres.join(', ')) || 'Nadie'}</dd><dt>Notas</dt><dd>${esc(t.notas) || 'Sin notas'}</dd></dl><p><a href="/turnos">Volver a los turnos</a></p>`;
      return;
    }
    vista.innerHTML = `<h1>${esc(t.titulo)}</h1><p>${esc(t.nombres.join(', ')) || 'Nadie asignado'} · ${horas(t)}</p><form novalidate>${camposTurno(t)}${notas(t.notas)}<div class="barra"><button id="guardar">Guardar cambios</button><button type="button" class="suave" id="descartar">Descartar cambios</button><button type="button" class="peligro" id="borrar">Borrar turno</button></div></form><p><a href="/turnos">Volver a los turnos</a></p>
      <dialog aria-labelledby="pregunta"><p id="pregunta">¿Borrar «${esc(t.titulo)}» del ${fecha(t.fecha)}? No se puede deshacer.</p><div class="barra"><button type="button" class="peligro" id="si">Sí, borrar</button><button type="button" class="suave" id="no">No, dejarlo</button></div></dialog>`;
    const leer = () => ({ ...datosDe($('form')), version: t.version });
    $('form').onsubmit = (e) => {
      e.preventDefault();
      trabajando($('#guardar'), 'Guardando…', async () => {
        const g = await pedir('PUT', `/api/turnos/${id}`, leer());
        if (g.estado === 409) return avisar('Otra persona ha cambiado este turno mientras lo editabas y no se ha guardado lo tuyo. Recarga la página para ver lo último.', true);
        if (g.estado === 404) return avisar('Este turno ya no existe: lo han borrado.', true);
        errores($('form'), g.datos.errores); if (!g.ok) return;
        t = g.datos; pintarTurno(); avisar('Cambios guardados.');
      });
    };
    $('#descartar').onclick = async () => { pintarTurno(); avisar('Cambios descartados.'); };
    const d = $('dialog');
    $('#borrar').onclick = () => d.showModal(); $('#no').onclick = () => d.close();
    let borrando = false;
    $('#si').onclick = async () => {
      if (borrando) return;
      borrando = true;
      try { await pedir('DELETE', `/api/turnos/${id}`); aviso = 'Turno borrado.'; if (location.pathname !== '/turnos') ir('/turnos'); } catch (e) { d.close(); avisar(porque(e), true); borrando = false; }
    };
  };
  pintarTurno();
}

// ---------- Equipo ----------
async function equipo() {
  titulo('Equipo');
  const admin = yo.rol === 'administrador';
  vista.innerHTML = `<h1>Equipo</h1>${admin ? `<form novalidate class="barra">${campo('correo', 'Correo de la persona', 'type="email"')}<div class="campo"><label for="rol">Rol</label><select id="rol" name="rol"><option>miembro</option><option>administrador</option></select></div><button id="invitar">Invitar</button></form>` : '<p class="aviso">Solo los administradores pueden invitar o quitar personas.</p>'}<div id="gente"><p role="status">Cargando equipo…</p></div>`;
  if (admin) $('form').onsubmit = (e) => { e.preventDefault(); trabajando($('#invitar'), 'Invitando…', async () => { const r = await pedir('POST', '/api/equipo', datosDe(e.target)); errores(e.target, r.datos.errores); if (!r.ok) return; e.target.reset(); avisar(`Invitación enviada a ${esc(r.datos.correo)}.`); await lista(); }); };
  async function lista() {
    const gente = (await pedir('GET', '/api/equipo')).datos, unico = gente.filter((u) => u.rol === 'administrador' && u.estado === 'Activo').length === 1;
    $('#gente').innerHTML = `<div class="tabla" tabindex="0" role="region" aria-label="Personas del equipo"><table><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th>${admin ? '<th>Acciones</th>' : ''}</tr></thead><tbody>${gente.map((u) => { const fijo = unico && u.rol === 'administrador' && u.estado === 'Activo'; return `<tr><td>${esc(u.nombre)}</td><td>${esc(u.correo)}</td><td>${u.rol}</td><td>${u.estado}</td>${admin ? `<td><button type="button" class="suave" data-id="${u.id}" aria-label="Quitar a ${esc(u.nombre)}"${fijo ? ' disabled' : ''}>Quitar</button>${fijo ? ' Es la única persona que administra: nombra a otra antes.' : ''}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>`;
    $('#gente').onclick = async (e) => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      if (b.dataset.seguro !== '1') { b.dataset.seguro = '1'; b.textContent = '¿Seguro? Pulsa otra vez'; b.setAttribute('aria-label', `Confirmar: ${b.getAttribute('aria-label')}`); return; }
      try { await pedir('DELETE', `/api/equipo/${b.dataset.id}`); await lista(); avisar('Persona quitada del equipo.'); } catch (f) { avisar(porque(f), true); }
    };
  }
  await lista();
}

function perfil() {
  titulo('Perfil');
  vista.innerHTML = `<h1>Tu perfil</h1><p>${esc(yo.correo)} · ${yo.rol} en ${esc(yo.empresa)}</p><form novalidate>${campo('nombre', 'Nombre', 'autocomplete="name"', yo.nombre)}${campo('telefono', 'Teléfono (opcional)', 'type="tel" autocomplete="tel"', yo.telefono)}<button>Guardar perfil</button></form>`;
  $('form').onsubmit = (e) => { e.preventDefault(); trabajando($('form button'), 'Guardando…', async () => { const r = await pedir('PUT', '/api/perfil', datosDe(e.target)); errores(e.target, r.datos.errores); if (!r.ok) return; yo = r.datos; pintarCabecera(); avisar('Perfil guardado.'); }); };
}
function plan() {
  titulo('Plan');
  vista.innerHTML = '<h1>Tu plan</h1><p>Tienes el plan <strong>Básico</strong>: turnos y personas sin límite.</p><p class="aviso">El plan Plus añade la exportación a Excel. Todavía no se puede contratar: avisaremos por correo cuando esté disponible.</p>';
}

const RUTAS = [[/^\/turnos$/, turnos], [/^\/turnos\/nuevo$/, nuevo], [/^\/turnos\/(\d+)$/, turno], [/^\/equipo$/, equipo], [/^\/perfil$/, perfil], [/^\/plan$/, plan]];
let pasada = 0;
async function pintar() {
  const mia = ++pasada, ruta = location.pathname, dejado = aviso; aviso = '';
  if (ruta === '/registro' && !yo) { pintarCabecera(); return registro(); }
  try {
    yo = (await pedir('GET', '/api/yo')).datos;
    if (mia !== pasada) return;
    pintarCabecera();
    if (['/', '/entrar', '/registro'].includes(ruta)) return ir('/turnos');
    const [, hacer] = RUTAS.find(([r]) => r.test(ruta)) ?? [null, null];
    if (!hacer) { titulo('No encontrado'); vista.innerHTML = '<h1>Esa página no existe</h1><p><a href="/turnos">Ver los turnos</a></p>'; return; }
    await hacer(RUTAS.map(([r]) => r.exec(ruta)?.[1]).find(Boolean));
    if (dejado || aviso) { avisar(dejado || aviso); aviso = ''; }
  } catch (e) {
    if (mia !== pasada) return;
    if (e instanceof Caducada) { const tenia = yo; yo = null; if (ruta !== '/entrar') history.replaceState(null, '', '/entrar'); pintarCabecera(); return entrar(tenia || !['/', '/entrar'].includes(ruta) ? 'Tu sesión ha caducado o no has entrado. Entra para seguir.' : ''); }
    if (e instanceof TypeError && !/fetch/i.test(e.message)) throw e;
    vista.innerHTML = '<h1>Algo ha ido mal</h1><p class="aviso mal" role="alert">No hemos podido conectar.</p><button type="button" id="otra">Reintentar</button>'; $('#otra').onclick = () => pintar();
  }
}
pintar();
