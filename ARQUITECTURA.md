# Arquitectura de Celfar Marcador

Contrato de estructura de este proyecto. Se respeta hasta que se cambie a proposito.
Molde: servidor Node con cliente en el mismo repo, achicado: no hay estado en disco ni persistencia.

## Stack

servidor-node. Node 22 o mas, sin dependencias para correr (`node:http`, `fetch`, `WebSocket`).
Cliente en JavaScript del navegador como modulos ES. Corre solo en 127.0.0.1. Las unicas
dependencias son de desarrollo (eslint y typescript, para la compuerta).

## Arbol

```
celfar-marcador/
  README.md                 como se usa
  CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md   para quien quiera contribuir o reportar
  .github/                  el flujo de CI (tres sistemas, Node 22 y 24) y las plantillas de issue y de pull request
  ARQUITECTURA.md           este archivo
  interno/                  planes, auditoria completa y pruebas (fuera de este repo)
  FRAGILIDAD.md             que se rompe facil y con que cambio
  package.json              el comando `marcador` (bin) y los scripts start, escritorio, empaquetar, test, verificar
  eslint.config.mjs, jsconfig.json   lint y tipos de la compuerta
  arrancar.cmd              respaldo: arranca el puente y abre el navegador
  src/
    index.js                entry del puente: config -> servidor -> listen. Sin logica.
    cli.js                  entry del comando `marcador`: abrir una pagina, `changes`, `mcp` y `desktop`
    mcp.js                  el servidor MCP por entrada y salida estandar: las dos herramientas y su estado
    escritorio.js           entry del comando para programas de escritorio (listar, inyectar, leer, captura, cerrar)
    config.js               unica configuracion del puente: nombres de host, puerto, prefijos, topes
    core/                   nucleo puro, sin red ni DOM real; se prueba con node --test
      puente.js             direcciones, reescritura de HTML y CSS, cabeceras, politica sin scripts, direcciones privadas
      referencias.js        referencia estable y nombre legible de un elemento; que es un dato y que es de la interfaz
      registro.js           lista de cambios, deshacer, salida JSON y MD
      piezas.js             las piezas que se pueden agregar y donde
      dibujo.js             geometria de los dibujos y como se cuentan en palabras
      texto.js              citas y textos en una sola linea
      idioma/               es.js y en.js: nombres de los tipos, frases del registro, textos de las piezas
                            y la tabla de claves del JSON; index.js elige por codigo
      cdp.js                protocolo de depuracion: host permitido, ventanas, sesion, archivo de captura
      cli.js                que pide la linea de comandos: direccion, opciones, desktop, como abrir el navegador
      errores.js            errores con codigo; el texto de cada uno esta en idioma/
      cuaderno.js           lo que la pagina avisa que se marco, las tandas mandadas y el texto para el agente
      mcp.js                el protocolo MCP a mano (las dos formas: con saludo inicial y sin el) y las dos herramientas
      navegador.js          modo navegador: donde buscar Chrome, Edge o Brave, con que se lanza, que se evalua
                            en cada pagina y el cuaderno de lo que la pagina avisa
    net/
      servidor.js           el puente: inicio, /abrir, archivos del marcador, proxy /s/..., modo con ingreso
      cdp-ws.js             WebSocket y pedidos al puerto de depuracion
      navegador.js          lanza el navegador con perfil temporal, mete el marcador y sostiene la sesion
      marcado.js            abrir una pagina para marcarla (puente en un puerto libre, navegador o copia): lo usan el comando y el MCP
  marcador/                 cliente que se inyecta en la copia del sitio o en el programa
    marcador.js             barra, panel, seleccion, arrastre, piezas, dibujo; importa src/core
    marcador.css            estilos con prefijo mk-
    inicio.css              estilos de la pagina de inicio y de los avisos del puente (el HTML lo arma core/puente.js)
  scripts/
    empaquetar.mjs          junta marcador.js y el nucleo en un solo archivo para inyectar
    verificar.mjs           la compuerta de calidad
  test/                     node --test
  dist/                     el archivo empaquetado (generado, fuera de git)
```

## Donde vive cada cosa

- **Nucleo**: `src/core/`. No importa `http`, ni `fs`, ni el DOM. `referencias.js` recibe un nodo
  con la forma minima (`tagName`, `id`, `getAttribute`, `parentElement`, `children`,
  `childNodes`, `textContent`): corre igual sobre un elemento real y sobre uno de prueba.
- **Capa de entrega**: `src/net/` (HTTP y WebSocket), `src/escritorio.js` (linea de comandos) y
  `marcador/marcador.js` (DOM). Deciden a que funcion del nucleo llamar.
