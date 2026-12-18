// Cliente del marcador: se inyecta en la copia del sitio que sirve el puente.
// Dibuja la barra, el panel y la caja de seleccion; traduce lo que hace la persona a cambios del
// registro (src/core/registro.js) y sabe deshacerlos. No toca el sitio real.

import { referencia, nombreLegible, tipoDe, esDato, esTextoDePantalla, colapsar } from './core/referencias.js'
import { crearRegistro, describir } from './core/registro.js'
import { piezasEn, arbolDe, lugaresPara, datosDeAgregado } from './core/piezas.js'
import {
  anclar, desanclar, simplificar, rectDeCaja, fraccionCubierta, puntaDeFlecha,
  datosDeFlecha, datosDeCaja, datosDeTrazo, datosDeNota,
} from './core/dibujo.js'
import { limpiarNota, unaLinea } from './core/texto.js'
import { idiomaDe } from './core/idioma/index.js'
import { conEncabezado } from './core/cuaderno.js'

// Inyectado desde afuera (programa de escritorio, src/escritorio.js) trae su configuracion en
// window.__marcadorConfig y sus estilos en window.__marcadorCss. Servido por el puente, las lee del HTML.
const ventana = /** @type {any} */ (window)

/**
 * Lo que dejo en la ventana quien inyecta el marcador, si es del tipo esperado. Un elemento de la
 * pagina con ese id (<a id="__marcadorConfig">) tambien aparece como window.__marcadorConfig, pero
 * no es una propiedad de la ventana: no cuenta.
 */
function dejado(nombre, tipo) {
  if (!Object.prototype.hasOwnProperty.call(ventana, nombre)) return null
  const valor = ventana[nombre]
  if (typeof valor !== tipo || valor === null) return null
  if (tipo === 'object' && Object.prototype.toString.call(valor) !== '[object Object]') return null
  return valor
}

const config = dejado('__marcadorConfig', 'object')
const cssInyectado = dejado('__marcadorCss', 'string')
const alCambiarDeAfuera = dejado('__marcadorAlCambiar', 'function')

// El documento, leido por su prototipo: un <img name="body"> o un <form name="querySelector"> de la
// pagina tapan esos nombres en document, y con eso el marcador no arrancaba.
const protoDoc = Object.getPrototypeOf(document)
const doc = /** @type {Document} */ (/** @type {any} */ (new Proxy({}, {
  get(_, nombre) {
    if (!(nombre in protoDoc)) return /** @type {any} */ (document)[nombre]
    const valor = Reflect.get(protoDoc, nombre, document)
    return typeof valor === 'function' ? valor.bind(document) : valor
  },
  set(_, nombre, valor) {
    return Reflect.set(nombre in protoDoc ? protoDoc : document, nombre, valor, document)
  },
})))

// El marcador va en la pagina, no en sus marcos: un marco con otro marcador adentro avisaria por su cuenta.
const esLaPagina = ventana.top === ventana

/** La marca que el puente deja en el HTML: <meta name="marcador-nombre">. */
const metaDe = (nombre) => /** @type {HTMLMetaElement | null} */ (doc.querySelector(`meta[name="marcador-${nombre}"]`))

// La barra, el panel, la caja de seleccion y los dibujos viven adentro de una raiz cerrada. La pagina
// comparte el documento con el marcador: asi sus scripts no encuentran la interfaz (no pueden apretar
// "Send to agent" ni escribir una nota) y sus estilos no la mueven, la agrandan ni la tapan.
// Lo que se le fija al anfitrion va con !important y por CSSOM (una CSP sin estilos en linea no lo frena).
const anfitrion = doc.createElement('div')
for (const [nombre, valor] of [['all', 'initial'], ['position', 'fixed'], ['top', '0'], ['left', '0'], ['width', '0'], ['height', '0'], ['z-index', '2147483647'], ['display', 'block']]) {
  anfitrion.style.setProperty(nombre, valor, 'important')
}
const raiz = anfitrion.attachShadow({ mode: 'closed' })
const marco = doc.createElement('div')
marco.id = 'mk-marco'
raiz.append(marco)

// Los estilos van dos veces: en el documento (los resaltados sobre los elementos de la pagina) y en
// la raiz (la interfaz). Inyectado, con una hoja construida por script: la CSP de un programa que
// frena el estilo en linea no la frena (P23). Servido por el puente, con la hoja que el puente enlazo.
if (cssInyectado) {
  const hoja = new CSSStyleSheet()
  hoja.replaceSync(cssInyectado)
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, hoja]
  raiz.adoptedStyleSheets = [hoja]
} else {
  const enlace = doc.createElement('link')
  enlace.rel = 'stylesheet'
  enlace.href = /** @type {HTMLLinkElement | null} */ (doc.querySelector('link[rel="stylesheet"][href$="/marcador.css"]'))?.href || '/_marcador/marcador.css'
  // Hasta que cargue, la interfaz no se muestra a medio vestir.
  marco.hidden = true
  const mostrar = () => { marco.hidden = false }
  enlace.addEventListener('load', mostrar)
  enlace.addEventListener('error', mostrar)
  raiz.prepend(enlace)
}

