# Cómo se maneja el navegador

`actuar` recibe `{"espero":"lo que debería pasar","acciones":[…],"ver":"cambios"}`. Manda varios pasos juntos (hasta 25): cada llamada cuesta. `ver` puede ser `cambios` (por defecto), `todo` o `nada`. La sesión sigue abierta entre llamadas.

**Controles (`en`)**, con las palabras que enseña la pantalla:
`button "Guardar"` nombre exacto · `button ~ "Guard"` lo contiene · `button "Borrar" #2` el segundo · `button "Borrar" << listitem ~ "Leche"` dentro de otro · `button #3 << row ~ "Ana"` sin nombre · `texto "Hecho"` · `css #correo` último recurso (fechas y horas).

**Acciones (`a`)**, cada una gasta 1:
- `{"a":"ir","url":"/ruta"}` · `atras` · `adelante` · `recargar`
- `{"a":"pulsar","en":…}` y con `"veces":2` para un doble toque rápido
- `{"a":"escribir","en":…,"texto":…}` sustituye lo que haya. Fechas en AAAA-MM-DD y horas en HH:MM. `{{hoy}}`, `{{hoy-1}}` y `{{hoy+7}}` son fechas; `{{x*60}}` es la x sesenta veces
- `{"a":"teclear","en":…,"texto":…,"ritmo":60}` letra a letra, con los milisegundos entre una y otra
- `{"a":"tecla","tecla":"Tab","veces":3}` (Enter, Escape, Space…) · `{"a":"elegir","en":…,"opcion":…}` · `{"a":"marcar","en":…,"valor":true}`
- `{"a":"pestana","n":"nueva","url":"/"}` abre otra con la misma sesión; `{"a":"pestana","n":1}` vuelve a la primera
- `{"a":"red","modo":"cortada"}`, `lenta` (con `ms`), `error` o `normal`; con `"ruta":"/api/x"` solo afecta a esas direcciones
- `{"a":"pantalla","ancho":375,"alto":667}` · `{"a":"olvidar_sesion"}` borra las cookies, como si la sesión caducara
- `{"a":"esperar","ms":1000}`, hasta 60000 (60 segundos): si pides más, no se hace y te lo dice · `{"a":"desplazar","hasta":"abajo"}` · `{"a":"dialogo","respuesta":"cancelar"}` para el siguiente aviso del navegador
- `{"a":"a_la_vez","acciones":[{"a":"pulsar","en":…,"pestana":1},{"a":"pulsar","en":…,"pestana":2}]}`
- Solo en `actuar`, y no gastan: `{"a":"copia_nueva"}` (la aplicación desde cero, gasta 1 al abrirse) y `{"a":"captura"}` (te dice el archivo; míralo con Read)

**Comprobaciones (`c`)**, no gastan y esperan hasta 2,5 s (`"plazo"` para más, hasta 60000 ms: si pides más, no se hace y te lo dice):
`{"c":"texto","hay":…}` o `"no_hay"`, con `"en"` para un sitio concreto · `visible` · `no_visible` · `cuantos` (`en`, y `son`, `min` o `max`) · `valor` (`en`, `es`) · `activo` (`en`, `es`) · `marcado` · `url` (`contiene` o `no_contiene`) · `foco` (`en`) · `alcanzable` (`en`: se ve y se puede tocar) · `sin_errores` · `sin_desborde` · `axe` (`regla`) · `tarda_menos` (`ms`, la última acción)

# Guiones

Un fallo solo cuenta si un guion lo demuestra: `{"pasos":[…acciones y comprobaciones…]}`, 40 como mucho. Empieza siempre en la portada de una copia recién arrancada, sin sesión, así que incluye entrar si hace falta. **La comprobación dice lo que debería pasar: el guion falla mientras el fallo exista y pasa cuando se arregle.** Que lo que falle sea el fallo y no otra cosa: antes de la comprobación final, comprueba los pasos previos, y no des por hecho textos que no has visto.
- `probar`: `{"guion":{…}}` lo ejecuta y te dice en qué paso se para. Gasta sus acciones.
- `anotar`: `{"titulo":…,"categoria":…,"gravedad":…,"esperado":…,"ocurrido":…,"guion":{…}}`. Lo ejecuta una vez y lo guarda.
  - Categorías: acciones, datos, estado, concurrencia, red, bloqueos, movil, accesibilidad, rendimiento.
  - Gravedad: `grave` (se pierden datos, engaña con algo importante o no deja hacer algo principal), `media` (molesta o confunde, y hay otra forma), `leve` (detalle).

# Lo que has visto y no sabes repetir

`visto`: `{"titulo":…,"ocurrido":…,"captura":…}`, sin guion. Es para algo raro que ha pasado de verdad y que has intentado repetir sin conseguirlo; si lo puedes repetir, usa `anotar`. `captura` es el archivo que te dio la acción `captura`; si no la pones, se hace una de lo que haya ahora en la pantalla. No gasta. Sale en el informe en un apartado propio, nunca como fallo comprobado.
