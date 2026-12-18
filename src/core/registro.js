// Registro de cambios: la lista ordenada de lo que la persona marco, con deshacer, y su salida en
// JSON (para Claude) y en Markdown (para la persona). Puro: no sabe de DOM ni de archivos.

import { cita, unaLinea } from './texto.js'
import { describirDibujo } from './dibujo.js'
import { ES } from './idioma/es.js'

const VERSION = 1
// Lo mas largo que puede ser la frase de un cambio (dos citas, dos nombres y la nota entran de sobra).
const LARGO_DESCRIPCION = 1000
// Cada una de estas es un hecho aparte: mover, agregar una pieza (y despues los dibujos) no se suman.
const NUNCA_SE_FUNDEN = new Set(['mover', 'agregar', 'dibujo'])

function describirMover(f, nombre, despues) {
  const d = despues || {}
  const objetivo = d.objetivo?.nombre
  if (d.seccion?.nombre) return f.moverASeccion(nombre, d.seccion.nombre, d.relacion, objetivo)
  return f.mover(nombre, d.relacion, objetivo)
}

function describirTamano(f, nombre, antes, despues) {
  const a = antes || {}
  const d = despues || {}
  const partes = []
  // El nombre va una sola vez, en la primera medida: "Ancho de X: ...; alto: ...".
  if (d.ancho) partes.push(f.ancho(nombre, a.ancho, d.ancho))
  if (d.alto) partes.push(f.alto(partes.length ? null : nombre, a.alto, d.alto))
  return partes.join('; ') || f.tamanoIgual(nombre)
}

function describirDesplazar(f, nombre, d) {
  const dx = Math.round(d?.dx || 0)
  const dy = Math.round(d?.dy || 0)
  const partes = []
  if (dx) partes.push(f.aLoAncho(Math.abs(dx), dx > 0))
  if (dy) partes.push(f.aLoAlto(Math.abs(dy), dy > 0))
  if (!partes.length) return f.desplazarNada(nombre)
  return f.desplazar(nombre, partes)
}

function describirAgregar(f, d) {
  const etiqueta = d?.etiqueta || f.pieza
  const objetivo = d?.objetivo?.nombre || f.laPagina
  if (d?.relacion === 'dentro') return f.agregarDentro(etiqueta, d?.texto, objetivo)
  return f.agregar(etiqueta, d?.texto, d?.relacion === 'antes', objetivo)
}

/** Una linea para un cambio, en el idioma pedido (castellano si no se dice). */
export function describir(cambio, idioma = ES) {
  const f = idioma.frases
  const nombre = cambio.elemento?.nombre || f.elemento
  const { accion, antes, despues } = cambio
  switch (accion) {
    case 'mover':
      return describirMover(f, nombre, despues)
    case 'desplazar':
      return describirDesplazar(f, nombre, despues)
    case 'tamano':
      return describirTamano(f, nombre, antes, despues)
    case 'agregar':
      return describirAgregar(f, despues)
    case 'dibujo':
      return describirDibujo(nombre, despues, idioma)
    case 'texto':
      // En una pantalla con ingreso el texto de antes no se copia (R28): se dice solo el nuevo.
      if (antes == null) return f.textoNuevo(nombre, cita(despues))
      return f.texto(nombre, cita(antes), cita(despues))
    case 'esconder':
      return despues ? f.esconder(nombre) : f.mostrar(nombre)
    case 'color':
      return f.color(nombre, antes, despues)
    case 'fondo':
      return f.fondo(nombre, antes, despues)
    case 'letra':
      return f.letra(nombre, antes, despues)
    case 'espacio':
      return f.espacio(nombre, antes, despues)
    case 'nota':
      return f.nota(nombre, cita(despues))
    default:
      return f.otro(accion, nombre, antes, despues)
  }
}

/**
 * El mismo objeto con las claves en el idioma de salida. Los valores se traducen solo en los campos
 * de lista cerrada (accion, relacion, forma, pieza): una nota que diga "antes" queda como esta.
 */
export function traducir(valor, tabla, campo = '') {
  if (Array.isArray(valor)) return valor.map((v) => traducir(v, tabla))
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [Object.hasOwn(tabla.claves, k) ? tabla.claves[k] : k, traducir(v, tabla, k)]))
  }
  const fijos = Object.hasOwn(tabla.valores, campo) ? tabla.valores[campo] : null
  return fijos && typeof valor === 'string' && Object.hasOwn(fijos, valor) ? fijos[valor] : valor
}

function mismaReferencia(a, b) {
  return a?.ruta === b?.ruta && a?.id === b?.id && a?.data?.valor === b?.data?.valor
}

