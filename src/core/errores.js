// Errores con codigo: quien falla dice que paso (un codigo y sus datos) y la capa de entrega lo
// cuenta en el idioma de la persona. El mensaje del error queda en castellano, como siempre.

import { ES } from './idioma/es.js'

export class ErrorConCodigo extends Error {
  /**
   * @param {string} codigo
   * @param {Record<string, any>} datos
   * @param {string} mensaje
   * @param {ErrorOptions} [opciones]
   */
  constructor(codigo, datos, mensaje, opciones) {
    super(mensaje, opciones)
    this.name = 'ErrorConCodigo'
    this.codigo = codigo
    this.datos = datos
  }
}

/**
 * El error de ese codigo, con su mensaje en castellano.
 * @param {string} codigo
 * @param {Record<string, any>} [datos]
 * @param {ErrorOptions} [opciones]
 */
export function falla(codigo, datos = {}, opciones) {
  return new ErrorConCodigo(codigo, datos, ES.cli.errores[codigo](datos), opciones)
}

/** Lo que se le muestra a la persona: el texto del codigo en su idioma, o el mensaje tal cual si no tiene codigo. */
export function mensajeDe(error, idioma = ES) {
  const codigo = /** @type {any} */ (error)?.codigo
  const texto = typeof codigo === 'string' && Object.hasOwn(idioma.cli.errores, codigo) ? idioma.cli.errores[codigo] : null
  return texto ? texto(/** @type {any} */ (error).datos || {}) : String(/** @type {any} */ (error)?.message ?? error)
}
