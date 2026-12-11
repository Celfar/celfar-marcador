// Registro de cambios: la lista ordenada de lo que la persona marco, con deshacer, y su salida en
// JSON (para Claude) y en Markdown (para la persona). Puro: no sabe de DOM ni de archivos.

import { cita, unaLinea } from './texto.js'
import { describirDibujo } from './dibujo.js'

const VERSION = 1
// Cada una de estas es un hecho aparte: mover, agregar una pieza (y despues los dibujos) no se suman.
const NUNCA_SE_FUNDEN = new Set(['mover', 'agregar', 'dibujo'])

function medida(m) {
  if (!m) return '?'
  if (m.pct != null && m.px != null) return `${m.pct} % (${m.px} px)`
  if (m.px != null) return `${m.px} px`
  if (m.pct != null) return `${m.pct} %`
  return String(m)
}

function describirMover(nombre, despues) {
  const d = despues || {}
  const objetivo = d.objetivo?.nombre
  if (d.seccion?.nombre) {
    if (!objetivo) return `Mover ${nombre} a ${d.seccion.nombre}, al final`
    return `Mover ${nombre} a ${d.seccion.nombre}, ${d.relacion === 'despues' ? 'despues' : 'antes'} de ${objetivo}`
  }
  if (!objetivo) return `Mover ${nombre} al final`
  return `Mover ${nombre} ${d.relacion === 'despues' ? 'despues' : 'antes'} de ${objetivo}`
}

function describirTamano(nombre, antes, despues) {
  const a = antes || {}
  const d = despues || {}
  const partes = []
  if (d.ancho) partes.push(`${partes.length ? 'ancho' : `Ancho de ${nombre}`}: ${medida(a.ancho)} a ${medida(d.ancho)}`)
  if (d.alto) partes.push(`${partes.length ? 'alto' : `Alto de ${nombre}`}: ${medida(a.alto)} a ${medida(d.alto)}`)
  return partes.join('; ') || `Tamano de ${nombre} sin cambio`
}

function describirDesplazar(nombre, d) {
  const dx = Math.round(d?.dx || 0)
  const dy = Math.round(d?.dy || 0)
  const partes = []
  if (dx) partes.push(`${Math.abs(dx)} px a la ${dx > 0 ? 'derecha' : 'izquierda'}`)
  if (dy) partes.push(`${Math.abs(dy)} px ${dy > 0 ? 'abajo' : 'arriba'}`)
  if (!partes.length) return `Correr ${nombre}: vuelve a su lugar`
  return `Correr ${nombre} ${partes.join(' y ')} desde su lugar, sin cambiar el orden`
}

function describirAgregar(d) {
  const que = `${d?.etiqueta || 'pieza'}${d?.texto ? ' ' + d.texto : ''}`
  const objetivo = d?.objetivo?.nombre || 'la pagina'
  if (d?.relacion === 'dentro') return `Agregar ${que} dentro de ${objetivo}, al final`
  return `Agregar ${que} ${d?.relacion === 'antes' ? 'antes' : 'despues'} de ${objetivo}`
}

/** Una linea en castellano para un cambio. */
export function describir(cambio) {
  const nombre = cambio.elemento?.nombre || 'elemento'
  const { accion, antes, despues } = cambio
  switch (accion) {
    case 'mover':
      return describirMover(nombre, despues)
    case 'desplazar':
      return describirDesplazar(nombre, despues)
    case 'tamano':
      return describirTamano(nombre, antes, despues)
    case 'agregar':
      return describirAgregar(despues)
    case 'dibujo':
      return describirDibujo(nombre, despues)
    case 'texto':
      // En una pantalla con ingreso el texto de antes no se copia (R28): se dice solo el nuevo.
      if (antes == null) return `Texto de ${nombre}: cambiar a ${cita(despues)}`
      return `Texto de ${nombre}: ${cita(antes)} a ${cita(despues)}`
    case 'esconder':
      return despues ? `Esconder ${nombre}` : `Mostrar ${nombre}`
    case 'color':
      return `Color de texto de ${nombre}: ${antes} a ${despues}`
    case 'fondo':
      return `Color de fondo de ${nombre}: ${antes} a ${despues}`
    case 'letra':
      return `Tamano de letra de ${nombre}: ${antes} px a ${despues} px`
    case 'espacio':
      return `Espacio alrededor de ${nombre}: ${antes} px a ${despues} px`
    case 'nota':
      return `Nota sobre ${nombre}: ${cita(despues)}`
    default:
      return `Cambio ${accion} en ${nombre}: ${antes} a ${despues}`
  }
}

function mismaReferencia(a, b) {
  return a?.ruta === b?.ruta && a?.id === b?.id && a?.data?.valor === b?.data?.valor
}

function iguales(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function dondeEsta(ref) {
  if (!ref) return ''
  let s = ref.ruta || ''
  if (ref.data) s += ` (${ref.data.nombre}="${ref.data.valor}")`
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
export function crearRegistro({ ahora = () => new Date().toISOString() } = {}) {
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

  function lista() {
    return cambios.slice()
  }

  function vacio() {
    return cambios.length === 0
  }

  function aObjeto(meta = {}) {
    return {
      herramienta: 'celfar-marcador',
      version: VERSION,
      sitio: meta.sitio || '',
      pagina: meta.pagina || '',
      fecha: meta.fecha || ahora(),
      ventana: meta.ventana || null,
      cambios: cambios.map((c) => ({ ...c, descripcion: describir(c) })),
    }
  }

  function aJson(meta) {
    return JSON.stringify(aObjeto(meta), null, 2)
  }

  function aMarkdown(meta = {}) {
    // El sitio y la pagina salen de la pagina marcada: van en una sola linea, sin renglones de mas.
    const sitio = unaLinea(meta.sitio, 120).replace(/^https?:\/\//, '') || 'la pagina'
    const lineas = [`# Cambios marcados en ${sitio}`, '']
    const datos = []
    if (meta.pagina) datos.push(`Pagina: ${unaLinea(meta.pagina)}`)
    datos.push(`Fecha: ${fechaLegible(meta.fecha || ahora())}`)
    if (meta.ventana?.ancho) datos.push(`Ventana: ${meta.ventana.ancho} px de ancho`)
    lineas.push(datos.join('. ') + '.', '')
    if (!cambios.length) {
      lineas.push('Sin cambios marcados.', '')
      return lineas.join('\n')
    }
    cambios.forEach((c, i) => {
      lineas.push(`${i + 1}. ${describir(c)}.`)
      const donde = dondeEsta(c.elemento?.referencia)
      if (donde) lineas.push(`   Donde: ${unaLinea(donde)}`)
    })
    lineas.push('')
    return lineas.join('\n')
  }

  return { agregar, deshacer, lista, vacio, aObjeto, aJson, aMarkdown }
}
