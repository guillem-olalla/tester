# tester

Un agente que usa una aplicación como la usaría una persona descuidada, impaciente o con mala conexión, intenta romperla y escribe un informe para que otro la arregle. No arregla nada y no mira la seguridad.

## Cómo trabaja

1. **Un agente** usa la aplicación con un navegador de verdad, intenta romperla y anota cada fallo con un guion: una lista de pasos en JSON que falla mientras el fallo existe y pasa cuando se arregla. Un guion no es código, así que ejecutarlo no tiene peligro.
2. **Un programa sin modelo** ejecuta cada guion tres veces, siempre en una copia recién arrancada. Al informe solo llega lo que falla las tres. Lo demás sale en una lista aparte con su motivo.
3. **El informe** trae, de cada fallo, el guion, lo que se esperaba, lo que pasó y una captura. Añade qué pantallas visitó el agente, qué controles vio y cuáles no usó nunca, con qué modelo y cuánto gastó.

Que un fallo se repita no dice que haya que arreglarlo: puede ser algo hecho a propósito o una mejora. Eso lo decide quien lee el informe.

**Límites, en código:** solo abre direcciones de esta máquina; el navegador no puede sacar nada fuera; hay un tope de acciones y de tiempo, y otro propio para la comprobación; el agente tiene una sola herramienta, y el servicio que la atiende no puede leer nada del disco que no sea suyo.

**Lo que no hace:**
- Solo vale para lo que se abre en un navegador.
- Prueba en Chromium, no en Safari.
- No garantiza encontrar todos los fallos. En las mediciones encontró entre 40 y 44 de 48.
- No sabe de pantallas a las que el agente nunca llegó. Tampoco cuenta los controles que la página no anuncia como tales, ni sabe cuál se usó solo con el teclado.

## Cómo se usa con una aplicación

Hace falta:
- **Una copia local con datos inventados,** en la misma máquina. Nunca la aplicación de verdad: el agente borra, rompe y escribe cualquier cosa.
- **Una dirección que arranque una copia desde cero** y devuelva `{"url":"http://127.0.0.1:…/"}` a un POST. Tiene que seguir en marcha hasta que salga el informe.
- **Una conversación nueva de Claude Code que no hable del banco** ni de cómo se mide el tester. Claude Code pasa al agente el último mensaje que se escribe en la conversación. No hace falta clave de API.

Paso a paso:

```bash
npm ci                                                             # la primera vez
node sistema/pasada.mjs servicio                                   # en segundo plano
node sistema/pasada.mjs nueva mi-pasada --fabrica http://127.0.0.1:3999/nueva --descripcion "Para qué sirve la aplicación"
node sistema/pasada.mjs encargo mi-pasada solo                     # el texto exacto para lanzar el agente
# se lanza un subagente con ese texto y se espera a que termine
node sistema/pasada.mjs informe mi-pasada --registros <carpeta con el registro de los subagentes>
```

El agente tiene 450 acciones y 60 minutos; se cambian con `--acciones` y `--minutos` al crear la pasada. La comprobación tiene los suyos, 1000 y 30, que se cambian igual en `informe`. Lo que no dé tiempo a comprobar sale como «sin comprobar».

La carpeta de registros es `~/.claude/projects/<proyecto>/<sesión>/subagents/`. De ahí salen el modelo exacto y los tokens. Sin ella el informe sale igual y dice que no se han podido leer.

El informe queda en `pasadas/mi-pasada/informe.md` y en `informe.json`, con las capturas al lado. `pasadas/` no entra en git: el informe se entrega a quien lo pidió.

## Los cinco papeles, un experimento descartado

La primera idea era repartir el trabajo: un explorador hace el mapa, un programa mide, tres rompedores prueban cada uno su parte, un validador repite cada aviso y un redactor escribe. Encontró menos fallos que el agente solo y gastó más, así que no se usa. Se queda en el repo, sin borrar, con su medición en [`mediciones/`](mediciones/README.md). Se lanza con `nueva … --modo sistema`, y el orden es: `explorador`, `medir`, los tres rompedores a la vez, `validador`, los rompedores con sus «devueltos», `validador` y `redactor`.

## Cómo se mide

El banco son tres aplicaciones inventadas (una web de talleres, una despensa instalable que funciona sin conexión y un cuadrante de turnos con dos roles) con 48 fallos metidos a propósito y 13 trampas, que son cosas que parecen fallos y no lo son. Cada fallo es un parche que se quita solo. Van repartidos en seis variantes de ocho, más una limpia por aplicación.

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

Si una ronda se corta, `node medir/ronda.mjs reanudar direcciones.json mi-ronda` la deja lista para seguir. Se corrige el mismo día en que se hizo; si no, con el reloj de `medir/reloj.mjs`.

El corrector ejecuta cada guion tres veces desde cero. Es un acierto si falla siempre en su variante y pasa siempre al quitar un parche concreto. Se compararon tres cosas con el mismo tope de acciones: pulsar al azar, un agente solo y los cinco papeles.

Los resultados, con todas las rondas y lo que no se ha podido comprobar, están en [`mediciones/`](mediciones/README.md).

## Licencias de lo que usa

Playwright (Apache 2.0) y axe-core (MPL 2.0), sin modificar.
