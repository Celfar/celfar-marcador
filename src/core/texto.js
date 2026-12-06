// Utilidades de texto compartidas por el registro y los dibujos. Puro.

const LARGO_CITA = 80

/** Una frase entre comillas rectas, en una sola linea y con tope de largo. */
export function cita(texto) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim()
  const corto = t.length > LARGO_CITA ? t.slice(0, LARGO_CITA).trimEnd() + '...' : t
  return `"${corto.replace(/"/g, "'")}"`
}

/** Una nota de una sola linea, sin espacios de mas. */
export function limpiarNota(texto) {
  return String(texto ?? '').replace(/\s+/g, ' ').trim()
}
