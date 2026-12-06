import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodo } from './dom-falso.js'
import { referencia, nombreLegible, textoPropio, esDato } from '../src/core/referencias.js'
import { crearRegistro } from '../src/core/registro.js'

const SIN = { sinDatos: true }

function pantalla() {
  const filas = {
    cabecera: nodo('tr', {}, [nodo('th', {}, ['Cliente']), nodo('th', {}, ['Telefono']), nodo('th', {}, [])]),
    ana: nodo('tr', { 'data-id': '42' }, [
      nodo('td', { 'data-cliente': 'Ana Gomez' }, ['Ana Gomez']),
      nodo('td', {}, ['5550001111']),
      nodo('td', {}, [nodo('button', { type: 'button' }, ['Eliminar'])]),
    ]),
    luis: nodo('tr', {}, [
      nodo('td', {}, [nodo('a', { href: '#c2' }, ['Luis Perez'])]),
      nodo('td', {}, [nodo('span', {}, ['5550002222'])]),
      nodo('td', {}, []),
    ]),
  }
  const campos = {
    nombre: nodo('input', { type: 'text', value: 'Ana Gomez', placeholder: 'Nombre' }),
    tel: nodo('input', { type: 'tel', value: '5550001111' }),
    cliente: nodo('select', { 'aria-label': 'Cliente' }, [nodo('option', {}, ['Ana Gomez']), nodo('option', {}, ['Luis Perez'])]),
    nota: nodo('textarea', {}, ['nota privada del cliente']),
    guardar: nodo('button', {}, ['Guardar']),
    enviar: nodo('input', { type: 'submit', value: 'Enviar' }),
  }
  const tabla = nodo('table', {}, [nodo('thead', {}, [filas.cabecera]), nodo('tbody', {}, [filas.ana, filas.luis])])
  const cuerpo = nodo('body', {}, [
    nodo('main', {}, [tabla, nodo('form', {}, [campos.nombre, campos.tel, campos.cliente, campos.nota, campos.guardar, campos.enviar])]),
  ])
  return { cuerpo, tabla, filas, campos, celdas: { ana: filas.ana.children, luis: filas.luis.children, cabecera: filas.cabecera.children } }
}

test('sin la opcion todo sigue como antes: la celda se nombra por su texto', () => {
  const { celdas } = pantalla()
  assert.equal(nombreLegible(celdas.ana[0]), 'celda "Ana Gomez"')
  assert.equal(referencia(celdas.ana[1]).texto, '5550001111')
  assert.equal(esDato(celdas.ana[0]), false)
})

test('una celda del cuerpo de la tabla se nombra por su lugar, sin su texto', () => {
  const { celdas } = pantalla()
  assert.equal(nombreLegible(celdas.ana[0], SIN), 'celda 1 de la fila 2 de la tabla')
  assert.equal(nombreLegible(celdas.ana[1], SIN), 'celda 2 de la fila 2 de la tabla')
  assert.equal(nombreLegible(celdas.luis[0], SIN), 'celda 1 de la fila 3 de la tabla')
  assert.equal(textoPropio(celdas.ana[0], SIN), '')
  assert.equal(referencia(celdas.ana[0], SIN).texto, '')
})

test('la referencia de una celda no lleva sus atributos data- pero si su lugar', () => {
  const { celdas } = pantalla()
  const ref = referencia(celdas.ana[0], SIN)
  assert.equal(ref.data, undefined)
  assert.match(ref.ruta, /td/)
  assert.ok(!JSON.stringify(ref).includes('Ana Gomez'))
  // Una fila (no es una celda) conserva su identificador: es un numero, no un dato de la persona.
  const fila = pantalla().filas.ana
  assert.deepEqual(referencia(fila, SIN).data, { nombre: 'data-id', valor: '42' })
})

test('los encabezados de la tabla y los botones conservan su texto', () => {
  const { celdas } = pantalla()
  assert.equal(nombreLegible(celdas.cabecera[0], SIN), 'celda "Cliente"')
  assert.equal(esDato(celdas.cabecera[0], SIN), false)
  assert.equal(nombreLegible(celdas.ana[2].children[0], SIN), 'boton Eliminar')
  assert.equal(esDato(celdas.ana[2].children[0], SIN), false)
})

