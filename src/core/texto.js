// Utilidades de texto compartidas por el registro y los dibujos. Puro.

const LARGO_CITA = 80

// Caracteres de control (menos el salto de linea y la tabulacion), los que dan vuelta el sentido del
// texto y los invisibles: en lo que va a leer el agente, o a mostrar una terminal, no hacen falta.
const RAROS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g

/** El texto sin caracteres de control, de direccion ni invisibles. Los saltos de linea quedan. */
export function sinRaros(texto) {
  return String(texto ?? '').replace(/\r\n?/g, '\n').replace(RAROS, '')
}

/** El texto en una sola linea: sin caracteres raros, sin renglones y sin espacios de mas. */
export function enUnaLinea(texto) {
  return sinRaros(texto).replace(/\s+/g, ' ').trim()
}

/** Una frase entre comillas rectas, en una sola linea y con tope de largo. */
export function cita(texto) {
  const t = enUnaLinea(texto)
  const corto = t.length > LARGO_CITA ? t.slice(0, LARGO_CITA).trimEnd() + '...' : t
  return `"${corto.replace(/"/g, "'")}"`
}

/** Una nota de una sola linea, sin espacios de mas. */
export function limpiarNota(texto) {
  return enUnaLinea(texto)
}

/**
 * Un texto que viene de la pagina, en una sola linea y con tope: asi no puede meter renglones propios
 * en lo que despues se lee como el registro.
 */
export function unaLinea(texto, tope = 300) {
  const t = enUnaLinea(texto)
  return t.length > tope ? t.slice(0, tope).trimEnd() + '...' : t
}
