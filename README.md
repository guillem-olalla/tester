# tester

Un agente que usa una aplicación como la usaría una persona descuidada, impaciente o con mala conexión, intenta romperla y escribe un informe para que otro la arregle. No arregla nada y no mira la seguridad.

## Cómo trabaja

1. **Explorador:** recorre la aplicación y deja el mapa: pantallas, controles, estados, reglas y promesas.
2. **Mediciones sin modelo:** en cada pantalla del mapa, errores de consola, accesibilidad (axe-core), lo que no cabe a varios anchos y velocidad (mediana de cinco).
3. **Tres rompedores a la vez,** cada uno con su parte: funciones y datos; estado, prisas y red; móvil, teclado y velocidad. Dicen qué esperan antes de ver el resultado.
4. **Validador:** recibe solo el guion de cada aviso y lo que se esperaba. Lo ejecuta tres veces y confirma, rechaza o devuelve. La segunda ronda es obligatoria.
5. **Redactor:** junta los repetidos y escribe el informe. No toca la aplicación.

Cada fallo del informe trae un guion: una lista de pasos en JSON que falla mientras el fallo existe y pasa cuando se arregla. Un guion no es código, así que ejecutarlo no tiene peligro.

**Límites, en código:** solo abre direcciones de esta máquina; el navegador no puede sacar nada fuera; hay un tope de acciones y de tiempo; los agentes tienen una sola herramienta, y el servicio que la atiende no puede leer nada del disco que no sea suyo.

## Cómo se usa con una aplicación

Los agentes son subagentes de una sesión de Claude Code: no hace falta clave de API. La aplicación tiene que correr en la misma máquina, con datos inventados, y hace falta una dirección que arranque una copia desde cero y devuelva `{"url":"http://127.0.0.1:…/"}` a un POST.

```bash
node sistema/pasada.mjs servicio                                   # en segundo plano
node sistema/pasada.mjs nueva mi-pasada --fabrica http://127.0.0.1:3999/nueva --descripcion "Para qué sirve la aplicación"
node sistema/pasada.mjs encargo mi-pasada explorador               # el texto exacto para lanzar cada subagente
node sistema/pasada.mjs medir mi-pasada                            # con el mapa hecho
# rompedor-1, rompedor-2 y rompedor-3 a la vez · validador · los rompedores miran sus «devueltos» · validador · redactor
node sistema/pasada.mjs estado mi-pasada
```

El informe queda en `pasadas/mi-pasada/informe.md`, con sus capturas al lado.

## Cómo se mide

El banco son tres aplicaciones inventadas (una web de talleres, una despensa instalable que funciona sin conexión y un cuadrante de turnos con dos roles) con 48 fallos metidos a propósito y 13 trampas, que son cosas que parecen fallos y no lo son. Cada fallo es un parche que se quita solo. Van repartidos en seis variantes de ocho, más una limpia por aplicación.

```bash
node banco/fabrica.mjs servir > direcciones.json                   # en segundo plano
node medir/ronda.mjs crear mi-ronda sistema direcciones.json
medir/telon.sh baja                                                # tapa el banco mientras trabajan los agentes
# … los agentes …
medir/telon.sh sube
node medir/ronda.mjs corregir mi-ronda <carpeta con el registro de los subagentes>
node medir/ronda.mjs tabla mi-ronda
node medir/tablas.mjs <carpeta con el registro de los subagentes>    # rehace mediciones/tablas.md
```

Si una ronda se corta, `node medir/ronda.mjs reanudar direcciones.json mi-ronda` la deja lista para seguir. Se corrige el mismo día en que se hizo; si no, con el reloj de `medir/reloj.mjs`.

El corrector ejecuta cada guion tres veces desde cero. Es un acierto si falla siempre en su variante y pasa siempre al quitar un parche concreto. Las referencias son pulsar al azar y el mismo modelo sin el sistema, con el mismo tope de acciones.

Los resultados, con todas las rondas y lo que no se ha podido comprobar, están en [`mediciones/`](mediciones/README.md).

## Licencias de lo que usa

Playwright (Apache 2.0) y axe-core (MPL 2.0), sin modificar.
