// Referencia estable y nombre legible de un elemento de la pagina.
// Corre igual sobre un elemento del DOM y sobre un nodo de prueba con la misma forma minima:
// tagName, id, getAttribute, getAttributeNames, parentElement, children, childNodes, textContent.

import { ES } from './idioma/es.js'
import { enUnaLinea } from './texto.js'

const LARGO_TEXTO = 40
const LARGO_TEXTO_PROPIO = 120
const LARGO_SECCION = 40

// tipo legible y genero gramatical por etiqueta
const POR_ETIQUETA = {
  BUTTON: ['boton', 'm'],
  A: ['enlace', 'm'],
  H1: ['titulo', 'm'],
  H2: ['titulo', 'm'],
  H3: ['subtitulo', 'm'],
  H4: ['subtitulo', 'm'],
  H5: ['subtitulo', 'm'],
  H6: ['subtitulo', 'm'],
  P: ['parrafo', 'm'],
  IMG: ['imagen', 'f'],
  PICTURE: ['imagen', 'f'],
  SVG: ['icono', 'm'],
  VIDEO: ['video', 'm'],
  SECTION: ['seccion', 'f'],
  ARTICLE: ['tarjeta', 'f'],
  NAV: ['menu', 'm'],
  HEADER: ['cabecera', 'f'],
  FOOTER: ['pie', 'm'],
  MAIN: ['contenido principal', 'm'],
  ASIDE: ['columna lateral', 'f'],
  UL: ['lista', 'f'],
  OL: ['lista', 'f'],
  LI: ['item', 'm'],
  FORM: ['formulario', 'm'],
  INPUT: ['campo', 'm'],
  TEXTAREA: ['campo', 'm'],
  SELECT: ['campo', 'm'],
  LABEL: ['etiqueta', 'f'],
  TABLE: ['tabla', 'f'],
  TR: ['fila', 'f'],
  TD: ['celda', 'f'],
  TH: ['celda', 'f'],
  BLOCKQUOTE: ['cita', 'f'],
  FIGURE: ['figura', 'f'],
  DIALOG: ['ventana', 'f'],
  SPAN: ['bloque', 'm'],
  DIV: ['bloque', 'm'],
}

