// Las mediciones sin modelo: encuentran lo que hay, no inventan en una página sana y aprovechan la sesión abierta.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { crearServicio } from '../sistema/servicio.mjs';
import { configurar } from '../sistema/pasada.mjs';
import { pagina } from './ayuda.mjs';

const dir = `${mkdtempSync(`${tmpdir()}/medidas-`)}/`, HTML = { 'content-type': 'text/html; charset=utf-8' }; let app, servicio;
const hoja = (cuerpo) => `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>x</title><main><h1>Hola</h1>${cuerpo}</main></html>`;
const ruta = (cuerpo, tarda = 0) => (_, res) => setTimeout(() => { res.writeHead(200, HTML); res.end(hoja(cuerpo)); }, tarda);
before(async () => {
  app = await pagina(hoja('<a href="/ancha">Ancha</a> <a href="/lenta">Lenta</a> <a href="/rota">Rota</a> <a href="/sana">Sana</a>'), {
    '/nueva': (_, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ url: app.url })); },
    '/ancha': ruta('<div style="width:700px;background:#ddd">tabla</div>'), '/lenta': ruta('<p>por fin</p>', 1900), '/rota': ruta('<label>Nombre</label><input id="a"><script>null.x</script>'), '/sana': ruta('<p>todo bien</p><button>Vale</button>', 900) });
  servicio = crearServicio(dir);
});
after(async () => { await servicio.cerrar(); await app.cerrar(); rmSync(dir, { recursive: true, force: true }); });
async function medir(id, pantallas) {
  mkdirSync(`${dir}${id}`); writeFileSync(`${dir}${id}/config.json`, JSON.stringify(configurar({ id, fabrica: `${app.url}nueva`, descripcion: 'Páginas', modo: 'sistema' })));
  await servicio.atender({ orden: 'mapa', pasada: id, agente: 'explorador', datos: { pantallas } }); const dice = await servicio.atender({ orden: 'medir_mapa', pasada: id, agente: 'medidor' });
  return { dice, estado: JSON.parse(readFileSync(`${dir}${id}/estado.json`)), registro: readFileSync(`${dir}${id}/registro.jsonl`, 'utf8').trim().split('\n').map((x) => JSON.parse(x)) };
}
const ir = (x) => [{ a: 'pulsar', en: `link "${x}"` }];

test('encuentra lo que se sale, lo que tarda, el error y el campo sin nombre, cada uno con un guion que falla', async () => {
  const { dice, estado } = await medir('p-malas', [{ nombre: 'ancha', como_llegar: ir('Ancha') }, { nombre: 'lenta', como_llegar: ir('Lenta') }, { nombre: 'rota', como_llegar: ir('Rota') }]);
  const de = (c, n) => estado.hallazgos.filter((h) => h.categoria === c && h.titulo.includes(n));
  assert.equal(de('movil', 'ancha').length, 1, dice); assert.equal(de('rendimiento', 'lenta').length, 1, dice); assert.equal(de('bloqueos', 'rota').length, 1, dice); assert.ok(de('accesibilidad', 'rota').length >= 1, dice);
  for (const h of estado.hallazgos) assert.match(await servicio.atender({ orden: 'probar', pasada: 'p-malas', agente: 'solo', datos: { guion: h.guion } }), /^1\.ª: falla/, h.titulo);
});

test('en una página sana no apunta nada, aunque vaya algo justa, y no repite el camino común', async () => {
  const { dice, estado, registro } = await medir('p-sana', [{ nombre: 'portada', como_llegar: [] }, { nombre: 'sana', como_llegar: ir('Sana') }, { nombre: 'sana otra vez', como_llegar: [...ir('Sana'), { a: 'pulsar', en: 'button "Vale"' }] }]);
  assert.deepEqual(estado.hallazgos, [], dice); assert.equal(registro.filter((r) => r.a === 'pulsar' && r.en === 'link "Sana"').length, 1, 'la tercera sigue donde estaba la segunda');
});
