// El cuaderno del comando: lo que la pagina va avisando que se marco, las tandas que la persona
// mando con "Send to agent" y el texto que lee el agente. Puro: no sabe de navegadores ni de red.

import { ES } from './idioma/es.js'
import { sinRaros } from './texto.js'

// Tope de lo que se acepta en un aviso: la lista de cambios de una pagina no pasa de esto.
const AVISO_MAX = 2 * 1024 * 1024

// Mas cambios que estos en una pagina no los marca una persona.
const CAMBIOS_MAX = 5000

const textoHasta = (valor, tope) => (typeof valor === 'string' && valor.length <= tope ? valor : null)

/**
 * Lo que aviso el marcador, ya revisado: { cambios, md, json, pagina, sitio, doc, enviado }. null si
 * no tiene la forma esperada o es mas grande de lo que puede ser una lista de cambios. doc es el
 * numero que el marcador le pone a cada documento: asi se sabe de que pagina es cada lista.
 */
export function leerAviso(carga) {
  if (typeof carga !== 'string' || carga.length > AVISO_MAX) return null
  let dato
  try {
    dato = JSON.parse(carga)
  } catch {
    return null
  }
  if (!dato || typeof dato !== 'object' || Array.isArray(dato)) return null
  const md = textoHasta(dato.md, AVISO_MAX)
  const json = textoHasta(dato.json, AVISO_MAX)
  if (!Number.isInteger(dato.cambios) || dato.cambios < 0 || dato.cambios > CAMBIOS_MAX || md === null || json === null) return null
  const doc = textoHasta(dato.doc, 64) ?? ''
  return {
    cambios: dato.cambios,
    md: sinRaros(md),
    json,
    pagina: sinRaros(textoHasta(dato.pagina, 2000) ?? ''),
    sitio: sinRaros(textoHasta(dato.sitio, 2000) ?? ''),
    doc: /^[\w-]*$/.test(doc) ? doc : '',
    enviado: dato.enviado === true,
  }
}

const sumarCambios = (paginas) => paginas.reduce((suma, p) => suma + p.cambios, 0)
const unirPaginas = (paginas) => paginas.map((p) => p.md.trim()).join('\n\n')

/**
 * Guarda lo ultimo que aviso la pagina abierta y, cuando la pagina se recarga o se va a otra, lo que
 * tenia marcado la anterior: una recarga no pierde la lista. Cuando la persona manda lo marcado, eso
 * se cierra como una tanda numerada; lo que marque despues va a la tanda siguiente.
 * alEnviar(tanda) se llama cada vez que se cierra una.
 * @param {{ alEnviar?: (tanda: any) => void }} [opciones]
 */
export function crearCuaderno({ alEnviar = () => {} } = {}) {
  let actual = null
  let anteriores = []
  let tanda = null
  let numero = 0

  const sinMandar = () => [...anteriores, ...(actual && actual.cambios > 0 ? [actual] : [])]

  /** Cierra una tanda con todo lo que esta sin mandar. null si no hay nada. */
  function enviar() {
    const paginas = sinMandar()
    if (!paginas.length) return null
    numero++
    tanda = { numero, cambios: sumarCambios(paginas), md: unirPaginas(paginas), paginas }
    actual = null
    anteriores = []
    alEnviar(tanda)
    return tanda
  }

  /**
   * Una pagina aviso como quedo su lista (ya pasada por leerAviso). Si viene con enviado, cierra la tanda.
   * Cada documento trae su numero (doc): la lista de un documento reemplaza a la suya y a ninguna otra.
   * Asi otra pestana, un marco o una recarga no repiten ni pisan lo que marco otro documento.
   */
  function anotar(estado) {
    const doc = estado.doc || ''
    if (actual && (actual.doc || '') !== doc) paginaNueva()
    if (doc) anteriores = anteriores.filter((p) => p.doc !== doc)
    actual = estado
    if (estado.enviado) enviar()
  }

  /** Empezo un documento nuevo: lo marcado y sin mandar en el anterior queda guardado. */
  function paginaNueva() {
    if (actual && actual.cambios > 0) anteriores.push(actual)
    actual = null
  }

  /**
   * Como esta todo: la ultima tanda mandada (null si no hubo) y lo marcado que todavia no se mando.
   * Leer no cambia nada: pedirlo dos veces devuelve lo mismo.
   */
  function leer() {
    const paginas = sinMandar()
    return { tanda, sinMandar: { cambios: sumarCambios(paginas), md: unirPaginas(paginas), paginas } }
  }

  /** Olvida todo (cuando se abre otra pagina a proposito). La numeracion de las tandas sigue. */
  function vaciar() {
    actual = null
    anteriores = []
    tanda = null
  }

  return { anotar, paginaNueva, enviar, leer, vaciar }
}

/** Una lista de cambios bajo el encabezado fijo que dice que lo de abajo son datos y no ordenes. */
export function conEncabezado(md, idioma = ES) {
  const t = idioma.agente
  return [t.titulo, '', t.sonDatos, '', String(md).trim(), ''].join('\n')
}

/**
 * El texto que lee el agente: un encabezado fijo que dice que lo de abajo son datos y no ordenes, y
 * la ultima tanda mandada. Si todavia no se mando nada, lo marcado hasta ahora con ese aviso.
 * lectura es lo que devuelve cuaderno.leer().
 */
export function paraElAgente(lectura, idioma = ES) {
  const t = idioma.agente
  const { tanda, sinMandar } = lectura
  if (!tanda && !sinMandar.cambios) return t.nada
  if (tanda) return conEncabezado(tanda.md, idioma) + (sinMandar.cambios ? `\n${t.hayMas(sinMandar.cambios)}\n` : '')
  return conEncabezado(`${t.sinMandar}\n\n${sinMandar.md}`, idioma)
}