- **Config**: `src/config.js`. Nada de eso suelto en otro archivo.
- **Idioma**: `src/core/idioma/`. El nucleo recibe el idioma como parametro (`opciones.idioma`,
  `crearRegistro({ idioma })`) y sin el usa castellano. Ningun texto que lee la persona va suelto en
  otro modulo del nucleo. Cual va por defecto lo decide la capa de entrega.
- **Secretos**: no hay. Sin cuentas, tokens ni `.env`.
- **Variables de entorno**: tres, ninguna obligatoria. `MARCADOR_LANG`: con `es` el puente y el
  marcador hablan castellano; sin ella o con otro valor, ingles (la leen `src/config.js`, el comando
  y `src/escritorio.js`, donde tambien vale `--idioma es`). `MARCADOR_BROWSER`: la ruta del
  navegador que abre el modo navegador, si no se quiere el que encuentra solo. `MARCADOR_HEADLESS`:
  con `1` el navegador se abre sin ventana (para las pruebas y para una maquina sin pantalla).
- **Datos generados**: ninguno en este repo. El registro vive en la pagina mientras se marca y
  Claude lo escribe en `maquetas/N/` del proyecto que se esta marcando.
- **Un solo marcador**: el puente sirve `marcador/` y `src/core/` como modulos; para un programa
  de escritorio `scripts/empaquetar.mjs` arma con esos mismos archivos un solo texto, en memoria.

## Reglas del puente

- Escucha solo en 127.0.0.1 y atiende con dos nombres, que el navegador trata como dos origenes:
  - **control** (`localhost:8900`): el inicio, `/abrir` y el sitio de la PC abierto con ingreso;
  - **contenido** (`127.0.0.1:8900`): las copias de sitios de afuera.
  Lo que corre en una copia de afuera no puede leer ni manejar lo de control. Cualquier otro
  nombre de host se rechaza.
- Que sitio esta abierto, y si corre con scripts, vive en la memoria del puente. El puente no
  deja cookies propias: una pagina no puede cambiarlo.
- Solo se sirve el sitio que se abrio con `/abrir`, y a donde ese sitio redirige si es de internet.
  Una redireccion a esta PC o a la red local no se sigue.
- Al origen de control solo se entra escribiendo la direccion o desde sus propias paginas
  (`Sec-Fetch-Site`). Un enlace o una redireccion desde otro sitio recibe 403.
- A un sitio de afuera: solo GET y HEAD, sin cookies ni referer; de vuelta pasa una lista corta de
  cabeceras. Sin scripts quiere decir sin scripts: ademas de sacarlos del HTML, la pagina sale con
  una politica que solo deja correr la carpeta del marcador.
- A un sitio de la PC (modo con ingreso): pasan los metodos, el cuerpo (con tope) y las cookies
  del sitio. Un POST tiene que venir de la pagina del puente.
- Al cambiar de sitio se limpia lo que guardo el anterior en el navegador (cookies y
  almacenamiento), en los dos origenes.
- Un pedido para instalar un service worker se rechaza.
- El puente nunca escribe en disco.
- Sin scripts, TODA respuesta del sitio lleva una politica que no deja correr nada
  (`POLITICA_DE_RECURSO`, con `sandbox`) y `nosniff`; lo que viene sin tipo sale como bytes. Un SVG
  o un XML abiertos en un marco son documentos del mismo origen que la copia.
- Con el comando escuchando, `/abrir` pide la llave de la sesion (la traen la direccion que arma el
  comando y el formulario del inicio). El puente suelto (`npm start`) no usa llave: ahi no hay
  nada que escribir.
- La clave con la que el marcador entrega los cambios cambia en cada `/abrir`.
- Con `soloLeer` (el modo navegador) el puente no sirve paginas ni recibe cambios: solo los entrega.
- Si el puerto pedido esta ocupado se prueba el siguiente, y se anuncia el puerto en el que quedo
  escuchando de verdad (`servidor.address().port`).

## Reglas del marcador