test('un enlace o un texto adentro de una celda tampoco lleva su texto', () => {
  const { celdas } = pantalla()
  const enlace = celdas.luis[0].children[0]
  const texto = celdas.luis[1].children[0]
  assert.equal(esDato(enlace, SIN), true)
  assert.equal(nombreLegible(enlace, SIN), 'enlace de la celda 1 de la fila 3 de la tabla')
  assert.equal(nombreLegible(texto, SIN), 'bloque de la celda 2 de la fila 3 de la tabla')
  assert.equal(referencia(enlace, SIN).texto, '')
})

test('un campo no lleva su valor, pero si su rotulo', () => {
  const { campos } = pantalla()
  assert.equal(esDato(campos.nombre, SIN), true)
  assert.equal(nombreLegible(campos.nombre, SIN), 'campo Nombre')
  assert.equal(referencia(campos.nombre, SIN).texto, 'Nombre')
  const sinRotulo = nombreLegible(campos.tel, SIN)
  assert.ok(!sinRotulo.includes('3624'), sinRotulo)
  assert.equal(referencia(campos.tel, SIN).texto, '')
  // El mismo campo sin la opcion se nombraba por su valor.
  assert.equal(nombreLegible(campos.nombre), 'campo Ana Gomez')
})

test('un desplegable y un area de texto no dejan salir lo que tienen adentro', () => {
  const { campos } = pantalla()
  const nombres = [nombreLegible(campos.cliente, SIN), nombreLegible(campos.nota, SIN)]
  const refs = JSON.stringify([referencia(campos.cliente, SIN), referencia(campos.nota, SIN)])
  for (const t of [...nombres, refs]) {
    assert.ok(!/Ana Gomez|Luis Perez|nota privada/.test(t), t)
  }
  assert.equal(nombreLegible(campos.cliente, SIN), 'campo Cliente')
})

test('los botones de un formulario siguen con su texto', () => {
  const { campos } = pantalla()
  assert.equal(esDato(campos.guardar, SIN), false)
  assert.equal(nombreLegible(campos.guardar, SIN), 'boton Guardar')
  assert.equal(esDato(campos.enviar, SIN), false)
  assert.equal(nombreLegible(campos.enviar, SIN), 'boton Enviar')
})

test('un encabezado de fila (th scope=row) del cuerpo es un dato; uno de columna no', () => {
  const fila = nodo('tr', {}, [nodo('th', { scope: 'row' }, ['Ana Gomez']), nodo('td', {}, ['x'])])
  const cuerpo = nodo('tbody', {}, [fila])
  const tabla = nodo('table', {}, [nodo('thead', {}, [nodo('tr', {}, [nodo('th', { scope: 'col' }, ['Cliente'])])]), cuerpo])
  nodo('body', {}, [tabla])
  assert.equal(esDato(fila.children[0], SIN), true)
  assert.equal(nombreLegible(fila.children[0], SIN), 'celda 1 de la fila 2 de la tabla')
  assert.equal(esDato(tabla.children[0].children[0].children[0], SIN), false)
})

test('lo que sale en json y en md del registro no tiene los datos de la pantalla', () => {
  const { celdas, campos } = pantalla()
  const r = crearRegistro({ ahora: () => '2026-11-11T20:00:00.000Z' })
  const elemento = (el) => ({ referencia: referencia(el, SIN), nombre: nombreLegible(el, SIN) })
  r.agregar({ elemento: elemento(celdas.ana[0]), accion: 'esconder', antes: false, despues: true })
  r.agregar({ elemento: elemento(celdas.ana[1]), accion: 'color', antes: '#000000', despues: '#ff0000' })
  r.agregar({ elemento: elemento(campos.tel), accion: 'tamano', antes: { ancho: { px: 100 } }, despues: { ancho: { px: 200 } } })
  r.agregar({ elemento: elemento(celdas.ana[2].children[0]), accion: 'esconder', antes: false, despues: true })
  const meta = { sitio: 'http://localhost:8788', pagina: 'http://localhost:8788/gestion/', fecha: '2026-11-11T20:00:00.000Z', ventana: { ancho: 1024 } }
  const json = r.aJson(meta)
  const md = r.aMarkdown(meta)
  for (const salida of [json, md]) {
    assert.ok(!/Ana Gomez|5550001111|5550002222|Luis Perez/.test(salida), salida)
  }
  assert.match(md, /Esconder celda 1 de la fila 2 de la tabla/)
  assert.match(md, /Esconder boton Eliminar/)
})
