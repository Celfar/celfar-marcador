# Fragilidad de Celfar Marcador

Que parte se rompe facil y con que cambio concreto. Al dia el 2026-12-10. Antes de tocar algo de
esta lista, leer el renglon entero.

## 1. `marcador/marcador.js` (unas 1.400 lineas, el archivo mas tocado)

Es el unico archivo sin tests propios: se prueba en el navegador. Lo que se rompe sin aviso:

- **Orden de los escuchas.** Los de `pointerdown`, `mousedown`, `click`, `focusin` y las teclas
  van en fase de captura y preguntan por `marcando()`, `estado.herramienta` y `estado.editando`.
  Agregar un escucha sin esas tres preguntas hace que una tecla le llegue a la pagina o que un
  clic del modo "Usar la pagina" se lo quede el marcador.
- **`esDelMarcador`.** Si se agrega un elemento propio al DOM y no se suma su id a ese selector,
  el marcador se selecciona a si mismo.
- **`calcularDestino`.** Decide si soltar algo cambia el orden o lo corre libre. Soltar en un
  lugar vacio de una caja que ya contiene al elemento tiene que devolver `null` (correr libre).
  Si vuelve a devolver un destino, mover "no hace nada" a la vista (paso el 2026-11-19).
- **`registrar` y las acciones.** Cada cambio guarda su `deshacer` y su `rehacer`. Un cambio nuevo
  que toque el estilo en linea tiene que guardar el valor anterior con su prioridad, o "Como
  estaba" deja la pagina a medias.
- **Partirlo** es deuda anotada: por responsabilidad saldrian `seleccion`, `arrastre`, `piezas`,
  `dibujo` y `panel`. Hoy no se parte porque el empaquetado lo junta igual y no hay tests del DOM.

### La interfaz vive en una raiz cerrada (auditoria 2026-12-18)

- **Todo lo que se dibuja se cuelga de `marco`**, nunca de `document.body`. Un boton colgado del
  cuerpo vuelve a quedar al alcance de los scripts y los estilos de la pagina.
- **Los estados van con `claseDeEstado`**, que los anota en `marco` (para la barra y el panel) y en
  el cuerpo (para los resaltados). Con `body.classList` a secas, la barra arriba o el panel a la
  izquierda dejan de moverse.
- **Desde afuera de la raiz, lo de adentro se ve como el anfitrion.** En los avisos del documento
  `e.target` es `anfitrion`; el campo con el foco se le pide a `raiz.activeElement`. `esDelMarcador`
  depende de eso.
- **`isTrusted` en todo lo que actua.** Un aviso nuevo que elija, edite, esconda o mande tiene que
  mirarlo. Bloquear (`preventDefault`) se puede hacer con cualquier evento.
- **Se usa `doc`, no `document`.** `document.body` o `document.querySelector` los puede tapar la
  pagina con un `name=`.
- **Los tests llegan a la interfaz por `window.__marcador.interfaz`**, que existe solo si quien
  inyecta pide `pruebas`, y aprietan los botones con el mouse de verdad (`Input.dispatchMouseEvent`):
  un `.click()` no aprieta nada.
- **Los numeros sobre la pagina salen de `cambio.elemento.nodo`**, una propiedad que `elementoDe`
  agrega sin contarla entre los datos (no viaja en el JSON). Un cambio registrado con un elemento
  armado a mano, sin pasar por `elementoDe`, no tiene numero. Los de un dibujo salen de `d.cambio`.
- **El numero es el lugar en la lista** (`i + 1`), el mismo que el `value` de cada renglon. Si la
  lista deja de mostrarse en orden, los numeros de la pagina dejan de coincidir.
- **La barra va un punto de z-index por encima del panel**: el menu y el aviso de mandar se abren
  hacia arriba, encima del panel. Igualarlos los vuelve a tapar.
- **El boton de mandar dice "Sent" dos segundos.** Un test que lo busca por su nombre justo despues
  de mandar tiene que esperar a que vuelva.
