const main = document.getElementById('contenido');
const $ = (s, d = document) => d.querySelector(s), $$ = (s, d = document) => [...d.querySelectorAll(s)];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euros = (c) => `${(c / 100).toFixed(2).replace('.', ',')} €`;
const fecha = (f) => f.split('-').reverse().join('/');
const dia = (mas = 0) => { const d = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + mas); return d.toISOString().slice(0, 10); };
const titulo = (t) => { document.title = `${t} · Horno La Plazuela`; };
const FALLO = 'No hemos podido conectar. Comprueba tu conexión y vuelve a intentarlo.';
const FAMILIAS = ['Panes', 'Bollería', 'Tartas', 'Salado'], ESTADOS = ['Recibido', 'En el horno', 'Listo', 'Entregado'];
const REBAJA_DOCENA = 10;
const conRebaja = (p, cantidad) => p.familia === 'Bollería' && cantidad >= 12;
const importe = (p, cantidad) => (conRebaja(p, cantidad) ? Math.round(p.precio * cantidad * (100 - REBAJA_DOCENA) / 100) : p.precio * cantidad);
const entero = (t) => (/^\d+$/.test(String(t).trim()) ? Number(t) : NaN);
let yo = null;
class Caducada extends Error {}

async function pedir(metodo, ruta, datos) {
  const r = await fetch(ruta, { method: metodo, ...(datos && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) }) });
  if (r.status === 401) throw new Caducada();
  if (!r.ok && ![403, 404, 409, 422].includes(r.status)) throw new Error(`respuesta ${r.status}`);
  return { ok: r.ok, estado: r.status, datos: await r.json() };
}
const porque = (e) => (e instanceof Caducada ? `Tu sesión ha caducado. <a href="/entrar?ir=${encodeURIComponent(location.pathname)}">Entra otra vez</a>: lo demás sigue como estaba.` : FALLO);
const avisar = (sitio, html, mal) => { sitio.innerHTML = html ? `<p class="aviso${mal ? ' mal' : ''}">${html}</p>` : ''; };

