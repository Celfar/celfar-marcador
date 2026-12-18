// Dibujos encima de la pagina: lapiz, caja, flecha y nota (S12 del plan). Puro: sabe de fracciones
// y de frases, no del DOM. Cada punto se guarda como fraccion del rectangulo del elemento que queda
// abajo (D18): si la ventana cambia de ancho, el dibujo sigue saliendo del mismo campo.

import { cita, limpiarNota } from './texto.js'
import { ES } from './idioma/es.js'

export const FORMAS = Object.freeze(['lapiz', 'caja', 'flecha', 'nota'])

const REDONDEO = 1000
const redondear = (n) => Math.round(n * REDONDEO) / REDONDEO

/** Un punto de pantalla { x, y } como fraccion { fx, fy } del rectangulo { left, top, width, height }. */
export function anclar(rect, punto) {
  if (!rect.width || !rect.height) return { fx: 0, fy: 0 }
  return { fx: redondear((punto.x - rect.left) / rect.width), fy: redondear((punto.y - rect.top) / rect.height) }
}

/** Lo contrario de anclar: la fraccion sobre el rectangulo de ahora. */
export function desanclar(rect, ancla) {
  return { x: rect.left + ancla.fx * rect.width, y: rect.top + ancla.fy * rect.height }
}

function tercio(f) {
  return f < 1 / 3 ? 0 : f > 2 / 3 ? 2 : 1
}

/** En cual de las nueve zonas del elemento cae el punto. Fuera del elemento cuenta como el borde. */
export function lugarEn(ancla, idioma = ES) {
  return idioma.dibujo.zonas[tercio(ancla.fy)][tercio(ancla.fx)]
}

/** Dos esquinas, en cualquier orden, como { x, y, ancho, alto }. */
export function rectDeCaja(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), ancho: Math.abs(a.x - b.x), alto: Math.abs(a.y - b.y) }
}

/** Un trazo con menos puntos: sin los casi repetidos, con el primero y el ultimo, y un tope. */
export function simplificar(puntos, minimo = 4, maximo = 60) {
  if (puntos.length <= 1) return puntos.slice()
  const salida = [puntos[0]]
  for (let i = 1; i < puntos.length - 1; i++) {
    const ultimo = salida[salida.length - 1]
    if (Math.hypot(puntos[i].x - ultimo.x, puntos[i].y - ultimo.y) >= minimo) salida.push(puntos[i])
  }
  salida.push(puntos[puntos.length - 1])
  if (salida.length <= maximo) return salida // mutar:ignorar (con justo el tope, elegir de nuevo da los mismos puntos)
  return Array.from({ length: maximo }, (_, i) => salida[Math.round((i * (salida.length - 1)) / (maximo - 1))])
}

/** Que parte de una caja { x, y, ancho, alto } cubre un rectangulo { left, top, width, height }: de 0 a 1. */
export function fraccionCubierta(rect, caja) {
  const area = caja.ancho * caja.alto
  if (!area) return 0
  const ancho = Math.min(rect.left + rect.width, caja.x + caja.ancho) - Math.max(rect.left, caja.x)
  const alto = Math.min(rect.top + rect.height, caja.y + caja.alto) - Math.max(rect.top, caja.y)
  // Si no se tocan, el ancho o el alto en comun dan negativo: cuentan como cero.
  return redondear((Math.max(0, ancho) * Math.max(0, alto)) / area)
}

/** Las dos aletas de la punta de una flecha que va de desde a hasta. null si no hay direccion. */
export function puntaDeFlecha(desde, hasta, largo = 14) {
  const dx = hasta.x - desde.x
  const dy = hasta.y - desde.y
  if (!dx && !dy) return null
  const angulo = Math.atan2(dy, dx)
  const aleta = (giro) => ({ x: hasta.x + largo * Math.cos(angulo + Math.PI + giro), y: hasta.y + largo * Math.sin(angulo + Math.PI + giro) })
  return { izquierda: aleta(0.5), derecha: aleta(-0.5) }
}

// ---------- lo que se anota en el registro ----------

const pct = (f) => Math.round(f * 100)

function centroDe(anclas) {
  const fxs = anclas.map((a) => a.fx)
  const fys = anclas.map((a) => a.fy)
  return { fx: (Math.min(...fxs) + Math.max(...fxs)) / 2, fy: (Math.min(...fys) + Math.max(...fys)) / 2 }
}

/** mismo: la flecha sale y llega al mismo elemento. Se anota solo cuando es asi. */
export function datosDeFlecha(desde, elementoHasta, hasta, nota, idioma = ES, mismo = false) {
  const datos = { forma: 'flecha', desde: { lugar: lugarEn(desde, idioma) }, hasta: { elemento: elementoHasta, lugar: lugarEn(hasta, idioma) }, nota: limpiarNota(nota) }
  return mismo ? { ...datos, mismo: true } : datos
}

export function datosDeCaja(a, b, nota, idioma = ES) {
  return {
    forma: 'caja',
    lugar: lugarEn(centroDe([a, b]), idioma),
    cubre: { ancho: pct(Math.abs(a.fx - b.fx)), alto: pct(Math.abs(a.fy - b.fy)) },
    nota: limpiarNota(nota),
  }
}

export function datosDeTrazo(anclas, nota, idioma = ES) {
  return { forma: 'lapiz', lugar: lugarEn(centroDe(anclas), idioma), puntos: anclas.length, nota: limpiarNota(nota) }
}

export function datosDeNota(ancla, texto, idioma = ES) {
  return { forma: 'nota', lugar: lugarEn(ancla, idioma), nota: limpiarNota(texto) }
}

/** Una linea para un dibujo. nombre es el del elemento que queda abajo (donde sale, si es flecha). */
export function describirDibujo(nombre, d, idioma = ES) {
  const f = idioma.dibujo
  const conNota = d?.nota ? f.conNota(cita(d.nota)) : ''
  switch (d?.forma) {
    case 'flecha':
      // Dentro de un mismo elemento, "de X a X" no dice nada: se dice de que parte a que parte.
      if (d.mismo && d.desde?.lugar && d.hasta?.lugar) {
        return d.desde.lugar === d.hasta.lugar ? f.flechaCorta(nombre, d.desde.lugar, conNota) : f.flechaDentro(nombre, d.desde.lugar, d.hasta.lugar, conNota)
      }
      return f.flecha(nombre, d.hasta?.elemento?.nombre || f.otroLugar, conNota)
    case 'caja': {
      const entera = (d.cubre?.ancho ?? 0) >= 90 && (d.cubre?.alto ?? 0) >= 90
      return entera ? f.cajaEntera(nombre, conNota) : f.cajaParte(nombre, d.lugar, conNota)
    }
    case 'lapiz':
      return f.lapiz(nombre, d.lugar, conNota)
    case 'nota':
      return f.nota(cita(d.nota), nombre, d.lugar)
    default:
      return f.otro(nombre)
  }
}