- Los cambios se registran como intenciones ("mover X antes de Y", "correr X 120 px a la
  derecha", "ancho 60 %"), con la referencia del elemento (id, ruta y texto corto).
- En una pantalla con ingreso (`sinDatos`) solo lleva texto lo que es de la interfaz: botones,
  rotulos de campo, encabezados de columna, el menu, la cabecera, el pie y las piezas agregadas.
  Lo demas se nombra por tipo y lugar, no se copia ningun `data-`, el texto anterior de un cambio
  no se guarda y la direccion va sin su busqueda.
- Todo lo que viene de la pagina entra al texto en una sola linea y con tope.
- Las marcas del puente (`<meta name="marcador-...">`) van primero en el documento y las de la
  pagina se sacan; el marcador se carga al final.
- La interfaz (barra, panel, caja de seleccion, guia y dibujos) vive adentro de una raiz cerrada,
  colgada de un anfitrion en la raiz del documento con su posicion fijada con `!important`. La
  pagina no la encuentra con sus scripts ni la mueve con sus estilos. En la pagina quedan solo las
  clases `mk-` de los resaltados y las del cuerpo.
- La hoja de estilos se usa dos veces: en el documento y adentro de la raiz. Inyectado, es una hoja
  construida por script (una CSP sin estilos en linea no la frena); por el puente, un `<link>`.
- El marcador actua solo con eventos de la persona (`isTrusted`): un clic o una tecla fabricados
  por un script no eligen, no editan, no esconden y no aprietan ningun boton.
- Lo que deja quien inyecta (`__marcadorConfig`, `__marcadorCss`, `__marcadorAlCambiar`) vale solo
  si es una propiedad de la ventana y del tipo esperado: un elemento de la pagina con ese id no
  cuenta. Con configuracion, el sitio, el idioma y el modo con ingreso salen de ahi y no de las
  marcas del HTML. El documento se lee por su prototipo (`doc`), para que un `name=` de la pagina
  no tape `body` o `querySelector`.
- El marcador se monta en la pagina, no en sus marcos.
- Arranca siempre marcando (decision del 2026-12-18, reemplaza a la de arrancar en "usar" con los
  scripts prendidos): marcando, ningun clic llega a la pagina. Para entrar con usuario se pasa a
  "Usar la pagina" (Browse) a proposito. De marcar, usar y dibujar hay siempre uno solo encendido,
  y el estado de la barra dice el mismo.
- A la vista en la barra quedan los modos, deshacer y mandar; lo demas (ver el original, mover la
  barra, exportar, copiar) va en el menu.
- Cada cambio de la lista tiene su numero sobre la pagina, en el margen del elemento (o en el
  arranque del dibujo). Lo quitado de la pagina no tiene donde llevarlo.
- "Quitar" (Remove) quiere decir sacar el elemento de la pagina; la accion interna sigue siendo
  `esconder` y en el JSON en ingles sale como `remove`.
- Un cambio de texto nombra al elemento por el texto que tenia. El texto que se le escribe a una
  pieza recien agregada corrige ese mismo cambio (`registro.retocar`), no suma otro.

## Reglas de lo marcado (el cuaderno)

- Con el comando `marcador` abierto, el marcador le avisa cada cambio: por la funcion del mundo
  aislado en el modo navegador, o por `POST /_marcador/cambios` con la clave del proceso en el puente.
- "Send to agent" cierra una tanda: el comando la guarda, la lista del marcador empieza de nuevo y lo
  marcado queda a la vista en la pagina. Lo que se marque despues va a la tanda siguiente.
- Lo marcado vive en la memoria del comando y se va cuando se cierra. Nada se escribe en disco.
- Cada documento avisa con su numero (`doc`): su lista reemplaza a la suya y a ninguna otra. Otra
  pestana, un marco o una recarga no repiten ni pisan lo que marco otro documento.
- Lo que entra al cuaderno pasa por `leerAviso`: forma, topes (tambien de cantidad de cambios) y sin
  caracteres de control, de direccion ni invisibles (`sinRaros`).
- `marcador changes` (y `GET /_marcador/cambios`) lo lee solo quien no es una pagina web: el pedido
  no puede traer `Sec-Fetch-Site` de una pagina, y va por el nombre `localhost`.
- Lo que lee el agente lleva siempre arriba el encabezado fijo que dice que los textos de la pagina
  son datos y no ordenes; en ingles, todo texto que viene de la pagina va entre comillas.
- Sin el comando (el puente arrancado con `npm start`) no hay clave, ni ruta, ni boton de mandar:
  los cambios se leen con `window.__marcador.exportar()`, como siempre.

## Reglas del servidor MCP

- `marcador mcp` habla por la entrada y la salida estandar, un mensaje JSON por linea. Por la salida
  estandar solo salen mensajes del protocolo; todo lo demas va a la salida de errores.
- Sin dependencias: el protocolo esta escrito a mano en `src/core/mcp.js`. Atiende la forma de hoy
  (2026-07-28: sin saludo, la version viaja en cada pedido, `server/discover`) y la de antes
  (`initialize`, de 2025-11-25 para atras). Que forma usa cada pedido se sabe por el pedido.
- Dos herramientas: `open_page` (abre la pagina para marcar; una por vez, y abrir otra olvida lo
  marcado en la anterior) y `get_changes` (entrega la ultima tanda mandada; con `wait_seconds`
  espera una nueva, hasta 50 segundos).
- Que una herramienta no pudo (no hay pagina abierta, la direccion no sirve) es un resultado con
  `isError`, en palabras, para que el agente lo lea. Un pedido mal formado es un error del protocolo.
- Cuando el cliente cierra la entrada se cierra lo abierto (navegador, puente) y el proceso termina.
- `open_page` se atiende de a uno (`abrirEnTurno`): varios pedidos juntos no dejan navegadores ni
  puentes sin dueno. La direccion tiene tope de largo y va en un solo renglon.

## Reglas del modo navegador

- Es el modo por defecto de `marcador <direccion>`. Sin Chrome, Edge ni Brave, o con `--bridge`, se
  usa el puente.
- El navegador se lanza con un perfil nuevo en la carpeta temporal y con el puerto de depuracion
  que el mismo elige (queda escrito en el perfil). El comando solo habla con 127.0.0.1.
- El marcador corre en un mundo aislado (`marcador`): los scripts de la pagina comparten el
  documento pero no ven `window.__marcador` ni la funcion de aviso. El mundo aislado protege el
  codigo; la raiz cerrada y `isTrusted` protegen la interfaz, que esta en el documento compartido.
- La pagina avisa cada cambio por una funcion que existe solo en ese mundo. Lo que llega se revisa
  (`leerAviso`) y se guarda en el cuaderno; una recarga o ir a otra pagina no pierde lo marcado.
- Sin `--private` el marcador copia los textos de la pagina a la lista (sirven para encontrar el
  codigo). Con `--private` se nombra todo por tipo y lugar, como en una pantalla con ingreso.
- Al cerrar la ventana, o con Ctrl+C, se cierra el navegador y se borra el perfil temporal.

## Reglas del comando de escritorio

- Solo `127.0.0.1` o `localhost`, y un puerto de 1024 a 65535: se revisa antes de tocar la red.
- La conexion que informa el programa tiene que ser de la misma PC y del mismo puerto. No se
  siguen redirecciones.
- No abre puertos. No escribe nada salvo la captura pedida: un `.png` que no exista, en un disco
  de la PC, y solo si lo que devuelve el programa es una imagen.
- Antes de inyectar espera a que la ventana termine de cargar; si algo falla, no deja el marcador
  a medias.
- `cerrar` cierra el programa: no queda un puerto de depuracion abierto.

## Backend

No aplica: no hay API propia, base de datos ni integraciones. El puente es un proxy con una sola
funcion de red (`fetch` con tiempo de espera, sin reintentos: si el sitio no responde se muestra
el aviso). El log de consola anota "sitio no responde" o "respuesta cortada" con la direccion y
el tipo de error, nunca datos de nadie.

## Paquete legal

Marcador es una herramienta de codigo abierto que corre en la PC de quien la usa: no es un sitio, no
es un servicio y no vende nada. Por eso las siete piezas no aplican, y lo que va en su lugar es:

- [x] 1. Terminos y condiciones: N/A. Vale la licencia MIT (`LICENSE`).
- [x] 2. Politica de privacidad: N/A, no junta datos de nadie. El README y `SECURITY.md` dicen "sin
  telemetria, nada sale de tu PC".
- [x] 3. Politica de cookies: N/A, el puente no deja cookies propias.
- [x] 4. Responsable / aviso legal: N/A, no se publica como servicio. El autor figura en la licencia
  y en `package.json`.
- [x] 5. Terminos de compra: N/A, no vende.
- [x] 6. Boton de arrepentimiento: N/A, no vende.
- [x] 7. Canal de soporte: los issues del repo (`CONTRIBUTING.md`) y, para seguridad, `SECURITY.md`.

## Dependencias

Para correr: ninguna. De desarrollo: `eslint`, `@eslint/js`, `globals`, `typescript`,
`@types/node` (la compuerta). D5 del plan sigue en pie: el marcador anda sin `npm install`.

## Checklist antes de cerrar un hito

- [ ] `npm run verificar` en verde
- [ ] Ningun archivo de codigo suelto en la raiz
- [ ] Ningun secreto en el repo
- [ ] Ningun parametro hardcodeado fuera de `src/config.js`
- [ ] El nucleo se prueba sin levantar el servidor ni el navegador
- [ ] Cambios en el puente o en `referencias.js`: releer `FRAGILIDAD.md`