// Los que se nombran con el texto entre comillas (texto largo o de corrido).
const CON_COMILLAS = new Set(['parrafo', 'item', 'etiqueta', 'cita', 'celda'])
// Los que nunca se nombran por su texto: son contenedores.
const CONTENEDORES = new Set(['seccion', 'cabecera', 'pie', 'contenido principal', 'columna lateral', 'formulario', 'lista', 'tabla', 'fila', 'menu', 'ventana'])
// Contenedores que sirven para ubicar ("de la seccion Casos"). main no: no dice nada.
const SECCIONES = new Set(['SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'NAV', 'ASIDE', 'FORM', 'DIALOG'])

/** El ordinal en castellano ("primer", "tercera"). El de cada idioma esta en su archivo. */
export function ordinal(n, genero = 'm') {
  return ES.ordinal(n, genero)
}

// El idioma en el que se arman los nombres. tipo sigue siendo el identificador del codigo.
const idiomaDeOpciones = (opciones) => opciones?.idioma || ES

function etiqueta(el) {
  return String(el.tagName || '').toUpperCase()
}

function atributo(el, nombre) {
  const v = el.getAttribute ? el.getAttribute(nombre) : null
  return v == null ? '' : String(v)
}

function pareceBoton(el) {
  const clase = atributo(el, 'class').toLowerCase()
  const rol = atributo(el, 'role').toLowerCase()
  return rol === 'button' || /(^|[\s-_])(btn|boton|button|cta)([\s-_]|$)/.test(clase)
}

function pareceTarjeta(el) {
  // Solo la clase "card" o "tarjeta" (o "algo-card"): "tarjeta-media" es una parte, no una tarjeta.
  return atributo(el, 'class')
    .toLowerCase()
    .split(/\s+/)
    .some((t) => t === 'card' || t === 'tarjeta' || t.endsWith('-card') || t.endsWith('-tarjeta'))
}

/** { tipo, genero } del elemento. */
export function tipoDe(el) {
  const tag = etiqueta(el)
  if (tag === 'INPUT') {
    const t = atributo(el, 'type').toLowerCase()
    if (t === 'submit' || t === 'button' || t === 'reset') return { tipo: 'boton', genero: 'm' }
  }
  if ((tag === 'A' || tag === 'DIV' || tag === 'SPAN') && pareceBoton(el)) return { tipo: 'boton', genero: 'm' }
  if ((tag === 'DIV' || tag === 'LI') && pareceTarjeta(el)) return { tipo: 'tarjeta', genero: 'f' }
  const par = POR_ETIQUETA[tag]
  if (par) return { tipo: par[0], genero: par[1] }
  return { tipo: 'bloque', genero: 'm' }
}

export function colapsar(texto) {
  return enUnaLinea(texto || '')
}

export function textoCorto(texto, max = LARGO_TEXTO) {
  const t = colapsar(texto)
  if (t.length <= max) return t
  const corte = t.lastIndexOf(' ', max)
  return t.slice(0, corte > max / 2 ? corte : max).trimEnd() + '...'
}

function textoPorAtributo(el) {
  for (const nombre of ['aria-label', 'alt', 'title', 'placeholder']) {
    const v = colapsar(atributo(el, nombre))
    if (v) return textoCorto(v, LARGO_TEXTO_PROPIO)
  }
  return ''
}

// ---------- datos de la pantalla (paginas con ingreso) ----------
// Una pantalla con ingreso muestra datos de personas: el registro no los copia (R28). La regla es al
// reves de lo habitual: solo lleva texto lo que es de la interfaz (botones, rotulos de campo,
// encabezados de columna, el menu, la cabecera, el pie y las piezas que agrego la persona). Todo lo demas
// (celdas, parrafos, titulos, enlaces, el valor de un campo) se nombra por su tipo y su lugar.

const CELDAS = new Set(['TD', 'TH'])
const CAMPOS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])
// Rotulos: su texto lo escribio quien hizo la pantalla.
const ROTULOS = new Set(['LABEL', 'LEGEND', 'BUTTON'])
// Adentro de estos el texto es de la interfaz (el menu, el pie), no un dato.
const NAVEGACION = new Set(['NAV', 'HEADER', 'FOOTER'])

function tieneAncestro(el, tag) {
  for (let a = el.parentElement; a; a = a.parentElement) if (etiqueta(a) === tag) return true
  return false
}

/** La celda que es el elemento o que lo contiene (null si no esta en una tabla). */
function celdaDe(el) {
  for (let a = el; a && etiqueta(a) !== 'BODY'; a = a.parentElement) if (CELDAS.has(etiqueta(a))) return a
  return null
}

function esEncabezadoDeColumna(celda) {
  if (etiqueta(celda) !== 'TH') return false
  const alcance = atributo(celda, 'scope').toLowerCase()
  if (alcance === 'col') return true
  if (alcance === 'row') return false
  return !tieneAncestro(celda, 'TBODY')
}

/**
 * El texto de un elemento. Si esta armado solo con partes (un boton con un titulo y una bajada, sin
 * texto suelto entre ellas), las partes van separadas por un espacio: textContent las pega.
 */
function textoUnido(nodo) {
  const hijos = Array.from(nodo.childNodes || [])
  if (!hijos.length) return nodo.textContent || ''
  const partes = hijos.filter((h) => h.nodeType === 1)
  const hayTextoSuelto = hijos.some((h) => h.nodeType === 3 && /\S/.test(h.nodeValue ?? h.textContent ?? ''))
  const separador = !hayTextoSuelto && partes.length > 1 ? ' ' : ''
  return hijos.map((h) => (h.nodeType === 1 ? textoUnido(h) : h.nodeType === 3 ? (h.nodeValue ?? h.textContent ?? '') : '')).join(separador)
}

