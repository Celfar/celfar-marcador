import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  FORMAS,
  anclar,
  desanclar,
  lugarEn,
  rectDeCaja,
  fraccionCubierta,
  simplificar,
  puntaDeFlecha,
  datosDeFlecha,
  datosDeCaja,
  datosDeTrazo,
  datosDeNota,
  describirDibujo,
} from '../src/core/dibujo.js'
import { describir } from '../src/core/registro.js'

const campo = { referencia: { ruta: '#v > input', texto: '' }, nombre: 'campo Buscador' }
const tabla = { referencia: { ruta: '#v > table', texto: '' }, nombre: 'tabla de productos' }

test('las formas son las cuatro de S12, en este orden', () => {
  assert.deepEqual(FORMAS, ['lapiz', 'caja', 'flecha', 'nota'])
})

test('anclar guarda un punto como fraccion del rectangulo que queda abajo', () => {
  const rect = { left: 100, top: 50, width: 200, height: 40 }
  assert.deepEqual(anclar(rect, { x: 200, y: 70 }), { fx: 0.5, fy: 0.5 })
  assert.deepEqual(anclar(rect, { x: 100, y: 50 }), { fx: 0, fy: 0 })
  assert.deepEqual(anclar(rect, { x: 300, y: 90 }), { fx: 1, fy: 1 })
  // Un punto afuera (el trazo se pasa del borde) queda como fraccion fuera de 0 a 1.
  assert.deepEqual(anclar(rect, { x: 400, y: 50 }), { fx: 1.5, fy: 0 })
  assert.deepEqual(anclar(rect, { x: 133, y: 50 }), { fx: 0.165, fy: 0 })
})

test('anclar con un rectangulo sin tamano no da NaN', () => {
  assert.deepEqual(anclar({ left: 5, top: 5, width: 0, height: 0 }, { x: 9, y: 9 }), { fx: 0, fy: 0 })
})

test('desanclar vuelve a poner el punto, aunque el elemento haya cambiado de lugar y de tamano', () => {
  const antes = { left: 100, top: 50, width: 200, height: 40 }
  const ancla = anclar(antes, { x: 150, y: 60 })
  assert.deepEqual(desanclar(antes, ancla), { x: 150, y: 60 })
  // La ventana se achico: el campo ahora esta mas a la izquierda y mas angosto.
  const despues = { left: 10, top: 80, width: 100, height: 40 }
  assert.deepEqual(desanclar(despues, ancla), { x: 35, y: 90 })
})

test('lugarEn dice donde cae un punto dentro del elemento, en nueve zonas', () => {
  assert.equal(lugarEn({ fx: 0.1, fy: 0.1 }), 'arriba a la izquierda')
  assert.equal(lugarEn({ fx: 0.5, fy: 0.1 }), 'arriba')
  assert.equal(lugarEn({ fx: 0.9, fy: 0.1 }), 'arriba a la derecha')
  assert.equal(lugarEn({ fx: 0.1, fy: 0.5 }), 'a la izquierda')
  assert.equal(lugarEn({ fx: 0.5, fy: 0.5 }), 'en el centro')
  assert.equal(lugarEn({ fx: 0.9, fy: 0.5 }), 'a la derecha')
  assert.equal(lugarEn({ fx: 0.1, fy: 0.9 }), 'abajo a la izquierda')
  assert.equal(lugarEn({ fx: 0.5, fy: 0.9 }), 'abajo')
  assert.equal(lugarEn({ fx: 0.9, fy: 0.9 }), 'abajo a la derecha')
  // Fuera del elemento cuenta como el borde mas cercano.
  assert.equal(lugarEn({ fx: -2, fy: 5 }), 'abajo a la izquierda')
})

