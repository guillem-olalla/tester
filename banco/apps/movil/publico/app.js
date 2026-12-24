const $ = (s, d = document) => d.querySelector(s);
const vista = $('#vista');
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CATEGORIAS = ['Fresco', 'Conservas', 'Congelado', 'Bebidas', 'Limpieza'];
const hoy = (mas = 0) => { const d = new Date(); d.setDate(d.getDate() + mas); return d.toLocaleDateString('sv-SE'); };
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const INICIO = () => ({ productos: [
  { id: 'a1', nombre: 'Yogur natural', categoria: 'Fresco', cantidad: 4, unidad: 'unidades', caduca: hoy(2) },
  { id: 'a2', nombre: 'Garbanzos cocidos', categoria: 'Conservas', cantidad: 3, unidad: 'botes', caduca: hoy(400) },
  { id: 'a3', nombre: 'Leche entera', categoria: 'Bebidas', cantidad: 2, unidad: 'litros', caduca: hoy(0) },
  { id: 'a4', nombre: 'Guisantes', categoria: 'Congelado', cantidad: 1, unidad: 'bolsas', caduca: hoy(120) },
  { id: 'a5', nombre: 'Queso fresco', categoria: 'Fresco', cantidad: 1, unidad: 'unidades', caduca: hoy(-1) },
  { id: 'a6', nombre: 'Tomate triturado', categoria: 'Conservas', cantidad: 0, unidad: 'botes', caduca: hoy(300) },
  { id: 'a7', nombre: 'Lavavajillas', categoria: 'Limpieza', cantidad: 1, unidad: 'botes', caduca: '' },
], compra: [{ id: 'c1', nombre: 'Pan de molde', comprado: true }, { id: 'c2', nombre: 'Naranjas', comprado: false }], pendiente: false });

// ---------- Datos: siempre se lee lo último guardado antes de cambiar nada, por si hay otra pestaña abierta ----------
let datos;
const leer = () => { datos = JSON.parse(localStorage.getItem('despensa') ?? 'null') ?? INICIO(); return datos; };
const guardar = () => localStorage.setItem('despensa', JSON.stringify(datos));
function cambiar(hacer) { leer(); hacer(datos); guardar(); }
leer(); guardar();
addEventListener('storage', () => { leer(); if (!vista.querySelector('form')) pintar(); });

// ---------- Avisos ----------
let relojAviso;
function avisar(texto, deshacer) {
  clearTimeout(relojAviso);
  const b = $('#barra-aviso'); b.innerHTML = `<span>${esc(texto)}</span>`;
  if (deshacer) {
    const boton = document.createElement('button'); boton.textContent = 'Deshacer'; let hecho = false;
    boton.onclick = () => { if (hecho) return; hecho = true; deshacer(); setTimeout(() => { b.innerHTML = ''; }, 150); };
    b.append(boton);
  }
  relojAviso = setTimeout(() => { b.innerHTML = ''; }, deshacer ? 6000 : 4000);
}

const cantidad = (n) => String(n).replace('.', ',');
function cuando(p) {
  if (!p.caduca) return ['Sin caducidad', false];
  const dias = Math.round((new Date(p.caduca) - new Date(hoy())) / 86400000);
  if (dias < 0) return [`Caducado hace ${-dias} ${dias === -1 ? 'día' : 'días'}`, true];
  if (dias === 0) return ['Caduca hoy', false];
  return [`Caduca en ${dias} ${dias === 1 ? 'día' : 'días'}`, false];
}

