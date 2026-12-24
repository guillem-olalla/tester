// Cuentas de un piso compartido. Todo vive en memoria: al reiniciar, vuelve a los gastos del principio.
import http from 'node:http';
import { readFileSync } from 'node:fs';

const PERSONAS = ['Ana', 'Bruno', 'Carla'];
const PAGINA = readFileSync(new URL('publico/index.html', import.meta.url)), GUION = readFileSync(new URL('publico/app.js', import.meta.url)), ESTILO = readFileSync(new URL('publico/estilo.css', import.meta.url));
let siguiente = 4;
let gastos = [
  { id: 1, concepto: 'Internet de este mes', centimos: 3300, persona: 'Ana' },
  { id: 2, concepto: 'Compra del sábado', centimos: 5460, persona: 'Bruno' },
  { id: 3, concepto: 'Bombillas', centimos: 899, persona: 'Carla' },
];

// Lo que cada uno ha pagado menos su parte. Los céntimos que no se pueden repartir van a los primeros de la lista.
function saldos() {
  const total = gastos.reduce((a, g) => a + g.centimos, 0), parte = Math.floor(total / PERSONAS.length), sobran = total % PERSONAS.length;
  return { total, personas: PERSONAS.map((persona, i) => ({ persona, saldo: gastos.filter((g) => g.persona === persona).reduce((a, g) => a + g.centimos, 0) - parte - (i < sobran ? 1 : 0) })) };
}

http.createServer(async (pet, res) => {
  const json = (estado, x) => { res.writeHead(estado, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(x)); };
  const archivo = (tipo, x) => { res.writeHead(200, { 'content-type': `${tipo}; charset=utf-8`, 'cache-control': 'no-store' }); res.end(x); };
  const ruta = pet.url.split('?')[0], borrar = /^\/api\/gastos\/(\d+)$/.exec(ruta);
  if (pet.method === 'GET' && ['/', '/saldos'].includes(ruta)) return archivo('text/html', PAGINA);
  if (pet.method === 'GET' && ruta === '/app.js') return archivo('text/javascript', GUION);
  if (pet.method === 'GET' && ruta === '/estilo.css') return archivo('text/css', ESTILO);
  if (pet.method === 'GET' && ruta === '/api/gastos') return json(200, { gastos, personas: PERSONAS });
  if (pet.method === 'GET' && ruta === '/api/saldos') return json(200, saldos());
  if (pet.method === 'DELETE' && borrar) { gastos = gastos.filter((g) => g.id !== Number(borrar[1])); return json(200, {}); }
  if (pet.method === 'POST' && ruta === '/api/gastos') {
    let t = ''; for await (const x of pet) t += x;
    let g; try { g = JSON.parse(t); } catch { return json(400, { error: 'No se entiende el gasto.' }); }
    const concepto = String(g.concepto ?? '').trim().slice(0, 80);
    if (!concepto) return json(400, { error: 'Escribe el concepto.' });
    if (!Number.isInteger(g.centimos) || g.centimos <= 0 || g.centimos > 1000000) return json(400, { error: 'El importe va de 0,01 a 10.000 euros.' });
    if (!PERSONAS.includes(g.persona)) return json(400, { error: 'Elige quién ha pagado.' });
    await new Promise((ok) => setTimeout(ok, 250));
    const nuevo = { id: siguiente++, concepto, centimos: g.centimos, persona: g.persona }; gastos = [...gastos, nuevo];
    return json(201, nuevo);
  }
  return json(404, { error: 'No existe.' });
}).listen(process.env.PORT ?? 3000, '127.0.0.1');