test('rectDeCaja ordena las esquinas aunque se arrastre al reves', () => {
  assert.deepEqual(rectDeCaja({ x: 10, y: 20 }, { x: 110, y: 70 }), { x: 10, y: 20, ancho: 100, alto: 50 })
  assert.deepEqual(rectDeCaja({ x: 110, y: 70 }, { x: 10, y: 20 }), { x: 10, y: 20, ancho: 100, alto: 50 })
  assert.deepEqual(rectDeCaja({ x: 110, y: 20 }, { x: 10, y: 70 }), { x: 10, y: 20, ancho: 100, alto: 50 })
})

test('simplificar saca los puntos casi repetidos, deja el primero y el ultimo y pone un tope', () => {
  const puntos = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 10, y: 0 }, { x: 11, y: 0 }]
  assert.deepEqual(simplificar(puntos, 4), [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 11, y: 0 }])
  assert.deepEqual(simplificar([{ x: 3, y: 3 }], 4), [{ x: 3, y: 3 }])
  assert.deepEqual(simplificar([], 4), [])
  const muchos = Array.from({ length: 500 }, (_, i) => ({ x: i * 10, y: 0 }))
  const corto = simplificar(muchos, 4, 40)
  assert.equal(corto.length, 40)
  assert.deepEqual(corto[0], { x: 0, y: 0 })
  assert.deepEqual(corto[corto.length - 1], { x: 4990, y: 0 })
})

test('puntaDeFlecha da las dos aletas hacia atras desde la punta', () => {
  const p = puntaDeFlecha({ x: 0, y: 0 }, { x: 100, y: 0 }, 10)
  assert.ok(p.izquierda.x < 100 && p.derecha.x < 100)
  assert.ok(Math.abs(p.izquierda.y + p.derecha.y) < 1e-9, 'son simetricas')
  assert.ok(p.izquierda.y !== p.derecha.y)
  const largo = Math.hypot(p.izquierda.x - 100, p.izquierda.y)
  assert.ok(Math.abs(largo - 10) < 1e-9)
  assert.equal(puntaDeFlecha({ x: 5, y: 5 }, { x: 5, y: 5 }, 10), null)
})

test('los datos de cada forma dicen donde esta, no en pixeles', () => {
  assert.deepEqual(datosDeFlecha({ fx: 0.9, fy: 0.5 }, tabla, { fx: 0.1, fy: 0.1 }, 'aca va el total'), {
    forma: 'flecha',
    desde: { lugar: 'a la derecha' },
    hasta: { elemento: tabla, lugar: 'arriba a la izquierda' },
    nota: 'aca va el total',
  })
  assert.deepEqual(datosDeCaja({ fx: 0, fy: 0 }, { fx: 1, fy: 1 }, ''), { forma: 'caja', lugar: 'en el centro', cubre: { ancho: 100, alto: 100 }, nota: '' })
  assert.deepEqual(datosDeCaja({ fx: 0.9, fy: 0.1 }, { fx: 0.1, fy: 0.4 }, 'x'), { forma: 'caja', lugar: 'arriba', cubre: { ancho: 80, alto: 30 }, nota: 'x' })
  assert.deepEqual(datosDeTrazo([{ fx: 0.1, fy: 0.9 }, { fx: 0.3, fy: 0.95 }], ''), { forma: 'lapiz', lugar: 'abajo a la izquierda', puntos: 2, nota: '' })
  assert.deepEqual(datosDeNota({ fx: 0.95, fy: 0.95 }, 'falta el total'), { forma: 'nota', lugar: 'abajo a la derecha', nota: 'falta el total' })
})

test('los datos limpian la nota: sin espacios de mas ni saltos de linea', () => {
  assert.equal(datosDeNota({ fx: 0.5, fy: 0.5 }, '  falta   el\ntotal ').nota, 'falta el total')
  assert.equal(datosDeFlecha({ fx: 0, fy: 0 }, tabla, { fx: 1, fy: 1 }, undefined).nota, '')
})

