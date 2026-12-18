import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodo } from './dom-falso.js'
import { referencia, nombreLegible, textoPropio, esDato, esTextoDePantalla } from '../src/core/referencias.js'
import { crearRegistro } from '../src/core/registro.js'

const SIN = { sinDatos: true }

function pantalla() {
  const filas = {
    cabecera: nodo('tr', {}, [nodo('th', {}, ['Cliente']), nodo('th', {}, ['Telefono']), nodo('th', {}, [])]),
    ana: nodo('tr', { 'data-id': '42' }, [
      nodo('td', { 'data-cliente': 'Ana Gomez' }, ['Ana Gomez']),
      nodo('td', {}, ['3624112233']),
      nodo('td', {}, [nodo('button', { type: 'button' }, ['Eliminar'])]),
    ]),
    luis: nodo('tr', {}, [
      nodo('td', {}, [nodo('a', { href: '#c2' }, ['Luis Perez'])]),
      nodo('td', {}, [nodo('span', {}, ['3624556677'])]),
      nodo('td', {}, []),
    ]),
  }
  const campos = {
    nombre: nodo('input', { type: 'text', value: 'Ana Gomez', placeholder: 'Nombre' }),
    tel: nodo('input', { type: 'tel', value: '3624112233' }),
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
  assert.equal(referencia(celdas.ana[1]).texto, '3624112233')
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
  // Con ingreso no se copia ningun data-, tampoco el de la fila: ahi suele ir el dato (el cliente, el documento).
  const fila = pantalla().filas.ana
  assert.equal(referencia(fila, SIN).data, undefined)
  assert.deepEqual(referencia(fila).data, { nombre: 'data-id', valor: '42' })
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
    assert.ok(!/Ana Gomez|3624112233|3624556677|Luis Perez/.test(salida), salida)
  }
  assert.match(md, /Quitar celda 1 de la fila 2 de la tabla de la pagina/)
  assert.match(md, /Quitar boton Eliminar de la pagina/)
})

function ficha() {
  const p1 = nodo('p', {}, ['Cliente: Ana Gomez, debe $ 45.000'])
  const p2 = nodo('p', {}, ['Telefono 3624112233'])
  const item = nodo('li', {}, ['Luis Perez, Av. Alberdi 1019'])
  const dato = nodo('dd', {}, ['20-12345678-9'])
  const titulo = nodo('h2', {}, ['Ficha del cliente'])
  const boton = nodo('button', {}, ['Cobrar'])
  const etiqueta = nodo('label', {}, ['Codigo'])
  const menu = nodo('li', {}, [nodo('a', { href: '/clientes' }, ['Clientes'])])
  const cuerpo = nodo('body', {}, [
    nodo('nav', {}, [nodo('ul', {}, [menu])]),
    nodo('main', {}, [nodo('section', { 'aria-label': 'Ficha' }, [titulo, p1, p2, nodo('ul', {}, [item]), nodo('dl', {}, [dato]), etiqueta, boton])]),
  ])
  return { cuerpo, p1, p2, item, dato, titulo, boton, etiqueta, menu }
}

test('con ingreso, un parrafo, un item o un dato suelto se nombra por su lugar y su texto no se copia', () => {
  const f = ficha()
  assert.equal(esDato(f.p1, SIN), true)
  assert.equal(nombreLegible(f.p1, SIN), 'primer parrafo de la seccion Ficha')
  assert.equal(nombreLegible(f.p2, SIN), 'segundo parrafo de la seccion Ficha')
  assert.equal(textoPropio(f.item, SIN), '')
  assert.equal(referencia(f.dato, SIN).texto, '')
  for (const el of [f.p1, f.p2, f.item, f.dato]) {
    const todo = JSON.stringify({ n: nombreLegible(el, SIN), r: referencia(el, SIN) })
    assert.doesNotMatch(todo, /Ana|Luis|3624|45\.000|20-1234|Alberdi/)
  }
})

test('con ingreso, botones, etiquetas y el menu siguen con su texto; un titulo no (puede ser un nombre)', () => {
  const f = ficha()
  assert.equal(nombreLegible(f.titulo, SIN), 'titulo de la seccion Ficha')
  assert.equal(esDato(f.titulo, SIN), true)
  assert.equal(nombreLegible(f.boton, SIN), 'boton Cobrar')
  assert.equal(nombreLegible(f.etiqueta, SIN), 'etiqueta "Codigo"')
  assert.equal(esDato(f.menu, SIN), false)
  assert.equal(esDato(f.menu.children[0], SIN), false)
})

test('sin ingreso, el parrafo se nombra por su texto como siempre', () => {
  const f = ficha()
  assert.equal(esDato(f.p1), false)
  assert.equal(nombreLegible(f.p2), 'parrafo "Telefono 3624112233"')
})