function iguales(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

// El nombre y el valor de un data- los escribe la pagina: cortos y sin comillas que cierren la cita.
const LARGO_DATA = 80

function dondeEsta(ref) {
  if (!ref) return ''
  let s = ref.ruta || ''
  if (ref.data) s += ` (${unaLinea(ref.data.nombre, LARGO_DATA)}="${unaLinea(ref.data.valor, LARGO_DATA).replace(/"/g, "'")}")`
  return s
}

function fechaLegible(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/**
 * Crea un registro vacio. ahora() se puede reemplazar en los tests.
 * Cada cambio: { elemento: { referencia, nombre }, accion, antes, despues }.
 */
export function crearRegistro({ ahora = () => new Date().toISOString(), idioma = ES } = {}) {
  const cambios = []
  let siguiente = 1

  function agregar(entrada) {
    const ultimo = cambios[cambios.length - 1]
    const seFunde =
      ultimo &&
      !NUNCA_SE_FUNDEN.has(entrada.accion) &&
      ultimo.accion === entrada.accion &&
      mismaReferencia(ultimo.elemento?.referencia, entrada.elemento?.referencia)
    if (seFunde) {
      if (iguales(ultimo.antes, entrada.despues)) {
        cambios.pop()
        return null
      }
      ultimo.despues = entrada.despues
      ultimo.hora = ahora()
      return ultimo
    }
    if (iguales(entrada.antes, entrada.despues)) return null
    const cambio = {
      n: siguiente++,
      elemento: entrada.elemento,
      accion: entrada.accion,
      antes: entrada.antes,
      despues: entrada.despues,
      hora: ahora(),
    }
    cambios.push(cambio)
    return cambio
  }

  function deshacer() {
    if (!cambios.length) return null
    return cambios.pop()
  }

  /**
   * Corrige un cambio que ya esta en la lista (el texto de una pieza recien agregada): es el mismo
   * hecho, mejor contado, y no un cambio nuevo. Devuelve el cambio, o null si ya no esta.
   * @param {number} n
   * @param {{ elemento?: any, despues?: any }} correccion
   */
  function retocar(n, { elemento, despues }) {
    const cambio = cambios.find((c) => c.n === n)
    if (!cambio) return null
    if (elemento) cambio.elemento = elemento
    if (despues !== undefined) cambio.despues = despues
    cambio.hora = ahora()
    return cambio
  }

  function lista() {
    return cambios.slice()
  }

  function vacio() {
    return cambios.length === 0
  }

  /** Empieza la lista de nuevo (lo marcado ya se entrego). La numeracion sigue, para no repetir un numero. */
  function vaciar() {
    cambios.length = 0
  }

  function aObjeto(meta = {}) {
    return {
      herramienta: 'celfar-marcador',
      version: VERSION,
      sitio: meta.sitio || '',
      pagina: meta.pagina || '',
      fecha: meta.fecha || ahora(),
      ventana: meta.ventana || null,
      cambios: cambios.map((c) => ({ ...c, descripcion: describir(c, idioma) })),
    }
  }

  function aJson(meta) {
    const objeto = aObjeto(meta)
    return JSON.stringify(idioma.json ? traducir(objeto, idioma.json) : objeto, null, 2)
  }

  function aMarkdown(meta = {}) {
    // El sitio y la pagina salen de la pagina marcada: van en una sola linea, sin renglones de mas.
    const t = idioma.md
    const sitio = unaLinea(meta.sitio, 120).replace(/^https?:\/\//, '') || t.laPagina
    const lineas = [t.titulo(sitio), '']
    const datos = []
    if (meta.pagina) datos.push(t.pagina(unaLinea(meta.pagina)))
    datos.push(t.fecha(fechaLegible(meta.fecha || ahora())))
    if (meta.ventana?.ancho) datos.push(t.ventana(meta.ventana.ancho))
    lineas.push(datos.join('. ') + '.', '')
    if (!cambios.length) {
      lineas.push(t.sinCambios, '')
      return lineas.join('\n')
    }
    cambios.forEach((c, i) => {
      // Segunda barrera: aunque un nombre trajera un renglon, cada cambio ocupa el suyo y nada mas.
      lineas.push(`${i + 1}. ${unaLinea(describir(c, idioma), LARGO_DESCRIPCION)}.`)
      const donde = dondeEsta(c.elemento?.referencia)
      if (donde) lineas.push(`   ${t.donde(unaLinea(donde))}`)
    })
    lineas.push('')
    return lineas.join('\n')
  }

  return { agregar, deshacer, retocar, lista, vacio, vaciar, aObjeto, aJson, aMarkdown }
}