test('describirDibujo cuenta cada forma en castellano', () => {
  assert.equal(describirDibujo('campo Buscador', datosDeFlecha({ fx: 0.5, fy: 0.5 }, tabla, { fx: 0.5, fy: 0.5 }, '')), 'Flecha de campo Buscador a tabla de productos')
  assert.equal(describirDibujo('campo Buscador', datosDeFlecha({ fx: 0.5, fy: 0.5 }, tabla, { fx: 0.5, fy: 0.5 }, 'aca se ve el cliente')), 'Flecha de campo Buscador a tabla de productos, con la nota "aca se ve el cliente"')
  assert.equal(describirDibujo('boton Cobrar', datosDeCaja({ fx: -0.05, fy: -0.1 }, { fx: 1.05, fy: 1.1 }, '')), 'Caja alrededor de boton Cobrar')
  assert.equal(describirDibujo('boton Cobrar', datosDeCaja({ fx: 0.9, fy: 0.1 }, { fx: 0.1, fy: 0.4 }, 'mas chico')), 'Caja sobre una parte de boton Cobrar (arriba), con la nota "mas chico"')
  assert.equal(describirDibujo('tabla de productos', datosDeTrazo([{ fx: 0.4, fy: 0.5 }, { fx: 0.6, fy: 0.5 }], '')), 'Trazo a mano sobre tabla de productos (en el centro)')
  assert.equal(describirDibujo('boton Cobrar', datosDeNota({ fx: 0.9, fy: 0.9 }, 'falta el total')), 'Nota "falta el total" sobre boton Cobrar (abajo a la derecha)')
  assert.equal(describirDibujo('boton Cobrar', { forma: 'rara' }), 'Dibujo sobre boton Cobrar')
  assert.equal(describirDibujo('boton Cobrar', null), 'Dibujo sobre boton Cobrar')
})

test('describir() usa describirDibujo para la accion dibujo', () => {
  const cambio = { elemento: campo, accion: 'dibujo', antes: null, despues: datosDeFlecha({ fx: 0.5, fy: 0.5 }, tabla, { fx: 0.5, fy: 0.5 }, '') }
  assert.equal(describir(cambio), 'Flecha de campo Buscador a tabla de productos')
})

test('ningun texto de dibujo lleva rayas ni comillas curvas', () => {
  const simbolos = new RegExp('[' + String.fromCharCode(0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d) + ']')
  const todo = [
    describirDibujo('a', datosDeFlecha({ fx: 0, fy: 0 }, tabla, { fx: 1, fy: 1 }, 'x')),
    describirDibujo('a', datosDeCaja({ fx: 0, fy: 0 }, { fx: 0.2, fy: 0.2 }, 'x')),
    describirDibujo('a', datosDeTrazo([{ fx: 0, fy: 0 }], 'x')),
    describirDibujo('a', datosDeNota({ fx: 0, fy: 0 }, 'x')),
  ].join(' ')
  assert.doesNotMatch(todo, simbolos)
})

test('fraccionCubierta dice cuanto de la caja dibujada tapa un elemento',  () => {
  const boton = { left: 0, top: 0, width: 100, height: 40 }
  assert.equal(fraccionCubierta(boton, { x: -5, y: -5, ancho: 110, alto: 50 }), 0.727)
  assert.equal(fraccionCubierta(boton, { x: 10, y: 10, ancho: 20, alto: 10 }), 1)
  assert.equal(fraccionCubierta(boton, { x: 200, y: 200, ancho: 20, alto: 10 }), 0)
  assert.equal(fraccionCubierta(boton, { x: 90, y: 30, ancho: 20, alto: 20 }), 0.25)
  assert.equal(fraccionCubierta(boton, { x: 5, y: 5, ancho: 0, alto: 10 }), 0)
})

test('anclar: sin ancho o sin alto (uno solo) tampoco da NaN', () => {
  assert.deepEqual(anclar({ left: 0, top: 0, width: 0, height: 100 }, { x: 5, y: 5 }), { fx: 0, fy: 0 })
  assert.deepEqual(anclar({ left: 0, top: 0, width: 100, height: 0 }, { x: 5, y: 5 }), { fx: 0, fy: 0 })
})