- **Un `.mk-` nuevo en el CSS**: si es de la interfaz, el selector no puede empezar por `body`
  (adentro de la raiz no hay cuerpo); si es un resaltado de la pagina, no puede depender de `#mk-marco`.

## 2. Que es un dato (`src/core/referencias.js`)

`esDato` y `esDeLaInterfaz` deciden que texto puede salir de una pantalla con ingreso. La regla es
una lista cerrada de lo que SI lleva texto. Se rompe la privacidad si:

- se agrega una etiqueta a `ROTULOS` o a `NAVEGACION` sin pensar si puede traer un nombre;
- una funcion nueva lee `textContent`, `alt` o un `data-` sin pasar por `esDato`;
- `nombreDeContenedor` vuelve a usar el titulo de adentro con `sinDatos`.

Los tests de `test/referencias-datos.test.js` cubren los casos conocidos (celda, campo, parrafo,
bloque, subtitulo, enlace, foto, tarjeta, rotulo con selector). Un caso nuevo lleva su test.

## 3. El puente (`src/net/servidor.js`)

- **Los dos origenes.** `hostControl` y `hostContenido` tienen que ser dos nombres distintos para
  el navegador. Si se igualan, una copia de afuera con scripts vuelve a poder manejar el puente.
- **`abierto` en memoria.** Es un solo sitio a la vez, para todas las pestanas. Abrir otro sitio
  en otra pestana deja a la primera sin su sitio (da 403): es lo esperado.
- **El orden en `manejar`.** Host, service worker, archivos del marcador, y recien despues la
  separacion por origen y el control de `Sec-Fetch-Site`. Mover el control de origen debajo de
  una ruta la deja sin proteccion.
- **Redirecciones.** Solo `esPublico` puede sumar un origen a `abierto.origenes`.
- **Cabeceras.** De afuera pasa una lista corta (`CABECERAS_DE_AFUERA`). Si un sitio de afuera "no
  anda" por una cabecera que falta, se agrega esa sola, nunca se vuelve a "todas menos algunas".
- **La politica sin scripts va en toda respuesta**, no solo en las paginas. Si un sitio de afuera
  "no muestra" un recurso por `nosniff` o por `sandbox`, no se saca la cabecera: se mira que tipo
  manda el sitio.
- **La llave de `/abrir`** existe solo con el comando. Sacarla vuelve a dejar que un enlace de afuera
  abra una pagina con scripts y con la clave de escritura.
- **`soloLeer`** lo prende `abrirMarcado` en el modo navegador y lo apaga si termina usando el
  puente. Va despues de la ruta de cambios en `manejar`: mas arriba, `marcador changes` deja de andar.
- **`escuchar`** devuelve `servidor.address().port`. Con el puerto pedido, el comando anuncia la
  direccion de otro programa.

## 4. El filtro de scripts por expresiones regulares (`src/core/puente.js`)

`SCRIPTS` y `HANDLERS` no son una barrera: se saltean con HTML mal formado. La barrera es la
cabecera `Content-Security-Policy` que pone el servidor con los scripts apagados. No sacar esa
cabecera pensando que el filtro alcanza.

## 5. El empaquetado (`scripts/empaquetar.mjs`)

Junta modulos sacandoles `import` y `export` con expresiones regulares. Se rompe con:

- un `export { a, b }` o un `export default` (corta con error, no genera un archivo roto);
- dos modulos con el mismo nombre de nivel superior (corta con error);
- un `await` de nivel superior en un modulo (el paquete es una funcion comun).

## 6. Los idiomas (`src/core/idioma/`)

- **Las dos listas tienen que tener lo mismo.** Una clave que esta en `es.js` y falta en `en.js` es
  un `undefined` en la lista de cambios. `test/idioma.test.js` compara las claves y el tipo de cada
  valor; una frase nueva se agrega en los dos archivos en el mismo commit.
