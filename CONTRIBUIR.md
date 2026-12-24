# Cómo se trabaja en este repo

Lo lee quien vaya a cambiar el código o a medir. No está en `AGENTS.md` porque Claude Code le enseña ese archivo a cada agente que se lanza, y los que se miden no pueden saber que hay un banco. Lo comprueba `test/aislamiento.test.mjs`.

Un agente que usa una aplicación como un usuario, intenta romperla e informa. No arregla nada y no mira la seguridad. Trae el banco con el que se mide: tres aplicaciones inventadas con fallos metidos a propósito y un corrector que decide con código.

**Este repo es público y no lleva datos.** Ni nombres de repos privados, ni informes o capturas de aplicaciones reales, ni datos de nadie: tampoco en tests, commits o PR. Las aplicaciones, personas y correos del banco son inventados. Los informes de una aplicación real se entregan a quien los pidió, no se suben. `pasadas/` no entra en git.

## Las carpetas

| Carpeta | Qué es | Quién la ve |
|---|---|---|
| `sistema/` | El tester: motor del navegador, servicio, papel del agente (`solo`), y el cierre sin modelo con su cobertura e informe. También los cinco papeles, que son un experimento descartado y no se borran. **Es lo que se congela.** | Los agentes, solo a través de `t.mjs` |
| `banco/` | Las tres aplicaciones, las fichas de fallos y trampas, la fábrica de copias y el corrector | Nunca los agentes |
| `referencias/` | Pulsar al azar. La otra referencia, el mismo modelo sin el sistema, es el papel `solo` de `sistema/`, que ahora es el tester | Nunca los agentes |
| `medir/` | Telón que tapa el banco, auditor de los agentes y cuentas de cada ronda | Quien dirige |
| `mediciones/` | Todas las rondas medidas, también las malas. No se borran ni se pisan | Nunca los agentes |

Qué hace cada archivo está en su cabecera: léela antes de tocarlo y cámbiala si cambias lo que hace.

## Cómo se testea

- `npm ci` y `npm test`. Necesita Node 22.13 o más y el Chromium de Playwright.
- `node banco/demostrar.mjs web-1` (y cada variante): cada guion falla con su fallo y pasa sin él, tres de tres. En CI corre por grupos.
- `test/mutacion.test.mjs` quita cada límite y comprueba que su test falla. Un límite nuevo entra con su línea ahí.

## Qué no se toca

- **Los límites** (`sistema/motor/limites.mjs`, `sistema/permisos.mjs`): solo direcciones de esta máquina, nada sale del navegador, tope de acciones y de tiempo.
- **El tester no se afina con pistas del banco.** Un cambio en `sistema/papeles/` tiene que valer para cualquier aplicación. Si nace de un fallo concreto que se escapó, no entra.
- **Lo que recibe el agente solo** (`sistema/papeles/solo.md`, `sistema/papeles/ayuda.md`, `sistema/motor/` y las respuestas de `sistema/servicio.mjs`) es lo mismo que recibió al medirlo. Si cambia, sus cifras dejan de valer.
- **Una ficha o una trampa no se cambia después de medir** sin decirlo y explicar por qué en `mediciones/README.md`.
- **`sistema/` congelado:** el commit congelado se cita en el PR. Si se cambia algo de esa carpeta, hay que medir otra vez.

## Cómo se lanza

Está en `README.md`, «Cómo se mide» y «Cómo se usa con una aplicación».

## Issues

Las issues viven en otro repo, que es privado: rama `<n>-slug` y trailers `Issue`, `Actor` y `Sesion` en cada commit, que exige `pr-con-issue / validar`. Por eso aquí no se enlazan.
