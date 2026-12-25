// En mediciones/ no entra el correo de la cuenta. Aquí siempre con uno inventado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CorreoDentro, crearGuarda } from '../medir/guardar.mjs';
import { correosDeLaCuenta } from '../sistema/correo.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), CORREO = 'Nadia.Prueba@inventado.example';
const enCarpeta = (obra) => { const d = mkdtempSync(path.join(tmpdir(), 'guarda-')); try { return obra(d); } finally { rmSync(d, { recursive: true, force: true }); } };

test('si el texto lleva el correo de la cuenta no se guarda nada, y no se dice cuál es', () => enCarpeta((d) => {
  const g = crearGuarda({ carpeta: d, correos: [CORREO.toLowerCase()] }); g.guardar('anuladas/bien.json', '{"correo":"julia@plazuela.example"}'); assert.ok(existsSync(path.join(d, 'anuladas/bien.json')));
  writeFileSync(path.join(d, 'ya.json'), 'lo de antes');
  for (const x of [CORREO, CORREO.toUpperCase(), encodeURIComponent(CORREO), CORREO.replace('@', '\\u0040'), CORREO.replace('@', '&#64;')]) {
    assert.throws(() => g.guardar('ya.json', JSON.stringify({ avisos: [{ ocurrido: 'x' }] }) + x), (e) => { assert.ok(e instanceof CorreoDentro); assert.match(e.message, /una vez en ya\.json/); assert.doesNotMatch(e.message, /nadia|inventado/i); return true; }, x);
    assert.equal(readFileSync(path.join(d, 'ya.json'), 'utf8'), 'lo de antes', 'lo que había no se pisa');
  }
  assert.throws(() => g.guardar(`${CORREO}.json`, 'x'), (e) => !/nadia/i.test(e.message)); assert.equal(g.revisar(), 2);
  writeFileSync(path.join(d, 'anuladas/a-mano.md'), `escrito a mano: ${CORREO}`); assert.throws(() => g.revisar(), CorreoDentro, 'lo que no ha pasado por aquí también se mira');
}));

test('el correo se busca donde lo tiene Claude Code, y si no se sabe no se sigue', () => enCarpeta((d) => {
  const entorno = { HOME: d, PATH: '' }; assert.throws(() => correosDeLaCuenta(entorno, null), /no sé cuál es el correo/);
  assert.deepEqual(correosDeLaCuenta({ ...entorno, CLAUDE_CODE_USER_EMAIL: CORREO }, null), [CORREO.toLowerCase()]);
  mkdirSync(path.join(d, 'conf')); writeFileSync(path.join(d, 'conf', '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: CORREO } })); assert.deepEqual(correosDeLaCuenta({ ...entorno, CLAUDE_CONFIG_DIR: path.join(d, 'conf') }, null), [CORREO.toLowerCase()]);
}));

test('nada de medir/ escribe en mediciones/ por otro camino', () => {
  for (const f of readdirSync(path.join(RAIZ, 'medir')).filter((x) => x.endsWith('.mjs') && x !== 'guardar.mjs')) for (const l of readFileSync(path.join(RAIZ, 'medir', f), 'utf8').split('\n').filter((x) => /writeFile|appendFile|createWriteStream\(/.test(x))) assert.doesNotMatch(l.replace(/crearGuarda\(\).*$/, ''), /writeFileSync\(`?\$\{(M|carpeta|MEDICIONES)\}|createWriteStream\(`?\$\{(M|carpeta|MEDICIONES)\}/, `${f}: ${l.trim().slice(0, 120)}`);
});
test('en mediciones/ solo hay correos inventados', () => {
  const m = path.join(RAIZ, 'mediciones'), raros = new Set();
  for (const f of readdirSync(m, { recursive: true }).filter((x) => statSync(path.join(m, x)).isFile())) for (const [, dominio] of readFileSync(path.join(m, f), 'utf8').matchAll(/[\w.+-]@([\w-]+(?:\.[\w-]+)+)/g)) if (!/(^|\.)(example|invalid|test)$|^(example|ejemplo)\.(com|org|net|es)$/i.test(dominio)) raros.add(f);
  assert.deepEqual([...raros], [], 'un correo que no parece inventado');
});
test('la orden que lo mira todo sale con 3 si salta', { skip: process.platform === 'win32' && 'solo se mide en Linux' }, () => {
  const r = spawnSync(process.execPath, ['-e', `import('${new URL('../medir/guardar.mjs', import.meta.url)}').then((g) => { try { g.crearGuarda({ correos: ['ana@espiga.example'] }).revisar(); } catch (e) { process.exit(e instanceof g.CorreoDentro ? 3 : 1); } })`]); assert.equal(r.status, 3);
});
