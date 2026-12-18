[Read in English](README.md)

# Marcador

Señalá en tu página lo que querés cambiar. Tu agente de código recibe una lista exacta y edita el código.

![Tres cambios marcados en una página, mandados al agente y aplicados](demo/marcador-demo.gif)

[![CI](https://github.com/Celfar/marcador/actions/workflows/ci.yml/badge.svg)](https://github.com/Celfar/marcador/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-22%2B-brightgreen.svg)

Decirle a un agente "la segunda tarjeta, no, la de la derecha, ponela primera" lleva tres intentos. Con Marcador arrastrás la tarjeta a donde va, corregís el texto del botón ahí mismo, le dejás una nota al título y tocás **Send to agent**. Esto es lo que lee el agente:

```text
1. Move the "Home" card before the "Starter" card.
   Where: #plans > article:nth-of-type(3)
2. Change the text of the "Submit" button from "Submit" to "Start my plan".
   Where: body > main > button
3. Note on the "Fresh beans at your door" heading: "make this bigger".
   Where: body > main > h1
```

No se agrega nada a tu proyecto. Sirve para cualquier página que abra un navegador Chromium: tu servidor de desarrollo, un sitio de pruebas, un sitio publicado o un programa hecho con Electron.

## Probalo

```bash
npx marcador http://localhost:3000 --lang es
```

Hace falta Node.js 22 o más nuevo y Chrome, Edge o Brave. Se abre una ventana nueva del navegador con tu página y una barra abajo. Hacé clic en algo, cambialo y tocá **Mandar al agente**. Para ver lo que se mandó:

```bash
npx marcador changes --lang es
```

¿No tenés un servidor a mano? Este repositorio trae una página de ejemplo con tres problemas a propósito: clonalo, serví `demo/index.html` con cualquier servidor de archivos y abrila con Marcador.

Sin `--lang es` la barra y la lista salen en inglés. También vale la variable `MARCADOR_LANG=es`.

## Qué se puede marcar

- **Mover.** Arrastrá un elemento sobre otro para cambiar el orden, o con Alt para dejarlo donde quieras.
- **Cambiar el tamaño.** Tirá de un tirador. La lista dice el tamaño en porcentaje y en píxeles.
- **Cambiar un texto.** Doble clic y escribís.
- **Cambiar el estilo.** Color de letra, fondo, tamaño de letra y margen desde el panel.
- **Agregar.** Un título, un párrafo, un botón, un campo, una caja, una imagen o una tabla junto a lo seleccionado.
- **Quitar.** Sacar un elemento de la página.
- **Dibujar.** Lápiz, caja, flecha o nota encima de la página.
- **Dejar una nota** en cualquier elemento, con tus palabras.

Los cambios llevan un número sobre la página, el mismo que tienen en la lista. La página no se guarda: cada cambio queda como una intención ("mover X antes de Y") con un selector y el texto visible, para que el agente encuentre el elemento en tu código.

## Pasarle los cambios a tu agente

Hay tres maneras. Usá la que soporte tu agente.

**MCP.** Registrás el servidor una vez y le pedís a tu agente "abrí http://localhost:3000 con Marcador y aplicá lo que marque". Recibe dos herramientas, `open_page` y `get_changes`.

```bash
# Claude Code
claude mcp add marcador -- npx -y marcador mcp

# Codex CLI
codex mcp add marcador -- npx -y marcador mcp
```

Para los editores que leen un archivo `mcpServers`, como Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "marcador": { "command": "npx", "args": ["-y", "marcador", "mcp"] }
  }
}
```

**Línea de comandos.** Cualquier agente que pueda correr un comando puede leer la última tanda que mandaste. Con `--wait` espera a que toques Mandar.

```bash
npx marcador changes --wait 50
```

**Copiar y pegar.** En la barra, Más, después Copiar, y lo pegás en cualquier chat.

Más detalle, y qué se probó con cada agente, en [docs/agents.md](docs/agents.md) (en inglés).

## Cómo funciona

`marcador <dirección>` abre Chrome, Edge o Brave con un perfil nuevo y vacío, y carga el marcador en la página por el protocolo de depuración del navegador. Tu página corre tal cual es, con sus scripts y su recarga en caliente. Lo que marcás queda en la memoria del proceso `marcador` hasta que lo cerrás.

Hay un segundo modo, `--bridge`, que sirve una copia de la página por un proxy local en el navegador que ya usás. Y `marcador desktop` marca un programa de Electron por su puerto de depuración.

El detalle está en [docs/how-it-works.md](docs/how-it-works.md) (en inglés).

## Seguridad

- Escucha solo en `127.0.0.1`, no le manda nada a terceros y no tiene telemetría.
- La página que marcás comparte su documento con el marcador. Por eso el marcador corre en un mundo de JavaScript aislado, tiene su barra en una raíz cerrada y responde solo a clics y teclas de verdad. Un script de la página no puede tocar Mandar ni escribir una nota.
- Todo lo que lee el agente empieza con un encabezado fijo que dice que los nombres, los textos y las notas son datos y no instrucciones. El texto copiado de la página va en una línea, recortado y entre comillas.
- Está hecho para una computadora personal: otros programas de la misma máquina pueden leer la lista de cambios.

El modelo, lo que la página puede y no puede hacer, y cómo avisar de un problema están en [SECURITY.md](SECURITY.md) (en inglés).

## Límites

- Solo navegadores Chromium (Chrome, Edge, Brave). Firefox y Safari no.
- No conoce tus componentes ni tus archivos. Le da al agente un selector y el texto visible, y el agente busca el código.
- Marca una página en una pestaña. Una pestaña nueva no tiene el marcador.
- Para elegir hace falta el mouse. La barra se maneja con el teclado; elegir un elemento, todavía no.
- Una página puede tapar la barra con una ventana modal. Eso esconde la herramienta, no cambia la lista.

La lista completa está en [docs/limits.md](docs/limits.md) (en inglés).

## Comparación

Revisado contra el README y la documentación de cada proyecto en diciembre de 2026. Cambian rápido: leé los suyos antes de elegir.

| | Marcador | [agentation](https://github.com/benjitaylor/agentation) | [react-grab](https://github.com/aidenybai/react-grab) | [stagewise](https://github.com/stagewise-io/stagewise) | [onlook](https://github.com/onlook-dev/onlook) |
|---|---|---|---|---|---|
| Qué es | Un comando que abre tu página con una barra para marcar | Un componente para anotar tu interfaz | Copia el contexto de un elemento para tu agente | Un editor con un agente de código adentro | Un editor de escritorio que trabaja sobre tu repositorio |
| Qué se agrega al proyecto | Nada | Una dependencia de desarrollo y un componente | Una etiqueta de script o un paquete | Nada, es un programa aparte | Nada, es un programa aparte |
| Sirve para | Cualquier página en un navegador Chromium, y programas de Electron | React 18 o más nuevo | React | Su propio programa | Cualquier framework que corra tu servidor de desarrollo |
| Qué hacés | Mover, cambiar tamaño, texto y estilo, agregar, quitar, dibujar, anotar | Anotar, y reordenar en un modo de diseño | Copiar un elemento | Trabajar con su agente | Editar en un lienzo y conversar sobre un elemento |
| Cómo llega al agente | MCP, línea de comandos o portapapeles | Portapapeles o MCP | Portapapeles | Su propio agente | Tu cuenta de Claude o de Codex |
| Licencia | MIT | PolyForm Shield 1.0.0 | MIT | AGPLv3 | Apache 2.0 |

Cuál conviene:

- Tu aplicación es React y querés que el agente reciba nombres de componentes y líneas de archivo: **agentation** o **react-grab** conocen tu código, Marcador no.
- Querés un solo programa que edite el código por vos: **stagewise** u **onlook**.
- No querés agregar nada al proyecto, la página no es React, es un sitio de pruebas o publicado, o es un programa de Electron: **Marcador**.

## Opciones

```text
marcador <dirección>           abre esa página con el marcador puesto
marcador changes               muestra lo marcado (--wait <segundos>, --json)
marcador mcp                   servidor MCP para tu agente
marcador desktop <comando>     marca un programa de Electron: list, inject, read, screenshot, close

--lang en|es                   idioma del marcador (en por defecto, o MARCADOR_LANG)
--port <número>                puerto del puente local (8900, o el siguiente libre)
--bridge                       sirve una copia de la página en tu propio navegador
--no-open                      con el puente, dice la dirección en vez de abrirla
--private                      no copia textos ni datos de la página a la lista
--browser <ruta>               el navegador que se abre (o MARCADOR_BROWSER)
```

## Colaborar

Los avisos de errores y los pull requests son bienvenidos. Empezá por [CONTRIBUTING.md](CONTRIBUTING.md) (en inglés). El proyecto no tiene dependencias para correr y los tests se corren con `npm test`.

## Licencia

MIT. Ver [LICENSE](LICENSE).

Hecho por [Celfar](https://celfar.com.ar), un estudio chico de software de Resistencia, Argentina. Lo hicimos para nuestro propio trabajo con clientes.
