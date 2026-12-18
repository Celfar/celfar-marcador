// Paleta de piezas que se pueden agregar a una pagina: siete, ni una mas (S11 del plan).
// Puro: describe cada pieza como un arbol { etiqueta, atributos, texto, hijos }; el marcador lo
// convierte en elementos del DOM. Los textos de arranque dicen "nuevo" para que se noten.

import { ES } from './idioma/es.js'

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

// Cada pieza: su id y como arma su arbol con los textos del idioma (una funcion, para dar siempre una
// copia nueva). Como se llama en el panel y con que texto arranca esta en idioma/.
/** @type {[string, (t: any) => any][]} */
const DEFINICIONES = [
  ['titulo', (t) => nodo('h2', t.texto)],
  ['texto', (t) => nodo('p', t.texto)],
  ['boton', (t) => nodo('button', t.texto, { type: 'button' })],
  ['campo', (t) => nodo('div', '', {}, [nodo('span', t.texto), nodo('input', '', { type: 'text' })])],
  ['caja', (t) => nodo('div', t.texto)],
  ['imagen', (t) => nodo('img', '', { src: IMAGEN_DE_RELLENO, alt: t.alt, width: '320', height: '180' })],
  [
    'tabla',
    (t) =>
      nodo('table', '', {}, [
        nodo('tbody', '', {}, [
          celdas('th', [1, 2, 3].map((n) => `${t.columna} ${n}`)),
          celdas('td', [t.dato, t.dato, t.dato]),
          celdas('td', [t.dato, t.dato, t.dato]),
        ]),
      ]),
  ],
]

/** Las piezas con su nombre en ese idioma: [{ id, etiqueta }]. */
export function piezasEn(idioma = ES) {
  return DEFINICIONES.map(([id]) => Object.freeze({ id, etiqueta: idioma.piezas[id].etiqueta }))
}

export const PIEZAS = Object.freeze(piezasEn(ES))

export const RELACIONES = Object.freeze(['antes', 'despues', 'dentro'])

export function piezaPorId(id, idioma = ES) {
  return piezasEn(idioma).find((p) => p.id === id) || null
}

/** Arbol de la pieza, siempre una copia nueva. null si no existe. */
export function arbolDe(id, idioma = ES) {
  const def = DEFINICIONES.find((d) => d[0] === id)
  return def ? def[1](idioma.piezas[id]) : null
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
export function datosDeAgregado(piezaId, relacion, objetivo, idioma = ES) {
  const pieza = piezaPorId(piezaId, idioma)
  if (!pieza || !RELACIONES.includes(relacion) || !objetivo) return null
  return { pieza: pieza.id, etiqueta: pieza.etiqueta, texto: arbolDe(pieza.id, idioma).texto, relacion, objetivo }
}