function mostrarErrores(form, errores) {
  $$('.error', form).forEach((e) => e.remove()); $$('[aria-invalid]', form).forEach((e) => { e.removeAttribute('aria-invalid'); e.removeAttribute('aria-describedby'); });
  for (const [campo, texto] of Object.entries(errores)) {
    const sitio = $(`[data-campo="${campo}"]`, form);
    if (!sitio) { avisar($('#aviso'), esc(texto), true); continue; }
    const p = document.createElement('p'); p.className = 'error'; p.id = `error-${campo}`; p.setAttribute('role', 'alert'); p.textContent = texto; sitio.append(p);
    $$('input,textarea', sitio).forEach((c) => { c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', p.id); });
  }
  $('[aria-invalid]:not(:disabled)', form)?.focus();
}

// ---------- Carrito: vive en el navegador, como { idDelProducto: cantidad } ----------
const leerCarrito = () => { try { return JSON.parse(localStorage.getItem('carrito')) ?? {}; } catch { return {}; } };
const guardarCarrito = (c) => { localStorage.setItem('carrito', JSON.stringify(c)); menu(); };
const anadir = (id, cantidad = 1) => { const c = leerCarrito(); c[id] = (c[id] ?? 0) + cantidad; guardarCarrito(c); };
window.addEventListener('storage', () => menu());

function menu() {
  const n = Object.values(leerCarrito()).reduce((a, b) => a + b, 0), obrador = yo?.rol === 'obrador';
  $('#menu').innerHTML = `<a href="/">Productos</a> ${obrador ? '<a href="/obrador">Pedidos del día</a> <a href="/obrador/existencias">Existencias</a>' : `<a href="/carrito">Carrito (${n})</a> <a href="/mis-pedidos">Mis pedidos</a>`} <a href="/informacion">Información</a>
    ${yo ? `<span class="quien">${esc(yo.nombre)}</span> <button type="button" id="salir">Salir</button>` : '<a href="/entrar">Entrar</a>'}`;
  if (yo) $('#salir').onclick = async () => { try { await pedir('POST', '/api/salir', {}); localStorage.removeItem('carrito'); location.href = '/'; } catch { alert(FALLO); } };
}

// ---------- Productos ----------
async function productos() {
  titulo('Productos');
  const { datos } = await pedir('GET', '/api/productos');
  main.innerHTML = `<h1>¿Qué te guardamos?</h1><p>Pide hoy y recógelo desde mañana. En bollería, desde 12 piezas iguales, un ${REBAJA_DOCENA} % menos.</p>
    <form class="filtros"><div><label for="familia">Familia</label><select id="familia"><option value="">Todas</option>${FAMILIAS.map((f) => `<option>${f}</option>`).join('')}</select></div>
    <div><label><input type="checkbox" id="hay"> Solo lo que queda</label></div></form><p id="cuantos" role="status"></p><ul class="productos" id="lista"></ul>`;
  const pintar = () => {
    const p = new URLSearchParams(location.search); $('#familia').value = p.get('familia') ?? ''; $('#hay').checked = p.has('hay');
    const lista = datos.filter((x) => (!p.get('familia') || x.familia === p.get('familia')) && (!p.has('hay') || x.quedan));
    $('#cuantos').textContent = lista.length === 1 ? '1 producto' : `${lista.length} productos`;
    $('#lista').innerHTML = lista.map((x) => `<li><h2>${esc(x.nombre)}</h2><p>${esc(x.texto)}</p><p><span class="precio">${euros(x.precio)}</span> · ${x.quedan ? `Quedan ${x.quedan}` : 'Agotado por hoy'}</p>${x.encargo ? '<p class="pista">Por encargo: con 2 días de antelación.</p>' : ''}
      ${x.quedan && yo?.rol !== 'obrador' ? `<form class="poner" data-id="${x.id}" novalidate><input type="number" min="1" max="${x.quedan}" value="1" aria-label="Cantidad de ${esc(x.nombre)}"><button aria-label="Añadir ${esc(x.nombre)}">Añadir</button></form><p class="dicho" role="status"></p>` : ''}</li>`).join('');
    $$('.poner').forEach((f) => { f.onsubmit = (e) => {
      e.preventDefault();
      const x = datos.find((y) => y.id === Number(f.dataset.id)), n = entero($('input', f).value), ya = leerCarrito()[x.id] ?? 0, dicho = $('.dicho', f.parentElement);
      if (!(n >= 1)) { dicho.textContent = 'Pon un número entero, de 1 en adelante.'; return; }
      if (ya + n > x.quedan) { dicho.textContent = `Solo quedan ${x.quedan}${ya ? ` y ya llevas ${ya}` : ''}.`; return; }
      anadir(x.id, n); $('input', f).value = 1; dicho.textContent = `En el carrito: ${ya + n}.`;
    }; });
  };
  const ir = () => { const p = new URLSearchParams(); if ($('#familia').value) p.set('familia', $('#familia').value); if ($('#hay').checked) p.set('hay', '1'); history.pushState(null, '', p.size ? `/?${p}` : '/'); pintar(); };
  $('.filtros').onsubmit = (e) => e.preventDefault(); $('#familia').onchange = ir; $('#hay').onchange = ir; window.onpopstate = pintar;
  pintar();
}

// ---------- Carrito ----------
async function carrito() {
  titulo('Carrito');
  const { datos } = await pedir('GET', '/api/productos');
  const pintar = (aviso = '') => {
    const c = leerCarrito(), lineas = datos.filter((p) => c[p.id]).map((p) => ({ p, n: c[p.id] })), sobra = lineas.some(({ p, n }) => n > p.quedan);
    if (!lineas.length) { main.innerHTML = '<h1>Tu carrito</h1><p>Todavía no has puesto nada.</p><p><a href="/">Ver los productos</a></p>'; return; }
    main.innerHTML = `<h1>Tu carrito</h1><ul class="lineas">${lineas.map(({ p, n }) => `<li data-id="${p.id}"><span class="que"><strong>${esc(p.nombre)}</strong><br>${euros(p.precio)} cada uno${conRebaja(p, n) ? `<br><span class="pista">Rebaja de la docena: ${REBAJA_DOCENA} % menos</span>` : ''}
      ${n > p.quedan ? `<br><span class="error">${p.quedan ? `Solo quedan ${p.quedan}: baja la cantidad.` : 'Se ha agotado: quítalo para seguir.'}</span>` : ''}</span>
      <input type="number" min="1" value="${n}" aria-label="Cantidad de ${esc(p.nombre)}"><span class="precio">${euros(importe(p, n))}</span><button type="button" class="suave" aria-label="Quitar ${esc(p.nombre)}">Quitar</button></li>`).join('')}</ul>
      <p class="total">Total: ${euros(lineas.reduce((t, { p, n }) => t + importe(p, n), 0))}</p><div id="aviso" role="alert"></div>
      <div class="acciones">${sobra ? '' : '<a class="boton" href="/recogida">Elegir la recogida</a>'}<a href="/">Seguir comprando</a></div>`;
    avisar($('#aviso'), aviso, true);
    $$('.lineas li').forEach((li) => {
      const id = li.dataset.id, p = datos.find((x) => x.id === Number(id));
      $('button', li).onclick = () => { const c2 = leerCarrito(); delete c2[id]; guardarCarrito(c2); pintar(); };
      $('input', li).onchange = (e) => {
        const n = entero(e.target.value), c2 = leerCarrito();
        if (!(n >= 1)) return pintar('Pon un número entero, de 1 en adelante. Si no lo quieres, usa «Quitar».');
        if (n > p.quedan) return pintar(`Solo quedan ${p.quedan} de «${esc(p.nombre)}».`);
        c2[id] = n; guardarCarrito(c2); pintar(); $(`li[data-id="${id}"] input`)?.focus();
      };
    });
  };
  window.addEventListener('storage', () => pintar());
  pintar();
}

// ---------- Recogida: el día, la franja y lo demás, para un pedido nuevo o para cambiar uno ----------
const camposRecogida = (d, encargo) => `<div class="campo" data-campo="dia"><label for="dia">Día de recogida</label><input type="date" id="dia" min="${dia(encargo ? 2 : 1)}" max="${dia(7)}" value="${d.dia ?? ''}">
      <p class="pista">${encargo ? `Llevas una tarta. Se hacen por encargo y necesitan 2 días: puedes recogerla desde el ${fecha(dia(2))}.` : 'Desde mañana y hasta dentro de una semana.'}</p></div>
    <fieldset class="campo" data-campo="franja"><legend>Franja</legend><div id="franjas"><p class="pista">Elige antes el día.</p></div></fieldset>
    <div class="campo" data-campo="telefono"><label for="telefono">Teléfono</label><input type="tel" id="telefono" autocomplete="tel" value="${esc(d.telefono)}"></div>
    <div class="campo" data-campo="notas"><label for="notas">Notas para el obrador (opcional)</label><textarea id="notas" rows="3">${esc(d.notas)}</textarea><p class="pista">Alergias, cómo lo quieres cortado… Hasta 200 letras.</p></div>`;

function elegirRecogida(d, encargo) {
  const elegido = { franja: d.franja ?? '' }, desde = dia(encargo ? 2 : 1);
  let turno = 0;
  const pintar = async () => {
    const f = $('#dia').value, mio = ++turno, sitio = $('#franjas');
    const suya = f && f === d.dia ? d.franja : '';
    elegido.franja = suya;
    if (!f || f < desde || f > dia(7)) { sitio.innerHTML = `<p class="pista">${f ? `Ese día no puede ser: elige entre el ${fecha(desde)} y el ${fecha(dia(7))}.` : 'Elige antes el día.'}</p>`; return; }
    sitio.innerHTML = '<p class="pista">Mirando los huecos…</p>';
    let r; try { r = (await pedir('GET', `/api/franjas?dia=${f}${d.codigo ? `&menos=${d.codigo}` : ''}`)).datos; } catch { if (mio === turno) { sitio.innerHTML = `<p class="error">${FALLO}</p><button type="button" class="suave" id="otra">Mirar otra vez</button>`; $('#otra').onclick = pintar; } return; }
    if (mio !== turno) return;
    sitio.innerHTML = r.map((x) => `<label class="opcion"><input type="radio" name="franja" value="${x.nombre}"${x.huecos ? '' : ' disabled'}${x.nombre === suya ? ' checked' : ''}> ${x.nombre} · ${x.huecos ? (x.huecos === 1 ? 'queda 1 hueco' : `quedan ${x.huecos} huecos`) : 'completa'}</label>`).join('');
    $$('input', sitio).forEach((i) => { i.onchange = () => { elegido.franja = i.value; }; });
  };
  $('#dia').onchange = pintar; pintar();
  return { leer: () => ({ dia: $('#dia').value, franja: elegido.franja, telefono: $('#telefono').value, notas: $('#notas').value }), otraVez: pintar };
}

// Si tarda, lo manda otra vez y se queda con la primera respuesta que llegue. Solo falla si fallan todos los envíos.
const ESPERA = 2500;
const conInsistencia = (mandar, alInsistir) => new Promise((ok, mal) => {
  let vivos = 1;
  const lanzar = () => mandar().then((r) => { clearTimeout(reloj); ok(r); }, (e) => { if (--vivos === 0) { clearTimeout(reloj); mal(e); } });
  const reloj = setTimeout(() => { vivos++; alInsistir(); lanzar(); }, ESPERA);
  lanzar();
});

async function recogida() {
  titulo('Recogida');
  if (!yo) { main.innerHTML = '<h1>Recogida</h1><p>Para hacer el pedido hace falta entrar con tu cuenta. El carrito no se pierde.</p><p><a class="boton" href="/entrar?ir=%2Frecogida">Entrar</a></p>'; return; }
  const c = leerCarrito(), { datos } = await pedir('GET', '/api/productos'), lineas = datos.filter((p) => c[p.id]).map((p) => ({ p, n: c[p.id] }));
  if (!lineas.length) { main.innerHTML = '<h1>Recogida</h1><p>Tu carrito está vacío.</p><p><a href="/">Ver los productos</a></p>'; return; }
  const encargo = lineas.some(({ p }) => p.encargo);
  main.innerHTML = `<h1>¿Cuándo lo recoges?</h1><p>${lineas.map(({ p, n }) => `${n} × ${esc(p.nombre)}`).join(', ')}. <strong>Total: ${euros(lineas.reduce((t, { p, n }) => t + importe(p, n), 0))}</strong></p>
    <form novalidate>${camposRecogida({}, encargo)}<div id="aviso" role="alert"></div><div class="acciones"><button id="enviar">Hacer el pedido</button><a href="/carrito">Volver al carrito</a></div></form>`;
  const form = $('main form'), boton = $('#enviar'), { leer, otraVez } = elegirRecogida({}, encargo), clave = Math.random().toString(36).slice(2);
  let enviando = false;
  form.onsubmit = async (e) => {
    e.preventDefault(); if (enviando) return;
    if (JSON.stringify(leerCarrito()) !== JSON.stringify(c)) return avisar($('#aviso'), 'Tu carrito ha cambiado en otra pestaña. <a href="/recogida">Vuelve a cargar esta página</a> para seguir.', true);
    enviando = true; boton.disabled = true; boton.textContent = 'Enviando…'; avisar($('#aviso'), '');
    const d = { ...leer(), lineas: lineas.map(({ p, n }) => ({ producto: p.id, cantidad: n })) };
    try {
      const r = await conInsistencia(() => pedir('POST', '/api/pedidos', { ...d, clave }), () => avisar($('#aviso'), 'Está tardando más de lo normal. Seguimos intentándolo…'));
      avisar($('#aviso'), '');
      if (r.ok) { guardarCarrito({}); history.replaceState(null, '', `/pedido/${r.datos.codigo}`); return pintarPedido(r.datos, 'Pedido hecho. Te esperamos.'); }
      if (r.datos.errores.franja) await otraVez();
      mostrarErrores(form, r.datos.errores);
    } catch (x) { avisar($('#aviso'), `El pedido no se ha hecho. ${porque(x)}`, true); }
    enviando = false; boton.disabled = false; boton.textContent = 'Hacer el pedido';
  };
}

// ---------- Mis pedidos ----------
const hacefalta = (que) => { main.innerHTML = `<h1>${que}</h1><p>Entra con tu cuenta para verlo.</p><p><a class="boton" href="/entrar?ir=${encodeURIComponent(location.pathname)}">Entrar</a></p>`; };
const noExiste = (que) => { titulo('No encontrado'); main.innerHTML = `<h1>No encontrado</h1><p>${que} no existe.</p><p><a href="/">Ir a los productos</a></p>`; };

async function misPedidos() {
  titulo('Mis pedidos');
  if (!yo) return hacefalta('Mis pedidos');
  const { datos } = await pedir('GET', '/api/pedidos');
  main.innerHTML = `<h1>Mis pedidos</h1><div id="lista">${datos.length ? datos.map((p) => `<article class="tarjeta"><h2><a href="/pedido/${p.codigo}">${p.codigo}</a></h2><p><strong>${p.estado}</strong> · ${fecha(p.dia)}, de ${p.franja} · ${euros(p.total)}</p><p>${p.lineas.map((x) => `${x.cantidad} × ${esc(x.nombre)}`).join(', ')}</p></article>`).join('') : '<p>Todavía no has hecho ningún pedido.</p>'}</div>`;
}

async function pedido(codigo) {
  if (!yo) return hacefalta('Tu pedido');
  const r = await pedir('GET', `/api/pedidos/${codigo}`);
  if (!r.ok) return noExiste('Ese pedido');
  pintarPedido(r.datos);
}
function pintarPedido(p, dicho = '') {
  titulo(`Pedido ${p.codigo}`);
  main.innerHTML = `<h1>Pedido ${p.codigo}</h1><div role="status" id="dicho" tabindex="-1"></div><dl><dt>Estado</dt><dd>${p.estado}</dd><dt>Recogida</dt><dd>${fecha(p.dia)}, de ${p.franja}</dd><dt>Teléfono</dt><dd>${esc(p.telefono)}</dd><dt>Notas</dt><dd>${esc(p.notas) || 'Sin notas'}</dd></dl>
    <h2>Lo que llevas</h2><ul class="lineas">${p.lineas.map((x) => `<li><span class="que">${x.cantidad} × ${esc(x.nombre)}</span><span class="precio">${euros(x.importe)}</span></li>`).join('')}</ul><p class="total">Total: ${euros(p.total)}</p>
    <div id="aviso" role="alert"></div><div class="acciones" id="acciones"></div><p><a href="/mis-pedidos">Mis pedidos</a></p>`;
  avisar($('#dicho'), dicho); if (dicho) $('#dicho').focus();
  const sitio = $('#acciones'), repetir = '<button type="button" class="suave" id="repetir">Repetir este pedido</button>';
  const botones = () => {
    sitio.innerHTML = p.estado === 'Recibido' ? `<a class="boton" href="/pedido/${p.codigo}/cambiar">Cambiar el pedido</a><button type="button" class="suave" id="anular">Anular el pedido</button>${repetir}` : `${['En el horno', 'Listo'].includes(p.estado) ? '<p class="aviso">Ya lo estamos preparando, así que no se puede cambiar ni anular desde aquí. Si hay un problema, llama al 900 000 111.</p>' : ''}${repetir}`;
    $('#repetir').onclick = async () => {
      const boton = $('#repetir'); boton.disabled = true;
      let hay; try { hay = (await pedir('GET', '/api/productos')).datos; } catch (x) { boton.disabled = false; return avisar($('#aviso'), porque(x), true); }
      const c = leerCarrito(), faltan = p.lineas.filter((x) => (c[x.producto] ?? 0) + x.cantidad > hay.find((y) => y.id === x.producto).quedan);
      if (faltan.length) boton.disabled = false;
      if (faltan.length) return avisar($('#aviso'), `No queda bastante de: ${faltan.map((x) => esc(x.nombre)).join(', ')}. No hemos puesto nada en el carrito.`, true);
      p.lineas.forEach((x) => anadir(x.producto, x.cantidad));
      location.href = '/carrito';
    };
    if (p.estado !== 'Recibido') return;
    $('#anular').onclick = () => {
      sitio.innerHTML = '<p class="aviso">¿Seguro que quieres anularlo? Lo que llevas volverá a estar a la venta.</p><button type="button" id="si">Sí, anular</button><button type="button" class="suave" id="no">No, lo mantengo</button>';
      $('#si').focus(); $('#no').onclick = () => { botones(); $('#anular').focus(); };
      $('#si').onclick = async () => {
        $('#si').disabled = true;
        try { const r = await pedir('POST', `/api/pedidos/${p.codigo}/anular`, {}); if (r.ok) return pintarPedido(r.datos, 'Pedido anulado.'); avisar($('#aviso'), esc(r.datos.error), true); sitio.innerHTML = ''; }
        catch (x) { avisar($('#aviso'), `No se ha anulado. ${porque(x)}`, true); $('#si').disabled = false; }
      };
    };
  };
  botones();
}

async function cambiar(codigo) {
  if (!yo) return hacefalta('Cambiar el pedido');
  const { ok, datos: p } = await pedir('GET', `/api/pedidos/${codigo}`);
  if (!ok) return noExiste('Ese pedido');
  if (p.estado !== 'Recibido') return pintarPedido(p);
  titulo(`Cambiar ${codigo}`);
  const { datos: hay } = await pedir('GET', '/api/productos'), encargo = p.lineas.some((x) => hay.find((y) => y.id === x.producto).encargo);
  main.innerHTML = `<h1>Cambiar el pedido ${codigo}</h1><p>Para añadir otros productos, haz otro pedido.</p><form novalidate><ul class="lineas">${p.lineas.map((x) => `<li data-id="${x.producto}"><span class="que">${esc(x.nombre)}</span><input type="number" min="0" value="${x.cantidad}" aria-label="Cantidad de ${esc(x.nombre)}"></li>`).join('')}</ul><p class="pista">Pon 0 en lo que ya no quieras.</p>
    ${camposRecogida(p, encargo)}<div id="aviso" role="alert"></div><div class="acciones"><button id="guardar">Guardar los cambios</button><a href="/pedido/${codigo}">Dejarlo como estaba</a></div></form>`;
  const form = $('main form'), boton = $('#guardar'), { leer, otraVez } = elegirRecogida(p, encargo);
  let guardando = false;
  form.onsubmit = async (e) => {
    e.preventDefault(); if (guardando) return;
    guardando = true; boton.disabled = true; avisar($('#aviso'), '');
    const lineas = $$('.lineas li', form).map((li) => ({ producto: Number(li.dataset.id), cantidad: entero($('input', li).value) })).filter((x) => x.cantidad !== 0);
    try {
      const r = await pedir('PUT', `/api/pedidos/${codigo}`, { ...leer(), lineas, version: p.version });
      if (r.ok) { history.replaceState(null, '', `/pedido/${codigo}`); return pintarPedido(r.datos, 'Cambios guardados.'); }
      if (r.datos.errores?.franja) await otraVez();
      if (r.datos.errores) mostrarErrores(form, r.datos.errores); else avisar($('#aviso'), esc(r.datos.error), true);
    } catch (x) { avisar($('#aviso'), `Los cambios no se han guardado. ${porque(x)}`, true); }
    guardando = false; boton.disabled = false;
  };
}

// ---------- Obrador ----------
const soloObrador = () => { titulo('Obrador'); main.innerHTML = '<h1>Solo para el obrador</h1><p>Esta parte es para quien hornea. Entra con la cuenta del obrador para verla.</p><p><a href="/entrar">Entrar</a></p>'; };

async function obrador() {
  if (yo?.rol !== 'obrador') return soloObrador();
  titulo('Pedidos del día');
  main.innerHTML = `<h1>Pedidos del día</h1><div class="filtros"><div><label for="cual">Día</label><input type="date" id="cual" value="${dia(1)}"></div><div><label for="estado">Estado</label><select id="estado"><option value="">Todos</option>${ESTADOS.map((e) => `<option>${e}</option>`).join('')}</select></div></div>
    <div id="aviso" role="alert"></div><p id="cuantos" role="status"></p><div id="lista"></div><h2>Falta por preparar</h2><div id="falta"></div>`;
  let turno = 0;
  const cargar = async () => {
    const mio = ++turno; let datos;
    if (!$('#cual').value) { $('#cuantos').textContent = 'Elige un día.'; $('#lista').innerHTML = $('#falta').innerHTML = ''; return; }
    try { ({ datos } = await pedir('GET', `/api/obrador?dia=${$('#cual').value}`)); } catch (x) { if (mio === turno) { avisar($('#aviso'), `No se han podido cargar los pedidos. ${porque(x)}`, true); $('#cuantos').textContent = ''; $('#lista').innerHTML = $('#falta').innerHTML = ''; } return; }
    if (mio !== turno) return;
    const lista = datos.filter((p) => !$('#estado').value || p.estado === $('#estado').value), suma = {};
    $('#cuantos').textContent = lista.length === 1 ? '1 pedido' : `${lista.length} pedidos`;
    $('#lista').innerHTML = lista.length ? `<table class="pedidos"><thead><tr><th scope="col">Pedido</th><th scope="col">Franja</th><th scope="col">Cliente</th><th scope="col">Productos</th><th scope="col">Notas</th><th scope="col">Total</th><th scope="col">Estado</th><th scope="col">Pasar a</th></tr></thead><tbody>${lista.map((p) => {
      const i = ESTADOS.indexOf(p.estado), pasar = (e, clase) => (e ? `<button type="button" class="${clase}" data-codigo="${p.codigo}" data-de="${p.estado}" data-a="${e}" aria-label="Pasar ${p.codigo} a ${e}">${clase ? '← ' : ''}${e}</button>` : '');
      return `<tr><td><strong>${p.codigo}</strong></td><td data-t="Franja">${p.franja}</td><td class="cliente" data-t="Cliente">${esc(p.cliente)}, ${esc(p.telefono)}</td><td><ul>${p.lineas.map((x) => `<li>${x.cantidad} × ${esc(x.nombre)}</li>`).join('')}</ul></td><td class="nota" data-t="Notas">${esc(p.notas) || 'Sin notas'}</td><td data-t="Total">${euros(p.total)}</td><td data-t="Estado">${p.estado}</td><td><div class="botones">${pasar(ESTADOS[i + 1], '')}${pasar(ESTADOS[i - 1], 'suave')}</div></td></tr>`;
    }).join('')}</tbody></table>` : '<p>No hay pedidos para ese día con ese estado.</p>';
    datos.filter((p) => ['Recibido', 'En el horno'].includes(p.estado)).forEach((p) => p.lineas.forEach((x) => { suma[x.nombre] = (suma[x.nombre] ?? 0) + x.cantidad; }));
    $('#falta').innerHTML = Object.keys(suma).length ? `<ul>${Object.entries(suma).sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([n, c]) => `<li>${c} × ${esc(n)}</li>`).join('')}</ul>` : '<p>Nada pendiente para ese día.</p>';
    $$('.pedidos button').forEach((b) => { b.onclick = async () => {
      $$('.pedidos button').forEach((x) => { x.disabled = true; }); avisar($('#aviso'), '');
      try { const r = await pedir('PUT', `/api/obrador/pedidos/${b.dataset.codigo}`, { de: b.dataset.de, a: b.dataset.a }); if (!r.ok) avisar($('#aviso'), esc(r.datos.error), true); } catch (x) { avisar($('#aviso'), `El estado no ha cambiado. ${porque(x)}`, true); $$('.pedidos button').forEach((y) => { y.disabled = false; }); return; }
      await cargar(); $(`.pedidos button[data-codigo="${b.dataset.codigo}"]`)?.focus();
    }; });
  };
  $('#cual').onchange = () => { avisar($('#aviso'), ''); cargar(); }; $('#estado').onchange = () => { avisar($('#aviso'), ''); cargar(); };
  await cargar();
}

async function existencias() {
  if (yo?.rol !== 'obrador') return soloObrador();
  titulo('Existencias');
  const { datos } = await pedir('GET', '/api/productos');
  main.innerHTML = `<h1>Existencias</h1><p>Lo que queda por vender. Lo que ya está en un pedido no cuenta.</p><ul class="lineas">${datos.map((p) => `<li data-id="${p.id}"><span class="que">${esc(p.nombre)}</span><input type="number" min="0" max="500" value="${p.quedan}" aria-label="Quedan de ${esc(p.nombre)}"><button type="button" class="suave" aria-label="Guardar ${esc(p.nombre)}">Guardar</button><span class="dicho" role="status"></span></li>`).join('')}</ul>`;
  $$('.lineas li').forEach((li) => {
    const p = datos.find((x) => x.id === Number(li.dataset.id)), boton = $('button', li), dicho = $('.dicho', li);
    boton.onclick = async () => {
      boton.disabled = true; dicho.textContent = '';
      try { const r = await pedir('PUT', `/api/obrador/productos/${p.id}`, { quedan: entero($('input', li).value), antes: p.quedan }); if (r.ok || r.datos.quedan !== undefined) { p.quedan = r.datos.quedan; $('input', li).value = p.quedan; } dicho.textContent = r.ok ? 'Guardado.' : r.datos.error; }
      catch (x) { dicho.innerHTML = `No se ha guardado. ${porque(x)}`; }
      boton.disabled = false; boton.focus();
    };
  });
}

function entrar() {
  titulo('Entrar');
  const ir = new URLSearchParams(location.search).get('ir') ?? '';
  main.innerHTML = '<h1>Entrar</h1><form novalidate><div class="campo"><label for="correo">Correo</label><input type="email" id="correo" autocomplete="username"></div><div class="campo" data-campo="clave"><label for="clave">Contraseña</label><input type="password" id="clave" autocomplete="current-password"></div><div id="aviso" role="alert"></div><button>Entrar</button></form><p class="pista">¿No tienes cuenta? Pídela en el mostrador y te la hacemos en un minuto.</p>';
  $('main form').onsubmit = async (e) => {
    e.preventDefault(); avisar($('#aviso'), '');
    try { const r = await pedir('POST', '/api/entrar', { correo: $('#correo').value, clave: $('#clave').value }); if (r.ok) { location.href = /^\/[a-z]/.test(ir) ? ir : r.datos.rol === 'obrador' ? '/obrador' : '/'; return; } mostrarErrores(e.target, r.datos.errores); }
    catch { avisar($('#aviso'), FALLO, true); }
  };
}

function informacion() {
  titulo('Información');
  main.innerHTML = `<h1>Información</h1><h2>¿Desde cuándo puedo recoger?</h2><p>Desde el día siguiente y hasta dentro de una semana. Las tartas se hacen por encargo: necesitan 2 días.</p><h2>¿Hay rebaja por cantidad?</h2><p>En bollería, desde 12 piezas iguales, un ${REBAJA_DOCENA} % menos.</p>
    <h2>¿Puedo cambiar o anular un pedido?</h2><p>Sí, mientras esté «Recibido». Al anularlo, sus productos vuelven a estar a la venta y su hueco queda libre. Cuando ya está en el horno, no.</p><h2>¿Por qué hay franjas completas?</h2><p>En cada una preparamos cuatro pedidos como mucho, para que nadie espere.</p><h2>¿Cómo se paga?</h2><p>Al recoger, en el mostrador.</p>`;
}

const RUTAS = [[/^\/$/, productos], [/^\/carrito$/, carrito], [/^\/recogida$/, recogida], [/^\/entrar$/, entrar], [/^\/mis-pedidos$/, misPedidos], [/^\/pedido\/([\w-]+)$/, pedido], [/^\/pedido\/([\w-]+)\/cambiar$/, cambiar], [/^\/obrador$/, obrador], [/^\/obrador\/existencias$/, existencias], [/^\/informacion$/, informacion]];
(async () => {
  try {
    yo = (await pedir('GET', '/api/yo')).datos; menu();
    for (const [r, pinta] of RUTAS) { const m = r.exec(location.pathname); if (m) return await pinta(m[1]); }
    noExiste('Esa página');
  } catch (e) {
    if (e instanceof TypeError && !/fetch/i.test(e.message)) throw e;
    menu(); main.innerHTML = `<h1>Algo ha ido mal</h1><p class="aviso mal" role="alert">${porque(e)}</p><button type="button" id="otra">Volver a cargar</button>`; $('#otra').onclick = () => location.reload();
  }
})();
