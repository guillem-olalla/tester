# El ejemplo

`app/` es una aplicación pequeña e inventada, con fallos puestos a propósito, para probar el agente sin tocar nada tuyo. Desde la raíz del repo:

```bash
npm run ejemplo
```

`informe/` es el informe de una pasada de verdad con esa orden, tal como salió. Encontró los cuatro de abajo y uno más que nadie puso a propósito: «12abc» se guarda como 12,00. Sale de la misma línea que el de la coma. Otra pasada puede encontrar más, menos u otros.

**Si quieres que la prueba sea limpia, no se lo cuentes al agente:** solo recibe la descripción que hay en `app/package.json`, que no dice nada de fallos.

## Lo que tiene

| Fallo | Dónde |
|---|---|
| Un importe con coma, «12,50», se guarda como 12,00 | `app.js`, al leer el importe |
| Un doble toque en «Añadir gasto» lo apunta dos veces | `app.js`, al enviar |
| Si el servidor falla o no hay red, dice «Gasto guardado» y borra lo escrito | `app.js`, al enviar |
| En un móvil, el botón «Borrar» queda fuera de la pantalla y no se puede llegar a él | `estilo.css`, la tabla |

`test/ejemplo.test.mjs` tiene un guion para cada uno y comprueba que falla.