// Con configuracion (el marcador inyectado) todo sale de ahi: las marcas del HTML las puede escribir la pagina.
const sitio = (config ? typeof config.sitio === 'string' && config.sitio : metaDe('sitio')?.content) || location.origin
const paginaCompleta = config?.pagina || sitio + location.pathname.replace(/^\/s\/https?\/[^/]+/, '') + location.search
const hostSitio = sitio.replace(/^https?:\/\//, '').replace(/^file:\/\/\/?/, '') || 'programa'

// El puente avisa con dos marcas si la pagina corre con sus scripts y si tiene ingreso (sitio de la PC).
const marca = (nombre) => (config ? config[nombre] === true : metaDe(nombre)?.content === '1')
const conIngreso = marca('ingreso')
// En una pagina con ingreso hay datos de personas en pantalla: el registro no los copia (R28).
// El idioma lo dice quien inyecta (la configuracion) o el puente (una marca en el HTML). Sin eso, ingles.
const idioma = idiomaDe((config ? config.idioma : metaDe('idioma')?.content) || 'en')
const T = idioma.ui
const SIN_DATOS = { sinDatos: conIngreso, idioma }
// Tampoco la busqueda de la direccion (?buscar=un+nombre): con ingreso la pagina se anota sin ella.
const paginaOriginal = unaLinea(conIngreso ? paginaCompleta.replace(/\?[^#]*/, '') : paginaCompleta, 500)

// Hay un comando escuchando cuando alguien dejo por donde avisarle: el modo navegador deja
// window.__marcadorAlCambiar y el puente arrancado por el comando deja una clave en el HTML.
// Sin comando (el marcador servido a mano) no hay boton de mandar: los cambios se leen con exportar().
const claveDelPuente = config ? '' : metaDe('clave')?.content || ''
const hayComando = Boolean(alCambiarDeAfuera) || Boolean(claveDelPuente)

// El numero de este documento: el comando lo usa para saber de que pagina es cada lista.
const numeroDeDocumento = Array.from(ventana.crypto?.getRandomValues?.(new Uint8Array(12)) || [], (b) => Number(b).toString(16).padStart(2, '0')).join('')

const registro = crearRegistro({ idioma })
const acciones = new Map() // n del cambio -> { deshacer, rehacer }
const estado = {
  // 'marcar': el marcador se queda con clics, teclas y envios. 'usar': la pagina anda y el marcador se corre.
  // Arranca siempre marcando: quien abre el marcador quiere marcar, y marcando ningun clic llega a la
  // pagina. Para entrar con usuario se pasa a "usar" a proposito.
  modo: 'marcar',
  enviados: [], // las tandas ya mandadas: { hora, frases }
  seleccionado: null,
  paleta: false, // la paleta de piezas esta abierta
  herramienta: null, // lapiz, caja, flecha o nota mientras se dibuja; null si no
  pendiente: null, // el dibujo recien hecho, a la espera de su nota
  donde: 'despues', // donde va la pieza respecto de lo seleccionado: antes, despues o dentro
  editando: null,
  comoEstaba: false,
  guardado: true,
  aviso: '', // lo ultimo que se le dijo a la persona en el panel (mandado, copiado, no se pudo)
  avisoCon: 0, // cuantos cambios habia cuando se dijo: con otro numero el aviso ya no vale
}

// ---------- utilidades de DOM ----------

function crear(etiqueta, clase, texto) {
  const el = doc.createElement(etiqueta)
  if (clase) el.className = clase
  if (texto !== undefined) el.textContent = texto
  return el
}

/** true si el elemento es la interfaz del marcador. Desde afuera de la raiz, todo lo de adentro se ve como el anfitrion. */
function esDelMarcador(el) {
  return !!el && (el === anfitrion || raiz.contains(el))
}

/**
 * Un estado de la interfaz (la barra arriba, el panel a la izquierda, viendo el original) se anota en
 * el marco del marcador, para la barra y el panel, y en el cuerpo de la pagina, para sus resaltados.
 * Sin activo, lo cambia. Devuelve como quedo.
 */
function claseDeEstado(nombre, activo) {
  const quedo = marco.classList.toggle(nombre, activo)
  doc.body.classList.toggle(nombre, quedo)
  return quedo
}

function marcando() {
  return estado.modo === 'marcar'
}

function cambiarModo(modo) {
  if (modo === estado.modo) return
  terminarEdicion()
  if (modo === 'usar') apagarDibujo()
  estado.modo = modo
  doc.querySelectorAll('.mk-hover').forEach((h) => h.classList.remove('mk-hover'))
  if (modo === 'usar') seleccionar(null)
  else soltarFocoDeLaPagina()
  actualizarTodo()
}

/** Marcando, ningun campo de la pagina conserva el foco: asi lo que se teclea no le llega. */
function soltarFocoDeLaPagina() {
  const activo = /** @type {HTMLElement | null} */ (doc.activeElement)
  if (activo && activo !== doc.body && !esDelMarcador(activo) && !activo.isContentEditable) activo.blur()
}

const INLINE_DE_TEXTO = new Set(['B', 'STRONG', 'EM', 'I', 'U', 'S', 'SMALL', 'MARK', 'SUB', 'SUP', 'CODE', 'ABBR', 'TIME', 'WBR', 'BR'])

/** El elemento que tiene sentido seleccionar a partir de lo que se clickeo. */
function elementoUtil(objetivo) {
  let el = objetivo
  if (!el || el.nodeType !== 1) return null
  if (el.closest('svg')) el = el.closest('svg')
  while (el && el.parentElement && INLINE_DE_TEXTO.has(el.tagName)) el = el.parentElement
  if (!el || el === doc.documentElement || el === doc.body) return null
  return el
}

function elementoDe(el) {
  const elemento = { referencia: referencia(el, SIN_DATOS), nombre: nombreDe(el) }
  // El nodo va aparte y no se cuenta entre los datos: sirve para ponerle su numero en la pagina, no viaja en la lista.
  Object.defineProperty(elemento, 'nodo', { value: el, enumerable: false })
  return elemento
}

/** Como se llama un elemento en el panel y en el registro: lo mismo, para que la persona vea lo que recibe el asistente. */
function nombreDe(el) {
  return nombreLegible(el, SIN_DATOS)
}

// ---------- registro con deshacer ----------

/** Anota un cambio y guarda como deshacerlo y rehacerlo. */
function registrar(entrada, { deshacer, rehacer }) {
  const antesDe = registro.lista()
  const previo = antesDe[antesDe.length - 1]
  const cambio = registro.agregar(entrada)
  if (!cambio) {
    // Volvio al valor original: el cambio desaparece del registro.
    if (previo && registro.lista().length < antesDe.length) acciones.delete(previo.n)
  } else if (previo && cambio.n === previo.n) {
    acciones.set(cambio.n, { deshacer: acciones.get(cambio.n)?.deshacer || deshacer, rehacer })
  } else {
    acciones.set(cambio.n, { deshacer, rehacer })
  }
  estado.guardado = false
  actualizarTodo()
  return cambio
}

function deshacerUltimo() {
  if (estado.comoEstaba) return
  if (estado.pendiente) {
    cancelarPendiente()
    return
  }
  const cambio = registro.deshacer()
  if (!cambio) return
  acciones.get(cambio.n)?.deshacer()
  acciones.delete(cambio.n)
  estado.guardado = registro.vacio()
  actualizarTodo()
}

function alternarComoEstaba() {
  if (!estado.comoEstaba) apagarDibujo()
  const lista = registro.lista()
  if (!estado.comoEstaba) {
    for (let i = lista.length - 1; i >= 0; i--) acciones.get(lista[i].n)?.deshacer()
  } else {
    for (const c of lista) acciones.get(c.n)?.rehacer()
  }
  estado.comoEstaba = !estado.comoEstaba
  if (estado.comoEstaba) seleccionar(null)
  actualizarTodo()
}

// ---------- acciones sobre elementos ----------

function esconder(el, ocultar) {
  const previo = el.style.getPropertyValue('display')
  const prioridad = el.style.getPropertyPriority('display')
  const poner = (si) => {
    if (si) el.style.setProperty('display', 'none', 'important')
    else if (previo) el.style.setProperty('display', previo, prioridad)
    else el.style.removeProperty('display')
  }
  poner(ocultar)
  registrar(
    { elemento: elementoDe(el), accion: 'esconder', antes: !ocultar, despues: ocultar },
    { deshacer: () => poner(!ocultar), rehacer: () => poner(ocultar) },
  )
}

// Tope de un texto en el registro: alcanza para un parrafo y no deja pasar una pagina entera.
const TOPE_TEXTO = 600

function puedeEditarTexto(el) {
  if (!el) return false
  // Editar el texto de un dato lo copiaria al registro como el "antes". Un parrafo o un item de la
  // pantalla si se cambia: el registro guarda solo el texto nuevo.
  if (esDato(el, SIN_DATOS) && !esTextoDePantalla(el, SIN_DATOS)) return false
  const tag = el.tagName
  if (tag === 'IMG' || tag === 'SVG' || tag === 'VIDEO' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'PICTURE') return false
  const texto = (el.textContent || '').trim()
  if (!texto) return false
  return !Array.from(el.children).some((h) => !INLINE_DE_TEXTO.has(h.tagName) && h.tagName !== 'SPAN' && h.tagName !== 'A')
}

function empezarEdicion(el) {
  if (!puedeEditarTexto(el) || estado.comoEstaba) return
  terminarEdicion()
  // El elemento se nombra antes de editarlo: el agente lo busca en el codigo por el texto que tenia.
  estado.editando = { el, elemento: elementoDe(el), htmlAntes: el.innerHTML, textoAntes: colapsar(el.textContent), sinAntes: esTextoDePantalla(el, SIN_DATOS) }
  el.setAttribute('contenteditable', 'true')
  el.classList.add('mk-editando')
  el.focus()
  const sel = window.getSelection()
  if (sel) {
    const r = doc.createRange()
    r.selectNodeContents(el)
    sel.removeAllRanges()
    sel.addRange(r)
  }
  actualizarPanel()
}

function terminarEdicion(cancelar = false) {
  const ed = estado.editando
  if (!ed) return
  const { el, elemento, htmlAntes, textoAntes, sinAntes } = ed
  estado.editando = null
  el.removeAttribute('contenteditable')
  el.classList.remove('mk-editando')
  if (cancelar) {
    el.innerHTML = htmlAntes
    actualizarPanel()
    return
  }
  const htmlDespues = el.innerHTML
  const textoDespues = colapsar(el.textContent)
  if (textoDespues === textoAntes) {
    el.innerHTML = htmlAntes
    actualizarPanel()
    return
  }
  // El texto de una pieza recien agregada no es otro cambio: es la misma pieza, con su texto.
  const agregado = registro.lista().find((c) => c.n === agregados.get(el))
  if (agregado) {
    registro.retocar(agregado.n, { elemento: elementoDe(el), despues: { ...agregado.despues, texto: unaLinea(textoDespues, 80) } })
    estado.guardado = false
    actualizarTodo()
    return
  }
  registrar(
    { elemento, accion: 'texto', antes: sinAntes ? null : unaLinea(textoAntes, TOPE_TEXTO), despues: unaLinea(textoDespues, TOPE_TEXTO) },
    { deshacer: () => { el.innerHTML = htmlAntes }, rehacer: () => { el.innerHTML = htmlDespues } },
  )
}

// ---------- agregar piezas ----------

// Cada pieza agregada y el numero de su cambio: para corregirle el texto sin sumar otro cambio.
const agregados = new WeakMap()

function construir(arbol) {
  const el = doc.createElement(arbol.etiqueta)
  for (const [nombre, valor] of Object.entries(arbol.atributos)) el.setAttribute(nombre, valor)
  if (arbol.texto) el.textContent = arbol.texto
  for (const hijo of arbol.hijos) el.append(construir(hijo))
  return el
}

function lugaresDe(el) {
  return el ? lugaresPara(el.tagName) : { antes: false, despues: false, dentro: false }
}

/** Pone una pieza de la paleta antes, despues o dentro de lo seleccionado, y la deja lista para escribirle. */
function agregarPieza(piezaId, relacion) {
  const ref = estado.seleccionado
  if (!ref || !marcando() || estado.comoEstaba || !lugaresDe(ref)[relacion]) return
  // El objetivo se nombra antes de insertar: describe la pagina como estaba, no con la pieza ya puesta.
  const datos = datosDeAgregado(piezaId, relacion, elementoDe(ref), idioma)
  if (!datos) return
  terminarEdicion()
  const nuevo = construir(arbolDe(piezaId, idioma))
  nuevo.classList.add('mk-nuevo')
  const poner = () => {
    if (relacion === 'dentro') ref.append(nuevo)
    else ref.parentElement.insertBefore(nuevo, relacion === 'antes' ? ref : ref.nextSibling)
  }
  poner()
  const cambio = registrar(
    { elemento: elementoDe(nuevo), accion: 'agregar', antes: null, despues: datos },
    { deshacer: () => nuevo.remove(), rehacer: poner },
  )
  if (cambio) agregados.set(nuevo, cambio.n)
  // La paleta se cierra al agregar: queda a la vista la pieza nueva, lista para escribirle.
  estado.paleta = false
  seleccionar(nuevo)
  if (puedeEditarTexto(nuevo)) empezarEdicion(nuevo)
}

// ---------- dibujar encima ----------

const SVG = 'http://www.w3.org/2000/svg'
const ROSA = '#ff3d7f'
const MAXIMO_NOTA = 80
// Un dibujo: { forma, anclas: [{ el, fx, fy }], nota, pantalla, grupo }. Mientras se dibuja usa
// `pantalla` (puntos de la ventana); al terminar queda atado a los elementos que tiene abajo.
const dibujos = []
let trazo = null // el dibujo que se esta haciendo con el mouse: { d, x0, y0 }

function svg(etiqueta, atributos = {}) {
  const el = doc.createElementNS(SVG, etiqueta)
  for (const [nombre, valor] of Object.entries(atributos)) el.setAttribute(nombre, String(valor))
  return el
}

function elementoDeDibujo(el) {
  return el === doc.body ? { referencia: { ruta: 'body', texto: '' }, nombre: idioma.frases.laPagina } : elementoDe(el)
}

/** El elemento que queda abajo de un punto de la ventana (el cuerpo de la pagina si no hay nada util). */
function bajoElPunto(x, y) {
  const crudo = doc.elementFromPoint(x, y)
  if (!crudo || esDelMarcador(crudo)) return doc.body
  return elementoUtil(crudo) || doc.body
}

function anclaEn(el, punto) {
  return { el, ...anclar(el.getBoundingClientRect(), punto) }
}

/** El elemento mas chico, subiendo desde el que esta en el centro, que queda tapado en su mayor parte por la caja. */
function elementoDeLaCaja(a, b) {
  const caja = rectDeCaja(a, b)
  let n = bajoElPunto((a.x + b.x) / 2, (a.y + b.y) / 2)
  while (n && n !== doc.body) {
    if (fraccionCubierta(n.getBoundingClientRect(), caja) >= 0.7) return n
    n = n.parentElement
  }
  return doc.body
}

/** Los puntos de la ventana de un dibujo; null en cada uno si su elemento ya no esta o esta escondido. */
function puntosDe(d) {
  if (d.pantalla) return d.pantalla
  const rects = new Map()
  return d.anclas.map((a) => {
    if (!a.el.isConnected) return null
    if (!rects.has(a.el)) rects.set(a.el, a.el.getBoundingClientRect())
    const r = rects.get(a.el)
    return r.width || r.height ? desanclar(r, a) : null
  })
}

function agregarEtiqueta(grupo, texto, p) {
  const t = svg('text', { x: p.x + 8, y: Math.max(p.y - 8, 18), 'font-size': 13, 'font-family': 'system-ui, sans-serif', fill: '#15161a' })
  t.textContent = texto
  grupo.append(t)
  const m = t.getBBox()
  grupo.insertBefore(svg('rect', { x: m.x - 5, y: m.y - 3, width: m.width + 10, height: m.height + 6, rx: 3, fill: '#ffd23f', stroke: '#15161a', 'stroke-width': 1.5 }), t)
}

/** Dibuja de nuevo la forma, con los elementos donde estan ahora. */
function renderizar(d) {
  const g = d.grupo
  g.replaceChildren()
  const pts = puntosDe(d)
  if (!pts.length || pts.some((p) => !p)) {
    g.setAttribute('visibility', 'hidden')
    return
  }
  g.removeAttribute('visibility')
  const linea = { stroke: ROSA, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  let etiqueta = pts[pts.length - 1]
  if (d.forma === 'lapiz') {
    g.append(svg('polyline', { ...linea, points: pts.map((p) => `${p.x},${p.y}`).join(' ') }))
  } else if (d.forma === 'caja') {
    const r = rectDeCaja(pts[0], pts[1])
    g.append(svg('rect', { ...linea, x: r.x, y: r.y, width: r.ancho, height: r.alto, fill: 'rgba(255, 61, 127, .08)' }))
    etiqueta = { x: r.x, y: r.y }
  } else if (d.forma === 'flecha') {
    g.append(svg('line', { ...linea, x1: pts[0].x, y1: pts[0].y, x2: pts[1].x, y2: pts[1].y }))
    const punta = puntaDeFlecha(pts[0], pts[1], 16)
    if (punta) g.append(svg('polyline', { ...linea, points: `${punta.izquierda.x},${punta.izquierda.y} ${pts[1].x},${pts[1].y} ${punta.derecha.x},${punta.derecha.y}` }))
  }
  if (d.nota || d.forma === 'nota') agregarEtiqueta(g, d.nota || '...', etiqueta)
}

/** Vuelve a poner cada dibujo sobre su elemento (despues de un scroll, un cambio de ancho o un cambio de la pagina). */
function reubicarDibujos() {
  for (const d of dibujos) renderizar(d)
}

function nuevoDibujo(forma) {
  const d = { forma, anclas: [], nota: '', pantalla: null, grupo: svg('g') }
  ponerEnAire(d)
  return d
}

function ponerEnAire(d) {
  if (!dibujos.includes(d)) dibujos.push(d)
  ui.capa.append(d.grupo)
  renderizar(d)
}

function quitarDelAire(d) {
  d.grupo.remove()
  const i = dibujos.indexOf(d)
  if (i >= 0) dibujos.splice(i, 1)
}

function anclarDibujo(d) {
  const p = d.pantalla
  const a = p[0]
  const b = p[p.length - 1]
  if (d.forma === 'flecha') d.anclas = [anclaEn(bajoElPunto(a.x, a.y), a), anclaEn(bajoElPunto(b.x, b.y), b)]
  else if (d.forma === 'caja') {
    const el = elementoDeLaCaja(a, b)
    d.anclas = [anclaEn(el, a), anclaEn(el, b)]
  } else {
    const el = bajoElPunto(a.x, a.y)
    d.anclas = simplificar(p, 4, 60).map((pt) => anclaEn(el, pt))
  }
  d.pantalla = null
}

function datosDe(d) {
  const [a, b] = d.anclas
  if (d.forma === 'flecha') return datosDeFlecha(a, elementoDeDibujo(b.el), b, d.nota, idioma, a.el === b.el)
  if (d.forma === 'caja') return datosDeCaja(a, b, d.nota, idioma)
  if (d.forma === 'nota') return datosDeNota(a, d.nota, idioma)
  return datosDeTrazo(d.anclas, d.nota, idioma)
}

function ponerPendiente(d) {
  estado.pendiente = d
  renderizar(d)
  actualizarPanel()
  ui.dibujoNota.value = d.nota
  ui.dibujoNota.focus()
}

/** Anota el dibujo que esperaba su nota. Una nota sin texto no es nada: se descarta. */
function confirmarPendiente() {
  const d = estado.pendiente
  if (!d) return
  estado.pendiente = null
  d.nota = limpiarNota(d.nota)
  if (d.forma === 'nota' && !d.nota) {
    quitarDelAire(d)
    actualizarPanel()
    return
  }
  renderizar(d)
  const cambio = registrar(
    { elemento: elementoDeDibujo(d.anclas[0].el), accion: 'dibujo', antes: null, despues: datosDe(d) },
    { deshacer: () => quitarDelAire(d), rehacer: () => ponerEnAire(d) },
  )
  if (cambio) d.cambio = cambio.n
}

function cancelarPendiente() {
  const d = estado.pendiente
  if (!d) return
  estado.pendiente = null
  quitarDelAire(d)
  actualizarPanel()
}

function empezarDibujo(e) {
  terminarEdicion()
  confirmarPendiente()
  const punto = { x: e.clientX, y: e.clientY }
  const d = nuevoDibujo(estado.herramienta)
  if (d.forma === 'nota') {
    d.pantalla = [punto]
    anclarDibujo(d)
    ponerPendiente(d)
    return
  }
  d.pantalla = [punto, punto]
  trazo = { d, x0: punto.x, y0: punto.y }
  renderizar(d)
}

function moverDibujo(e) {
  const { d } = trazo
  const punto = { x: e.clientX, y: e.clientY }
  if (d.forma === 'lapiz') d.pantalla.push(punto)
  else d.pantalla = [d.pantalla[0], punto]
  renderizar(d)
}

function terminarDibujo() {
  const { d, x0, y0 } = trazo
  trazo = null
  // Un clic suelto o un temblor no dibujan nada.
  const lejos = d.pantalla.some((p) => Math.hypot(p.x - x0, p.y - y0) >= (d.forma === 'lapiz' ? 8 : 12))
  if (!lejos) {
    quitarDelAire(d)
    return
  }
  anclarDibujo(d)
  ponerPendiente(d)
}

function elegirHerramienta(forma) {
  confirmarPendiente()
  estado.herramienta = forma
  actualizarPanel()
}

function apagarDibujo() {
  trazo = null
  confirmarPendiente()
  estado.herramienta = null
  actualizarTodo()
}

function alternarDibujar() {
  if (estado.herramienta) {
    apagarDibujo()
    return
  }
  cambiarModo('marcar')
  terminarEdicion()
  seleccionar(null)
  estado.herramienta = 'flecha'
  actualizarTodo()
}

// ---------- mover arrastrando ----------

const SECCIONES_DOM = new Set(['SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'NAV', 'ASIDE', 'FORM', 'MAIN', 'UL', 'OL', 'DIV'])
const UMBRAL_ARRASTRE = 6
let arrastre = null
let suprimirClick = false

function esHorizontal(hermano) {
  const padre = hermano.parentElement
  if (!padre) return false
  const ep = getComputedStyle(padre)
  if (ep.display.includes('grid')) return true
  if (ep.display.includes('flex')) return !ep.flexDirection.startsWith('column')
  return getComputedStyle(hermano).display.startsWith('inline') || getComputedStyle(hermano).float !== 'none'
}

function ladoDe(ref, x, y) {
  const r = ref.getBoundingClientRect()
  if (esHorizontal(ref)) return x < r.left + r.width / 2 ? 'antes' : 'despues'
  return y < r.top + r.height / 2 ? 'antes' : 'despues'
}

function esContenedor(el) {
  if (!SECCIONES_DOM.has(el.tagName)) return false
  const d = getComputedStyle(el).display
  if (d.startsWith('inline') || d === 'contents') return false
  return el.tagName !== 'DIV' || el.children.length >= 2
}

/** A donde caeria el elemento si se suelta sobre `bajo` en (x, y). */
function calcularDestino(el, bajo, x, y) {
  if (!bajo || bajo === el || el.contains(bajo) || esDelMarcador(bajo)) return null
  // Un hermano: el ancestro de lo que esta debajo que comparte padre con el elemento.
  let n = bajo
  while (n && n !== doc.body) {
    if (n.parentElement === el.parentElement && n !== el) return { tipo: 'hermano', ref: n, lado: ladoDe(n, x, y) }
    n = n.parentElement
  }
  // Otra seccion: el contenedor mas cercano a lo que esta debajo.
  let cont = bajo
  while (cont && cont !== doc.body && !esContenedor(cont)) cont = cont.parentElement
  if (!cont || cont === doc.body || cont === el.parentElement) return null
  let hijo = bajo === cont ? null : bajo
  while (hijo && hijo.parentElement !== cont) hijo = hijo.parentElement
  // Un lugar vacio de una caja que ya lo contiene (o la caja misma que lo contiene) no es un destino:
  // ahi se corre libre. Cambiar el orden pide soltarlo sobre otra cosa.
  if (cont.contains(el) && (!hijo || hijo.contains(el))) return null
  return { tipo: 'seccion', contenedor: cont, ref: hijo, lado: hijo ? ladoDe(hijo, x, y) : 'dentro' }
}

function dibujarGuia(destino) {
  const g = ui.guia
  if (!destino) {
    g.hidden = true
    return
  }
  g.hidden = false
  g.className = ''
  const ref = destino.ref
  if (!ref) {
    const r = destino.contenedor.getBoundingClientRect()
    g.classList.add('mk-guia-zona')
    Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
    return
  }
  const r = ref.getBoundingClientRect()
  if (esHorizontal(ref)) {
    const x = destino.lado === 'antes' ? r.left - 2 : r.right - 1
    g.classList.add('mk-guia-v')
    Object.assign(g.style, { left: `${x}px`, top: `${r.top}px`, width: '3px', height: `${r.height}px` })
  } else {
    const y = destino.lado === 'antes' ? r.top - 2 : r.bottom - 1
    g.classList.add('mk-guia-h')
    Object.assign(g.style, { left: `${r.left}px`, top: `${y}px`, width: `${r.width}px`, height: '3px' })
  }
}

function moverA(el, destino) {
  if (destino.tipo === 'hermano') {
    const padre = el.parentElement
    if (destino.lado === 'antes') padre.insertBefore(el, destino.ref)
    else padre.insertBefore(el, destino.ref.nextSibling)
    return
  }
  const cont = destino.contenedor
  if (!destino.ref) cont.append(el)
  else if (destino.lado === 'antes') cont.insertBefore(el, destino.ref)
  else cont.insertBefore(el, destino.ref.nextSibling)
}

function soltar(el, destino) {
  const padreAntes = el.parentElement
  const siguienteAntes = el.nextElementSibling
  const elemento = elementoDe(el)
  const antes = { relacion: 'antes', objetivo: siguienteAntes ? elementoDe(siguienteAntes) : null, padre: elementoDe(padreAntes) }
  moverA(el, destino)
  if (el.parentElement === padreAntes && el.nextElementSibling === siguienteAntes) return
  const despues =
    destino.tipo === 'hermano'
      ? { relacion: destino.lado, objetivo: elementoDe(destino.ref) }
      : { relacion: destino.lado, seccion: elementoDe(destino.contenedor), objetivo: destino.ref ? elementoDe(destino.ref) : null }
  const volver = () => padreAntes.insertBefore(el, siguienteAntes && siguienteAntes.parentElement === padreAntes ? siguienteAntes : null)
  registrar({ elemento, accion: 'mover', antes, despues }, { deshacer: volver, rehacer: () => moverA(el, destino) })
}

/** Lo que el elemento ya esta corrido de su lugar (la propiedad translate, que no pisa un transform). */
function desplazamientoDe(el) {
  const t = getComputedStyle(el).translate
  if (!t || t === 'none') return { dx: 0, dy: 0 }
  const [x, y] = t.split(' ')
  return { dx: parseFloat(x) || 0, dy: parseFloat(y) || 0 }
}

function ponerDesplazamiento(el, { dx, dy }) {
  el.style.setProperty('translate', `${Math.round(dx)}px ${Math.round(dy)}px`, 'important')
}

function restaurarTranslate(el, previo) {
  if (previo[0]) el.style.setProperty('translate', previo[0], previo[1])
  else el.style.removeProperty('translate')
}

function empezarArrastre(e, el) {
  arrastre = {
    el, x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, activo: false, destino: null, libre: false,
    base: desplazamientoDe(el),
    previo: [el.style.getPropertyValue('translate'), el.style.getPropertyPriority('translate')],
  }
}

function moverArrastre(e) {
  if (!arrastre) return
  const { el } = arrastre
  if (!arrastre.activo) {
    if (Math.hypot(e.clientX - arrastre.x0, e.clientY - arrastre.y0) < UMBRAL_ARRASTRE) return
    arrastre.activo = true
    el.classList.add('mk-arrastrando')
    doc.body.classList.add('mk-arrastrando-cuerpo')
  }
  arrastre.x1 = e.clientX
  arrastre.y1 = e.clientY
  const bajo = doc.elementFromPoint(e.clientX, e.clientY)
  // Soltar sobre el panel o la barra cancela. Con Alt, o soltando donde no hay otra cosa con quien cambiar
  // el orden, se corre libre: el elemento queda donde se lo solto, como en un dibujo.
  arrastre.cancelar = esDelMarcador(bajo)
  arrastre.destino = e.altKey ? null : calcularDestino(el, bajo, e.clientX, e.clientY)
  arrastre.libre = !arrastre.cancelar && !arrastre.destino
  dibujarGuia(arrastre.destino)
  if (arrastre.libre) ponerDesplazamiento(el, { dx: arrastre.base.dx + (e.clientX - arrastre.x0), dy: arrastre.base.dy + (e.clientY - arrastre.y0) })
  else restaurarTranslate(el, arrastre.previo)
  // Soltar sobre la barra o el panel no hace nada: el cursor lo avisa. La caja sigue al elemento.
  doc.body.classList.toggle('mk-no-soltar', arrastre.cancelar)
  actualizarCaja()
}

function desplazar(el, base, previo, final) {
  registrar(
    { elemento: elementoDe(el), accion: 'desplazar', antes: { dx: base.dx, dy: base.dy }, despues: { dx: final.dx, dy: final.dy } },
    { deshacer: () => restaurarTranslate(el, previo), rehacer: () => ponerDesplazamiento(el, final) },
  )
}

function terminarArrastre() {
  if (!arrastre) return
  const { el, activo, destino, libre, base, previo, x0, y0, x1, y1 } = arrastre
  arrastre = null
  dibujarGuia(null)
  if (!activo) return
  el.classList.remove('mk-arrastrando')
  doc.body.classList.remove('mk-arrastrando-cuerpo', 'mk-no-soltar')
  suprimirClick = true
  setTimeout(() => { suprimirClick = false }, 0)
  if (destino) soltar(el, destino)
  else if (libre) desplazar(el, base, previo, { dx: Math.round(base.dx + x1 - x0), dy: Math.round(base.dy + y1 - y0) })
  actualizarCaja()
}

// ---------- cambiar tamano ----------

let tamano = null

function anchoDisponible(el) {
  const padre = el.parentElement
  if (!padre) return window.innerWidth
  const ep = getComputedStyle(padre)
  return padre.clientWidth - parseFloat(ep.paddingLeft) - parseFloat(ep.paddingRight)
}

function medidaAncho(el, px) {
  const disponible = anchoDisponible(el)
  return { px: Math.round(px), pct: disponible > 0 ? Math.round((px / disponible) * 100) : null }
}

function empezarTamano(e, dir) {
  const el = estado.seleccionado
  if (!el) return
  e.preventDefault()
  e.stopPropagation()
  const r = el.getBoundingClientRect()
  tamano = {
    el, dir, x0: e.clientX, y0: e.clientY, w0: r.width, h0: r.height,
    anchoPrevio: [el.style.getPropertyValue('width'), el.style.getPropertyPriority('width')],
    altoPrevio: [el.style.getPropertyValue('height'), el.style.getPropertyPriority('height')],
    maxPrevio: [el.style.getPropertyValue('max-width'), el.style.getPropertyPriority('max-width')],
  }
  doc.body.classList.add(dir === 's' ? 'mk-tamano-s' : dir === 'e' ? 'mk-tamano-e' : 'mk-tamano-se')
}

function moverTamano(e) {
  if (!tamano) return
  const { el, dir, x0, y0, w0, h0 } = tamano
  if (dir !== 's') {
    const w = Math.max(16, w0 + (e.clientX - x0))
    el.style.setProperty('width', `${Math.round(w)}px`, 'important')
    el.style.setProperty('max-width', 'none', 'important')
  }
  if (dir !== 'e') {
    const h = Math.max(16, h0 + (e.clientY - y0))
    el.style.setProperty('height', `${Math.round(h)}px`, 'important')
  }
  actualizarCaja()
}

function terminarTamano() {
  if (!tamano) return
  const t = tamano
  tamano = null
  doc.body.classList.remove('mk-tamano-s', 'mk-tamano-e', 'mk-tamano-se')
  suprimirClick = true
  setTimeout(() => { suprimirClick = false }, 0)
  const { el, dir, w0, h0 } = t
  const r = el.getBoundingClientRect()
  const antes = {}
  const despues = {}
  if (dir !== 's' && Math.round(r.width) !== Math.round(w0)) {
    antes.ancho = medidaAncho(el, w0)
    despues.ancho = medidaAncho(el, r.width)
  }
  if (dir !== 'e' && Math.round(r.height) !== Math.round(h0)) {
    antes.alto = { px: Math.round(h0) }
    despues.alto = { px: Math.round(r.height) }
  }
  const nuevos = {
    ancho: [el.style.getPropertyValue('width'), el.style.getPropertyPriority('width')],
    alto: [el.style.getPropertyValue('height'), el.style.getPropertyPriority('height')],
    max: [el.style.getPropertyValue('max-width'), el.style.getPropertyPriority('max-width')],
  }
  /** @param {string} prop @param {string[]} par el valor en linea y su prioridad */
  const poner = (prop, [valor, prioridad]) => (valor ? el.style.setProperty(prop, valor, prioridad) : el.style.removeProperty(prop))
  const volver = () => { poner('width', t.anchoPrevio); poner('height', t.altoPrevio); poner('max-width', t.maxPrevio) }
  if (!despues.ancho && !despues.alto) {
    volver()
    actualizarCaja()
    return
  }
  registrar(
    { elemento: elementoDe(el), accion: 'tamano', antes, despues },
    { deshacer: volver, rehacer: () => { poner('width', nuevos.ancho); poner('height', nuevos.alto); poner('max-width', nuevos.max) } },
  )
}

// ---------- estilos: color, fondo, letra, espacio, nota ----------

const notas = new WeakMap() // elemento -> nota vigente

function aHex(color) {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(color || '')
  if (!m) return color || ''
  if (m[4] !== undefined && parseFloat(m[4]) === 0) return 'transparente'
  return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')
}

function estiloInline(el, prop) {
  return [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]
}

/** @param {HTMLElement} el @param {string} prop @param {string[]} par el valor en linea y su prioridad */
function ponerEstilo(el, prop, [valor, prioridad]) {
  if (valor) el.style.setProperty(prop, valor, prioridad)
  else el.style.removeProperty(prop)
}

/** Aplica una propiedad de estilo y la anota como cambio, con antes y despues legibles. */
function cambiarEstilo(el, accion, prop, valorCss, antesLegible, despuesLegible) {
  // El inline previo se toma de lo guardado al seleccionar: la vista previa del color ya pudo tocarlo.
  const previo = ui.inlinePrevio?.[prop] || estiloInline(el, prop)
  el.style.setProperty(prop, valorCss, 'important')
  const nuevo = estiloInline(el, prop)
  if (ui.inlinePrevio) ui.inlinePrevio[prop] = nuevo
  // Si se funde con el cambio anterior, registrar() conserva el deshacer original.
  registrar(
    { elemento: elementoDe(el), accion, antes: antesLegible, despues: despuesLegible },
    { deshacer: () => ponerEstilo(el, prop, previo), rehacer: () => ponerEstilo(el, prop, nuevo) },
  )
}

function valoresActuales(el) {
  const cs = getComputedStyle(el)
  return {
    color: aHex(cs.color),
    fondo: aHex(cs.backgroundColor),
    letra: Math.round(parseFloat(cs.fontSize)),
    espacio: Math.round(parseFloat(cs.marginTop)),
    nota: notas.get(el) || '',
  }
}

function cambiarNota(el, texto) {
  const antes = notas.get(el) || ''
  const despues = texto.trim()
  if (antes === despues) return
  notas.set(el, despues)
  registrar(
    { elemento: elementoDe(el), accion: 'nota', antes, despues },
    { deshacer: () => notas.set(el, antes), rehacer: () => notas.set(el, despues) },
  )
}

// ---------- seleccion ----------

function seleccionarContenedor() {
  const el = estado.seleccionado
  const padre = el?.parentElement
  if (!padre || padre === doc.body || padre === doc.documentElement) return
  seleccionar(padre)
}

function seleccionar(el) {
  if (estado.seleccionado && estado.seleccionado !== el) estado.seleccionado.classList.remove('mk-sel')
  estado.seleccionado = el
  if (el) el.classList.add('mk-sel')
  actualizarCaja()
  actualizarPanel()
  esquivarPanel(el)
}

/** Si el panel quedo encima de lo que se acaba de seleccionar y del otro costado no lo taparia, se pasa solo. */
function esquivarPanel(el) {
  if (!el || !ui.panel) return
  const p = ui.panel.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  const tapa = r.right > p.left && r.left < p.right && r.bottom > p.top && r.top < p.bottom
  if (!tapa) return
  const ancho = p.width + 32
  const aLaIzquierda = marco.classList.contains('mk-panel-izquierda')
  const libreDelOtroLado = aLaIzquierda ? r.right < window.innerWidth - ancho : r.left > ancho
  if (libreDelOtroLado) claseDeEstado('mk-panel-izquierda')
}

// ---------- exportar ----------

function meta() {
  return { sitio, pagina: paginaOriginal, fecha: new Date().toISOString(), ventana: { ancho: window.innerWidth, alto: window.innerHeight } }
}

function exportar() {
  confirmarPendiente()
  const m = meta()
  return { json: registro.aJson(m), md: registro.aMarkdown(m), cambios: registro.lista().length, sitio, pagina: paginaOriginal }
}

function bajarArchivo(nombre, contenido, tipo) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const a = crear('a')
  a.href = url
  a.download = nombre
  marco.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function guardar() {
  if (registro.vacio()) return
  const { json, md } = exportar()
  const fecha = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const base = `${T.archivo}-${hostSitio.replace(/[^a-z0-9.-]/gi, '_')}-${fecha}`
  bajarArchivo(`${base}.json`, json, 'application/json')
  setTimeout(() => bajarArchivo(`${base}.md`, md, 'text/markdown'), 300)
  estado.guardado = true
  actualizarBarra()
}

if (esLaPagina) {
  ventana.__marcador = { exportar, registro, meta }
  // Solo para los tests, y solo si lo pidio quien inyecta: por donde llegar a la interfaz.
  if (config?.pruebas === true) ventana.__marcador.interfaz = raiz
}

// ---------- interfaz: barra ----------

const ui = {}

const esMac = /Mac|iPhone|iPad/.test(String(ventana.navigator?.platform || ''))

function montarBarra() {
  const barra = crear('div')
  barra.id = 'mk-barra'
  barra.setAttribute('role', 'toolbar')
  barra.setAttribute('aria-label', T.nombre)
  // El estado dice que esta pasando: marcando, en pausa, dibujando o viendo la pagina original.
  const estadoEl = crear('span', 'mk-estado')
  ui.punto = crear('span', 'mk-punto')
  ui.estado = crear('span', '', T.estados.marcar)
  estadoEl.append(ui.punto, ui.estado)
  ui.sitio = crear('span', 'mk-sitio', hostSitio)
  // Un solo control de tres posiciones: de marcar, usar la pagina y dibujar hay siempre uno encendido.
  const modos = crear('span', 'mk-modos')
  modos.setAttribute('role', 'group')
  modos.setAttribute('aria-label', T.queHaceUnClic)
  ui.modoMarcar = boton(T.marcar, () => {
    apagarDibujo()
    cambiarModo('marcar')
  }, T.marcarTitulo)
  ui.modoUsar = boton(T.usar, () => cambiarModo('usar'), T.usarTitulo)
  ui.dibujar = boton(T.dibujar, alternarDibujar, T.dibujarTitulo)
  modos.append(ui.modoMarcar, ui.modoUsar, ui.dibujar)
  ui.cuenta = crear('span', 'mk-cuenta', T.cambios(0))
  ui.cuenta.setAttribute('aria-live', 'polite')
  ui.deshacer = boton(T.deshacer, deshacerUltimo, T.deshacerTitulo(esMac))
  // Lo que se usa de vez en cuando va en un menu: a la vista quedan marcar, deshacer y mandar.
  ui.comoEstaba = boton(T.comoEstaba, () => {
    cerrarMenu()
    alternarComoEstaba()
  }, T.comoEstabaTitulo)
  // Si la barra tapa algo de la pagina (los botones de abajo de un programa), se pasa arriba.
  ui.correr = boton(T.barraArriba, () => {
    const corrido = claseDeEstado('mk-corrido')
    ui.correr.textContent = corrido ? T.barraAbajo : T.barraArriba
    cerrarMenu()
    actualizarCaja()
  }, T.barraTitulo)
  ui.guardar = boton(T.bajar, () => {
    cerrarMenu()
    guardar()
  }, hayComando ? T.bajarTitulo : T.bajarSinComando)
  ui.menu = crear('div', 'mk-menu')
  ui.menu.setAttribute('role', 'menu')
  ui.menu.hidden = true
  ui.menu.append(ui.comoEstaba, ui.correr, ui.guardar)
  if (hayComando && ventana.navigator?.clipboard?.writeText) {
    ui.copiar = boton(T.copiar, () => {
      cerrarMenu()
      copiarParaElAgente()
    }, T.copiarTitulo)
    ui.menu.append(ui.copiar)
  }
  for (const b of ui.menu.children) b.setAttribute('role', 'menuitem')
  ui.mas = boton(T.mas, alternarMenu, T.masTitulo)
  ui.mas.setAttribute('aria-haspopup', 'menu')
  ui.mas.setAttribute('aria-expanded', 'false')
  ui.masCaja = crear('span', 'mk-con-menu')
  ui.masCaja.append(ui.mas, ui.menu)
  barra.append(estadoEl, ui.sitio, modos, crear('span', 'mk-espacio'), ui.cuenta, ui.deshacer, ui.masCaja)
  if (hayComando) {
    ui.mandar = boton(T.mandar, mandarAlAgente, T.mandarTitulo)
    ui.mandar.classList.add('mk-principal')
    // Lo que paso al mandar o copiar se dice aca, al lado del boton que se acaba de apretar.
    ui.globo = crear('span', 'mk-globo')
    ui.globo.setAttribute('role', 'status')
    ui.globo.setAttribute('aria-live', 'polite')
    ui.globo.hidden = true
    const mandarCaja = crear('span', 'mk-con-menu')
    mandarCaja.append(ui.mandar, ui.globo)
    barra.append(mandarCaja)
  }
  // Un clic en la interfaz fuera del menu lo cierra.
  marco.addEventListener('pointerdown', (e) => {
    if (!ui.masCaja.contains(/** @type {Node} */ (e.target))) cerrarMenu()
  })
  marco.append(barra)
}

function alternarMenu() {
  // Viendo la pagina original, este boton es la vuelta: un clic y se sigue marcando.
  if (estado.comoEstaba) {
    alternarComoEstaba()
    return
  }
  ui.menu.hidden = !ui.menu.hidden
  ui.mas.setAttribute('aria-expanded', String(!ui.menu.hidden))
}

function cerrarMenu() {
  if (!ui.menu || ui.menu.hidden) return
  ui.menu.hidden = true
  ui.mas.setAttribute('aria-expanded', 'false')
}

function boton(texto, alClic, titulo) {
  const b = crear('button', 'mk-boton', texto)
  b.type = 'button'
  if (titulo) b.title = titulo
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    // Solo un clic de la persona: uno fabricado por un script no aprieta nada.
    if (e.isTrusted) alClic(e)
  })
  return b
}

function actualizarBarra() {
  const n = registro.lista().length
  ui.cuenta.textContent = T.cambios(n)
  ui.deshacer.disabled = n === 0 || estado.comoEstaba
  ui.guardar.disabled = n === 0 || estado.comoEstaba
  if (ui.copiar) ui.copiar.disabled = n === 0 || estado.comoEstaba
  if (ui.mandar) ui.mandar.disabled = estado.comoEstaba
  ui.comoEstaba.disabled = n === 0
  ui.comoEstaba.setAttribute('aria-pressed', String(estado.comoEstaba))
  ui.mas.textContent = estado.comoEstaba ? T.comoQuedo : T.mas
  ui.mas.title = estado.comoEstaba ? '' : T.masTitulo
  ui.mas.classList.toggle('mk-activo', estado.comoEstaba)
  claseDeEstado('mk-modo-original', estado.comoEstaba)
  // De los tres modos hay uno solo encendido, y el estado de la barra dice el mismo.
  const aLaVista = estado.comoEstaba ? 'original' : !marcando() ? 'usar' : estado.herramienta ? 'dibujar' : 'marcar'
  ui.estado.textContent = T.estados[aLaVista]
  ui.punto.classList.toggle('mk-punto-pausa', aLaVista === 'usar' || aLaVista === 'original')
  for (const [b, modo] of [[ui.modoMarcar, 'marcar'], [ui.modoUsar, 'usar'], [ui.dibujar, 'dibujar']]) {
    b.classList.toggle('mk-activo', aLaVista === modo)
    b.setAttribute('aria-pressed', String(aLaVista === modo))
  }
  claseDeEstado('mk-modo-usar', !marcando())
  claseDeEstado('mk-dibujando', !!estado.herramienta)
  ui.dibujar.disabled = estado.comoEstaba
}

// ---------- interfaz: panel ----------

function montarPanel() {
  const panel = crear('aside')
  panel.id = 'mk-panel'
  panel.setAttribute('aria-label', T.seleccionado)
  const cab = crear('div', 'mk-cab')
  ui.tipo = crear('span', 'mk-tipo', T.nada)
  ui.quitar = boton(T.soltar, () => seleccionar(null), T.soltarTitulo)
  ui.quitar.classList.add('mk-chico')
  // En una ventana chica el panel tapa parte de la pagina: se pasa al otro costado.
  ui.lado = boton(T.otroLado, () => claseDeEstado('mk-panel-izquierda'), T.otroLadoTitulo)
  ui.lado.classList.add('mk-chico')
  const botonesDeCab = crear('span', 'mk-cab-botones')
  botonesDeCab.append(ui.lado, ui.quitar)
  cab.append(ui.tipo, botonesDeCab)
  ui.nombre = crear('p', 'mk-nombre', T.clicParaSeleccionar)
  ui.controles = crear('div', 'mk-controles')
  ui.esconder = boton(T.esconder, () => {
    const el = estado.seleccionado
    if (!el) return
    esconder(el, !estaEscondido(el))
  })
  ui.editar = boton(T.cambiarTexto, () => empezarEdicion(estado.seleccionado))
  ui.contenedor = boton(T.contenedor, seleccionarContenedor, T.contenedorTitulo)
  ui.agregar = boton(T.agregar, () => {
    estado.paleta = !estado.paleta
    actualizarPanel()
  }, T.agregarTitulo)
  ui.controles.append(ui.esconder, ui.editar, ui.contenedor, ui.agregar)
  ui.paleta = montarPaleta()
  ui.ayuda = crear('p', 'mk-ayuda', T.ayuda)
  ui.ayuda.classList.add('mk-renglones')
  ui.estilos = montarEstilos()
  const lista = crear('div', 'mk-lista')
  lista.append(crear('h3', '', T.cambiosTitulo))
  ui.lista = crear('ol')
  ui.listaAntes = crear('p', 'mk-vacio')
  ui.listaAntes.hidden = true
  // Como se termina queda siempre a la vista: el paso final es escribir "listo", no un boton.
  ui.listaVacia = crear('p', 'mk-vacio mk-final', T.todaviaNada + T.alTerminar)
  ui.listaVacia.setAttribute('aria-live', 'polite')
  ui.enviados = crear('div', 'mk-enviados')
  lista.append(ui.listaAntes, ui.lista, ui.listaVacia, ui.enviados)
  ui.dibujoPanel = montarDibujoPanel()
  panel.append(cab, ui.nombre, ui.controles, ui.paleta, ui.dibujoPanel, ui.estilos, ui.ayuda, lista)
  ui.panel = panel
  // El color "de antes" se lee con el mouse ya fuera del elemento: encima, la pagina le pone su color de hover.
  panel.addEventListener('pointerenter', () => {
    const el = estado.seleccionado
    if (el && !estado.editando && !ui.estilos.contains(raiz.activeElement)) actualizarEstilos(el)
  })
  marco.append(panel)
}

function montarDibujoPanel() {
  const caja = crear('div', 'mk-dibujar')
  const herramientas = crear('div', 'mk-herramientas')
  herramientas.setAttribute('role', 'group')
  herramientas.setAttribute('aria-label', T.queDibujar)
  ui.herramientasBotones = {}
  for (const [forma, texto] of Object.entries(T.formas)) {
    const b = boton(texto, () => elegirHerramienta(forma))
    b.classList.add('mk-chico')
    ui.herramientasBotones[forma] = b
    herramientas.append(b)
  }
  ui.dibujoAyuda = crear('p', 'mk-ayuda')
  ui.dibujoNota = crear('input')
  ui.dibujoNota.type = 'text'
  ui.dibujoNota.maxLength = MAXIMO_NOTA
  ui.dibujoNota.addEventListener('input', () => {
    if (!estado.pendiente) return
    estado.pendiente.nota = ui.dibujoNota.value
    renderizar(estado.pendiente)
  })
  ui.dibujoNota.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      confirmarPendiente()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelarPendiente()
    }
  })
  ui.dibujoNotaEtiqueta = crear('span')
  const campoNota = crear('label', 'mk-campo')
  campoNota.append(ui.dibujoNotaEtiqueta, ui.dibujoNota)
  const fila = crear('div', 'mk-controles')
  fila.append(boton(T.listo, confirmarPendiente, T.listoTitulo), boton(T.descartar, cancelarPendiente, T.descartarTitulo))
  ui.dibujoPendiente = crear('div', 'mk-pendiente')
  ui.dibujoPendiente.append(campoNota, fila)
  caja.append(herramientas, ui.dibujoAyuda, ui.dibujoPendiente)
  return caja
}

function actualizarDibujoPanel() {
  const dibujando = !!estado.herramienta
  ui.dibujoPanel.hidden = !dibujando
  if (!dibujando) return
  for (const [forma, b] of Object.entries(ui.herramientasBotones)) {
    b.classList.toggle('mk-activo', forma === estado.herramienta)
    b.setAttribute('aria-pressed', String(forma === estado.herramienta))
  }
  ui.dibujoAyuda.textContent = T.ayudaForma[estado.herramienta]
  ui.dibujoPendiente.hidden = !estado.pendiente
  if (estado.pendiente) {
    ui.dibujoNotaEtiqueta.textContent = estado.pendiente.forma === 'nota' ? T.textoDeNota : T.notaOpcional
  }
}

function montarPaleta() {
  const caja = crear('div', 'mk-paleta')
  caja.append(crear('h3', '', T.agregarPieza))
  const donde = crear('div', 'mk-donde')
  donde.setAttribute('role', 'group')
  donde.setAttribute('aria-label', T.dondeVa)
  ui.dondeBotones = {}
  for (const [relacion, texto] of Object.entries(T.relaciones)) {
    const b = boton(texto, () => {
      estado.donde = relacion
      actualizarPanel()
    })
    b.classList.add('mk-chico')
    ui.dondeBotones[relacion] = b
    donde.append(b)
  }
  ui.dondeTexto = crear('p', 'mk-ayuda')
  const piezas = crear('div', 'mk-piezas')
  ui.piezasBotones = []
  for (const p of piezasEn(idioma)) {
    const b = boton(p.etiqueta.charAt(0).toUpperCase() + p.etiqueta.slice(1), () => agregarPieza(p.id, estado.donde))
    b.classList.add('mk-chico')
    ui.piezasBotones.push(b)
    piezas.append(b)
  }
  caja.append(donde, ui.dondeTexto, piezas)
  return caja
}

/** Marca el lugar elegido, apaga lo que el HTML no permite junto a lo seleccionado y dice donde va a caer. */
function actualizarPaleta(el) {
  const lugares = lugaresDe(el)
  if (!lugares[estado.donde]) estado.donde = ['despues', 'antes', 'dentro'].find((r) => lugares[r]) || 'despues'
  for (const [relacion, b] of Object.entries(ui.dondeBotones)) {
    b.disabled = !lugares[relacion]
    b.classList.toggle('mk-activo', relacion === estado.donde)
    b.setAttribute('aria-pressed', String(relacion === estado.donde))
  }
  const hayLugar = lugares[estado.donde]
  for (const b of ui.piezasBotones) b.disabled = !hayLugar
  const nombre = nombreDe(el)
  ui.dondeTexto.textContent = !hayLugar
    ? T.sinLugar
    : estado.donde === 'dentro'
      ? T.vaDentro(nombre)
      : T.vaAlLado(estado.donde === 'antes', nombre).replace(/\.{4}$/, '...')
}

function campo(etiqueta, entrada) {
  const l = crear('label', 'mk-campo')
  l.append(crear('span', '', etiqueta), entrada)
  return l
}

function montarEstilos() {
  const caja = crear('div', 'mk-estilos')
  const fila = crear('div', 'mk-fila')

  ui.color = crear('input')
  ui.color.type = 'color'
  ui.color.title = T.colorTitulo
  ui.color.addEventListener('input', () => {
    const el = estado.seleccionado
    if (el) el.style.setProperty('color', ui.color.value, 'important')
  })
  ui.color.addEventListener('change', () => {
    const el = estado.seleccionado
    if (!el) return
    cambiarEstilo(el, 'color', 'color', ui.color.value, ui.colorAntes, ui.color.value)
    ui.colorAntes = ui.color.value
  })

  ui.fondo = crear('input')
  ui.fondo.type = 'color'
  ui.fondo.title = T.fondoTitulo
  ui.fondo.addEventListener('input', () => {
    const el = estado.seleccionado
    if (el) el.style.setProperty('background-color', ui.fondo.value, 'important')
  })
  ui.fondo.addEventListener('change', () => {
    const el = estado.seleccionado
    if (!el) return
    cambiarEstilo(el, 'fondo', 'background-color', ui.fondo.value, ui.fondoAntes, ui.fondo.value)
    ui.fondoAntes = ui.fondo.value
  })

  ui.letra = crear('input')
  ui.letra.type = 'number'
  ui.letra.min = '8'
  ui.letra.max = '200'
  ui.letra.title = T.letraTitulo
  ui.letra.addEventListener('change', () => {
    const el = estado.seleccionado
    const v = Math.round(Number(ui.letra.value))
    if (!el || !v) return
    cambiarEstilo(el, 'letra', 'font-size', `${v}px`, ui.letraAntes, v)
    ui.letraAntes = v
    actualizarCaja()
  })

  ui.espacio = crear('input')
  ui.espacio.type = 'number'
  ui.espacio.min = '0'
  ui.espacio.max = '400'
  ui.espacio.title = T.espacioTitulo
  ui.espacio.addEventListener('change', () => {
    const el = estado.seleccionado
    const v = Math.round(Number(ui.espacio.value))
    if (!el || Number.isNaN(v)) return
    cambiarEstilo(el, 'espacio', 'margin', `${v}px`, ui.espacioAntes, v)
    ui.espacioAntes = v
    actualizarCaja()
  })

  fila.append(campo(T.color, ui.color), campo(T.fondo, ui.fondo), campo(T.letra, ui.letra), campo(T.espacio, ui.espacio))

  ui.nota = crear('textarea')
  ui.nota.rows = 2
  ui.nota.placeholder = T.notaAyuda
  ui.nota.addEventListener('change', () => {
    const el = estado.seleccionado
    if (el) cambiarNota(el, ui.nota.value)
  })
  const notaCampo = campo(T.nota, ui.nota)
  notaCampo.classList.add('mk-campo-nota')

  caja.append(fila, notaCampo)
  return caja
}

function actualizarEstilos(el) {
  const v = valoresActuales(el)
  ui.inlinePrevio = {
    color: estiloInline(el, 'color'),
    'background-color': estiloInline(el, 'background-color'),
    'font-size': estiloInline(el, 'font-size'),
    margin: estiloInline(el, 'margin'),
  }
  ui.color.value = /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : '#000000'
  ui.colorAntes = v.color
  ui.fondo.value = /^#[0-9a-f]{6}$/i.test(v.fondo) ? v.fondo : '#ffffff'
  ui.fondoAntes = v.fondo
  ui.letra.value = v.letra
  ui.letraAntes = v.letra
  ui.espacio.value = v.espacio
  ui.espacioAntes = v.espacio
  ui.nota.value = v.nota
}

function estaEscondido(el) {
  return el.style.getPropertyValue('display') === 'none'
}

function actualizarPanel() {
  const el = estado.seleccionado
  actualizarDibujoPanel()
  ui.panel.setAttribute('aria-label', estado.herramienta ? T.queDibujar : el ? T.seleccionado : T.cambiosTitulo)
  // La ayuda de como mover y cambiar solo sirve con algo seleccionado, y se va cuando hace falta el lugar.
  ui.ayuda.hidden = !el || !!estado.herramienta || estado.paleta
  if (!el) {
    ui.tipo.textContent = estado.herramienta ? T.dibujar : T.nada
    ui.nombre.textContent = estado.herramienta
      ? T.dibujando
      : !marcando()
      ? T.usando
      : estado.comoEstaba
        ? T.viendoAntes
        : T.clicParaSeleccionar
    ui.controles.hidden = true
    ui.paleta.hidden = true
    ui.estilos.hidden = true
    ui.quitar.hidden = true
    return
  }
  ui.estilos.hidden = false
  ui.paleta.hidden = !estado.paleta
  ui.agregar.classList.toggle('mk-activo', estado.paleta)
  ui.agregar.setAttribute('aria-expanded', String(estado.paleta))
  if (estado.paleta) actualizarPaleta(el)
  if (raiz.activeElement !== ui.nota) actualizarEstilos(el)
  const tipo = idioma.tipos[tipoDe(el).tipo]
  ui.tipo.textContent = tipo.charAt(0).toUpperCase() + tipo.slice(1)
  ui.nombre.textContent = nombreDe(el)
  ui.controles.hidden = false
  ui.quitar.hidden = false
  const oculto = estaEscondido(el)
  ui.esconder.textContent = oculto ? T.mostrar : T.esconder
  ui.editar.hidden = !puedeEditarTexto(el) || oculto
  ui.editar.textContent = estado.editando?.el === el ? T.listoElTexto : T.cambiarTexto
  ui.contenedor.hidden = !el.parentElement || el.parentElement === doc.body
}

function actualizarLista() {
  const cambios = registro.lista()
  ui.lista.replaceChildren()
  if (estado.aviso && cambios.length !== estado.avisoCon) estado.aviso = ''
  ui.listaVacia.textContent = estado.aviso || (cambios.length ? '' : T.todaviaNada) + (hayComando ? T.alTerminarConBoton : T.alTerminar)
  const ultimos = cambios.slice(-8)
  const anteriores = cambios.length - ultimos.length
  ui.listaAntes.hidden = anteriores === 0
  ui.listaAntes.textContent = T.anteriores(anteriores)
  // El numero es el lugar en la lista: coincide con la cuenta de la barra aunque se haya deshecho algo.
  ultimos.forEach((c, i) => {
    const li = crear('li', '', describir(c, idioma))
    li.value = anteriores + i + 1
    ui.lista.append(li)
  })
}

// ---------- interfaz: caja de seleccion ----------

function montarCaja() {
  const caja = crear('div')
  caja.id = 'mk-caja'
  caja.hidden = true
  ui.etiqueta = crear('span', 'mk-etiqueta')
  caja.append(ui.etiqueta)
  for (const dir of ['e', 's', 'se']) {
    const t = crear('span', `mk-tirador mk-tirador-${dir}`)
    t.title = dir === 'e' ? T.ancho : dir === 's' ? T.alto : T.anchoYAlto
    t.addEventListener('pointerdown', (e) => empezarTamano(e, dir))
    caja.append(t)
  }
  ui.caja = caja
  marco.append(caja)
  ui.capa = svg('svg', { id: 'mk-dibujo', 'aria-hidden': 'true' })
  marco.append(ui.capa)
  ui.pines = crear('div')
  ui.pines.id = 'mk-pines'
  ui.pines.setAttribute('aria-hidden', 'true')
  marco.append(ui.pines)
  const guia = crear('div')
  guia.id = 'mk-guia'
  guia.hidden = true
  ui.guia = guia
  marco.append(guia)
}

/** Donde va el numero de un cambio: la esquina de su elemento, o el arranque de su dibujo. null si no esta a la vista. */
function lugarDelCambio(c) {
  if (c.accion === 'dibujo') {
    const d = dibujos.find((x) => x.cambio === c.n)
    const p = d && puntosDe(d)[0]
    return p ? { de: d, x: p.x, y: p.y } : null
  }
  const nodo = c.elemento?.nodo
  if (!nodo || !nodo.isConnected) return null
  const r = nodo.getBoundingClientRect()
  // Quitado de la pagina, o fuera de la ventana: no hay donde ponerlo.
  if ((!r.width && !r.height) || r.bottom < 0 || r.top > window.innerHeight) return null
  return { de: nodo, x: r.left, y: r.top, delElemento: true }
}

/**
 * Un numero sobre cada cosa cambiada, el mismo que tiene su cambio en la lista: la pagina queda
 * marcada y se ve de un vistazo que renglon es cada cosa. Varios cambios del mismo elemento comparten numero.
 */
function actualizarPines() {
  ui.pines.replaceChildren()
  if (estado.comoEstaba) return
  const lugares = new Map()
  registro.lista().forEach((c, i) => {
    const lugar = lugarDelCambio(c)
    if (!lugar) return
    if (!lugares.has(lugar.de)) lugares.set(lugar.de, { ...lugar, numeros: [] })
    lugares.get(lugar.de).numeros.push(i + 1)
  })
  for (const { x, y, delElemento, numeros } of lugares.values()) {
    const pin = crear('span', 'mk-pin', numeros.join(' · '))
    // En el margen, pegado a donde empieza el elemento, como el numero de un renglon. Si no hay margen, adentro.
    const enElMargen = delElemento && x >= 34
    if (enElMargen) pin.classList.add('mk-pin-margen')
    pin.style.left = `${delElemento ? (enElMargen ? x - 6 : x + 4) : Math.max(4, x - 11)}px`
    pin.style.top = `${Math.max(4, delElemento ? (enElMargen ? y : y + 4) : y - 11)}px`
    ui.pines.append(pin)
  }
}

function actualizarCaja() {
  reubicarDibujos()
  actualizarPines()
  const el = estado.seleccionado
  if (!el || estaEscondido(el) || !el.isConnected || estado.comoEstaba) {
    ui.caja.hidden = true
    return
  }
  const r = el.getBoundingClientRect()
  ui.caja.hidden = false
  ui.caja.style.left = `${r.left}px`
  ui.caja.style.top = `${r.top}px`
  ui.caja.style.width = `${r.width}px`
  ui.caja.style.height = `${r.height}px`
  ui.etiqueta.textContent = nombreDe(el)
  ui.etiqueta.classList.toggle('mk-etiqueta-abajo', r.top < 28)
}

function actualizarTodo() {
  actualizarBarra()
  actualizarPanel()
  actualizarLista()
  actualizarCaja()
  avisarCambios()
}

// Quien mete el marcador en la pagina (el comando, en el modo navegador) puede dejar en
// window.__marcadorAlCambiar una funcion para enterarse de cada cambio. Recibe lo mismo que
// exportar(), sin cerrar el dibujo que se este haciendo.
let ultimoAviso = ''

// Los avisos salen de a uno y en orden: uno viejo no puede llegar despues de uno nuevo.
let colaDeAvisos = Promise.resolve(false)

/** Como esta la lista ahora, con la forma que espera el comando. */
function estadoParaAvisar(extra = {}) {
  const m = meta()
  return { json: registro.aJson(m), md: registro.aMarkdown(m), cambios: registro.lista().length, sitio, pagina: paginaOriginal, doc: numeroDeDocumento, ...extra }
}

/** Le entrega un estado al comando. Devuelve una promesa de true si lo recibio. */
function entregar(aviso) {
  const paso = async () => {
    if (alCambiarDeAfuera) return alCambiarDeAfuera(aviso) === true
    if (!claveDelPuente) return false
    const respuesta = await fetch('/_marcador/cambios', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-marcador-clave': claveDelPuente },
      body: JSON.stringify(aviso),
    })
    return respuesta.ok
  }
  colaDeAvisos = colaDeAvisos.then(paso, paso).catch(() => false)
  return colaDeAvisos
}

function avisarCambios() {
  if (!hayComando) return
  const lista = registro.lista()
  const ultimo = lista[lista.length - 1]
  const firma = `${lista.length}|${ultimo?.n ?? ''}|${ultimo?.hora ?? ''}`
  if (firma === ultimoAviso) return
  ultimoAviso = firma
  // Lo que ya tiene el comando no se pierde al recargar: no hace falta el cartel de cambios sin guardar.
  entregar(estadoParaAvisar()).then((entregado) => {
    if (entregado && firma === ultimoAviso) estado.guardado = true
  })
}

/** Dice algo en el panel, donde esta la lista. Se va solo cuando la lista cambia. */
function decir(texto) {
  estado.aviso = texto
  estado.avisoCon = registro.lista().length
  actualizarLista()
}

/** @type {any} */
let relojDelGlobo = 0
/** @type {any} */
let relojDelBoton = 0

/** Dice algo al lado del boton de mandar, que es donde esta mirando la persona. Se va solo. */
function decirCerca(texto) {
  if (!ui.globo) return
  ui.globo.textContent = texto
  ui.globo.hidden = false
  clearTimeout(relojDelGlobo)
  relojDelGlobo = setTimeout(() => { ui.globo.hidden = true }, 8000)
}

/** Las ultimas tandas mandadas, plegadas: lo mandado no desaparece de la vista. */
function actualizarEnviados() {
  ui.enviados.replaceChildren()
  for (const tanda of estado.enviados.slice(-3)) {
    const detalle = crear('details', 'mk-enviado')
    detalle.append(crear('summary', '', T.enviadoALas(tanda.hora, tanda.frases.length)))
    const lista = crear('ol')
    for (const frase of tanda.frases) lista.append(crear('li', '', frase))
    detalle.append(lista)
    ui.enviados.append(detalle)
  }
}

/** Le pasa lo marcado al agente y empieza la lista de nuevo. Lo marcado queda a la vista en la pagina. */
async function mandarAlAgente() {
  if (estado.comoEstaba) return
  confirmarPendiente()
  const cuantos = registro.lista().length
  // Sin nada para mandar se dice al lado del boton, sin pisar el aviso de lo que se mando recien.
  if (cuantos === 0) return decirCerca(T.nadaParaMandar)
  ui.mandar.disabled = true
  const entregado = await entregar(estadoParaAvisar({ enviado: true }))
  ui.mandar.disabled = false
  if (!entregado) {
    decirCerca(T.noSePudoMandar)
    return decir(T.noSePudoMandar)
  }
  terminarEdicion()
  estado.enviados.push({
    hora: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    frases: registro.lista().map((c) => describir(c, idioma)),
  })
  registro.vaciar()
  acciones.clear()
  estado.guardado = true
  seleccionar(null)
  actualizarTodo()
  actualizarEnviados()
  decir(T.mandado(cuantos))
  decirCerca(T.mandado(cuantos))
  // El boton mismo dice que se mando, un par de segundos.
  ui.mandar.textContent = T.enviado
  clearTimeout(relojDelBoton)
  relojDelBoton = setTimeout(() => { ui.mandar.textContent = T.mandar }, 2000)
}

/** Copia la lista con su encabezado, para pegarla en el chat del agente. */
async function copiarParaElAgente() {
  confirmarPendiente()
  if (registro.vacio()) return decirCerca(T.nadaParaMandar)
  try {
    await ventana.navigator.clipboard.writeText(conEncabezado(registro.aMarkdown(meta()), idioma))
    decir(T.copiado)
    decirCerca(T.copiado)
  } catch {
    decir(T.noSePudoCopiar)
    decirCerca(T.noSePudoCopiar)
  }
}

// ---------- eventos ----------

function montarEventos() {
  doc.addEventListener(
    'pointerdown',
    (e) => {
      if (e.isTrusted && !esDelMarcador(e.target)) cerrarMenu()
      if (!e.isTrusted || e.button !== 0 || esDelMarcador(e.target) || !marcando() || estado.comoEstaba) return
      if (estado.herramienta) {
        e.preventDefault()
        empezarDibujo(e)
        return
      }
      if (estado.editando) return
      // Se arrastra lo seleccionado aunque el clic caiga en una parte de adentro (la foto de la tarjeta).
      const el = elementoUtil(e.target)
      const sel = estado.seleccionado
      if (el && sel && sel.contains(el)) {
        e.preventDefault()
        empezarArrastre(e, sel)
      }
    },
    true,
  )
  doc.addEventListener('pointermove', (e) => {
    if (!e.isTrusted) return
    if (tamano) moverTamano(e)
    else if (arrastre) moverArrastre(e)
    else if (trazo) moverDibujo(e)
  })
  const soltar = (e) => {
    if (!e.isTrusted) return
    if (tamano) terminarTamano()
    if (arrastre) terminarArrastre()
    if (trazo) terminarDibujo()
  }
  doc.addEventListener('pointerup', soltar)
  doc.addEventListener('pointercancel', soltar)
  // Marcando, un clic sobre un campo no le da el foco: asi las teclas no escriben en la pagina.
  doc.addEventListener(
    'mousedown',
    (e) => {
      if (!marcando() || esDelMarcador(e.target)) return
      if (estado.editando && estado.editando.el.contains(e.target)) return
      e.preventDefault()
    },
    true,
  )
  doc.addEventListener(
    'focusin',
    (e) => {
      const objetivo = /** @type {HTMLElement} */ (e.target)
      if (!marcando() || esDelMarcador(objetivo) || objetivo.isContentEditable) return
      objetivo.blur?.()
    },
    true,
  )
  doc.addEventListener('dragstart', (e) => { if (marcando()) e.preventDefault() }, true)
  doc.addEventListener(
    'click',
    (e) => {
      if (esDelMarcador(e.target) || !marcando()) return
      e.preventDefault()
      e.stopPropagation()
      // Elegir, editar y esconder los hace la persona: un clic que fabrico un script de la pagina no marca nada.
      if (!e.isTrusted) return
      if (suprimirClick || estado.herramienta) return
      if (estado.editando) {
        if (estado.editando.el.contains(e.target)) return
        terminarEdicion()
      }
      if (estado.comoEstaba) return
      seleccionar(elementoUtil(e.target))
    },
    true,
  )
  doc.addEventListener(
    'dblclick',
    (e) => {
      if (!e.isTrusted || esDelMarcador(e.target) || !marcando() || estado.comoEstaba || estado.herramienta) return
      e.preventDefault()
      const el = elementoUtil(e.target)
      if (!el) return
      seleccionar(el)
      empezarEdicion(el)
    },
    true,
  )
  doc.addEventListener('submit', (e) => { if (marcando()) e.preventDefault() }, true)
  doc.addEventListener(
    'mouseover',
    (e) => {
      doc.querySelectorAll('.mk-hover').forEach((h) => h.classList.remove('mk-hover'))
      if (esDelMarcador(e.target) || !marcando() || estado.comoEstaba || estado.herramienta || arrastre?.activo) return
      const el = elementoUtil(e.target)
      if (el && el !== estado.seleccionado) el.classList.add('mk-hover')
    },
    true,
  )
  doc.addEventListener('keydown', (e) => {
    // Una tecla que fabrico un script no deshace, no esconde ni termina de editar.
    if (!e.isTrusted) return
    if (estado.editando) {
      if (e.key === 'Escape') {
        e.preventDefault()
        terminarEdicion(true)
      } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        terminarEdicion()
      } else if (e.key === ' ' && estado.editando.el.tagName === 'BUTTON') {
        // El navegador no escribe un espacio adentro de un boton (lo toma como apretarlo): se pone a mano.
        e.preventDefault()
        doc.execCommand('insertText', false, ' ')
      }
      return
    }
    if (e.key === 'Escape' && ui.menu && !ui.menu.hidden) {
      cerrarMenu()
      ui.mas.focus()
      return
    }
    // Desde aca, lo de adentro de la raiz se ve como el anfitrion: el campo con el foco se le pide a la raiz.
    const campo = esDelMarcador(e.target) ? /** @type {HTMLElement | null} */ (raiz.activeElement) : null
    if (campo && campo.tagName !== 'BUTTON') {
      // Esc adentro de un campo del panel (la nota, un color) lo suelta, sin perder lo escrito.
      if (e.key === 'Escape') campo.blur()
      return
    }
    // Usando la pagina, las teclas son de la pagina (escribir en un campo no esconde ni deshace nada).
    if (!marcando()) return
    // Marcando, la pagina no las recibe.
    if (!esDelMarcador(e.target)) e.stopPropagation()
    if (e.key === 'Escape') {
      if (estado.pendiente) cancelarPendiente()
      else if (estado.herramienta) apagarDibujo()
      else seleccionar(null)
    } else if (e.key === 'ArrowUp' && estado.seleccionado) {
      e.preventDefault()
      seleccionarContenedor()
    } else if (e.key === 'Delete' && estado.seleccionado && !estado.comoEstaba) esconder(estado.seleccionado, !estaEscondido(estado.seleccionado))
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      deshacerUltimo()
    }
  }, true)
  for (const tipo of ['keyup', 'keypress']) {
    doc.addEventListener(tipo, (e) => {
      if (marcando() && !estado.editando && !esDelMarcador(e.target)) e.stopPropagation()
    }, true)
  }
  window.addEventListener('scroll', actualizarCaja, true)
  window.addEventListener('resize', actualizarCaja)
  window.addEventListener('beforeunload', (e) => {
    if (!registro.vacio() && !estado.guardado) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
}

if (esLaPagina) {
  if (!doc.body) throw new Error('la pagina todavia no tiene cuerpo')
  montarBarra()
  montarPanel()
  montarCaja()
  montarEventos()
  // Colgado de la raiz del documento y no del cuerpo: un sitio que reemplaza su cuerpo no se lleva la interfaz.
  doc.documentElement.append(anfitrion)
  actualizarTodo()
}
