import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  hostPermitido,
  urlDeLista,
  elegirDestinos,
  urlSocketValida,
  crearSesion,
  expresionDeInyeccion,
  valorDe,
  juntarLecturas,
} from '../src/core/cdp.js'

test('solo se habla con la propia PC', () => {
  assert.equal(hostPermitido('127.0.0.1'), true)
  assert.equal(hostPermitido('localhost'), true)
  for (const malo of ['192.168.1.5', '0.0.0.0', 'example.com', '127.0.0.1.example.com', 'localhost.evil.com', '', undefined, '127.0.0.1:9333']) {
    assert.equal(hostPermitido(malo), false, String(malo))
  }
})

test('la direccion de la lista exige host propio y un puerto de verdad', () => {
  assert.equal(urlDeLista('127.0.0.1', 9333), 'http://127.0.0.1:9333/json')
  assert.throws(() => urlDeLista('10.0.0.2', 9333), /127\.0\.0\.1/)
  assert.throws(() => urlDeLista('127.0.0.1', 80), /puerto/)
  assert.throws(() => urlDeLista('127.0.0.1', 99999), /puerto/)
  assert.throws(() => urlDeLista('127.0.0.1', 'abc'), /puerto/)
})

const DESTINOS = [
  { id: '1', type: 'page', title: 'ZE Mostrador', url: 'file:///C:/ze/interfaz/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/page/1' },
  { id: '2', type: 'page', title: 'Gestion de ZE', url: 'http://localhost:8788/gestion/?embebido=1', webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/page/2' },
  { id: '3', type: 'service_worker', title: 'sw', url: 'http://localhost:8788/sw.js', webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/page/3' },
  { id: '4', type: 'page', title: 'Sin socket', url: 'about:blank' },
]

test('sin criterio, todas las paginas que se pueden conectar', () => {
  assert.deepEqual(elegirDestinos(DESTINOS).map((d) => d.id), ['1', '2'])
})

test('por titulo o por direccion, sin importar mayusculas', () => {
  assert.deepEqual(elegirDestinos(DESTINOS, { titulo: 'gestion' }).map((d) => d.id), ['2'])
  assert.deepEqual(elegirDestinos(DESTINOS, { url: 'FILE:' }).map((d) => d.id), ['1'])
  assert.deepEqual(elegirDestinos(DESTINOS, { titulo: 'ZE' }).map((d) => d.id), ['1', '2'])
  assert.deepEqual(elegirDestinos(DESTINOS, { titulo: 'no existe' }), [])
  assert.deepEqual(elegirDestinos(null), [])
})

test('el socket tiene que ser de la misma PC y del mismo puerto', () => {
  assert.equal(urlSocketValida('ws://127.0.0.1:9333/devtools/page/1', 9333), true)
  assert.equal(urlSocketValida('ws://localhost:9333/devtools/page/1', 9333), true)
  assert.equal(urlSocketValida('ws://127.0.0.1:9444/devtools/page/1', 9333), false)
  assert.equal(urlSocketValida('ws://evil.example:9333/devtools/page/1', 9333), false)
  assert.equal(urlSocketValida('wss://127.0.0.1:9333/x', 9333), false)
  assert.equal(urlSocketValida('http://127.0.0.1:9333/x', 9333), false)
  assert.equal(urlSocketValida('no es una direccion', 9333), false)
  assert.equal(urlSocketValida(undefined, 9333), false)
})

/** Una sesion con un socket de mentira que guarda lo que se le manda. */
function sesionDePrueba(opciones) {
  const enviados = []
  const sesion = crearSesion((texto) => enviados.push(JSON.parse(texto)), opciones)
  return { sesion, enviados }
}

test('cada pedido sale con su numero y se resuelve con su respuesta, aunque lleguen fuera de orden', async () => {
  const { sesion, enviados } = sesionDePrueba()
  const a = sesion.pedir('Runtime.evaluate', { expression: '1' })
  const b = sesion.pedir('Page.captureScreenshot')
  assert.equal(enviados.length, 2)
  assert.notEqual(enviados[0].id, enviados[1].id)
  assert.equal(enviados[0].method, 'Runtime.evaluate')
  assert.deepEqual(enviados[0].params, { expression: '1' })
  assert.deepEqual(enviados[1].params, {})
  sesion.recibir(JSON.stringify({ id: enviados[1].id, result: { data: 'B' } }))
  sesion.recibir(JSON.stringify({ id: enviados[0].id, result: { valor: 'A' } }))
  assert.deepEqual(await b, { data: 'B' })
  assert.deepEqual(await a, { valor: 'A' })
  assert.equal(sesion.pendientes(), 0)
})

test('un error del destino rechaza solo ese pedido', async () => {
  const { sesion, enviados } = sesionDePrueba()
  const a = sesion.pedir('Runtime.evaluate')
  const b = sesion.pedir('Page.enable')
  sesion.recibir(JSON.stringify({ id: enviados[0].id, error: { code: -32000, message: 'Cannot find context' } }))
  sesion.recibir(JSON.stringify({ id: enviados[1].id, result: {} }))
  await assert.rejects(a, /Cannot find context/)
  assert.deepEqual(await b, {})
})

test('lo que no es una respuesta se ignora sin romper nada', async () => {
  const { sesion, enviados } = sesionDePrueba()
  const a = sesion.pedir('Runtime.evaluate')
  sesion.recibir(JSON.stringify({ method: 'Page.loadEventFired', params: {} }))
  sesion.recibir('esto no es json')
  sesion.recibir(JSON.stringify({ id: 9999, result: {} }))
  sesion.recibir(JSON.stringify([1, 2]))
  assert.equal(sesion.pendientes(), 1)
  sesion.recibir(JSON.stringify({ id: enviados[0].id, result: { ok: true } }))
  assert.deepEqual(await a, { ok: true })
})

test('si la conexion se corta, todo lo pendiente falla con el motivo', async () => {
  const { sesion } = sesionDePrueba()
  const a = sesion.pedir('Runtime.evaluate')
  const b = sesion.pedir('Page.enable')
  sesion.fallar(new Error('conexion cerrada'))
  await assert.rejects(a, /conexion cerrada/)
  await assert.rejects(b, /conexion cerrada/)
  await assert.rejects(sesion.pedir('Runtime.evaluate'), /conexion cerrada/)
})

test('un pedido que nadie contesta vence', async () => {
  const { sesion } = sesionDePrueba({ esperaMs: 20 })
  await assert.rejects(sesion.pedir('Runtime.evaluate'), /no contesto/)
  assert.equal(sesion.pendientes(), 0)
})

test('lo que se inyecta lleva la configuracion antes del codigo y bien escapada', () => {
  const texto = expresionDeInyeccion({ sitio: 'programa', pagina: 'file:///a "b".html', scripts: true, ingreso: true }, '/* codigo */')
  assert.ok(texto.startsWith('window.__marcadorConfig = {'))
  assert.ok(texto.endsWith('/* codigo */'))
  const config = new Function(`const window = {}; ${texto.slice(0, texto.indexOf('/* codigo */'))}; return window.__marcadorConfig`)()
  assert.deepEqual(config, { sitio: 'programa', pagina: 'file:///a "b".html', scripts: true, ingreso: true })
})

test('el resultado de evaluar devuelve el valor o lanza el error de la pagina', () => {
  assert.equal(valorDe({ result: { type: 'string', value: 'hola' } }), 'hola')
  assert.equal(valorDe({ result: { type: 'undefined' } }), undefined)
  assert.throws(() => valorDe({ result: {}, exceptionDetails: { text: 'Uncaught', exception: { description: 'ReferenceError: x is not defined' } } }), /ReferenceError: x is not defined/)
  assert.throws(() => valorDe({ result: {}, exceptionDetails: { text: 'Uncaught' } }), /Uncaught/)
  assert.throws(() => valorDe(undefined), /sin resultado/)
})

test('juntar las lecturas suma los cambios y deja cada destino por separado', () => {
  const lectura = juntarLecturas([
    { titulo: 'ZE Mostrador', url: 'file:///x', salida: { cambios: 2, md: '- uno\n- dos', json: '{"a":1}', sitio: 'programa', pagina: 'file:///x' } },
    { titulo: 'Gestion de ZE', url: 'http://localhost:8788/gestion/', salida: null },
    { titulo: 'Otra', url: 'http://localhost:8788/otra', salida: { cambios: 1, md: '- tres', json: '{"b":2}', sitio: 'x', pagina: 'y' } },
  ])
  assert.equal(lectura.cambios, 3)
  assert.equal(lectura.destinos.length, 3)
  assert.equal(lectura.destinos[1].marcador, false)
  assert.equal(lectura.destinos[0].marcador, true)
  assert.match(lectura.md, /## ZE Mostrador/)
  assert.match(lectura.md, /- uno/)
  assert.match(lectura.md, /## Otra/)
  assert.doesNotMatch(lectura.md, /## Gestion de ZE/)
})

test('sin ningun destino marcado la lectura queda vacia', () => {
  const lectura = juntarLecturas([{ titulo: 'a', url: 'b', salida: null }])
  assert.equal(lectura.cambios, 0)
  assert.equal(lectura.md, '')
})