// ---------- Despensa ----------
let filtro = '', texto = '';
const plano = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function visibles() {
  const pide = plano(texto.trim());
  return datos.productos.filter((p) => (!filtro || p.categoria === filtro) && (!pide || plano(p.nombre).includes(pide)));
}
function despensa() {
  vista.innerHTML = `<div class="campo"><label for="buscar">Buscar en la despensa</label><input id="buscar" type="search" autocomplete="off" value="${esc(texto)}"></div>
    <div class="categorias" role="group" aria-label="Categorías">${['', ...CATEGORIAS].map((c) => `<button type="button" class="suave" data-cat="${c}" aria-pressed="${c === filtro}">${c || 'Todas'}</button>`).join('')}</div>
    <p id="cuantos" role="status"></p><ul id="lista"></ul>`;
  $('#buscar').oninput = (e) => { texto = e.target.value; listar(); };
  vista.querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { filtro = b.dataset.cat; despensa(); $(`[data-cat="${filtro}"]`).focus(); }; });
  listar();
}
function fila(p) {
  const [t, mal] = cuando(p);
  return `<li class="producto" data-id="${p.id}"><div class="nombre">${esc(p.nombre)}</div><div>${cantidad(p.cantidad)} ${esc(p.unidad)} · ${esc(p.categoria)}</div><div class="cuando${mal ? ' mal' : ''}">${t}</div>
    <div class="botones"><button type="button" class="suave" data-que="gastar"${p.cantidad > 0 ? '' : ' disabled'}>${p.cantidad > 0 ? 'Gastar uno' : 'No queda'}</button><button type="button" class="suave" data-que="compra">A la compra</button>
    <button type="button" class="suave" data-que="editar">Editar</button><button type="button" class="suave" data-que="borrar" aria-label="Borrar ${esc(p.nombre)}"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button></div></li>`;
}
function listar() {
  const v = visibles();
  $('#cuantos').textContent = v.length ? `${v.length} ${v.length === 1 ? 'producto' : 'productos'}` : datos.productos.length ? 'Nada coincide con la búsqueda.' : 'La despensa está vacía. Añade tu primer producto.';
  $('#lista').innerHTML = v.map(fila).join('');
  $('#lista').onclick = (e) => {
    const b = e.target.closest('[data-que]'); if (!b) return;
    const { id } = b.closest('li').dataset, p = datos.productos.find((x) => x.id === id);
    if (b.dataset.que === 'gastar') { cambiar((d) => { const x = d.productos.find((y) => y.id === id); x.cantidad = Math.max(0, Math.round((x.cantidad - 1) * 100) / 100); }); listar(); }
    if (b.dataset.que === 'compra') { cambiar((d) => { if (!d.compra.some((c) => c.nombre === p.nombre && !c.comprado)) d.compra.push({ id: nuevoId(), nombre: p.nombre, comprado: false }); }); avisar(`${p.nombre}: apuntado en la compra`); }
    if (b.dataset.que === 'editar') location.hash = `#/producto/${id}`;
    if (b.dataset.que === 'borrar') {
      const donde = datos.productos.indexOf(p);
      cambiar((d) => { d.productos = d.productos.filter((x) => x.id !== id); }); listar();
      avisar(`${p.nombre} borrado`, () => { cambiar((d) => d.productos.splice(donde, 0, p)); if ($('#lista')) listar(); });
    }
  };
}

// ---------- Añadir y editar ----------
function formulario(p) {
  vista.innerHTML = `<form novalidate><div class="campo"><label for="nombre">Nombre</label><input id="nombre" maxlength="40" autocomplete="off" aria-describedby="pista-nombre" value="${esc(p?.nombre)}"><p class="pista" id="pista-nombre"></p></div>
    <div class="campo"><label for="cantidad">Cantidad</label><input id="cantidad" inputmode="decimal" autocomplete="off" aria-describedby="pista-cantidad" value="${p ? cantidad(p.cantidad) : '1'}"><p class="pista" id="pista-cantidad">Puedes usar decimales, como 1,5.</p></div>
    <div class="campo"><label for="unidad">Unidad</label><select id="unidad">${['unidades', 'botes', 'bolsas', 'litros', 'kilos'].map((u) => `<option${p?.unidad === u ? ' selected' : ''}>${u}</option>`).join('')}</select></div>
    <div class="campo"><label for="categoria">Categoría</label><select id="categoria">${CATEGORIAS.map((c) => `<option${p?.categoria === c ? ' selected' : ''}>${c}</option>`).join('')}</select></div>
    <div class="campo"><label for="caduca">Caduca el (opcional)</label><input id="caduca" type="date" value="${p?.caduca ?? ''}"></div>
    <div class="botones"><button>Guardar</button><button type="button" class="suave" id="volver">Volver sin guardar</button></div></form>`;
  const contar = () => { const n = $('#nombre').value.length; $('#pista-nombre').textContent = n >= 40 ? '40 de 40 letras: no caben más.' : `${n} de 40 letras`; };
  $('#nombre').oninput = contar; contar();
  $('#volver').onclick = () => { location.hash = '#/'; };
  let hecho = false;
  $('form').onsubmit = (e) => {
    e.preventDefault(); if (hecho) return;
    vista.querySelectorAll('.error').forEach((x) => x.remove());
    const mal = (campo, t) => { $(campo).insertAdjacentHTML('afterend', `<p class="error" role="alert">${t}</p>`); $(campo).focus(); };
    const nombre = $('#nombre').value.trim();
    const n = Number($('#cantidad').value.trim().replace(',', '.'));
    if (!nombre) return mal('#nombre', 'Escribe el nombre del producto.');
    if (!$('#cantidad').value.trim() || !Number.isFinite(n) || n < 0 || n > 9999) return mal('#cantidad', 'Escribe una cantidad entre 0 y 9999.');
    hecho = true;
    const nuevo = { id: p?.id ?? nuevoId(), nombre, cantidad: Math.round(n * 100) / 100, unidad: $('#unidad').value, categoria: $('#categoria').value, caduca: $('#caduca').value };
    cambiar((d) => { const i = d.productos.findIndex((x) => x.id === nuevo.id); if (i < 0) d.productos.unshift(nuevo); else d.productos[i] = nuevo; });
    filtro = ''; texto = ''; location.hash = '#/'; avisar(`${nombre} guardado`);
  };
}

