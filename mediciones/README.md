# Las mediciones

Aquí está todo lo que se ha medido, también lo que salió mal. Las cifras las escribe `medir/tablas.mjs` en [tablas.md](tablas.md) a partir de los JSON de esta carpeta. Este archivo explica cómo leerlas y qué no se sabe.

## La decisión

El 24-12-2026 se decidió que el tester se queda en modo `solo`: un agente prueba, un programa sin modelo comprueba sus avisos y sale el informe. El sistema de cinco papeles no cumplió el listón, que era superar a las dos referencias.

| | Fallos encontrados, de 48 | Tokens nuevos y de salida |
|---|---|---|
| Cinco papeles, tal como está | 33 | 2,41 M |
| Cinco papeles, con lo ya validado en la pasada cortada | 38 | 2,41 M |
| Cinco papeles, como máximo si se cerrara | 39 | más |
| Mismo modelo solo, rondas 1, 2 y 3 | 44, 40 y 40 | 1,63, 1,86 y 1,09 M |

- Con las mismas acciones, los cinco papeles gastaron más tokens y encontraron menos.
- El 39 suma S17, que quedó anotado en saas-1 sin validar. Las dos pasadas cortadas no se van a cerrar.
- **El validador también se equivocó.** En saas-1 rechazó el aviso H07, un doble toque en «Quitar» que se salta la confirmación. Ese mismo defecto se juzgó real en las referencias.
- Sale de una sola ronda del sistema. No dice que repartir papeles no sirva nunca, sino que así no mejoró al agente solo.

## Qué se compara

- **Azar:** pulsar y escribir sin pensar. Tres rondas.
- **Mismo modelo sin sistema:** un solo agente por aplicación, con la misma herramienta y sin papeles ni validador. Tres rondas.
- **Tester:** explorador, mediciones sin modelo, tres rompedores, validador y redactor. Una ronda, sin cerrar del todo. Las rondas 2 y 3 están creadas y sin empezar.

Una ronda son seis variantes de ocho fallos: 48 fallos, 19 de ellos graves. Todos tienen el mismo tope: 450 acciones y 60 minutos por variante. **El tope es de acciones, no de tokens.**

## Cómo se cuenta

- **Acierto:** el guion falla tres de tres en su variante y pasa tres de tres al quitar un parche concreto. Lo decide el código.
- **Falsa alarma:** no se reproduce, o se juzgó así a mano.
- **Juzgado a mano:** el guion falla también en la aplicación limpia. No cuenta como acierto de los 48. Si es real, cuenta a favor en la precisión; si no, como falsa alarma. Un aviso sin juzgar cuenta como falsa alarma.
- **Criterio de los juzgados a mano,** el mismo para todos: es real si incumple una norma o una promesa de la aplicación, o deja al usuario peor de lo que pidió. Es falsa alarma si solo pide una mejora que la aplicación no promete, como una confirmación o un aviso de espera. Los ha juzgado la misma sesión que escribió las aplicaciones.
- **Minutos de agente:** la suma de lo que trabajó cada agente. **Minutos de reloj:** lo que duró cada aplicación con sus agentes a la vez, sumado para las seis. Los parones de más de diez minutos no cuentan.
- **Tokens:** los nuevos y los de salida van juntos. Los releídos van aparte.

## Lo que hay que saber antes de fiarse

- **Rondas anuladas** (`anuladas/`): las dos primeras del modelo sin sistema y una aplicación de la tercera. Claude Code enseñó a esos agentes las notas de este repo, que contaban que había fallos metidos. No se corrigieron: solo queda la lista de pasadas y la auditoría. Se repitieron enteras.
- **Cortes.** El límite de uso cortó nueve de las doce pasadas de las rondas 1 y 2 sin sistema. Siguieron con sus notas y su cuenta de acciones, y con la aplicación en una copia nueva. Al reanudar se vuelve a pagar el contexto, así que sus tokens nuevos salen más altos de lo normal. La comparación más limpia de tokens es con la ronda 3, donde solo se reanudó una.
- **Dos pasadas sin cerrar.** En la ronda 3 sin sistema, web-1 se cortó con 426 de 450 acciones; se corrige lo que tenía anotado. En la ronda 1 del tester, saas-1 se cortó con el validador a medias y sin redactor: tal como está, informa de cero fallos. Al lado se enseña la cuenta con lo que el validador ya había confirmado.
- **El reloj.** Los datos de las aplicaciones se mueven con la fecha. La ronda 3 sin sistema y la del tester se hicieron el 23 y se corrigieron el 24, así que se corrigen con `medir/reloj.mjs` y el reloj del 23. Con el del 24, el H01 de saas-2 del tester, cuyo guion nombra un enlace por su fecha, dejaba de ser acierto. Eso también es un defecto del guion: no serviría otro día. La primera corrección está en `anuladas/` (`…-reloj-del-24.json`).
- **Un defecto que sale a ratos.** En la despensa, un doble toque en «Guardar» gasta a veces una unidad de otro producto. Depende de milisegundos. Lo avisaron las referencias 1 (en dos aplicaciones) y 3, y el tester. Según la regla de tres de tres, tres de esos cuatro avisos cuentan como falsa alarma y uno, el de movil-1 en la referencia 1, como real. Si contaran todos como reales, las falsas alarmas serían 2, 2, 3 y 0.
- **Git.** Ningún agente recibió el nombre de la rama ni los commits. Se buscó en el registro de todos.
- **Los mensajes de quien dirige llegan a los agentes.** Claude Code pasa a cada agente que se lanza o se reanuda el último mensaje escrito en la conversación. Hasta ahora solo les había llegado uno, sin nada del banco. El auditor lo vigila desde el 24-12, igual que el estado de git: anula la pasada si alguno de los dos delata el banco. Con esa regla, las 24 pasadas que cuentan siguen valiendo. El estado de git no ha salido nunca en un registro, así que esa parte solo está probada con ejemplos hechos a mano.
- **Las aplicaciones limpias no lo son del todo.** Tienen descuidos que nadie metió a propósito. Los encuentran todos y no se corrigen, para no cambiar el examen a mitad.
- Los papeles del tester y el banco los escribió la misma sesión: la nota puede ser optimista.

