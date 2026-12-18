// Los idiomas del marcador. El nucleo recibe el idioma como parametro y, si no llega, usa castellano:
// asi todo lo que ya existia sigue saliendo igual. Que idioma va por defecto para quien lo usa lo
// decide la capa de entrega (la interfaz y el comando), no el nucleo.

import { ES } from './es.js'
import { EN } from './en.js'

export const IDIOMAS = Object.freeze({ es: ES, en: EN })

/** El idioma con ese codigo ("es", "en"). Castellano si no se conoce. */
export function idiomaDe(codigo) {
  return Object.hasOwn(IDIOMAS, String(codigo)) ? IDIOMAS[codigo] : ES
}
