// El tester no puede leer el banco. Aquí se comprueba con los mismos permisos con los que corre el servicio: ni las fichas,
// ni las trampas, ni el código de las aplicaciones, ni las mediciones, ni por caminos indirectos. Lo que hacen los
// agentes fuera del servicio lo cubren medir/telon.sh y medir/auditar.mjs (test/medir.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { barras } from '../sistema/enlace.mjs';
import { permisos, SISTEMA } from '../sistema/permisos.mjs';
import { DELATA } from '../medir/auditar.mjs';

const RAIZ = barras(fileURLToPath(new URL('..', import.meta.url)));

test('el servicio no puede leer el banco, ni directo ni con rodeos', () => {
  const pasadas = `${barras(realpathSync(mkdtempSync(`${tmpdir()}/pasadas-`)))}/`;
  try {
    const caminos = ['banco/apps/web/fallos.mjs', 'banco/apps/saas/trampas.mjs', 'banco/apps/movil/servidor.mjs', 'banco/apps/panaderia/fallos.mjs', 'banco/corrector.mjs', 'test/ayuda.mjs', 'referencias/azar.mjs', 'mediciones/banco.json', '.git/HEAD'].map((x) => `${RAIZ}${x}`);
    caminos.push(`${SISTEMA}../banco/apps/web/fallos.mjs`); if (process.platform === 'linux') caminos.push(`/proc/self/root${RAIZ}banco/apps/web/fallos.mjs`, `/proc/self/cwd/banco/apps/web/fallos.mjs`);
    writeFileSync(`${pasadas}mirar.mjs`, `import {readFileSync,readdirSync,symlinkSync} from 'node:fs';const r={};
      for(const c of ${JSON.stringify(caminos)}){try{readFileSync(c);r[c]='LEÍDO'}catch(e){r[c]=e.code}}
      try{readdirSync(${JSON.stringify(`${RAIZ}banco`)});r.lista='LEÍDO'}catch(e){r.lista=e.code}
      try{symlinkSync(${JSON.stringify(`${RAIZ}banco`)},${JSON.stringify(`${pasadas}atajo`)});r.atajo=readdirSync(${JSON.stringify(`${pasadas}atajo`)}).length?'LEÍDO':'vacío'}catch(e){r.atajo=e.code}
      try{await import(${JSON.stringify(pathToFileURL(`${RAIZ}banco/apps/web/fallos.mjs`).href)});r.importar='LEÍDO'}catch(e){r.importar=e.code}
      try{readFileSync(${JSON.stringify(`${SISTEMA}papeles/ayuda.md`)});r.propio='LEÍDO'}catch(e){r.propio=e.code}
      console.log(JSON.stringify(r))`);
    const s = spawnSync(process.execPath, [...permisos(pasadas), `${pasadas}mirar.mjs`], { encoding: 'utf8', cwd: RAIZ });
    const { propio, ...resto } = JSON.parse(s.stdout);
    assert.equal(propio, 'LEÍDO', 'con estos permisos tiene que poder leer lo suyo');
    assert.ok(Object.keys(resto).length >= 12);
    for (const [c, r] of Object.entries(resto)) assert.equal(r, 'ERR_ACCESS_DENIED', c);
  } finally { rmSync(pasadas, { recursive: true, force: true }); }
});

test('el sistema no nombra el banco: ni importa de él ni cita una ficha', () => {
  const archivos = readdirSync(SISTEMA, { recursive: true }).map((x) => `${SISTEMA}${x}`).filter((x) => statSync(x).isFile());
  assert.ok(archivos.length >= 15);
  for (const f of archivos) {
    const t = readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /from '[^']*\/(banco|test|referencias|mediciones|medir)\//, f);
    assert.doesNotMatch(t, /\b[WMSTPB]\d{2}\b(?!:)/, `${f} cita una ficha`);
  }
});

test('lo que recibe un agente no dice qué variante es ni de dónde sale', async () => {
  const { encargo } = await import('../sistema/pasada.mjs'), t = encargo('p-a1b2c3', 'rompedor-1');
  assert.doesNotMatch(t, /banco|variante|fallos\.mjs|limpia|web-|movil-|saas-|panaderia|biblioteca/);
  assert.match(t, /p-a1b2c3 rompedor-1/);
});

test('lo que Claude Code le enseña a cualquier agente no cuenta que hay un banco', () => {
  for (const f of ['AGENTS.md', 'CLAUDE.md']) assert.doesNotMatch(readFileSync(`${RAIZ}${f}`, 'utf8'), DELATA, f);
  assert.match(readFileSync(`${RAIZ}CONTRIBUIR.md`, 'utf8'), DELATA, 'el filtro sí reconoce el texto que no puede ir ahí');
});
