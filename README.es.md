# Wreck-It Ralph

[In English](README.md)

Un agente de IA que usa tu aplicación web como la usaría una persona descuidada, impaciente o con mala conexión, intenta romperla y escribe un informe para que otro la arregle. No arregla nada y no mira la seguridad.

1. **Un agente** maneja un navegador de verdad y anota cada fallo con un guion: una lista de pasos en JSON que falla mientras el fallo existe y pasa cuando se arregla. Un guion son datos, no código, así que ejecutarlo no tiene peligro.
2. **Un programa sin modelo** ejecuta cada guion tres veces, siempre en una copia recién arrancada de tu aplicación. Al informe solo llega como fallo lo que falla las tres. Lo demás sale aparte, con su motivo.
3. **El informe** trae, de cada fallo, el guion, lo que se esperaba, lo que pasó y una captura. También dice qué pantallas visitó el agente, qué controles no usó nunca, el modelo exacto y los tokens gastados.

![Parte de un informe de verdad: un fallo con sus pasos, lo que se esperaba, lo que pasó y una captura](docs/informe.png)

El informe entero del que sale está en [`ejemplo/informe/`](ejemplo/informe/informe.md).

## Instalación

Hace falta un ordenador con Linux, macOS o Windows, y:

1. **Node 22.13 o más nuevo**, de [nodejs.org](https://nodejs.org).
2. **Claude Code 2.1.295 o más nuevo**, con la sesión iniciada. No hace falta clave de API: usa tu inicio de sesión normal de Claude Code.

   ```bash
   curl -fsSL https://claude.ai/install.sh | bash      # macOS y Linux
   irm https://claude.ai/install.ps1 | iex             # Windows, en PowerShell
   ```

   Después, abre `claude` una vez e inicia sesión. En Windows hace falta también [Git for Windows](https://git-scm.com/downloads/win), porque el agente trabaja con Git Bash.
3. **Este repositorio y su Chromium:**

   ```bash
   git clone https://github.com/guillem-olalla/wreck-it-ralph.git
   cd wreck-it-ralph
   npm ci
   npx playwright install chromium
   ```

   En Linux, si Chromium se queja de que faltan bibliotecas: `npx playwright install --with-deps chromium`.

## La primera prueba, con el ejemplo

`ejemplo/app` es una aplicación pequeña e inventada: los gastos compartidos de un piso. Tiene unos cuantos fallos, y al agente no se le dice.

```bash
npm run ejemplo
```

Lleva un tope bajo, 80 acciones y 15 minutos. Al acabar dice dónde está el informe: `pasadas/<nombre>/informe.md`, con sus capturas al lado. `pasadas/` no entra en git.

## Con tu aplicación

> **No puede apuntar a datos reales.** El agente borra, rompe y escribe todo lo que alcanza. Dale una base de datos, unas cuentas y unas claves que puedas perder. Las copias no llevan tus archivos `.env` ni tus variables de entorno, pero **todo lo demás de la carpeta se copia, también los archivos de claves con otro nombre**, como un JSON de credenciales, y la aplicación los usará. Lo mismo pasa con la dirección de un servicio real escrita en tu código.

Una sola orden, con la carpeta y la orden que arranca la aplicación:

```bash
node sistema/probar.mjs --carpeta ../mi-app --orden "npm start" --descripcion "Para qué sirve la aplicación"
```

- **Cada copia** arranca en su propia carpeta temporal y en un puerto libre, que va en la variable `PORT`. Si tu aplicación no mira `PORT`, pon `{puerto}` en la orden: `--orden "npx vite --port {puerto}"`.
- **Las dependencias tienen que estar ya instaladas** en la carpeta. Se copia entera cada vez, con `node_modules`.
- **Lo que una copia no lleva nunca:** los archivos `.env`, `.env.*` o `*.env`, la carpeta `.git` y los enlaces que llevan fuera de la carpeta. La orden dice qué ha dejado fuera. Todo lo demás entra, así que saca antes de la carpeta las credenciales de verdad, o cámbialas por unas de prueba con `--datos`.
- **Lo que recibe la aplicación:** `PATH`, el idioma, la zona horaria y poco más. Su carpeta personal es otra, nueva y vacía. Si tu orden depende de la tuya (nvm, corepack), pon `HOME` en `--variables`.
- **El navegador solo abre la copia.** Si tu aplicación necesita algo más de esta máquina, como una API en otro puerto, añádelo: `--puertos 4000,5000`. Por defecto, ninguno. Lo que haya en esos puertos no es una copia: el agente puede cambiarlo o borrarlo, y no se reinicia entre una comprobación y otra. Si algo pide un puerto que no está en la lista, se bloquea, y la orden y el informe dicen cuál.
- **Los datos de prueba se dan aparte:** `--variables prueba.env` para variables de entorno, con un `NOMBRE=valor` por línea, y `--datos carpeta` para archivos que se ponen encima de cada copia.
- **Las copias se cierran** con todos sus procesos en cuanto dejan de usarse, y también si pulsas Ctrl+C o algo falla. Si la interrumpes, lo que el agente tenía apuntado sale igual en el informe, como sin comprobar. Un proceso que se separa a propósito, como un demonio o un contenedor de Docker, lo tienes que cerrar tú.

El límite de los puertos vale también con `--fabrica`, que viene debajo, y en la comprobación final.

Más opciones: `--modelo`, `--acciones`, `--minutos`, `--arranque` e `--id`. Las explica `node sistema/probar.mjs --ayuda`. El modelo por defecto es `opus`.

**Si para arrancar una copia hace falta más de una orden,** escribe tu propia dirección que arranque una desde cero y conteste a un POST con `{"url":"http://127.0.0.1:…/"}`, y usa `--fabrica http://127.0.0.1:3999/nueva` en lugar de `--carpeta` y `--orden`. Si la respuesta trae también `"cerrar":"http://127.0.0.1:…"`, esa dirección recibe un POST cuando la copia deja de usarse.

**Paso a paso,** lanzando tú el agente desde una conversación de Claude Code:

```bash
node sistema/pasada.mjs servicio                                   # en segundo plano
node sistema/pasada.mjs nueva mi-pasada --fabrica http://127.0.0.1:3999/nueva --descripcion "Para qué sirve la aplicación"
node sistema/pasada.mjs encargo mi-pasada solo                     # el texto exacto para lanzar el agente
# se lanza un subagente con ese texto y se espera a que termine
node sistema/pasada.mjs informe mi-pasada --registros <carpeta con el registro de los subagentes>
```

La carpeta de registros es `~/.claude/projects/<proyecto>/<sesión>/subagents/`: de ahí salen el modelo y los tokens. Por este camino el agente sí ve lo que Claude Code le enseña de tu conversación y no lleva el portero que le deniega lo demás.

## Qué gasta

Cuenta en tu plan de Claude. Si tienes `ANTHROPIC_API_KEY` en tu entorno, Claude Code usa esa clave y la pagas tú; la orden te avisa.

**El ejemplo:** la pasada guardada en `ejemplo/informe/` duró dos minutos y medio y gastó 24.000 tokens nuevos, 7000 de salida y 207.000 releídos de la caché. La tuya será distinta.

**Una aplicación entera:** lo que más cuenta es el número de acciones. En las 12 pasadas medidas, con un tope de 450 acciones (lo que trae de serie), el agente tardó entre 5 y 7 minutos, y la comprobación final entre 1,5 y 4 más, que no gastan tokens. Cada pasada gastó entre 89.000 y 155.000 tokens nuevos y de salida, y entre 0,5 y 1,6 millones releídos de la caché. Son aplicaciones pequeñas: una más grande puede gastar más.

Antes de empezar, la orden dice el modelo y los topes. Al acabar, los tokens. La comprobación final no usa modelo.

## Límites

**De lo que puede hacer, en código:**
- El navegador solo abre la copia que se prueba y los puertos que añadas con `--puertos`. No llega a otras aplicaciones de esta máquina ni a nada de fuera. Esto limita al navegador, no al servidor de tu aplicación, que se conecta a lo que quiera.
- Hay un tope de acciones y de tiempo, y otro para la comprobación.
- El agente arranca en una carpeta vacía, sin tu `CLAUDE.md`, memoria, hooks, skills ni servidores MCP. Solo puede ejecutar su herramienta y mirar sus capturas. Lo demás se deniega sin preguntar. Si tu organización administra los ajustes de Claude Code, esos siguen valiendo.
- Tu aplicación no está encerrada: corre con tu usuario, igual que cuando la arrancas tú. Por eso no puede apuntar a datos reales.

**De lo que puedes compartir:**
- **El informe tapa el correo de tu cuenta.** Si entras con suscripción, Claude Code le pasa ese correo al agente, y no se ha encontrado cómo evitarlo. El agente puede escribirlo en tu aplicación o en un aviso, así que `informe.md` e `informe.json` ponen `[correo de la cuenta]` en su lugar. Un guion que lo llevaba ya no se puede repetir tal cual, y el informe lo dice.
- Si la orden no puede saber cuál es el correo, escribe el informe igual y te avisa.
- **Puede verse en una captura:** míralas antes de compartir el informe.
- **No compartas `pasadas/`.** Guarda los registros completos de cada pasada, sin tapar nada.

**De lo que encuentra:**
- **No encuentra todos los fallos,** y no puede saber de pantallas a las que el agente no llegó.
- Un fallo que se repite puede ser algo hecho a propósito. Lo decide quien lee el informe.
- Solo vale para lo que se abre en un navegador, y prueba en Chromium, no en Safari.
- «Visto y no repetido» es lo que el agente vio y no supo repetir. Son sitios donde mirar, no fallos comprobados.

## Cómo se ha medido

Con aplicaciones inventadas que llevan fallos metidos a propósito y trampas, que parecen fallos y no lo son. Qué cuenta como encontrado lo decide el código. Cada grupo de ocho fallos tiene 450 acciones y 60 minutos.

- **El banco:** tres aplicaciones, 48 fallos y 13 trampas.
- **La reserva:** dos aplicaciones más, con 16 fallos y 4 trampas. Se escribieron con la herramienta ya congelada, así que nunca se había probado con ellas.

**Esta versión:**

| | Fallos encontrados | Falsas alarmas | Trampas en las que cayó |
|---|---|---|---|
| **Banco, una ronda** | **40 de 48** | 6 | 2 |
| **Reserva, tres rondas** | **11, 12 y 11 de 16** | 1, 1 y 1 | 0, 0 y 0 |

En la reserva, tres de esos aciertos son flojos, uno por ronda: el guion da con un fallo grave, pero el aviso solo cuenta un síntoma menor. Sin ellos son 10, 11 y 10 de 16.

**La versión anterior,** con el mismo banco, en tres rondas:

| | Fallos encontrados, de 48 | Falsas alarmas | Trampas en las que cayó |
|---|---|---|---|
| Pulsar al azar | 6, 8 y 7 | 4, 9 y 2 | 2, 2 y 2 |
| El agente, versión anterior | 44, 40 y 40 | 3, 2 y 4 | 1, 1 y 1 |

Una sola ronda del banco no basta para decir si esta versión encuentra más o menos fallos que la anterior.

**La nota puede ser optimista.** El banco lo escribió la misma sesión que escribió la herramienta. La reserva la escribió otra, pero con un modelo de la misma familia que el agente, y también son de esa familia los que juzgaron los avisos que el código no puede decidir. Todas las rondas, también las malas, están en [`mediciones/`](mediciones/README.md).

Una idea anterior, con cinco agentes que se repartían el trabajo, encontró menos fallos y gastó más. Se queda en el repo como experimento descartado.

## Cómo contribuir

Las issues y los pull requests desde un fork son bienvenidos, en español o en inglés.

- `npm test` lo pasa todo. Tarda unos minutos. Los tests que lanzan Claude Code usan el tuyo contra una API de mentira en tu máquina: sin modelo, sin cuenta y sin gasto. Si no tienes Claude Code se saltan, y la CI los pasa en los tres sistemas.
- [`CONTRIBUIR.md`](CONTRIBUIR.md) explica qué hay en cada carpeta y qué no se toca. En corto: un límite nuevo lleva su test y su línea en `test/mutacion.test.mjs`, y el agente no se afina con pistas de las aplicaciones con las que se mide.
- Los trailers de los commits y la issue enlazada que verás en el historial son solo para las ramas de quien mantiene el repo. A un pull request desde un fork no se le piden.
- **No subas nada de una aplicación real:** ni informes, ni capturas, ni nombres, ni datos.
- Medir (`banco/`, `medir/`, `referencias/`) solo funciona en Linux.

## Licencia

[MIT](LICENSE). Usa Playwright (Apache 2.0) y axe-core (MPL 2.0), sin modificar. Claude Code se instala aparte y tiene sus propias condiciones.