- **`tipo` es un identificador, no un texto.** `tipoDe` devuelve siempre el identificador en
  castellano (`boton`, `tarjeta`) y las reglas (`CON_COMILLAS`, `CONTENEDORES`) comparan contra el.
  Lo que se muestra sale de `idioma.tipos[tipo]`. Comparar contra el texto mostrado rompe el ingles.
- **El nombre se arma al marcar.** Queda guardado en el registro con el idioma de ese momento: cambiar
  de idioma a mitad de una sesion mezclaria nombres en los dos.
- **El JSON en ingles traduce por tabla.** Una clave nueva del registro que no este en
  `EN.json.claves` sale en castellano. Los valores se traducen solo en `accion`, `relacion`, `forma`
  y `pieza`: nunca agregar ahi un campo donde escribe la persona.
- **Nombres de nivel superior.** El empaquetado junta todos los modulos en un solo ambito: un
  auxiliar con el mismo nombre en `es.js` y en `en.js` (o en otro modulo) lo corta con error.

## 7. El comando (`src/cli.js`, `src/core/cli.js`, `src/core/errores.js`)

- **Un error nuevo lleva codigo.** `throw falla('codigo', datos)` y el texto en `es.js` y `en.js`
  (`cli.errores`). Un `new Error('texto')` suelto sale en castellano para todo el mundo.
- **El idioma del error se lee antes que el pedido** (`idiomaPedido`): si `leerComando` falla, todavia
  no devolvio el idioma. Sacar esa lectura previa hace que `--lang es` no valga para los errores.
- **Los nombres del puente se arman despues de escuchar.** `hostControl` y `hostContenido` llevan el
  puerto que quedo libre; el puente los lee en cada pedido. Copiarlos a una constante antes de
  `listen` deja al puente rechazando todo cuando el 8900 estaba ocupado.
- **El navegador se abre sin consola** (`comandoParaAbrir`): la direccion va como argumento. Pasarla
  por una linea de comandos (`cmd /c start`) corta la direccion en el primer `&`.
- **Cerrar.** El test corta el proceso; el Ctrl+C de una consola de verdad no se probo.

## 8. El modo navegador (`src/core/navegador.js`, `src/net/navegador.js`)

- **El mundo aislado es la barrera.** El marcador y su aviso viven en el mundo `marcador`. Si
  `Page.addScriptToEvaluateOnNewDocument` pierde su `worldName`, o el aviso se agrega sin
  `executionContextName`, los scripts de la pagina pueden escribir la lista que lee el agente.
  `test/navegador-real.test.js` lo comprueba con un script de la pagina.
- **`leerAviso` no se saltea.** Todo lo que llega por el aviso pasa por ahi (forma y tope) antes de
  entrar al cuaderno.
- **El orden al conectar.** Primero `Runtime.enable` y el aviso, despues el script de cada pagina y
  recien al final `Page.navigate`: si se navega antes, la primera pagina queda sin marcador.
- **`contexto` sigue al documento.** Se actualiza con los avisos de contextos creados y destruidos;
  `evaluar` devuelve `undefined` mientras la pagina nueva todavia no tiene marcador.
- **Cortar el comando de golpe** (cerrar la consola, matar el proceso) no pasa por `cerrar()`: la
  ventana del navegador queda abierta y el perfil temporal sin borrar. Con Ctrl+C o cerrando la
  ventana se limpia todo.
- **Una sola pestana.** El marcador va en la pestana que abrio el comando; una pestana nueva no lo
  tiene. En una app de una sola pagina, ir a otra ruta no cambia la direccion anotada.
- **El aviso corre en cada refresco de la interfaz** (`avisarCambios` en `actualizarTodo`): compara una
  firma corta para no mandar dos veces lo mismo. Sacarla manda la lista entera en cada clic.

## 9. Lo marcado y el boton de mandar (`src/core/cuaderno.js`, la ruta de cambios, `mandarAlAgente`)