## La medición con la orden única: reglas escritas antes de medir

Escritas el 24-12-2026, antes de lanzar ninguna pasada. Mide el tester tal como lo usa cualquiera, con `sistema/` congelado en `0bfccee`, sobre el banco de siempre y sobre una reserva de aplicaciones que el tester no ha visto.

### La reserva

- Son dos aplicaciones nuevas, los pedidos de una panadería y la biblioteca de un colegio. Cada una lleva ocho fallos y dos trampas. En total son 16 fallos, 9 de ellos graves, y 4 trampas.
- La ha escrito otra conversación, que no hizo el tester. Al escribirla no leyó el papel del agente (`sistema/papeles/solo.md`) ni esta carpeta. **Pero es un modelo de la misma familia que el agente: la nota puede seguir siendo optimista.**
- Cada guion falla con su fallo y pasa sin él, tres de tres: está en `reserva.json`.

### Cómo se lanza

- Orden: `reserva-1`, `reserva-2` y `reserva-3`, con las dos aplicaciones cada una, y después `banco-1`, con las seis variantes. Son 12 pasadas, de una en una y sin nada pesado al lado.
- Cada pasada es `node sistema/probar.mjs --fabrica … --descripcion … --modelo claude-opus-5-6 --acciones 450 --minutos 60 --id <nombre al azar>`. La lanza `medir/orden.mjs`, que comprueba antes de cada una que `sistema/` es el congelado y que `banco/` y `medir/` son los revisados, sin cambios locales. El agente arranca en una carpeta vacía, sin ver este repo.
- Entre pasadas no se leen los avisos ni se cambia nada. Solo se mira si han terminado bien.
- Cada ronda se corrige en cuanto acaba y se guarda antes de empezar la siguiente. **Cada pasada se corrige con la fecha del día en que se hizo**, como se explica abajo.

### La fecha

Esta regla sustituye a la de corregir cada ronda el mismo día. Se cambió el 24-12-2026, en la revisión y antes de lanzar ninguna pasada.

- **Por qué:** los datos de las aplicaciones se mueven con la fecha, y un guion que lleva una escrita solo vale el día en que se hizo. Se comprobó con P05: acierto con el reloj del 24 y «a mano» con el del 25.
- **El día es el de Madrid,** que es como cuentan los días las aplicaciones y el tester, sea cual sea la hora de la máquina. Sale de la primera hora del registro del agente y se guarda en `uso.dia`.
- **Cómo se corrige:** `medir/ronda.mjs` junta las pasadas de cada día y las corrige en un proceso aparte, con el reloj de Node y el del navegador puestos en el mediodía de ese día (`medir/reloj.mjs`). Da igual cuándo se corrija, cuánto se tarde o que la ronda se haya partido en varios días.
- **Una pasada tiene que caber en un día.** Puede durar 98 minutos: los 60 de su tope, 3 de margen, los 30 de la comprobación y 5 para arrancar y cerrar. Si al ir a empezarla ya no cabe antes de la medianoche, se espera a que pase y se dice.
- Si aun así la cruza, se para y la mira una persona. Si la da por buena, se corrige con el día en que empezó.

### Qué pasada cuenta