test('un texto de pantalla se puede cambiar (es de la interfaz); una celda o un campo no', () => {
  const f = ficha()
  const { celdas, campos } = pantalla()
  assert.equal(esTextoDePantalla(f.p1, SIN), true)
  assert.equal(esTextoDePantalla(f.item, SIN), true)
  assert.equal(esTextoDePantalla(celdas.ana[0], SIN), false)
  assert.equal(esTextoDePantalla(campos.nombre, SIN), false)
  assert.equal(esTextoDePantalla(f.titulo, SIN), true)
  assert.equal(esTextoDePantalla(f.boton, SIN), false)
  assert.equal(esTextoDePantalla(f.p1), false)
})

function fichaSuelta() {
  // Una ficha armada con bloques, sin tabla: el nombre esta en un span, un h3 y un enlace.
  const span = nodo('span', {}, ['Ana Perez'])
  const h3 = nodo('h3', {}, ['Ana Perez'])
  const enlace = nodo('a', { href: '/clientes/42' }, ['Ana Perez'])
  const foto = nodo('img', { src: '/f/42.jpg', alt: 'Foto de Ana Perez' })
  const parrafo = nodo('p', {}, ['Debe $ 45.000'])
  const tarjeta = nodo('article', { class: 'card', 'data-cliente': 'Ana Perez, DNI 30111222' }, [h3, parrafo, foto])
  const selector = nodo('select', {}, [nodo('option', {}, ['Consumidor final']), nodo('option', {}, ['Ana Perez'])])
  const rotulo = nodo('label', {}, ['Cliente ', selector])
  const nueva = nodo('p', { class: 'mk-nuevo' }, ['Texto nuevo'])
  const cuerpo = nodo('body', {}, [nodo('main', {}, [nodo('div', {}, [span, enlace]), tarjeta, rotulo, nueva])])
  return { cuerpo, span, h3, enlace, foto, parrafo, tarjeta, selector, rotulo, nueva }
}

test('con ingreso, un nombre en un bloque, un subtitulo, un enlace o el alt de una foto no se copia', () => {
  const f = fichaSuelta()
  for (const el of [f.span, f.h3, f.enlace, f.foto, f.parrafo, f.tarjeta]) {
    const todo = JSON.stringify({ n: nombreLegible(el, SIN), r: referencia(el, SIN) })
    assert.doesNotMatch(todo, /Ana|Perez|30111222|45\.000/, todo)
  }
  // sin ingreso, como siempre
  assert.equal(nombreLegible(f.tarjeta), 'tarjeta Ana Perez')
})

test('con ingreso, lo que esta adentro de una tarjeta no hereda el nombre de su titulo', () => {
  const f = fichaSuelta()
  assert.doesNotMatch(nombreLegible(f.parrafo, SIN), /Ana/)
  assert.doesNotMatch(nombreLegible(f.foto, SIN), /Ana/)
  assert.equal(nombreLegible(f.foto), 'imagen Foto de Ana Perez')
})

test('el rotulo de un selector se nombra sin las opciones que tiene adentro', () => {
  const f = fichaSuelta()
  assert.equal(nombreLegible(f.rotulo, SIN), 'etiqueta "Cliente"')
  assert.equal(nombreLegible(f.rotulo), 'etiqueta "Cliente"')
  assert.equal(referencia(f.rotulo, SIN).texto, 'Cliente')
  assert.doesNotMatch(JSON.stringify(referencia(f.selector, SIN)) + nombreLegible(f.selector, SIN), /Ana|Consumidor/)
})

test('una pieza agregada con la paleta lleva su texto aunque la pantalla tenga ingreso', () => {
  const f = fichaSuelta()
  assert.equal(esDato(f.nueva, SIN), false)
  assert.equal(nombreLegible(f.nueva, SIN), 'parrafo "Texto nuevo"')
})

test('un selector y un area de texto son datos: no se copia lo que tienen adentro', () => {
  const { campos } = pantalla()
  assert.equal(esDato(campos.cliente, SIN), true)
  assert.equal(esDato(campos.nota, SIN), true)
  assert.equal(esDato(campos.nombre, SIN), true)
  assert.equal(esTextoDePantalla(campos.nota, SIN), false)
  assert.equal(esTextoDePantalla(campos.cliente, SIN), false)
  const todo = JSON.stringify([campos.cliente, campos.nota].map((c) => ({ n: nombreLegible(c, SIN), r: referencia(c, SIN) })))
  assert.doesNotMatch(todo, /Ana|Luis|nota privada/)
})

test('un th adentro del cuerpo de la tabla, sin decir que es de columna, es un dato', () => {
  const th = nodo('th', {}, ['Ana Gomez'])
  const deColumna = nodo('th', { scope: 'col' }, ['Nombre'])
  const arriba = nodo('th', {}, ['Telefono'])
  nodo('body', {}, [nodo('table', {}, [nodo('thead', {}, [nodo('tr', {}, [arriba])]), nodo('tbody', {}, [nodo('tr', {}, [deColumna]), nodo('tr', {}, [th, nodo('td', {}, ['3624'])])])])])
  assert.equal(esDato(th, SIN), true)
  assert.doesNotMatch(nombreLegible(th, SIN), /Ana/)
  assert.equal(esDato(deColumna, SIN), false)
  assert.equal(esDato(arriba, SIN), false)
  assert.equal(nombreLegible(arriba, SIN), 'celda "Telefono"')
})