- **Mandar vacia la lista del marcador** (`registro.vaciar()` y `acciones.clear()`): despues de
  mandar no se puede deshacer ni ver "como estaba" lo ya mandado. Es a proposito; si se saca el
  vaciado, la tanda siguiente vuelve a traer los cambios viejos y el agente los aplica dos veces.
- **Los avisos salen en fila** (`colaDeAvisos`): si se mandan en paralelo, uno viejo puede llegar
  despues del de mandar y dejar en el cuaderno cambios que ya se entregaron.
- **`hayComando` decide si hay boton.** Depende de la clave que deja el puente o de la funcion que
  deja el modo navegador. Mostrar el boton sin comando vacia la lista sin que nadie la reciba.
- **La ruta de cambios va antes que los archivos del marcador** en `manejar`, y revisa ella misma
  quien pide. Escribir pide mismo origen y la clave; leer pide que no sea una pagina y el nombre
  `localhost`. Aflojar cualquiera de las dos deja que una pagina lea o escriba lo marcado.
- **En el puente con los scripts de la pagina prendidos** la pagina comparte mundo con el marcador y
  puede leer la clave: ahi lo marcado no esta protegido de la pagina (en el modo navegador si).
- **La primera carga tiene su propio tope** (60 segundos) y, si se pasa, la ventana queda abierta.

## 10. El servidor MCP (`src/core/mcp.js`, `src/mcp.js`)

- **Nada mas que el protocolo por la salida estandar.** Un `console.log` en cualquier cosa que corra
  dentro de `marcador mcp` (el puente, el modo navegador, un aviso) rompe al cliente. Lo que haya
  que decir va por `decir(...)` o por `registro(...)`, que escriben en la salida de errores.
- **Cada respuesta en una sola linea.** Sale de `JSON.stringify`, que escapa los saltos. Armar una
  respuesta a mano, o con sangria, la parte en varias lineas.
- **Las dos formas del protocolo conviven.** Un pedido con la version en `params._meta` es de hoy y
  su resultado lleva `resultType` y `_meta`; uno sin eso es de antes y no los lleva. La
  especificacion se leyo el 2026-12-18: cuando salga otra version, se suma a `VERSION_DE_HOY` o a
  `VERSIONES_DE_ANTES` con sus tests, no se reemplaza.
- **`entregada` separa lo nuevo de lo ya entregado.** `get_changes` espera una tanda con numero
  mayor; el cuaderno no reinicia la numeracion al vaciarse justamente por esto.
- **Una espera no frena lo demas.** Cada linea se atiende por su cuenta; si se pasan a atender en
  fila, un `get_changes` que espera deja al servidor sordo hasta 50 segundos.

## 11. Los modulos de los que cuelga todo

- **`src/core/idioma/es.js`** lo importan 13 archivos (es el idioma por defecto del nucleo) y
  **`src/core/errores.js`** 9. Un cambio en la forma del idioma (una seccion que se renombra, una
  frase que cambia de parametros) se propaga a todo: se cambia junto con `en.js` y con los tests.
- **`marcador/marcador.js`** paso las 1.500 lineas. Sigue sin partirse por lo mismo que antes: no
  hay tests del DOM. Lo nuevo (avisar, mandar, copiar) esta junto, al final de la parte de eventos.
- **Las herramientas de desarrollo** traen un aviso moderado de `npm audit` (minimatch, por eslint).
  No viajan en el paquete: el marcador corre sin dependencias. No se arregla con `--force`.

## 12. Lo que depende del entorno

- **Node 25 en Windows** se cae si se llama a `process.exit` con conexiones cerrandose: el comando
  de escritorio usa `process.exitCode`.
- **El programa de escritorio recien abierto** tarda en cargar: `inyectar` espera hasta 6 segundos.
- **`Clear-Site-Data`** depende del navegador: por eso al cambiar de sitio tambien se vencen a mano
  las cookies que llegaron en el pedido.
