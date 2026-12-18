import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { candidatosDeNavegador, argumentosDeNavegador, leerPuertoActivo, expresionParaCadaPagina, leerAviso, crearCuaderno, MUNDO, AVISO } from '../src/core/navegador.js'

test('en Windows busca Chrome, Edge y Brave en las carpetas de programas que existan', () => {
  const entorno = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)\\', LOCALAPPDATA: 'C:\\Users\\ana\\AppData\\Local' }
  const lista = candidatosDeNavegador('win32', entorno)
  assert.equal(lista[0], 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  assert.ok(lista.includes('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'))
  assert.ok(lista.includes('C:\\Users\\ana\\AppData\\Local\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'))
  assert.equal(lista.length, 8)
  // Chrome va antes que Edge y Edge antes que Brave.
  const lugar = (trozo) => lista.findIndex((r) => r.includes(trozo))
  assert.ok(lugar('chrome.exe') < lugar('msedge.exe') && lugar('msedge.exe') < lugar('brave.exe'))
  // Sin una de las variables, esas rutas no se inventan.
  assert.equal(candidatosDeNavegador('win32', { ProgramFiles: 'C:\\Program Files' }).length, 3)
  assert.deepEqual(candidatosDeNavegador('win32', {}), [])
})

test('en Mac busca en Aplicaciones del sistema y en las de la persona', () => {
  const lista = candidatosDeNavegador('darwin', { HOME: '/Users/ana' })
  assert.equal(lista[0], '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  assert.ok(lista.includes('/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'))
  assert.ok(lista.includes('/Users/ana/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'))
  assert.equal(lista.length, 8)
  assert.equal(candidatosDeNavegador('darwin', {}).length, 4)
})

test('en Linux busca cada nombre conocido en las carpetas del PATH', () => {
  const lista = candidatosDeNavegador('linux', { PATH: '/usr/bin:/snap/bin/' })
  assert.equal(lista[0], '/usr/bin/google-chrome')
  assert.equal(lista[1], '/snap/bin/google-chrome')
  assert.ok(lista.includes('/snap/bin/chromium'))
  assert.ok(lista.includes('/usr/bin/brave-browser'))
  assert.equal(lista.length, 14)
  assert.deepEqual(candidatosDeNavegador('linux', { PATH: '' }), [])
  assert.deepEqual(candidatosDeNavegador('linux', {}), [])
})

test('un navegador elegido a mano es el unico candidato, en cualquier sistema', () => {
  assert.deepEqual(candidatosDeNavegador('win32', { ProgramFiles: 'C:\\Program Files' }, ' D:\\otro\\chrome.exe '), ['D:\\otro\\chrome.exe'])
  assert.deepEqual(candidatosDeNavegador('linux', { PATH: '/usr/bin', MARCADOR_BROWSER: '/opt/chrome/chrome' }), ['/opt/chrome/chrome'])
  // Lo que se pide en el comando le gana a la variable.
  assert.deepEqual(candidatosDeNavegador('darwin', { MARCADOR_BROWSER: '/a' }, '/b'), ['/b'])
})

test('el navegador se lanza con puerto elegido por el, perfil propio y sin carteles de primera vez', () => {
  const args = argumentosDeNavegador('C:\\tmp\\perfil 1')
  assert.deepEqual(args, ['--remote-debugging-port=0', '--user-data-dir=C:\\tmp\\perfil 1', '--no-first-run', '--no-default-browser-check', 'about:blank'])
  const sinVentana = argumentosDeNavegador('/tmp/p', { sinVentana: true })
  assert.ok(sinVentana.includes('--headless=new'))
  assert.ok(sinVentana.includes('--window-size=1280,900'))
  assert.equal(sinVentana.at(-1), 'about:blank')
  assert.equal(argumentosDeNavegador('/tmp/p', { sinVentana: false }).includes('--headless=new'), false)
})

test('leerPuertoActivo saca el puerto de la primera linea del archivo del navegador', () => {
  assert.equal(leerPuertoActivo('53211\n/devtools/browser/0a1b-2c3d'), 53211)
  assert.equal(leerPuertoActivo('9222\r\n/devtools/browser/x'), 9222)
  assert.equal(leerPuertoActivo(' 1 \n'), 1)
  assert.equal(leerPuertoActivo('65535'), 65535)
  assert.equal(leerPuertoActivo(''), null)
  assert.equal(leerPuertoActivo(undefined), null)
  assert.equal(leerPuertoActivo('0\n'), null)
  assert.equal(leerPuertoActivo('65536\n'), null)
  assert.equal(leerPuertoActivo('abc\n9222'), null)
  assert.equal(leerPuertoActivo('92 22'), null)
})

// ---------- lo que corre en cada pagina ----------

/** Una ventana de mentira donde evaluar la expresion. marcador() es lo que hace de codigo del marcador. */
function ventanaFalsa({ estado = 'complete', marco = false } = {}) {
  const escuchas = []
  const ventana = { corridas: 0, avisos: [] }
  ventana.top = marco ? {} : ventana
  ventana.window = ventana
  ventana.document = { readyState: estado, addEventListener: (tipo, f, opciones) => escuchas.push({ tipo, f, opciones }) }
  return { ventana, escuchas }
}
const CODIGO = 'window.corridas++; window.__marcador = { config: window.__marcadorConfig }'
/** @param {any} ventana @param {Record<string, any>} [config] */
const evaluar = (ventana, config = { idioma: 'en', scripts: true }) => vm.runInNewContext(expresionParaCadaPagina(config, CODIGO), ventana)

test('en una pagina ya cargada corre el marcador con su configuracion', () => {
  const { ventana, escuchas } = ventanaFalsa()
  evaluar(ventana, { idioma: 'es', scripts: true, ingreso: false })
  assert.equal(ventana.corridas, 1)
  assert.deepEqual(JSON.parse(JSON.stringify(ventana.__marcador.config)), { idioma: 'es', scripts: true, ingreso: false })
  assert.equal(escuchas.length, 0)
})

test('si la pagina todavia esta cargando, espera a que tenga cuerpo y corre una sola vez', () => {
  const { ventana, escuchas } = ventanaFalsa({ estado: 'loading' })
  evaluar(ventana)
  assert.equal(ventana.corridas, 0)
  assert.equal(escuchas.length, 1)
  assert.equal(escuchas[0].tipo, 'DOMContentLoaded')
  assert.equal(escuchas[0].opciones.once, true)
  escuchas[0].f()
  escuchas[0].f()
  assert.equal(ventana.corridas, 1)
})

test('en un marco de la pagina no hace nada', () => {
  const { ventana, escuchas } = ventanaFalsa({ marco: true })
  evaluar(ventana)
  assert.equal(ventana.corridas, 0)
  assert.equal(ventana.__marcador, undefined)
  assert.equal(ventana.__marcadorConfig, undefined)
  assert.equal(escuchas.length, 0)
})

test('evaluada dos veces en la misma pagina no monta dos marcadores', () => {
  const { ventana } = ventanaFalsa()
  evaluar(ventana)
  evaluar(ventana)
  assert.equal(ventana.corridas, 1)
})

test('el aviso de cambios pasa por la funcion del comando, como texto; sin ella dice que no pudo', () => {
  const { ventana } = ventanaFalsa()
  evaluar(ventana)
  assert.equal(ventana.__marcadorAlCambiar({ cambios: 1 }), false)
  ventana[AVISO] = (carga) => ventana.avisos.push(carga)
  assert.equal(ventana.__marcadorAlCambiar({ cambios: 2, md: 'x' }), true)
  assert.deepEqual(ventana.avisos, ['{"cambios":2,"md":"x"}'])
  assert.equal(AVISO, '__marcadorAvisar')
  assert.equal(MUNDO, 'marcador')
})

test('la configuracion viaja como dato: un texto raro no se vuelve codigo', () => {
  const { ventana } = ventanaFalsa()
  evaluar(ventana, { idioma: '"; window.corridas = 99; "' })
  assert.equal(ventana.corridas, 1)
  assert.equal(ventana.__marcador.config.idioma, '"; window.corridas = 99; "')
})

// ---------- lo que avisa la pagina ----------

const aviso = (extra = {}) => JSON.stringify({ cambios: 2, md: '# Changes\n\n1. Hide x.', json: '{"changes":[]}', pagina: 'http://localhost:3000/', sitio: 'http://localhost:3000', ...extra })

test('leerAviso acepta la lista de cambios con su forma y nada mas', () => {
  assert.deepEqual(leerAviso(aviso()), { cambios: 2, md: '# Changes\n\n1. Hide x.', json: '{"changes":[]}', pagina: 'http://localhost:3000/', sitio: 'http://localhost:3000' })
  assert.deepEqual(leerAviso(aviso({ cambios: 0, pagina: undefined, sitio: 7 })), { cambios: 0, md: '# Changes\n\n1. Hide x.', json: '{"changes":[]}', pagina: '', sitio: '' })
  assert.equal(leerAviso('no es json'), null)
  assert.equal(leerAviso('[1,2]'), null)
  assert.equal(leerAviso('null'), null)
  assert.equal(leerAviso('"texto"'), null)
  assert.equal(leerAviso(undefined), null)
  assert.equal(leerAviso({ cambios: 1 }), null)
  assert.equal(leerAviso(aviso({ cambios: -1 })), null)
  assert.equal(leerAviso(aviso({ cambios: 1.5 })), null)
  assert.equal(leerAviso(aviso({ cambios: '2' })), null)
  assert.equal(leerAviso(aviso({ md: 5 })), null)
  assert.equal(leerAviso(aviso({ json: null })), null)
})

test('leerAviso corta lo que es demasiado grande para ser una lista de cambios', () => {
  const tope = 2 * 1024 * 1024
  assert.equal(leerAviso('x'.repeat(tope + 1)), null)
  assert.equal(leerAviso(aviso({ md: 'x'.repeat(tope) })), null)
  assert.equal(leerAviso(aviso({ pagina: 'x'.repeat(2001) })).pagina, '')
  assert.equal(leerAviso(aviso({ pagina: 'x'.repeat(2000) })).pagina.length, 2000)
})

// ---------- el cuaderno ----------

const estado = (cambios, md, pagina = 'http://localhost:3000/') => ({ cambios, md, json: '{}', pagina, sitio: 'http://localhost:3000' })

test('el cuaderno se queda con lo ultimo que aviso la pagina abierta', () => {
  const c = crearCuaderno()
  assert.deepEqual(c.leer(), { cambios: 0, md: '', paginas: [] })
  c.anotar(estado(1, 'uno'))
  c.anotar(estado(2, 'dos'))
  assert.equal(c.leer().cambios, 2)
  assert.equal(c.leer().md, 'dos')
  assert.equal(c.leer().paginas.length, 1)
  // Deshacer todo deja la pagina sin nada que entregar.
  c.anotar(estado(0, 'vacio'))
  assert.deepEqual(c.leer(), { cambios: 0, md: '', paginas: [] })
})

test('una recarga no pierde lo marcado: queda guardado y se suma a lo nuevo', () => {
  const c = crearCuaderno()
  c.anotar(estado(2, 'pagina uno\n'))
  c.paginaNueva()
  assert.equal(c.leer().cambios, 2)
  c.anotar(estado(1, 'pagina dos', 'http://localhost:3000/precios'))
  const todo = c.leer()
  assert.equal(todo.cambios, 3)
  assert.equal(todo.md, 'pagina uno\n\npagina dos')
  assert.deepEqual(todo.paginas.map((p) => p.pagina), ['http://localhost:3000/', 'http://localhost:3000/precios'])
  // Una pagina que se fue sin marcar nada no deja rastro, y dos recargas seguidas no duplican.
  c.paginaNueva()
  c.paginaNueva()
  assert.equal(c.leer().cambios, 3)
  assert.equal(c.leer().paginas.length, 2)
})

test('vaciar olvida todo lo entregado', () => {
  const c = crearCuaderno()
  c.anotar(estado(2, 'a'))
  c.paginaNueva()
  c.anotar(estado(1, 'b'))
  c.vaciar()
  assert.deepEqual(c.leer(), { cambios: 0, md: '', paginas: [] })
  c.anotar(estado(1, 'c'))
  assert.equal(c.leer().cambios, 1)
})
