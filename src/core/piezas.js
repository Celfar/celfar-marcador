// Paleta de piezas que se pueden agregar a una pagina: siete, ni una mas (S11 del plan).
// Puro: describe cada pieza como un arbol { etiqueta, atributos, texto, hijos }; el marcador lo
// convierte en elementos del DOM. Los textos de arranque dicen "nuevo" para que se noten.

const IMAGEN_DE_RELLENO =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">' +
      '<rect width="320" height="180" fill="#e3e0d8"/>' +
      '<path d="M0 0L320 180M320 0L0 180" stroke="#b9bcc4" stroke-width="2"/></svg>',
  )

function nodo(etiqueta, texto = '', atributos = {}, hijos = []) {
  return { etiqueta, atributos, texto, hijos }
}

function celdas(etiqueta, textos) {
  return nodo('tr', '', {}, textos.map((t) => nodo(etiqueta, t)))
}

// id, como se llama en castellano y como arma su arbol (una funcion para dar siempre una copia nueva).
/** Cada pieza: su id, como se llama en el panel y la funcion que arma su arbol. @type {[string, string, () => any][]} */
const DEFINICIONES = [
  ['titulo', 'titulo', () => nodo('h2', 'Titulo nuevo')],
  ['texto', 'texto', () => nodo('p', 'Texto nuevo')],
  ['boton', 'boton', () => nodo('button', 'Boton nuevo', { type: 'button' })],
  ['campo', 'campo', () => nodo('div', '', {}, [nodo('span', 'Campo nuevo'), nodo('input', '', { type: 'text' })])],
  ['caja', 'caja', () => nodo('div', 'Caja nueva')],
  ['imagen', 'imagen de relleno', () => nodo('img', '', { src: IMAGEN_DE_RELLENO, alt: 'Imagen de relleno', width: '320', height: '180' })],
  [
    'tabla',
    'tabla',
    () =>
      nodo('table', '', {}, [
        nodo('tbody', '', {}, [
          celdas('th', ['Columna 1', 'Columna 2', 'Columna 3']),
          celdas('td', ['Dato', 'Dato', 'Dato']),
          celdas('td', ['Dato', 'Dato', 'Dato']),
        ]),
      ]),
  ],
]

export const PIEZAS = Object.freeze(DEFINICIONES.map(([id, etiqueta]) => Object.freeze({ id, etiqueta })))

export const RELACIONES = Object.freeze(['antes', 'despues', 'dentro'])

export function piezaPorId(id) {
  return PIEZAS.find((p) => p.id === id) || null
}

/** Arbol de la pieza, siempre una copia nueva. null si no existe. */
export function arbolDe(id) {
  const def = DEFINICIONES.find((d) => d[0] === id)
  return def ? def[2]() : null
}

// Donde el HTML deja poner algo: al lado de estas etiquetas no (romperian la tabla o la lista)...
const SIN_LADO = new Set(['TR', 'TD', 'TH', 'THEAD', 'TBODY', 'TFOOT', 'COLGROUP', 'CAPTION', 'LI', 'OPTION', 'OPTGROUP'])
// ...y adentro solo de estos contenedores.
const CON_ADENTRO = new Set(['DIV', 'SECTION', 'ARTICLE', 'MAIN', 'ASIDE', 'HEADER', 'FOOTER', 'NAV', 'FORM', 'LI', 'TD', 'TH', 'BODY', 'FIGURE', 'DIALOG', 'BLOCKQUOTE'])

/** Que lugares tiene una pieza respecto de un elemento con esa etiqueta. */
export function lugaresPara(etiqueta) {
  const t = String(etiqueta || '').toUpperCase()
  const lado = !SIN_LADO.has(t)
  return { antes: lado, despues: lado, dentro: CON_ADENTRO.has(t) }
}

/** Lo que se anota en el registro al agregar una pieza. null si la pieza, el lugar o el elemento no valen. */
export function datosDeAgregado(piezaId, relacion, objetivo) {
  const pieza = piezaPorId(piezaId)
  if (!pieza || !RELACIONES.includes(relacion) || !objetivo) return null
  return { pieza: pieza.id, etiqueta: pieza.etiqueta, texto: arbolDe(pieza.id).texto, relacion, objetivo }
}