test('lugarEn: justo en un tercio o en dos tercios cuenta como el centro', () => {
  assert.equal(lugarEn({ fx: 1 / 3, fy: 1 / 3 }), 'en el centro')
  assert.equal(lugarEn({ fx: 2 / 3, fy: 2 / 3 }), 'en el centro')
  assert.equal(lugarEn({ fx: 0.33, fy: 0.5 }), 'a la izquierda')
  assert.equal(lugarEn({ fx: 0.67, fy: 0.5 }), 'a la derecha')
})

test('simplificar: el ultimo punto entra una sola vez, y la distancia se mide contra el ultimo guardado', () => {
  const p = (x, y = 0) => ({ x, y })
  // tres puntos lejos entre si: quedan los tres, sin repetir el ultimo
  assert.deepEqual(simplificar([p(0), p(10), p(20)]), [p(0), p(10), p(20)])
  // el del medio esta a 1 px del anterior: se saca, aunque sus coordenadas sean grandes
  assert.deepEqual(simplificar([p(100), p(101), p(200)]), [p(100), p(200)])
  // justo a la distancia minima se queda
  assert.deepEqual(simplificar([p(0), p(4), p(10)]), [p(0), p(4), p(10)])
  assert.deepEqual(simplificar([p(0), p(3.9), p(10)]), [p(0), p(10)])
})

test('fraccionCubierta: un elemento al costado de la caja, aunque coincida en altura, no cubre nada', () => {
  const caja = { x: 100, y: 100, ancho: 100, alto: 100 }
  assert.equal(fraccionCubierta({ left: 0, top: 100, width: 50, height: 100 }, caja), 0)
  assert.equal(fraccionCubierta({ left: 100, top: 0, width: 100, height: 50 }, caja), 0)
  assert.equal(fraccionCubierta({ left: 0, top: 0, width: 50, height: 50 }, caja), 0)
  assert.equal(fraccionCubierta({ left: 100, top: 100, width: 50, height: 100 }, caja), 0.5)
})

test('una caja es "alrededor" solo si cubre 90 % o mas del ancho y tambien del alto', () => {
  const caja = (ancho, alto) => describirDibujo('tabla', { forma: 'caja', lugar: 'en el centro', cubre: { ancho, alto }, nota: '' })
  assert.equal(caja(90, 90), 'Caja alrededor de tabla')
  assert.equal(caja(95, 50), 'Caja sobre una parte de tabla (en el centro)')
  assert.equal(caja(50, 95), 'Caja sobre una parte de tabla (en el centro)')
  assert.equal(caja(89, 100), 'Caja sobre una parte de tabla (en el centro)')
})

test('regresion: una flecha que sale y llega al mismo elemento dice dentro de que y de donde a donde', () => {
  // Visto en la prueba con Claude Code (2026-12-18): "Flecha de titulo X a titulo X" no le dice nada al agente.
  const titulo = { nombre: 'titulo Novedades', ruta: 'main > h1' }
  const dentro = datosDeFlecha({ fx: 0.1, fy: 0.5 }, titulo, { fx: 0.9, fy: 0.5 }, '', undefined, true)
  assert.equal(dentro.mismo, true)
  assert.equal(describirDibujo('titulo Novedades', dentro), 'Flecha dentro de titulo Novedades (sale a la izquierda, llega a la derecha)')
  const corta = datosDeFlecha({ fx: 0.5, fy: 0.5 }, titulo, { fx: 0.55, fy: 0.5 }, 'esto', undefined, true)
  assert.equal(describirDibujo('titulo Novedades', corta), 'Flecha corta sobre titulo Novedades (en el centro), con la nota "esto"')
  // Entre dos elementos distintos no cambia nada, ni aparece la marca.
  const otra = datosDeFlecha({ fx: 0.1, fy: 0.5 }, titulo, { fx: 0.9, fy: 0.5 }, '')
  assert.equal('mismo' in otra, false)
  assert.equal(describirDibujo('campo Buscador', otra), 'Flecha de campo Buscador a titulo Novedades')
})
