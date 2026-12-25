# Cómo se trabaja en este repo

**Si vienes de fuera, desde un fork,** te bastan «Las carpetas», «Cómo se testea» y «Qué no se toca». Lo de las issues y los trailers del final no va contigo. *If you come from a fork, the README has the short version in English.*

Lo lee quien vaya a cambiar el código o a medir. No está en `AGENTS.md` porque Claude Code le enseña ese archivo a cada agente que se lanza, y los que se miden no pueden saber que hay un banco. Lo comprueba `test/aislamiento.test.mjs`.

Un agente que usa una aplicación como un usuario, intenta romperla e informa. No arregla nada y no mira la seguridad. Trae el banco con el que se mide, que son tres aplicaciones inventadas con fallos metidos a propósito y dos más de reserva, y un corrector que decide con código.

**Este repo es público y no lleva datos.** Ni nombres de repos privados, ni informes o capturas de aplicaciones reales, ni datos de nadie: tampoco en tests, commits o PR. Las aplicaciones, personas y correos del banco son inventados. Los informes de una aplicación real se entregan a quien los pidió, no se suben; el único que hay es el de la aplicación inventada de `ejemplo/`. `pasadas/` no entra en git.

## Las carpetas

| Carpeta | Qué es | Quién la ve |
|---|---|---|
| `sistema/` | El tester: motor del navegador, servicio, papel del agente (`solo`), y el cierre sin modelo con su cobertura e informe. También los cinco papeles, que son un experimento descartado y no se borran, y la orden única: `probar.mjs`, con las copias (`copias.mjs`), el lanzamiento del agente (`agente.mjs`, `portero.mjs`) y la recogida de procesos (`procesos.mjs`, `vigilante.mjs`). **Es lo que se congela.** | Los agentes, solo a través de `t.mjs` |
| `ejemplo/` | Una aplicación pequeña para la primera prueba, con sus fallos y un informe de muestra. No es del banco: no se mide con ella | El agente que la prueba no lee sus archivos |
| `banco/` | Las tres aplicaciones y las dos de la reserva, las fichas de fallos y trampas, la fábrica de copias y el corrector | Nunca los agentes |
| `referencias/` | Pulsar al azar. La otra referencia, el mismo modelo sin el sistema, es el papel `solo` de `sistema/`, que ahora es el tester | Nunca los agentes |
| `medir/` | Lanzar las rondas con la orden única (`orden.mjs`), auditor de los agentes, cuentas y tablas de cada ronda, y la guarda que no deja entrar en `mediciones/` el correo de la cuenta (`guardar.mjs`). El telón y el reloj son de las rondas lanzadas a mano | Quien dirige |
| `mediciones/` | Todas las rondas medidas, también las malas. No se borran ni se pisan | Nunca los agentes |

Qué hace cada archivo está en su cabecera: léela antes de tocarlo y cámbiala si cambias lo que hace.

## Cómo se testea

- `npm ci` y `npm test`. Necesita Node 22.13 o más y el Chromium de Playwright. En CI corre en Linux, macOS y Windows. Cada archivo tiene ocho minutos: si uno se cuelga, falla él y se dice cuál es. Un test que abre algo lo cierra en un `finally`, porque un servidor olvidado al fallar es lo que cuelga el archivo.
- Los tests que lanzan el agente usan el Claude Code instalado contra una API de mentira (`test/api-falsa.mjs`): sin modelo, sin cuenta y sin gasto. Sin Claude Code se saltan, salvo con `EXIGE_CLAUDE=1`, que es como corre la CI.
- `node banco/demostrar.mjs web-1` (y cada variante): cada guion falla con su fallo y pasa sin él, tres de tres. En CI corre por grupos, solo en Linux.
- `test/mutacion.test.mjs` quita cada límite y comprueba que su test falla. Un límite nuevo entra con su línea ahí.

## Qué no se toca

- **Los límites** (`sistema/motor/limites.mjs`, `sistema/permisos.mjs`): el navegador solo abre la copia que se prueba y los puertos de `--puertos`, tope de acciones y de tiempo.
- **El encierro del agente** (`sistema/agente.mjs`, `sistema/portero.mjs`) **y lo que no llega a las copias** (`sistema/copias.mjs`): solo su herramienta y sus capturas, nada de la configuración de la persona, ni `.env` ni variables de entorno en la aplicación. Cada opción de Claude Code sale de su documentación oficial; si una cambia, se mira allí.
- **El tester no se afina con pistas del banco.** Un cambio en `sistema/papeles/` tiene que valer para cualquier aplicación. Si nace de un fallo concreto que se escapó, no entra.
- **Lo que recibe el agente solo** (`sistema/papeles/solo.md`, `sistema/papeles/ayuda.md`, `sistema/motor/` y las respuestas de `sistema/servicio.mjs`) es lo mismo que recibió al medirlo. Si cambia, sus cifras dejan de valer.
- **Una ficha o una trampa no se cambia después de medir** sin decirlo y explicar por qué en `mediciones/README.md`.
- **`sistema/` congelado:** el commit congelado se cita en el PR. Si se cambia algo de esa carpeta, hay que medir otra vez. La única excepción es un cambio que solo toque cómo se escribe el informe, con los avisos ya comprobados, y nada de lo que recibe el agente ni de cómo se lanza o se comprueba. El PR lo demuestra citando el diff de `sistema/` desde el commit medido.

**La última medición es del 25-12-2026,** con `sistema/` en `0bfccee`:

- **Banco, una ronda:** 40 fallos de 48, 6 falsas alarmas y 2 trampas.
- **Reserva, tres rondas:** 11, 12 y 11 fallos de 16, 1 falsa alarma en cada una y ninguna trampa. Tres aciertos son flojos, uno por ronda; sin ellos son 10, 11 y 10.
- **Versión anterior, tres rondas del banco:** 44, 40 y 40 de 48. Con una sola ronda de la nueva no se puede decir si mejora o empeora.

La nota puede ser optimista. Por qué, y cómo se cuenta, está en `mediciones/README.md`.

**Las cifras son de `0bfccee`.** Después solo ha cambiado cómo se escribe el informe: tapa el correo de la cuenta. Lo que recibe el agente es lo mismo, y por eso no se ha vuelto a medir. Se ve con `git diff 0bfccee -- sistema/`, que solo toca `cierre.mjs` y añade `correo.mjs`. Para la próxima medición hay que congelar otro commit y ponerlo en `CONGELADO`, en `medir/orden.mjs`: hasta entonces `pasar` se niega a lanzar.

## Cómo se mide

Solo en Linux. En los otros sistemas, del banco solo se pasan los tests.

El banco son tres aplicaciones inventadas (una web de talleres, una despensa instalable que funciona sin conexión y un cuadrante de turnos con dos roles) con 48 fallos metidos a propósito y 13 trampas, que son cosas que parecen fallos y no lo son. Cada fallo es un parche que se quita solo. Van repartidos en seis variantes de ocho, más una limpia por aplicación.

La reserva son dos aplicaciones más (los pedidos de una panadería y la biblioteca de un colegio), con 16 fallos y 4 trampas. Se escribieron con `sistema/` ya congelado y se cuentan aparte. **No se miran para cambiar el tester:** en cuanto se usen para eso, dejan de ser reserva.

### Con la orden única

Las rondas, su orden y las reglas están en `mediciones/README.md`, escritas antes de medir. No hace falta telón: el agente arranca en una carpeta vacía y no puede leer nada.

```bash
node medir/orden.mjs pasar reserva-1 --revisado <sha>    # sus pasadas, de una en una; con --una, solo la siguiente
node medir/ronda.mjs corregir reserva-1                  # en cuanto acabe; audita y guarda las cuentas A y B
node medir/tablas.mjs                                    # rehace mediciones/tablas.md
node medir/guardar.mjs                                   # antes de cada commit: que no vaya el correo de la cuenta
```

`pasar` comprueba que `sistema/` es el congelado y que `banco/` y `medir/` son los de ese SHA, sin cambios locales. No empieza una pasada que pueda cruzar la medianoche de Madrid: espera a que pase, y puede ser más de hora y media. `corregir` pone a cada pasada el reloj del día en que se hizo, así que da igual el día en que se corrija.

`pasar` sale con 2 si se ha acabado el uso y con 3 si tiene que mirarlo una persona. `node medir/orden.mjs estado` dice qué falta. Si se apaga la máquina a mitad, basta con volver a lanzarlo: anula la que estaba a medias y la repite.

### A mano, como las rondas anteriores

`medir/telon.sh` tapa el banco con montajes mientras trabajan los agentes.

```bash
node banco/fabrica.mjs servir > direcciones.json                   # en segundo plano
node medir/ronda.mjs crear mi-ronda solo direcciones.json
medir/telon.sh baja                                                # tapa el banco mientras trabajan los agentes
# … los agentes …
medir/telon.sh sube
node medir/ronda.mjs corregir mi-ronda <carpeta con el registro de los subagentes>
node medir/ronda.mjs tabla mi-ronda
node medir/tablas.mjs <carpeta con el registro de los subagentes>    # rehace mediciones/tablas.md
```

Los agentes se lanzan a mano, desde una conversación nueva de Claude Code que no hable del banco: Claude Code pasa al agente el último mensaje que se escribe en la conversación. Los pasos están en el README, «Paso a paso».

Si una ronda se corta, `node medir/ronda.mjs reanudar direcciones.json mi-ronda` la deja lista para seguir. Eso no vale con la orden única, donde una pasada cortada se repite entera. Estas rondas se corrigen el mismo día en que se hicieron; si no, con el reloj de `medir/reloj.mjs`.

El corrector ejecuta cada guion tres veces desde cero. Es un acierto si falla siempre en su variante y pasa siempre al quitar un parche concreto. Se compararon tres cosas con el mismo tope de acciones: pulsar al azar, un agente solo y los cinco papeles.

## Los cinco papeles, un experimento descartado

La primera idea era repartir el trabajo: un explorador hace el mapa, un programa mide, tres rompedores prueban cada uno su parte, un validador repite cada aviso y un redactor escribe. Encontró menos fallos que el agente solo y gastó más, así que no se usa. Se queda en el repo, sin borrar, con su medición. Se lanza con `node sistema/pasada.mjs nueva … --modo sistema`, y el orden es: `explorador`, `medir`, los tres rompedores a la vez, `validador`, los rompedores con sus «devueltos», `validador` y `redactor`.

## Issues

Desde fuera, abre la issue o el PR aquí mismo. No hace falta nada más.

Quien mantiene el repo lleva sus issues en otro sitio, que es privado: rama `<n>-slug` y trailers `Issue`, `Actor` y `Sesion` en cada commit, que exige `pr-con-issue / validar` en las ramas de este repo. Por eso no se enlazan. A un PR desde un fork ese check no le pide nada.