// ---------- Compra ----------
function compra() {
  const quedan = datos.compra.filter((c) => !c.comprado).length;
  vista.innerHTML = `<form class="botones" novalidate><div style="flex:1;min-width:180px"><label for="nuevo">Apuntar algo</label><input id="nuevo" maxlength="40" style="width:100%" autocomplete="off"></div><button style="align-self:end">Apuntar</button></form>
    <p role="status">${datos.compra.length ? `Quedan ${quedan} por comprar` : 'La lista está vacía.'}</p>
    <ul class="compra">${datos.compra.map((c) => `<li><input type="checkbox" id="c-${c.id}" data-id="${c.id}"${c.comprado ? ' checked' : ''}><label for="c-${c.id}">${esc(c.nombre)}</label></li>`).join('')}</ul>
    <button type="button" class="suave" id="vaciar"${datos.compra.some((c) => c.comprado) ? '' : ' disabled'}>Vaciar comprados</button>`;
  $('form').onsubmit = (e) => {
    e.preventDefault(); const nombre = $('#nuevo').value.trim(); if (!nombre) return;
    $('#nuevo').value = ''; cambiar((d) => d.compra.push({ id: nuevoId(), nombre, comprado: false })); compra(); $('#nuevo').focus();
  };
  vista.querySelectorAll('[type=checkbox]').forEach((x) => { x.onchange = () => { cambiar((d) => { d.compra.find((c) => c.id === x.dataset.id).comprado = x.checked; }); compra(); $(`#c-${x.dataset.id}`).focus(); }; });
  $('#vaciar').onclick = () => { cambiar((d) => { d.compra = d.compra.filter((c) => !c.comprado); }); compra(); avisar('Comprados fuera de la lista'); };
}

