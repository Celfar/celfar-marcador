// El modo navegador de punta a punta, con un navegador de verdad (sin ventana): abrir, marcar con
// el mouse, recargar y cerrar. Si en la maquina no hay Chrome, Edge ni Brave, se saltea.
// Cada espera tiene tope: un navegador colgado hace fallar el test, no lo deja esperando.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { abrirNavegador, buscarNavegador } from '../src/net/navegador.js'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PAGINA = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sample</title>
<style>body{font-family:sans-serif;margin:40px}h1{margin:0 0 24px}</style></head>
<body><main><h1>Sample shop</h1><p>Coffee beans, grinders and filters.</p><button type="button">Add to cart</button></main>
<script>
  // Lo que ve un script de la pagina: no tiene que encontrar al marcador ni su aviso.
  setInterval(() => { window.loQueVeLaPagina = [typeof window.__marcador, typeof window.__marcadorAvisar, typeof window.__marcadorAlCambiar].join(',') }, 200)
</script></body></html>`

const pausa = (ms) => new Promise((listo) => { setTimeout(listo, ms) })

/** Espera a que algo se cumpla, con tope. Devuelve el valor o lanza diciendo que se esperaba. */
async function hasta(que, obtener, topeMs = 12000) {
  const limite = Date.now() + topeMs
  let ultimo
  while (Date.now() < limite) {
    ultimo = await obtener()
    if (ultimo) return ultimo
    await pausa(150)
  }
  throw new Error(`no paso en ${topeMs} ms: ${que} (ultimo valor: ${JSON.stringify(ultimo)})`)
}

async function clic(sesion, x, y) {
  await sesion.pedir('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await pausa(60)
  await sesion.pedir('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await pausa(60)
  await sesion.pedir('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  await pausa(200)
}

const BOTON = (donde, texto) => `[...document.querySelectorAll('${donde} button')].find((b) => b.textContent.trim() === '${texto}')`
const CENTRO = (selector) => `(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 } })()`

test('modo navegador: marca la pagina real, la pagina no ve al marcador y una recarga no pierde la lista', { skip: buscarNavegador() ? false : 'no hay Chrome, Edge ni Brave en esta maquina', timeout: 90000 }, async (t) => {
  const servidor = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'" })
    res.end(PAGINA)
  })
  await new Promise((listo) => { servidor.listen(0, '127.0.0.1', () => listo(undefined)) })
  t.after(() => new Promise((listo) => { servidor.closeAllConnections(); servidor.close(() => listo(undefined)) }))
  const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (servidor.address()).port}/`

  const avisos = []
  const navegador = await abrirNavegador({ url, raiz: RAIZ, idioma: 'en', sinVentana: true, alCambiar: (todo) => avisos.push(todo.sinMandar.cambios) })
  t.after(() => navegador.cerrar())
  const { sesion, cuaderno, evaluar } = navegador
  assert.ok(navegador.puerto > 0)
  assert.ok(existsSync(navegador.perfil))

  // El marcador esta en su mundo; la pagina comparte el documento pero no lo ve.
  await hasta('el marcador en la pagina', () => evaluar('typeof window.__marcador === "object"'))
  const dePagina = await hasta('el script de la pagina', async () => (await sesion.pedir('Runtime.evaluate', { expression: 'window.loQueVeLaPagina', returnByValue: true })).result.value)
  assert.equal(dePagina, 'undefined,undefined,undefined')
  const barra = await sesion.pedir('Runtime.evaluate', { expression: 'document.querySelector("#mk-barra .mk-estado")?.textContent', returnByValue: true })
  assert.equal(barra.result.value, 'Marcador on')

  // Marcar con el mouse: elegir el titulo y esconderlo.
  await evaluar(`${BOTON('#mk-barra', 'Mark')}.click()`)
  const titulo = await evaluar(CENTRO('h1'))
  await clic(sesion, titulo.x, titulo.y)
  assert.equal(await evaluar('document.querySelector(".mk-sel")?.tagName'), 'H1')
  await evaluar(`${BOTON('#mk-panel', 'Hide')}.click()`)
  await hasta('el primer cambio en el cuaderno', () => cuaderno.leer().sinMandar.cambios === 1)
  assert.match(cuaderno.leer().sinMandar.md, /1\. Hide "Sample shop" heading\./)
  assert.equal(JSON.parse(cuaderno.leer().sinMandar.paginas[0].json).changes[0].action, 'hide')
  assert.equal(cuaderno.leer().sinMandar.paginas[0].pagina, url)
  assert.equal(cuaderno.leer().tanda, null)

  // Recargar: el documento es otro, el marcador vuelve solo y lo marcado sigue en el cuaderno.
  await evaluar('window.marcaDeAntes = true')
  await sesion.pedir('Page.reload')
  await hasta('el marcador despues de recargar', async () => (await evaluar('typeof window.__marcador === "object" && window.marcaDeAntes === undefined').catch(() => false)))
  assert.equal(cuaderno.leer().sinMandar.cambios, 1)
  await evaluar(`${BOTON('#mk-barra', 'Mark')}.click()`)
  const parrafo = await evaluar(CENTRO('p'))
  await clic(sesion, parrafo.x, parrafo.y)
  await evaluar(`${BOTON('#mk-panel', 'Hide')}.click()`)
  await hasta('el segundo cambio', () => cuaderno.leer().sinMandar.cambios === 2)
  assert.equal(cuaderno.leer().sinMandar.paginas.length, 2)
  assert.match(cuaderno.leer().sinMandar.md, /Hide "Sample shop" heading[\s\S]*Hide paragraph "Coffee beans, grinders and filters\."/)
  assert.ok(avisos.includes(1) && avisos.includes(2))

  // Mandar al agente: se cierra una tanda con todo, la lista del marcador empieza de nuevo y lo
  // marcado queda a la vista en la pagina.
  await evaluar(`${BOTON('#mk-barra', 'Send to agent')}.click()`)
  await hasta('la tanda mandada', () => cuaderno.leer().tanda?.numero === 1)
  assert.equal(cuaderno.leer().tanda.cambios, 2)
  assert.equal(cuaderno.leer().tanda.paginas.length, 2)
  await hasta('la lista vacia en el marcador', () => evaluar('document.querySelectorAll("#mk-panel ol li").length === 0'))
  assert.equal(await evaluar('document.querySelector("#mk-panel .mk-final").textContent'), 'Done: 1 change sent to your agent. You can keep marking.')
  assert.equal(await evaluar('getComputedStyle(document.querySelector("p")).display'), 'none')
  await hasta('nada sin mandar', () => cuaderno.leer().sinMandar.cambios === 0)
  // Mandar de nuevo sin marcar nada no inventa otra tanda y lo dice.
  await evaluar(`${BOTON('#mk-barra', 'Send to agent')}.click()`)
  await hasta('el aviso de que no hay nada', () => evaluar('document.querySelector("#mk-panel .mk-final").textContent === "Nothing marked yet."'))
  assert.equal(cuaderno.leer().tanda.numero, 1)
  // Lo que se marca despues va a la tanda siguiente.
  const boton = await evaluar(CENTRO('main > button'))
  await clic(sesion, boton.x, boton.y)
  await evaluar(`${BOTON('#mk-panel', 'Hide')}.click()`)
  await hasta('un cambio nuevo sin mandar', () => cuaderno.leer().sinMandar.cambios === 1)
  assert.equal(cuaderno.leer().tanda.numero, 1)
  assert.match(cuaderno.leer().sinMandar.md, /1\. Hide "Add to cart" button\./)
  // El script de la pagina sigue sin ver nada despues de todo esto.
  assert.equal((await sesion.pedir('Runtime.evaluate', { expression: 'window.loQueVeLaPagina', returnByValue: true })).result.value, 'undefined,undefined,undefined')

  // Cerrar: no queda el navegador, ni su puerto, ni la carpeta del perfil.
  await navegador.cerrar()
  await navegador.cerrar()
  await assert.rejects(fetch(`http://127.0.0.1:${navegador.puerto}/json/version`, { signal: AbortSignal.timeout(2000) }))
  assert.equal(existsSync(navegador.perfil), false)
})

test('sin un navegador que exista, abrirNavegador falla con su codigo y no lanza nada', async () => {
  await assert.rejects(abrirNavegador({ url: 'http://127.0.0.1:1/', raiz: RAIZ, ejecutable: path.join(RAIZ, 'no-existe', 'chrome.exe') }), (error) => /** @type {any} */ (error).codigo === 'sinNavegador')
  assert.equal(buscarNavegador('', { plataforma: 'linux', entorno: { PATH: '/usr/bin' }, existe: () => false }), null)
  assert.equal(buscarNavegador('', { plataforma: 'linux', entorno: { PATH: '/usr/bin:/opt' }, existe: (ruta) => ruta === '/opt/chromium' }), '/opt/chromium')
})
