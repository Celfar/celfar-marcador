import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PIEZAS, piezaPorId, arbolDe, lugaresPara, datosDeAgregado } from '../src/core/piezas.js'

const PROHIBIDOS = [0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d].map((n) => String.fromCharCode(n))

function textos(arbol) {
  return [arbol.texto || '', ...(arbol.hijos || []).flatMap(textos)]
}

test('la paleta tiene las siete piezas, en este orden', () => {
  assert.deepEqual(PIEZAS.map((p) => p.id), ['titulo', 'texto', 'boton', 'campo', 'caja', 'imagen', 'tabla'])
  assert.deepEqual(
    PIEZAS.map((p) => p.etiqueta),
    ['titulo', 'texto', 'boton', 'campo', 'caja', 'imagen de relleno', 'tabla'],
  )
})

test('piezaPorId devuelve la pieza o null', () => {
  assert.equal(piezaPorId('boton').etiqueta, 'boton')
  assert.equal(piezaPorId('nada'), null)
  assert.equal(piezaPorId(undefined), null)
})

test('cada pieza arma un arbol con etiqueta HTML y sin texto prohibido', () => {
  for (const p of PIEZAS) {
    const arbol = arbolDe(p.id)
    assert.match(arbol.etiqueta, /^[a-z][a-z0-9]*$/, p.id)
    for (const t of textos(arbol)) {
      for (const c of PROHIBIDOS) assert.ok(!t.includes(c), `${p.id}: ${t}`)
    }
  }
})

test('los textos de arranque dicen que son nuevos y se pueden cambiar', () => {
  assert.equal(arbolDe('titulo').etiqueta, 'h2')
  assert.equal(arbolDe('titulo').texto, 'Titulo nuevo')
  assert.equal(arbolDe('texto').etiqueta, 'p')
  assert.equal(arbolDe('boton').etiqueta, 'button')
  assert.equal(arbolDe('boton').atributos.type, 'button')
  assert.equal(arbolDe('boton').texto, 'Boton nuevo')
  assert.equal(arbolDe('caja').texto, 'Caja nueva')
})

test('el campo lleva su texto en un rotulo editable y un input', () => {
  const campo = arbolDe('campo')
  assert.equal(campo.etiqueta, 'div')
  assert.deepEqual(campo.hijos.map((h) => h.etiqueta), ['span', 'input'])
  assert.equal(campo.hijos[0].texto, 'Campo nuevo')
  assert.equal(campo.hijos[1].atributos.type, 'text')
})

test('la imagen de relleno es una img con alt, medidas y una imagen que no pide nada a la red', () => {
  const img = arbolDe('imagen')
  assert.equal(img.etiqueta, 'img')
  assert.equal(img.atributos.alt, 'Imagen de relleno')
  assert.equal(img.atributos.width, '320')
  assert.equal(img.atributos.height, '180')
  assert.match(img.atributos.src, /^data:image\/svg\+xml,/)
})

test('la tabla tiene encabezado y dos filas de datos', () => {
  const tabla = arbolDe('tabla')
  assert.equal(tabla.etiqueta, 'table')
  const filas = tabla.hijos[0].hijos
  assert.equal(filas.length, 3)
  assert.deepEqual(filas[0].hijos.map((c) => c.etiqueta), ['th', 'th', 'th'])
  assert.deepEqual(filas[1].hijos.map((c) => c.etiqueta), ['td', 'td', 'td'])
})

test('arbolDe da una copia nueva cada vez y null si la pieza no existe', () => {
  const a = arbolDe('boton')
  a.texto = 'Otro'
  a.atributos.type = 'submit'
  assert.equal(arbolDe('boton').texto, 'Boton nuevo')
  assert.equal(arbolDe('boton').atributos.type, 'button')
  assert.equal(arbolDe('nada'), null)
})

test('lugaresPara dice donde se puede poner una pieza respecto de un elemento', () => {
  assert.deepEqual(lugaresPara('DIV'), { antes: true, despues: true, dentro: true })
  assert.deepEqual(lugaresPara('section'), { antes: true, despues: true, dentro: true })
  assert.deepEqual(lugaresPara('BUTTON'), { antes: true, despues: true, dentro: false })
  assert.deepEqual(lugaresPara('INPUT'), { antes: true, despues: true, dentro: false })
  assert.deepEqual(lugaresPara('IMG'), { antes: true, despues: true, dentro: false })
  assert.deepEqual(lugaresPara('TD'), { antes: false, despues: false, dentro: true })
  assert.deepEqual(lugaresPara('TR'), { antes: false, despues: false, dentro: false })
  assert.deepEqual(lugaresPara('TABLE'), { antes: true, despues: true, dentro: false })
  assert.deepEqual(lugaresPara('LI'), { antes: false, despues: false, dentro: true })
  assert.deepEqual(lugaresPara('OPTION'), { antes: false, despues: false, dentro: false })
})

test('datosDeAgregado arma lo que se anota en el registro', () => {
  const objetivo = { referencia: { ruta: '#f > button' }, nombre: 'boton Facturar' }
  const d = datosDeAgregado('boton', 'despues', objetivo)
  assert.deepEqual(d, { pieza: 'boton', etiqueta: 'boton', texto: 'Boton nuevo', relacion: 'despues', objetivo })
  assert.equal(datosDeAgregado('imagen', 'antes', objetivo).texto, '')
  assert.equal(datosDeAgregado('tabla', 'dentro', objetivo).relacion, 'dentro')
})

test('datosDeAgregado rechaza una pieza o un lugar que no existe', () => {
  const objetivo = { referencia: { ruta: 'x' }, nombre: 'caja' }
  assert.equal(datosDeAgregado('nada', 'antes', objetivo), null)
  assert.equal(datosDeAgregado('boton', 'encima', objetivo), null)
  assert.equal(datosDeAgregado('boton', 'antes', null), null)
})