// ---------- Ajustes ----------
function ajustes() {
  vista.innerHTML = `<h2>Copia de seguridad</h2><p>Guarda tu despensa en el servidor para recuperarla en otro móvil.</p>
    <div class="botones"><button type="button" id="copiar">Guardar copia</button><button type="button" class="suave" id="recuperar">Recuperar copia</button></div><p id="copia" class="aviso" role="status">${datos.pendiente ? 'Hay una copia pendiente: se guardará cuando vuelva la conexión.' : 'Todavía no has guardado ninguna copia en esta sesión.'}</p>
    <h2>Pruebas</h2><p>Llena la despensa con 300 productos inventados para ver cómo se comporta con muchos.</p><button type="button" class="suave" id="muestra">Cargar 300 de muestra</button>
    <h2>Empezar de cero</h2><button type="button" class="suave" id="vaciar">Vaciar la despensa</button><div id="seguro"></div>`;
  $('#copiar').onclick = async () => {
    $('#copia').textContent = 'Guardando la copia…';
    try {
      if (!navigator.onLine) throw new Error('sin red');
      const r = await fetch('/api/copia', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ productos: datos.productos }) });
      if (!r.ok) throw new Error(`respuesta ${r.status}`);
      cambiar((d) => { d.pendiente = false; });
      $('#copia').textContent = `Copia guardada: ${datos.productos.length} productos.`;
    } catch {
      cambiar((d) => { d.pendiente = true; });
      $('#copia').textContent = navigator.onLine ? 'El servidor no responde. La copia NO se ha guardado: vuelve a intentarlo.' : 'Sin conexión: la copia queda pendiente y se guardará cuando vuelva. Tus productos siguen en este móvil.';
    }
  };
  $('#recuperar').onclick = async () => {
    try {
      const r = await fetch('/api/copia');
      if (r.status === 404) { $('#copia').textContent = 'No hay ninguna copia guardada.'; return; }
      if (!r.ok) throw new Error();
      const c = await r.json(); cambiar((d) => { d.productos = c.productos; }); $('#copia').textContent = `Copia recuperada: ${c.productos.length} productos.`;
    } catch { $('#copia').textContent = 'No se ha podido recuperar la copia. Tus productos no han cambiado.'; }
  };
  $('#muestra').onclick = () => {
    const N = ['Arroz', 'Lentejas', 'Atún', 'Pasta', 'Zumo', 'Caldo', 'Harina', 'Aceite', 'Pan rallado', 'Café'];
    cambiar((d) => { for (let i = 1; i <= 300; i++) d.productos.push({ id: `m${i}-${nuevoId()}`, nombre: `${N[i % 10]} ${i}`, categoria: CATEGORIAS[i % 5], cantidad: 1 + (i % 6), unidad: 'unidades', caduca: hoy(i) }); });
    avisar('300 productos de muestra añadidos');
  };
  $('#vaciar').onclick = () => {
    $('#seguro').innerHTML = '<p class="aviso">¿Seguro? Se borran todos los productos de este móvil.</p><div class="botones"><button type="button" id="si">Sí, vaciar</button><button type="button" class="suave" id="no">No</button></div>';
    $('#si').focus(); $('#no').onclick = () => { $('#seguro').innerHTML = ''; };
    $('#si').onclick = () => { cambiar((d) => { d.productos = []; }); $('#seguro').innerHTML = ''; avisar('Despensa vacía'); };
  };
}

// ---------- Rutas y conexión ----------
function pintar() {
  const h = location.hash || '#/'; let m;
  const [titulo, hacer] = h === '#/' ? ['Despensa', despensa] : h === '#/anadir' ? ['Añadir producto', () => formulario()] : h === '#/compra' ? ['Lista de la compra', compra] : h === '#/ajustes' ? ['Ajustes', ajustes]
    : (m = /^#\/producto\/([\w-]+)$/.exec(h)) && datos.productos.some((p) => p.id === m[1]) ? ['Editar producto', () => formulario(datos.productos.find((p) => p.id === m[1]))]
      : ['No encontrado', () => { vista.innerHTML = '<p>Ese producto ya no existe.</p><p><a href="#/">Ir a la despensa</a></p>'; }];
  $('#titulo').textContent = titulo; document.title = `${titulo} · Despensa`;
  document.querySelectorAll('nav a').forEach((a) => { if (a.getAttribute('href') === h) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  hacer();
}
addEventListener('hashchange', () => { leer(); pintar(); scrollTo(0, 0); });
async function conexion() {
  $('#conexion').textContent = navigator.onLine ? '' : 'Sin conexión. Puedes seguir usando la app: los cambios se guardan en este móvil.';
  if (navigator.onLine && leer().pendiente) {
    try { if ((await fetch('/api/copia', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ productos: datos.productos }) })).ok) { cambiar((d) => { d.pendiente = false; }); avisar('Copia pendiente guardada'); if ($('#copia')) $('#copia').textContent = `Copia guardada: ${datos.productos.length} productos.`; } } catch { /* sigue pendiente */ }
  }
}
addEventListener('online', conexion); addEventListener('offline', conexion);
conexion(); pintar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