function tieneClase(el, clase) {
  return atributo(el, 'class').split(/\s+/).includes(clase)
}

/** El elemento es de la interfaz: un boton, un rotulo, un encabezado de columna, algo del menu, o una pieza agregada. */
function esDeLaInterfaz(el) {
  if (tipoDe(el).tipo === 'boton') return true
  for (let a = el; a && etiqueta(a) !== 'BODY'; a = a.parentElement) {
    const tag = etiqueta(a)
    if (ROTULOS.has(tag) || NAVEGACION.has(tag)) return true
    if (CELDAS.has(tag)) return esEncabezadoDeColumna(a)
    // Lo que agrego la persona con la paleta lo escribio ella: no es un dato de la pantalla.
    if (tieneClase(a, 'mk-nuevo')) return true
  }
  return false
}

/**
 * Si el texto del elemento es un dato de la pantalla que no hay que copiar. Solo con
 * opciones.sinDatos: sin ella nada es un dato y todo se nombra como siempre.
 */
export function esDato(el, opciones = {}) {
  if (!opciones.sinDatos) return false
  const tag = etiqueta(el)
  if (tag === 'INPUT') return !['submit', 'button', 'reset'].includes(atributo(el, 'type').toLowerCase())
  if (CAMPOS.has(tag)) return true
  return !esDeLaInterfaz(el)
}

/**
 * Un texto de una pantalla con ingreso que se puede cambiar sin copiarlo: el registro guarda solo
 * el texto nuevo, que lo escribe la persona. Una celda o un campo no: ahi hay un dato.
 */
export function esTextoDePantalla(el, opciones = {}) {
  return esDato(el, opciones) && !CAMPOS.has(etiqueta(el)) && !celdaDe(el)
}

function filasDe(tabla) {
  const filas = []
  const recorrer = (n) => {
    for (const h of n.children || []) {
      if (etiqueta(h) === 'TR') filas.push(h)
      recorrer(h)
    }
  }
  recorrer(tabla)
  return filas
}

/** "celda 2 de la fila 3 de la tabla": el lugar de una celda, sin su texto. */
function lugarDeCelda(celda, idioma) {
  const fila = celda.parentElement
  const columna = fila ? Array.from(fila.children).filter((c) => CELDAS.has(etiqueta(c))).indexOf(celda) + 1 : 1
  let tabla = fila
  while (tabla && etiqueta(tabla) !== 'TABLE') tabla = tabla.parentElement
  const numeroDeFila = tabla && fila ? filasDe(tabla).indexOf(fila) + 1 : 1
  return idioma.nombre.celda(columna, numeroDeFila)
}

/** El texto de un rotulo sin lo que hay adentro de sus campos (las opciones de un selector son datos). */
function textoSinCampos(el) {
  let texto = ''
  for (const h of el.childNodes || []) {
    if (h.nodeType === 3) texto += ` ${h.nodeValue ?? h.textContent ?? ''}`
    else if (h.nodeType === 1 && !CAMPOS.has(etiqueta(h)) && etiqueta(h) !== 'OPTION') texto += ` ${textoSinCampos(h)}`
  }
  return colapsar(texto)
}

/**
 * Texto con el que la persona reconoce al elemento: su texto visible si es corto, o el alt,
 * aria-label, title, placeholder o value. Vacio si no hay nada que sirva.
 */
