# Las mediciones

Aquí está todo lo que se ha medido, también lo que salió mal. Las cifras las escribe `medir/tablas.mjs` en [tablas.md](tablas.md) a partir de los JSON de esta carpeta. Este archivo explica cómo leerlas y qué no se sabe.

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
- **Los mensajes de quien dirige llegan a los agentes.** Claude Code pasa a cada agente que se lanza o se reanuda el último mensaje escrito en la conversación. Hasta ahora solo les había llegado uno, sin nada del banco. El auditor todavía no lo vigila.
- **Las aplicaciones limpias no lo son del todo.** Tienen descuidos que nadie metió a propósito. Los encuentran todos y no se corrigen, para no cambiar el examen a mitad.
- Los papeles del tester y el banco los escribió la misma sesión: la nota puede ser optimista.
