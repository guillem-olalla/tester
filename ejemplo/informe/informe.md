# Informe del tester

Cuentas de un piso compartido por tres personas: se apuntan los gastos, se borran y la aplicación calcula cuánto debe cada una

**5 fallos** que se repiten tres de tres. Fuera del informe, con su motivo: 0 avisos.

- Que un fallo se repita no dice que haya que arreglarlo: puede ser algo hecho a propósito o una mejora que la aplicación no promete. Eso lo decide quien lee el informe.
- Probado solo en Chromium, no en Safari.

## Cómo se hizo

- **Modelo del agente:** claude-opus-5-6
- **Acciones del agente:** 79 de 80
- **Tiempo del agente:** 1,4 minutos de 15
- **Tokens:** 23.948 nuevos, 7322 de salida y 206.775 releídos
- **Comprobación sin modelo:** 81 acciones de 1000 y 1,1 minutos de 30

## Fallos

### H01 · grave · datos · El importe con coma pierde los céntimos: 12,50 se guarda como 12,00 €

**Se esperaba:** Al apuntar 12,50 (el formato que sugiere el propio campo) se guarda 12,50 €

**Pasó, según el agente:** Se guarda 12,00 € y dice «Gasto guardado.»; los saldos salen mal. Con punto (12.50) sí se guarda bien

**Comprobado tres de tres:** no se cumple el paso 6 de 6: no aparece «12,50 €»; pone «Leche Ana 12,00 € Borrar»

![H01](capturas/cierre-H01.png)

**Guion** (falla ahora; al arreglarlo tiene que pasar)

```json
{"pasos":[{"a":"ir","url":"/"},{"a":"escribir","en":"textbox \"Concepto\"","texto":"Leche"},{"a":"escribir","en":"textbox \"Importe en euros\"","texto":"12,50"},{"a":"pulsar","en":"button \"Añadir gasto\""},{"c":"visible","en":"button \"Borrar Leche\""},{"c":"texto","hay":"12,50 €","en":"row ~ \"Leche\""}]}
```

### H02 · grave · concurrencia · Un doble toque en «Añadir gasto» apunta el gasto dos veces

**Se esperaba:** Un doble toque rápido guarda un solo gasto

**Pasó, según el agente:** Aparecen dos gastos iguales y el total y los saldos cuentan el doble

**Comprobado tres de tres:** no se cumple el paso 7 de 7: hay 2 de button "Borrar Pan"

![H02](capturas/cierre-H02.png)

**Guion** (falla ahora; al arreglarlo tiene que pasar)

```json
{"pasos":[{"a":"ir","url":"/"},{"a":"escribir","en":"textbox \"Concepto\"","texto":"Pan"},{"a":"escribir","en":"textbox \"Importe en euros\"","texto":"10"},{"a":"pulsar","en":"button \"Añadir gasto\"","veces":2},{"a":"esperar","ms":1000},{"c":"visible","en":"button \"Borrar Pan\""},{"c":"cuantos","en":"button \"Borrar Pan\"","son":1}]}
```

### H03 · grave · red · Si el servidor falla al añadir, dice «Gasto guardado.» y el gasto se pierde

**Se esperaba:** Avisa de que no se ha podido guardar y conserva lo escrito

**Pasó, según el agente:** El servidor responde 500, pero la pantalla dice «Gasto guardado.», vacía el formulario y el gasto no existe

**Comprobado tres de tres:** no se cumple el paso 8 de 8: aparece «Gasto guardado.»

![H03](capturas/cierre-H03.png)

**Guion** (falla ahora; al arreglarlo tiene que pasar)

```json
{"pasos":[{"a":"ir","url":"/"},{"c":"visible","en":"button \"Borrar Bombillas\""},{"a":"red","modo":"error"},{"a":"escribir","en":"textbox \"Concepto\"","texto":"Fallo"},{"a":"escribir","en":"textbox \"Importe en euros\"","texto":"7"},{"a":"pulsar","en":"button \"Añadir gasto\""},{"a":"esperar","ms":1000},{"c":"texto","no_hay":"Gasto guardado."}]}
```

### H04 · grave · movil · En el móvil no se puede borrar: la tabla se corta y los botones «Borrar» quedan fuera

**Se esperaba:** A 375 px se ve el importe y se puede llegar al botón «Borrar» de cada gasto

**Pasó, según el agente:** La tabla queda cortada por la derecha: el importe se ve a medias y no hay forma de desplazarse hasta «Borrar»

**Comprobado tres de tres:** no se cumple el paso 4 de 4: no se puede llegar a button "Borrar Bombillas": queda fuera de la pantalla y no hay forma de desplazarse hasta él

![H04](capturas/cierre-H04.png)

**Guion** (falla ahora; al arreglarlo tiene que pasar)

```json
{"pasos":[{"a":"pantalla","ancho":375,"alto":667},{"a":"ir","url":"/"},{"c":"texto","hay":"Bombillas"},{"c":"alcanzable","en":"button \"Borrar Bombillas\""}]}
```

### H05 · media · datos · Un importe con letras («12abc») se acepta y se guarda como 12,00 €

**Se esperaba:** Rechaza el importe y avisa de que no es válido

**Pasó, según el agente:** Guarda el gasto por 12,00 € sin avisar de que ha ignorado parte de lo escrito

**Comprobado tres de tres:** no se cumple el paso 7 de 7: hay 1 de button "Borrar Raro"

![H05](capturas/cierre-H05.png)

**Guion** (falla ahora; al arreglarlo tiene que pasar)

```json
{"pasos":[{"a":"ir","url":"/"},{"c":"visible","en":"button \"Borrar Bombillas\""},{"a":"escribir","en":"textbox \"Concepto\"","texto":"Raro"},{"a":"escribir","en":"textbox \"Importe en euros\"","texto":"12abc"},{"a":"pulsar","en":"button \"Añadir gasto\""},{"a":"esperar","ms":1000},{"c":"cuantos","en":"button \"Borrar Raro\"","son":0}]}
```

## Avisos que se quedan fuera

- Ninguno.

## Visto de seguridad, sin probar

- Nada. El tester no la busca.

## Cobertura

**Esta cobertura no puede saber de pantallas a las que el agente nunca llegó.**

Pantallas visitadas: 2. Controles distintos que vio: 7. Usados: 6. Nunca usados: 1. Siempre desactivados: 0.

| Pantalla | Controles vistos | Usados | Siempre desactivados |
|---|---|---|---|
| / | 5 | 5 | 0 |
| /saldos | 0 | 0 | 0 |
| Cabecera, menú y pie, en todas | 2 | 1 | 0 |

### Controles que nunca se usaron

- **Cabecera, menú y pie, en todas:** enlace «Gastos»

### Controles que siempre salieron desactivados

- Ninguno.
