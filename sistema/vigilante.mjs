// Lo arranca crearVigilante (procesos.mjs). Lee por su entrada qué procesos y qué carpetas temporales hay abiertos y, cuando
// la entrada se corta, cierra lo que quede. Se corta al terminar bien y también si a quien lo arrancó lo matan sin aviso
// (kill -9, cerrar la ventana en Windows): en ese caso nadie más podría recoger.
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { matarArbol } from './procesos.mjs';

const abiertos = new Map(); let resto = '';
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => {});
for await (const t of process.stdin.setEncoding('utf8')) {
  const lineas = (resto + t).split('\n'); resto = lineas.pop();
  for (const l of lineas) { const { abre, cierra } = JSON.parse(l); if (abre !== undefined) abiertos.set(abre, Date.now()); else abiertos.delete(cierra); }
}
await Promise.all([...abiertos].filter(([x]) => typeof x === 'number').map(([x, desde]) => matarArbol(x, { desde })));
// Solo borra carpetas que cuelgan directamente de la temporal: un fallo aquí no puede llevarse nada de nadie.
for (const c of abiertos.keys()) if (typeof c === 'string' && path.dirname(c) === path.resolve(tmpdir())) rmSync(c, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
