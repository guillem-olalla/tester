const $ = (id) => document.getElementById(id);
const euros = (centimos) => `${(centimos / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const avisar = (texto, mal = false) => { $('aviso').textContent = texto; $('aviso').className = mal ? 'mal' : ''; };

async function pintarGastos() {
  const { gastos, personas } = await (await fetch('/api/gastos')).json(), quien = $('nuevo').elements.persona;
  if (!quien.options.length) for (const p of personas) quien.append(new Option(p));
  $('vacia').hidden = gastos.length > 0;
  $('lista').replaceChildren(...gastos.map((g) => {
    const fila = document.createElement('tr'), celda = (x) => { const c = document.createElement('td'); c.append(x); fila.append(c); }, borrar = document.createElement('button');
    borrar.type = 'button'; borrar.textContent = 'Borrar'; borrar.setAttribute('aria-label', `Borrar ${g.concepto}`);
    borrar.onclick = async () => {
      if (!confirm(`¿Borrar «${g.concepto}»?`)) return;
      try { const r = await fetch(`/api/gastos/${g.id}`, { method: 'DELETE' }); if (!r.ok) throw new Error(); avisar('Gasto borrado.'); await pintarGastos(); } catch { avisar('No se ha podido borrar. Prueba otra vez.', true); }
    };
    for (const x of [g.concepto, g.persona, euros(g.centimos), borrar]) celda(x);
    return fila;
  }));
}

async function pintarSaldos() {
  const { total, personas } = await (await fetch('/api/saldos')).json();
  $('total').textContent = euros(total);
  $('personas').replaceChildren(...personas.map(({ persona, saldo }) => {
    const l = document.createElement('li');
    l.textContent = saldo > 0 ? `A ${persona} le deben ${euros(saldo)}` : saldo < 0 ? `${persona} debe ${euros(-saldo)}` : `${persona} está en paz`;
    return l;
  }));
}

$('nuevo').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target.elements, concepto = f.concepto.value.trim(), centimos = Math.round(parseFloat(f.importe.value) * 100);
  if (!concepto) { avisar('Escribe el concepto.', true); return f.concepto.focus(); }
  if (!(centimos > 0)) { avisar('Escribe un importe mayor que cero.', true); return f.importe.focus(); }
  if (centimos > 1000000) { avisar('El importe no puede pasar de 10.000 euros.', true); return f.importe.focus(); }
  await fetch('/api/gastos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ concepto, centimos, persona: f.persona.value }) }).catch(() => {});
  f.concepto.value = ''; f.importe.value = '';
  avisar('Gasto guardado.');
  await pintarGastos().catch(() => {});
};

const enSaldos = location.pathname === '/saldos';
$(enSaldos ? 'saldos' : 'gastos').hidden = false;
document.querySelector(`nav a[href="${enSaldos ? '/saldos' : '/'}"]`).setAttribute('aria-current', 'page');
(enSaldos ? pintarSaldos() : pintarGastos()).catch(() => avisar('No se han podido cargar los datos. Recarga la página.', true));
