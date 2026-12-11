[Read in English](README.md)

# Celfar Marcador

Una herramienta local para marcar cambios de pantalla en una página web o en un programa de escritorio arrastrando con el mouse, sin tocar código. No modifica el sitio: arma una lista de indicaciones ("mover la tarjeta X antes de la Y", "ancho de 49 % a 38 %", "esconder el botón Z") que después aplica en el proyecto real quien programa, o un asistente de código con IA como Claude.

La hicimos para nuestro propio trabajo en Celfar: quien sabe cómo tiene que quedar la pantalla la marca, y la lista de cambios le llega a quien escribe el código.

## Cómo funciona

1. Un servidor chico de Node (el "puente") corre en esta PC, en el puerto 8900.
2. Abrís `http://localhost:8900/abrir?sitio=<dirección>`. El puente sirve una copia de esa página con el marcador cargado encima. El sitio real no se toca nunca.
3. Clic para elegir, arrastrar para mover (sobre otra cosa cambia el orden, en un lugar vacío queda donde lo soltaste), tirar de una esquina para cambiar el tamaño, doble clic para cambiar un texto. Un panel al costado esconde elementos, cambia color, fondo, tamaño de letra y espacio, agrega una de siete piezas nuevas, dibuja (lápiz, caja, flecha, nota) y guarda una nota.
4. Cada cambio se guarda como una intención con una referencia estable al elemento (id, ruta en el DOM y texto visible) y un nombre que se entiende, como "botón Enviar" o "tercera tarjeta de la sección Proyectos".
5. La lista sale en JSON y en Markdown: con `window.__marcador.exportar()` desde una herramienta que maneje el navegador, o con el botón "Bajar copia", que baja `cambios.json` y `cambios.md`.

Sirve para tres casos:

| Qué se marca | Cómo | Scripts de la página |
|---|---|---|
| Un sitio publicado | La copia se sirve en `127.0.0.1:8900` | Apagados (una casilla del inicio los prende) |
| Un sitio que corre en esta PC, con ingreso | Se sirve en `localhost:8900` y se reenvían formularios y cookies | Prendidos |
| Un programa de escritorio hecho con Electron | Se inyecta por su puerto de depuración | Los del programa |

## Requisitos

Node.js 22 o más nuevo. No tiene dependencias, así que no hace falta `npm install`.

## Cómo se corre

```bash
npm start      # puente en http://localhost:8900
npm test       # 175 tests, sin navegador
```

En Windows, `arrancar.cmd` levanta el puente y abre la pantalla de inicio.

### Programas de escritorio (Electron)

`src/escritorio.js` carga el mismo marcador en un programa de escritorio abierto con `--remote-debugging-port`, por el protocolo de las herramientas de desarrollo de Chrome:

```bash
node src/escritorio.js listar   --puerto 9333
node src/escritorio.js inyectar --puerto 9333 --titulo "Título de la ventana"
node src/escritorio.js leer     --puerto 9333
node src/escritorio.js captura  --puerto 9333 --archivo pantalla.png
node src/escritorio.js cerrar   --puerto 9333
```

`npm run empaquetar` arma `dist/marcador-inyectable.js`, la versión en un solo archivo que se inyecta.

Mientras un programa corre con el puerto de depuración abierto, cualquier otro programa de esa PC lo puede manejar. Abrilo así solo con datos de prueba y cerralo al terminar.

## Configuración

Todo está en `src/config.js` (host, puerto, los dos nombres de host permitidos, topes de tamaño, tiempo máximo de espera). No hay cuentas, tokens ni secretos, así que no hay `.env`.

## Cómo está armado

| Carpeta | Qué hace |
|---|---|
| `src/core/` | Lógica pura, probada con `node --test` y un DOM falso mínimo: entender direcciones, reescribir HTML y CSS para la copia y decidir qué cabeceras pasan (`puente.js`), referencias y nombres de los elementos (`referencias.js`), el registro de cambios con deshacer y su salida en JSON y Markdown (`registro.js`), dibujos (`dibujo.js`), las siete piezas (`piezas.js`), mensajes del protocolo de depuración (`cdp.js`), topes de texto (`texto.js`). |
| `src/net/` | Entrega: el puente HTTP (`servidor.js`) y la conexión WebSocket de depuración (`cdp-ws.js`). |
| `marcador/` | El cliente del navegador: barra, panel, caja de selección, arrastre y cambio de tamaño. Importa los mismos módulos de `src/core/` que prueban los tests. |
| `scripts/empaquetar.mjs` | Junta el cliente y su núcleo en un solo archivo para inyectar. |

Decisiones que se pueden contar:

- **Solo en la propia PC.** El puente escucha en `127.0.0.1` y acepta dos valores exactos del encabezado `Host`, así una página de internet no lo puede alcanzar con DNS rebinding. El cliente de escritorio solo habla con la misma máquina.
- **Dos orígenes.** El inicio, `/abrir` y los sitios de la PC con ingreso viven en `localhost:8900`; las copias de sitios de afuera, en `127.0.0.1:8900`. Para el navegador son orígenes distintos, así una página copiada no puede leer ni manejar el lado de control.
- **Solo lo que abriste.** Qué está abierto vive en la memoria del servidor y no en una cookie que una página pueda escribir. El puente sirve ese único sitio, sigue redirecciones solo a direcciones de internet, y un pedido a cualquier otro lado recibe 403. El origen de control rechaza los pedidos que vienen de otra página (`Sec-Fetch-Site`).
- **Los scripts los apaga el navegador.** Con los scripts apagados, la copia sale con una política de seguridad de contenido (CSP) que solo deja correr la carpeta del marcador. Sacar las etiquetas `<script>` es la primera capa y no la barrera.
- **Intenciones, no píxeles.** Un cambio se guarda como "mover X antes de Y" con tres formas de volver a encontrar el elemento, porque el código que lo aplica tiene que aguantar otro ancho de pantalla.
- **Sin datos de personas en pantallas con ingreso.** En esas pantallas solo se copia texto de la interfaz (botones, rótulos, encabezados de columna, menús). Lo demás se nombra por tipo y lugar ("celda 1 de la fila 2 de la tabla"), y no se guarda ningún atributo `data-` ni el texto anterior. Una captura sí muestra lo que hay en la pantalla.

## Límites

- La copia de un sitio publicado es para marcar cómo se ve. Con sus scripts apagados, lo que se arma con JavaScript puede faltar.
- Hay un solo sitio abierto a la vez. Abrir otro cierra la copia anterior.
- Los id de los elementos se conservan en la ruta que se exporta. Si un sistema pone un dato de una persona en un id, sale ahí.
- Probado en navegadores basados en Chromium y en programas hechos con Electron.

## Licencia

MIT. Ver [LICENSE](LICENSE).

## Contacto

Hecho por Celfar, Resistencia, Argentina. https://celfar.com.ar