export function textoPropio(el, opciones = {}) {
  const tag = etiqueta(el)
  if (tag === 'LABEL') return textoCorto(textoSinCampos(el), LARGO_TEXTO_PROPIO)
  const porAtributo = () => textoPorAtributo(el)
  if (esDato(el, opciones)) return CAMPOS.has(tag) ? porAtributo() : ''
  if (tag === 'IMG' || tag === 'SVG' || tag === 'PICTURE' || tag === 'VIDEO') return porAtributo()
  if (CAMPOS.has(tag)) {
    const v = colapsar(atributo(el, 'value'))
    return v ? textoCorto(v, LARGO_TEXTO_PROPIO) : porAtributo()
  }
  const { tipo } = tipoDe(el)
  if (CONTENEDORES.has(tipo)) return ''
  const propio = colapsar(textoUnido(el))
  if (!propio) return porAtributo()
  // Un bloque con hijos de bloque adentro no se describe por su texto: es un contenedor.
  // La tarjeta es la excepcion: su titulo la nombra.
  const hijos = Array.from(el.children || [])
  const tieneBloques = hijos.some((h) => {
    const t = etiqueta(h)
    return t === 'DIV' || t === 'P' || t === 'SECTION' || t === 'ARTICLE' || t === 'UL' || t === 'OL' || t === 'TABLE' || t === 'FORM' || /^H[1-6]$/.test(t)
  })
  if (tieneBloques) {
    if (tipo !== 'tarjeta') return ''
    const titulo = encabezadoDe(el)
    return titulo ? textoCorto(titulo, LARGO_TEXTO_PROPIO) : ''
  }
  if (propio.length > LARGO_TEXTO_PROPIO && !CON_COMILLAS.has(tipo) && tipo !== 'titulo' && tipo !== 'subtitulo') return porAtributo()
  return textoCorto(propio, LARGO_TEXTO_PROPIO)
}

function indiceEntreIguales(el) {
  const padre = el.parentElement
  if (!padre) return { indice: 1, total: 1 }
  const tag = etiqueta(el)
  const iguales = Array.from(padre.children || []).filter((h) => etiqueta(h) === tag)
  return { indice: iguales.indexOf(el) + 1, total: iguales.length }
}

/** Ruta tipo selector desde el ancestro con id mas cercano (o body). */
export function rutaDe(el) {
  const partes = []
  let actual = el
  while (actual && etiqueta(actual) !== 'HTML') {
    const tag = etiqueta(actual).toLowerCase()
    if (actual.id && /^[a-zA-Z][\w-]*$/.test(actual.id)) {
      partes.unshift('#' + actual.id)
      break
    }
    if (tag === 'body') {
      partes.unshift('body')
      break
    }
    const { total, indice } = indiceEntreIguales(actual)
    partes.unshift(total > 1 ? `${tag}:nth-of-type(${indice})` : tag)
    actual = actual.parentElement
  }
  return partes.join(' > ')
}

function encabezadoDe(el) {
  const pila = Array.from(el.children || [])
  while (pila.length) {
    const h = pila.shift()
    const t = etiqueta(h)
    if (/^H[1-6]$/.test(t)) {
      const texto = colapsar(h.textContent)
      if (texto) return texto
    }
    if (!SECCIONES.has(t)) pila.push(...Array.from(h.children || []))
  }
  return ''
}

/**
 * Nombre de un contenedor (seccion, tarjeta, cabecera, pie, menu): por su titulo o aria-label;
 * si no, por su posicion entre los iguales y la seccion que lo contiene.
 */
function nombreDeContenedor(el, opciones = {}) {
  const { tipo: id, genero } = tipoDe(el)
  const idioma = idiomaDeOpciones(opciones)
  const tipo = idioma.tipos[id]
  // Con ingreso el titulo de adentro puede ser un dato (el nombre de un cliente): vale solo el aria-label.
  const propio = colapsar(atributo(el, 'aria-label')) || (opciones.sinDatos && !esDeLaInterfaz(el) ? '' : encabezadoDe(el))
  if (propio) return idioma.nombre.contenedor(tipo, textoCorto(propio, LARGO_SECCION))
  const { indice, total } = indiceEntreIguales(el)
  let base = total > 1 ? idioma.nombre.posicion(idioma.ordinal(indice, genero), tipo) : tipo
  // El id lo escribe la pagina: va como cualquier otro texto suyo, en una linea y con tope.
  if (total === 1 && el.id && id !== 'cabecera' && id !== 'pie') base = idioma.nombre.conId(tipo, textoCorto(el.id, LARGO_SECCION))
  const seccion = seccionDe(el, opciones)
  return seccion ? idioma.nombre.de(base, seccion.nombre) : base
}

