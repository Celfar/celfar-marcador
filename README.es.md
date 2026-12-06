[Read in English](README.md)

# Celfar Marcador

Una herramienta local para marcar cambios de pantalla en una página web arrastrando con el mouse, sin tocar código. No modifica el sitio: arma una lista de indicaciones ("mover la tarjeta X antes de la Y", "ancho de 49 % a 38 %", "esconder el botón Z") que después aplica en el proyecto real quien programa, o un asistente de código con IA como Claude.

La hicimos para nuestro propio trabajo en Celfar: quien sabe cómo tiene que quedar la pantalla la marca, y la lista de cambios le llega a quien escribe el código.

## Cómo funciona

1. Un servidor chico de Node (el "puente") corre en `127.0.0.1:8900`.
2. Abrís `http://127.0.0.1:8900/abrir?sitio=<dirección>`. El puente sirve una copia de esa página sin su política de seguridad de contenido (CSP) ni sus scripts, con el marcador cargado encima. El sitio real no se toca nunca.
3. Clic para elegir, arrastrar para mover, tirar de una esquina para cambiar el tamaño, doble clic para cambiar un texto. Un panel al costado esconde elementos, cambia color, fondo, letra y espacio, agrega una de siete piezas nuevas, dibuja (lápiz, caja, flecha) y guarda una nota.
4. Cada cambio se guarda como una intención con una referencia estable al elemento (id o atributo data, ruta en el DOM y texto visible) y un nombre que se entiende, como "botón Enviar" o "tercera tarjeta de la sección Proyectos".
5. La lista sale en JSON y en Markdown: con `window.__marcador.exportar()` desde una herramienta que maneje el navegador, o con el botón "Guardar", que baja `cambios.json` y `cambios.md`.

Si una página sale vacía porque se arma con JavaScript, en la pantalla de inicio hay una casilla para dejar andando los scripts del sitio.

## Requisitos

Node.js 22 o más nuevo. No tiene dependencias, así que no hace falta `npm install`.

## Cómo se corre

```bash
npm start      # puente en http://127.0.0.1:8900
npm test       # 117 tests, sin navegador
```

En Windows, `arrancar.cmd` levanta el puente y abre la pantalla de inicio.

### Programas de escritorio (Electron)

`src/escritorio.js` carga el mismo marcador en un programa de escritorio abierto con `--remote-debugging-port`, por el protocolo de las herramientas de desarrollo de Chrome:

```bash
node src/escritorio.js listar   --puerto 9333
node src/escritorio.js inyectar --puerto 9333 --titulo "Título de la ventana"
node src/escritorio.js leer     --puerto 9333
node src/escritorio.js captura  --puerto 9333 --archivo pantalla.png
```

`npm run empaquetar` arma `dist/marcador-inyectable.js`, la versión en un solo archivo que se inyecta.

## Configuración

Todo está en `src/config.js` (host, puerto, nombres de host permitidos, nombres de las cookies, tope del cuerpo de un pedido, tiempo máximo de espera). No hay cuentas, tokens ni secretos, así que no hay `.env`.

## Cómo está armado

| Carpeta | Qué hace |
|---|---|
| `src/core/` | Lógica pura, probada con `node --test` y un DOM falso mínimo: entender direcciones y reescribir HTML y CSS para la copia (`puente.js`), referencias y nombres de los elementos (`referencias.js`), el registro de cambios con deshacer y su salida en JSON y Markdown (`registro.js`), dibujos (`dibujo.js`), las siete piezas (`piezas.js`), mensajes del protocolo de depuración (`cdp.js`). |
| `src/net/` | Entrega: el puente HTTP (`servidor.js`) y la conexión WebSocket de depuración (`cdp-ws.js`). |
| `marcador/` | El cliente del navegador: barra, panel, caja de selección, arrastre y cambio de tamaño. Importa los mismos módulos de `src/core/` que prueban los tests. |
| `scripts/empaquetar.mjs` | Junta el cliente y su núcleo en un solo archivo para inyectar. |

Decisiones que se pueden contar:

- **Solo en la propia PC.** El puente escucha en `127.0.0.1` y compara el encabezado `Host` con una lista permitida, así una página de internet no lo puede alcanzar con DNS rebinding. El cliente de escritorio solo habla con la misma máquina.
- **La copia es para marcar, no para probar.** Sacar la CSP y los scripts del sitio deja que el marcador ande en cualquier página y evita que el código del sitio se pelee con el arrastre.
- **Intenciones, no píxeles.** Un cambio se guarda como "mover X antes de Y" con tres formas de volver a encontrar el elemento, porque el código que lo aplica tiene que aguantar otro ancho de pantalla.
- **Ingreso solo para sitios locales.** El reenvío de formularios y cookies se limita a sitios que corren en la misma PC; un POST de otro sitio o sin origen recibe 403, y las cookies propias del puente nunca le llegan al sitio.

## Licencia

MIT. Ver [LICENSE](LICENSE).

## Contacto

Hecho por Celfar, Resistencia, Argentina. https://celfar.com.ar
