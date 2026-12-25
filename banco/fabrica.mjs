// La fábrica de copias: arranca una aplicación del banco con los parches de una variante, siempre desde cero y en
// memoria. Lee todos los archivos al empezar, así que sigue funcionando con la carpeta del banco tapada (telon.sh).
//   crearFabrica().copia(app, parches)  → { url, cerrar }        para el corrector y los tests
//   node banco/fabrica.mjs servir       → una dirección por variante; POST /nueva devuelve la de una copia recién hecha.
//     Es lo único que se le da al tester, y no dice qué variante es ni qué fallos lleva.
import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RAIZ = new URL('./apps/', import.meta.url);
// La reserva son las dos aplicaciones que se escribieron después de congelar el tester. Se cuentan aparte de las otras tres.
export const RESERVA = ['panaderia', 'biblioteca'], APPS = ['web', 'movil', 'saas', ...RESERVA];
const TIPOS = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml' };

export async function leerBanco() {
  const banco = {};
  for (const app of APPS) {
    const dir = new URL(`${app}/`, RAIZ), archivos = {};
    for (const f of readdirSync(new URL('publico/', dir))) archivos[f] = readFileSync(new URL(`publico/${f}`, dir), 'utf8');
    const { FALLOS } = await import(new URL('fallos.mjs', dir));
    const { TRAMPAS } = await import(new URL('trampas.mjs', dir));
    const { DESCRIPCION, INVENTARIO } = await import(new URL('inventario.mjs', dir));
    banco[app] = { archivos, servidor: readFileSync(new URL('servidor.mjs', dir), 'utf8'), fallos: FALLOS, trampas: TRAMPAS, descripcion: DESCRIPCION, inventario: INVENTARIO };
  }
  return banco;
}

// Pone los parches. Cada trozo tiene que estar exactamente una vez en el original y no pisar a otro parche: así
// cualquiera se puede quitar solo. Lanza un error si no.
export function parchear(app, parches) {
  const textos = { 'servidor.mjs': app.servidor, ...app.archivos }, cambios = {};
  for (const { id, parche } of parches) for (const { archivo, de, a } of parche) {
    const original = textos[archivo];
    if (original === undefined) throw new Error(`${id}: no existe ${archivo}`);
    const i = original.indexOf(de);
    if (i < 0 || original.indexOf(de, i + 1) >= 0) throw new Error(`${id}: el trozo de ${archivo} no está exactamente una vez: ${de.slice(0, 60)}`);
    (cambios[archivo] ??= []).push({ id, i, fin: i + de.length, a });
  }
  for (const [archivo, lista] of Object.entries(cambios)) {
    lista.sort((x, y) => x.i - y.i);
    for (let k = 1; k < lista.length; k++) if (lista[k].i < lista[k - 1].fin) throw new Error(`${lista[k - 1].id} y ${lista[k].id} se pisan en ${archivo}`);
    textos[archivo] = lista.reduceRight((t, c) => t.slice(0, c.i) + c.a + t.slice(c.fin), textos[archivo]);
  }
  const { 'servidor.mjs': servidor, ...archivos } = textos;
  return { servidor, archivos };
}

const galletas = (t = '') => Object.fromEntries(t.split(';').map((x) => x.trim().split('=')).filter((x) => x[0]).map(([k, ...v]) => [k, v.join('=')]));

export function crearFabrica(banco) {
  const modulos = new Map();
  async function copia(nombre, parches = []) {
    const { servidor, archivos } = parchear(banco[nombre], parches);
    if (!modulos.has(servidor)) modulos.set(servidor, import(`data:text/javascript;base64,${Buffer.from(servidor).toString('base64')}`));
    const atender = (await modulos.get(servidor)).crear({ archivos });
    const s = http.createServer(async (pet, res) => {
      try {
        const url = new URL(pet.url, 'http://x'), trozos = [];
        for await (const t of pet) trozos.push(t);
        const texto = Buffer.concat(trozos).toString('utf8');
        let cuerpo; try { cuerpo = texto ? JSON.parse(texto) : {}; } catch { cuerpo = {}; }
        const r = await atender({ metodo: pet.method, ruta: decodeURIComponent(url.pathname), consulta: Object.fromEntries(url.searchParams), cuerpo, galletas: galletas(pet.headers.cookie) });
        const contenido = r.archivo ? archivos[r.archivo] : r.cuerpo ?? '';
        res.writeHead(r.estado ?? 200, { 'content-type': r.tipo ?? TIPOS[r.archivo?.split('.').pop()] ?? 'text/plain', 'cache-control': 'no-store', ...r.cabeceras });
        res.end(contenido);
      } catch (e) { if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"Error interno"}'); }
    });
    await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
    return { url: `http://127.0.0.1:${s.address().port}/`, cerrar: () => new Promise((ok) => { s.close(ok); s.closeAllConnections(); }) };
  }
  return { copia };
}

export function variantes(banco) {                              // { 'web-1': { app, fallos: [...] }, … }
  const v = {};
  for (const app of APPS) {
    v[`${app}-limpia`] = { app, fallos: [] };
    for (const f of banco[app].fallos) (v[f.variante] ??= { app, fallos: [] }).fallos.push(f);
  }
  return v;
}

// Una dirección por variante. Cada POST /nueva apaga nada y arranca otra copia; las viejas se cierran a los 75 minutos, más que lo que dura una pasada.
export async function servir(banco, nombres) {
  const fabrica = crearFabrica(banco), todas = variantes(banco), direcciones = {}, cierres = [];
  for (const n of nombres ?? Object.keys(todas)) {
    const s = http.createServer(async (pet, res) => {
      if (pet.method !== 'POST' || pet.url !== '/nueva') { res.writeHead(404); return res.end(); }
      const c = await fabrica.copia(todas[n].app, todas[n].fallos);
      setTimeout(() => c.cerrar(), 75 * 60000).unref(); cierres.push(c.cerrar);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ url: c.url }));
    });
    await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
    cierres.push(() => new Promise((ok) => { s.close(ok); s.closeAllConnections(); }));
    direcciones[n] = `http://127.0.0.1:${s.address().port}/nueva`;
  }
  return { direcciones, cerrar: () => Promise.all(cierres.map((c) => c())) };
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'servir') {
  const { direcciones } = await servir(await leerBanco());
  console.log(JSON.stringify(direcciones));
}