- **Si llega a su propio tope de acciones o de tiempo, cuenta como está.**
- **Si la corta el límite de uso, la red o la máquina, se anula.** Se guarda en `anuladas/` con el motivo y se repite entera con otro nombre. Que la máquina pierda el inicio de sesión de Claude Code es un corte de la máquina.
- **Nunca se repite por un mal resultado.** Un corte que no sea de esos tres, como que el agente llene su memoria, cuenta como está y se dice.
- **El auditor la anula** si el agente llegó a leer o ejecutar algo que no sea su herramienta o sus capturas, si no arrancó aislado o si contestó otro modelo que no sea `claude-opus-5-6`. También se guarda y se repite. Los intentos denegados no anulan, pero se cuentan. Si Claude Code gasta algo por su cuenta con otro modelo, sin contestar al agente, se apunta y no anula.
- Si el programa no sabe qué ha pasado, para y lo mira una persona.
- **Las cifras se publican salgan como salgan.**

### Cómo se cuenta

- De cada pasada salen dos cuentas:
  - **A:** lo que sale como fallo en `informe.md`, que es lo que recibe quien usa el tester.
  - **B:** todo lo anotado y no retirado, que es como se contó en las rondas anteriores. Para comparar con ellas vale esta.
- «Visto y no repetido» no cuenta en ninguna. Se dice cuántos hay.
- La reserva se cuenta aparte del banco: cada ronda sobre 16, y cuántos fallos salieron en las tres rondas, en alguna pero no en todas, y en ninguna.
- Los avisos que fallan también en la aplicación limpia llevan una propuesta de veredicto, con el criterio de arriba y la marca `sin_confirmar` en `a-mano.json`. Los confirma el revisor. Hasta entonces cuentan como falsa alarma.
- Los minutos de agente salen de las horas de su registro, como antes. La comprobación sin modelo va aparte.

### El correo de quien lo lanza

Al agente le llega el correo de la cuenta cuando se entra en Claude Code con suscripción: lo añade Claude Code al primer mensaje, y no se ha encontrado ninguna opción que lo quite. No le dice nada de los fallos, pero podría escribirlo en la aplicación o en un aviso. Por eso todo lo que `medir/` guarda aquí pasa por `medir/guardar.mjs`: si el texto lleva ese correo, no se guarda y se para. `node medir/guardar.mjs` mira también lo escrito a mano. El arreglo en `sistema/` se dejó para después de medir y ya está hecho: el informe tapa el correo (`sistema/correo.mjs`), y `medir/` lo busca con la misma función.

## Los resultados de la orden única

Medida el 25-12-2026 con `sistema/` en `0bfccee`. **Las cifras son de ese commit.** Después solo ha cambiado cómo se escribe el informe, que ahora tapa el correo de la cuenta. Lo que recibe el agente es lo mismo, y por eso no se ha vuelto a medir: `git diff 0bfccee -- sistema/` solo toca `cierre.mjs` y añade `correo.mjs`.

Fueron 12 pasadas. No hubo que anular ninguna, y ninguna llegó a su tope. Las tablas enteras están en [tablas.md](tablas.md).

| Ronda | Fallos encontrados | Graves | Falsas alarmas | Trampas | Precisión |
|---|---|---|---|---|---|
| reserva-1 | 11 de 16 | 6 de 9 | 1 | 0 | 94 % |
| reserva-2 | 12 de 16 | 7 de 9 | 1 | 0 | 94 % |
| reserva-3 | 11 de 16 | 6 de 9 | 1 | 0 | 93 % |
| banco-1 | 40 de 48 | 16 de 19 | 6 | 2 | 87 % |

- **A y B coinciden en todas las rondas:** todo lo anotado y no retirado salió como fallo en el informe. No hubo ningún «visto y no repetido».
- **Los 16 fallos de la reserva:** 10 salieron en las tres rondas, 3 en alguna y 3 en ninguna (P04, P06 y B05).
- **Tres aciertos graves son flojos.** El guion da con el fallo, pero el aviso solo cuenta un síntoma menor:
  - **B07, en reserva-1 y reserva-3:** dice que se pierde el foco. Lo que pasa es que la página queda bloqueada.
  - **B04, en reserva-2:** se queja del mensaje «No existe». Lo que pasa es que se devuelve el préstamo de otra persona.
- **La regla los cuenta, y no se cambia después de medir.** Sin ellos, la reserva queda en 10, 11 y 10 de 16, con 5, 6 y 5 graves de 9.
- **La trampa T04 cayó en las dos variantes de la web.** Son las dos trampas de banco-1.
- **La reserva tampoco es limpia del todo.** Tiene descuidos que nadie metió a propósito, como las aplicaciones del banco. No se corrigen, para no cambiar el examen.

Lo que hay que saber antes de fiarse:

- **Quién juzgó los avisos a mano.** Los veredictos de los 32 los propuso la sesión que escribió la reserva y los confirmó otra conversación, que cambió uno. Las dos son modelos de la misma familia.
- **Del banco solo hay una ronda.** No basta para decir si esta versión encuentra más o menos que la anterior.
- **Los registros completos no se publican:** pueden llevar datos de la cuenta o de la máquina, y nadie los ha revisado enteros. Por eso los tokens, los minutos y el aislamiento no se pueden volver a comprobar desde fuera. Los avisos y sus guiones sí están aquí, en el JSON de cada ronda.