/** La seccion que contiene al elemento, con su nombre. null si no hay (main y body no cuentan). */
export function seccionDe(el, opciones = {}) {
  let actual = el.parentElement
  while (actual && etiqueta(actual) !== 'BODY' && etiqueta(actual) !== 'HTML') {
    if (SECCIONES.has(etiqueta(actual))) return { el: actual, nombre: nombreDeContenedor(actual, opciones) }
    actual = actual.parentElement
  }
  return null
}

function datoIdentificador(el) {
  const nombres = el.getAttributeNames ? el.getAttributeNames() : []
  for (const n of nombres) {
    if (!n.startsWith('data-')) continue
    const v = colapsar(atributo(el, n))
    if (v && v.length <= 80) return { nombre: n, valor: v }
  }
  return null
}

/** Referencia estable: id si tiene, si no un data-, y siempre la ruta y el texto corto. */
export function referencia(el, opciones = {}) {
  const ref = {}
  if (el.id) ref.id = el.id
  else if (!opciones.sinDatos) {
    // Con ingreso no se copia ningun data-: ahi suele ir el dato de la fila (el cliente, el documento).
    const dato = datoIdentificador(el)
    if (dato) ref.data = dato
  }
  ref.ruta = rutaDe(el)
  ref.texto = textoCorto(textoPropio(el, opciones), 60)
  return ref
}

/**
 * Nombre con el que la persona y el asistente hablan del elemento: "boton Enviar", "tercera tarjeta de la seccion Casos".
 * Con opciones.sinDatos, una celda de datos se nombra por su lugar: "celda 2 de la fila 3 de la tabla".
 */
export function nombreLegible(el, opciones = {}) {
  return nombrar(el, opciones).nombre
}

/**
 * El nombre y si es generico: un bloque sin nada que lo distinga de sus hermanos ("bloque Hola",
 * "bloque de la pagina"). Un hijo no se ubica por un padre generico: se ubica por la seccion.
 * @returns {{ nombre: string, generico: boolean }}
 */
function nombrar(el, opciones) {
  const { tipo: id, genero } = tipoDe(el)
  if (SECCIONES.has(etiqueta(el))) return { nombre: nombreDeContenedor(el, opciones), generico: false }
  const idioma = idiomaDeOpciones(opciones)
  if (CELDAS.has(etiqueta(el)) && esDato(el, opciones)) return { nombre: lugarDeCelda(el, idioma), generico: false }
  const tipo = idioma.tipos[id]
  const texto = textoPropio(el, opciones)
  if (texto && !CONTENEDORES.has(id)) {
    return { nombre: idioma.nombre.conTexto(tipo, textoCorto(texto), CON_COMILLAS.has(id)), generico: id === 'bloque' }
  }
  // Sin texto: por posicion entre los iguales y por donde esta.
  const { indice, total } = indiceEntreIguales(el)
  const base = total > 1 ? idioma.nombre.posicion(idioma.ordinal(indice, genero), tipo) : tipo
  const generico = id === 'bloque' && total <= 1
  const padre = el.parentElement
  const tagPadre = padre ? etiqueta(padre) : ''
  if (padre && tagPadre !== 'BODY' && tagPadre !== 'MAIN' && tagPadre !== 'HTML' && !SECCIONES.has(tagPadre)) {
    const delPadre = nombrar(padre, opciones)
    if (delPadre.nombre && !delPadre.generico) return { nombre: idioma.nombre.de(base, delPadre.nombre), generico }
  }
  const seccion = seccionDe(el, opciones)
  if (seccion) return { nombre: idioma.nombre.de(base, seccion.nombre), generico }
  return { nombre: idioma.nombre.deLaPagina(base), generico }
}
