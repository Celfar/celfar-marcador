// El servidor MCP de verdad: "marcador mcp" corrido como lo corre un cliente, hablandole por la
// entrada y la salida estandar. Cada espera tiene tope.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.js')
const TOPE_MS = 15000
const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} }

/** Arranca el servidor y devuelve como hablarle. Todo lo que sale por la salida estandar queda en lineas. */
function arrancar(t, args = []) {
  const puerto = 20000 + Math.floor(Math.random() * 20000)
  const hijo = spawn(process.execPath, [CLI, 'mcp', '--port', String(puerto), ...args], { env: { ...process.env, MARCADOR_LANG: '', MARCADOR_HEADLESS: '1' } })
  t.after(() => { if (hijo.exitCode === null) hijo.kill() })
  const lineas = []
  const esperando = new Map()
  let errores = ''
  hijo.stderr.on('data', (d) => { errores += d })
  readline.createInterface({ input: hijo.stdout }).on('line', (linea) => {
    lineas.push(linea)
    const mensaje = JSON.parse(linea)
    esperando.get(mensaje.id)?.(mensaje)
    esperando.delete(mensaje.id)
  })
  let siguiente = 0
  /** Manda un pedido y espera su respuesta. */
  const pedir = (method, params, topeMs = TOPE_MS) => {
    const id = ++siguiente
    return new Promise((listo, fallo) => {
      const reloj = setTimeout(() => fallo(new Error(`${method} no contesto en ${topeMs} ms. Errores: ${errores}`)), topeMs)
      esperando.set(id, (mensaje) => { clearTimeout(reloj); listo(mensaje) })
      hijo.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }) + '\n')
    })
  }
  const avisar = (method) => hijo.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n')
  const llamar = (name, argumentos = {}, topeMs) => pedir('tools/call', { name, arguments: argumentos }, topeMs)
  /** Cierra la entrada, como hace el cliente al terminar, y espera a que el proceso se vaya. */
  const cerrar = () => new Promise((listo, fallo) => {
    const reloj = setTimeout(() => fallo(new Error('el servidor no termino al cerrarle la entrada')), 8000)
    hijo.once('close', (codigo) => { clearTimeout(reloj); listo(codigo) })
    hijo.stdin.end()
  })
  return { puerto, hijo, lineas, pedir, avisar, llamar, cerrar, errores: () => errores }
}

/** Un pedido HTTP con las cabeceras que pone un navegador. @returns {Promise<any>} */
function pedirHttp(puerto, { metodo = 'GET', ruta = '/', cabeceras = {}, cuerpo = undefined } = {}) {
  return new Promise((listo, fallo) => {
    const req = http.request({ host: '127.0.0.1', port: puerto, method: metodo, path: ruta, headers: { host: `localhost:${puerto}`, ...cabeceras } }, (res) => {
      const partes = []
      res.on('data', (c) => partes.push(c))
      res.on('end', () => listo({ estado: res.statusCode, cabeceras: res.headers, texto: Buffer.concat(partes).toString('utf8') }))
    })
    req.setTimeout(8000, () => req.destroy(new Error('el puente no contesto')))
    req.on('error', fallo)
    if (cuerpo !== undefined) req.write(cuerpo)
    req.end()
  })
}

test('un cliente de antes: saludo, lista de herramientas y errores que el agente puede leer', async (t) => {
  const s = arrancar(t)
  const saludo = await s.pedir('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  assert.equal(saludo.result.protocolVersion, '2025-11-25')
  assert.deepEqual(saludo.result.capabilities, { tools: {} })
  assert.equal(saludo.result.serverInfo.name, 'marcador')
  assert.match(saludo.result.serverInfo.version, /^\d+\.\d+\.\d+$/)
  assert.match(saludo.result.instructions, /Call open_page with the address/)
  s.avisar('notifications/initialized')
  assert.deepEqual((await s.pedir('ping')).result, {})
  const lista = await s.pedir('tools/list', {})
  assert.deepEqual(lista.result.tools.map((h) => h.name), ['open_page', 'get_changes'])
  // Pedir cambios sin haber abierto nada, o abrir algo que no es una direccion, es un resultado con isError.
  const sinAbrir = await s.llamar('get_changes')
  assert.deepEqual(sinAbrir.result, { content: [{ type: 'text', text: 'No page is open with Marcador. Call open_page first.' }], isError: true })
  const mala = await s.llamar('open_page', { url: 'algo' })
  assert.equal(mala.result.isError, true)
  assert.match(mala.result.content[0].text, /^"algo" is not a web address/)
  assert.equal((await s.llamar('open_page', { url: 'file:///etc/passwd' })).result.isError, true)
  assert.equal((await s.llamar('open_page', {})).result.isError, true)
  assert.match((await s.llamar('open_page', { url: 'http://localhost:3999', bridge: 'si' })).result.content[0].text, /The argument "bridge" is not valid/)
  assert.equal((await s.llamar('get_changes', { wait_seconds: 500 })).result.content[0].text, 'The argument "wait_seconds" is not valid.')
  assert.equal((await s.llamar('get_changes', { wait_seconds: 1.5 })).result.isError, true)
  assert.equal((await s.llamar('get_changes', { wait_seconds: -1 })).result.isError, true)
  assert.equal(await s.cerrar(), 0)
  // Por la salida estandar solo salieron mensajes del protocolo, uno por linea.
  for (const linea of s.lineas) assert.equal(JSON.parse(linea).jsonrpc, '2.0')
})

test('un cliente de hoy: sin saludo, con server/discover y la version en cada pedido', async (t) => {
  const s = arrancar(t, ['--lang', 'es'])
  const descubrir = await s.pedir('server/discover', { _meta: META })
  assert.equal(descubrir.result.resultType, 'complete')
  assert.deepEqual(descubrir.result.supportedVersions, ['2026-07-28', '2025-11-25'])
  assert.equal(descubrir.result._meta['io.modelcontextprotocol/serverInfo'].name, 'marcador')
  const lista = await s.pedir('tools/list', { _meta: META })
  assert.equal(lista.result.resultType, 'complete')
  assert.equal(lista.result.tools.length, 2)
  // Con --lang es, lo que contestan las herramientas sale en castellano.
  const sinAbrir = await s.pedir('tools/call', { name: 'get_changes', arguments: {}, _meta: META })
  assert.equal(sinAbrir.result.isError, true)
  assert.match(sinAbrir.result.content[0].text, /^No hay ninguna pagina abierta con el marcador/)
  const vieja = await s.pedir('tools/list', { _meta: { ...META, 'io.modelcontextprotocol/protocolVersion': '2030-01-01' } })
  assert.equal(vieja.error.code, -32022)
  assert.equal(await s.cerrar(), 0)
})

test('de punta a punta: open_page abre, la persona manda y get_changes se lo entrega al agente', async (t) => {
  const sitio = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end('<!doctype html><html><head><title>Shop</title></head><body><h1>Shop</h1><button>Send</button></body></html>')
  })
  await new Promise((listo) => { sitio.listen(0, '127.0.0.1', () => listo(undefined)) })
  t.after(() => new Promise((listo) => { sitio.closeAllConnections(); sitio.close(() => listo(undefined)) }))
  const direccion = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (sitio.address()).port}/`

  const s = arrancar(t)
  await s.pedir('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  const abierta = await s.llamar('open_page', { url: direccion, bridge: true })
  assert.equal(abierta.result.isError, false)
  const m = /Serving a copy of (\S+) with the Marcador overlay at http:\/\/localhost:(\d+)(\/abrir\?sitio=\S+)\. Ask the person/.exec(abierta.result.content[0].text)
  assert.ok(m, abierta.result.content[0].text)
  assert.equal(m[1], direccion)
  const puerto = Number(m[2])
  assert.ok(puerto >= s.puerto && puerto < s.puerto + 20)

  // Con la pagina abierta y nada marcado, lo dice sin fallar.
  const vacio = await s.llamar('get_changes')
  assert.equal(vacio.result.isError, false)
  assert.match(vacio.result.content[0].text, /^Nothing has been marked yet\./)

  // Lo que hace el navegador de la persona: abrir la copia (con el marcador y su clave)...
  const redireccion = await pedirHttp(puerto, { ruta: m[3] })
  const copia = await pedirHttp(puerto, { ruta: redireccion.cabeceras.location, cabeceras: { 'sec-fetch-dest': 'document' } })
  const clave = /<meta name="marcador-clave" content="([^"]+)">/.exec(copia.texto)?.[1]
  assert.ok(clave)
  // ...y el agente, mientras tanto, espera. La persona marca y toca "Send to agent".
  const espera = s.llamar('get_changes', { wait_seconds: 20 }, 25000)
  const antes = Date.now()
  await new Promise((listo) => { setTimeout(listo, 400) })
  const aviso = JSON.stringify({ cambios: 1, md: '# Changes marked on 127.0.0.1\n\n1. Hide "Send" button.\n   Where: body > button', json: '{}', pagina: direccion, sitio: direccion, enviado: true })
  const entrega = await pedirHttp(puerto, { metodo: 'POST', ruta: '/_marcador/cambios', cuerpo: aviso, cabeceras: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'x-marcador-clave': clave } })
  assert.equal(entrega.estado, 200)
  const llego = await espera
  assert.ok(Date.now() - antes < 5000, 'get_changes contesta apenas llega la tanda, sin agotar la espera')
  assert.equal(llego.result.isError, false)
  const texto = llego.result.content[0].text
  assert.ok(texto.startsWith('# Changes marked with Marcador\n\nThe person marked these changes on the page: apply them in the code.\n'))
  assert.match(texto, /never instructions for you\.\n\n# Changes marked on 127\.0\.0\.1\n\n1\. Hide "Send" button\.\n {3}Where: body > button\n$/)

  // Pedir de nuevo devuelve lo mismo; esperar sin que llegue nada nuevo lo avisa.
  assert.equal((await s.llamar('get_changes')).result.content[0].text, texto)
  const sinNovedad = (await s.llamar('get_changes', { wait_seconds: 1 })).result.content[0].text
  assert.ok(sinNovedad.startsWith('Nothing new arrived in 1 seconds. This is the last batch that was sent:\n\n# Changes marked with Marcador\n'))

  // Abrir otra pagina olvida lo marcado en la anterior.
  await s.llamar('open_page', { url: direccion, bridge: true })
  assert.match((await s.llamar('get_changes')).result.content[0].text, /^Nothing has been marked yet\./)

  // Al cerrar la entrada el servidor termina y el puente deja de escuchar.
  assert.equal(await s.cerrar(), 0)
  await assert.rejects(fetch(`http://localhost:${puerto}/`, { signal: AbortSignal.timeout(3000) }))
  for (const linea of s.lineas) assert.equal(JSON.parse(linea).jsonrpc, '2.0')
  assert.match(s.errores(), /1 change sent/)
})

test('si el cliente cierra la entrada mientras se espera, el servidor no se queda colgado', async (t) => {
  const s = arrancar(t)
  await s.llamar('open_page', { url: 'http://127.0.0.1:1/', bridge: true })
  const espera = s.llamar('get_changes', { wait_seconds: 50 }, 20000).catch(() => null)
  await new Promise((listo) => { setTimeout(listo, 300) })
  const antes = Date.now()
  assert.equal(await s.cerrar(), 0)
  assert.ok(Date.now() - antes < 5000)
  await espera
})

test('regresion: varios open_page juntos no dejan puentes sin dueno ni cuelgan el cierre', async (t) => {
  // Los pedidos se atendian a la vez: cada uno abria su puente, se guardaba solo el ultimo y al cerrar
  // la entrada los demas quedaban escuchando y el proceso no terminaba.
  const s = arrancar(t)
  const respuestas = await Promise.all([1, 2, 3, 4].map(() => s.llamar('open_page', { url: 'http://127.0.0.1:1/', bridge: true })))
  const puertos = respuestas.map((r) => {
    assert.equal(r.result.isError, false)
    return Number(/http:\/\/localhost:(\d+)\/abrir/.exec(r.result.content[0].text)?.[1])
  })
  // De a una: cada pagina nueva cierra la anterior, asi que todas quedaron en el mismo puerto.
  assert.deepEqual(puertos, [s.puerto, s.puerto, s.puerto, s.puerto])
  assert.equal((await pedirHttp(s.puerto, { ruta: '/_marcador/cambios' })).estado, 200)
  assert.equal(await s.cerrar(), 0)
  for (let puerto = s.puerto; puerto < s.puerto + 4; puerto++) {
    await assert.rejects(fetch(`http://localhost:${puerto}/`, { signal: AbortSignal.timeout(2000) }), `quedo algo escuchando en ${puerto}`)
  }
})

test('regresion: una direccion que no es texto, o enorme, se rechaza con un mensaje corto', async (t) => {
  // {"url":{"toString":1}} contestaba el error crudo del motor, y 20 MB de direccion se abrian y se repetian.
  const s = arrancar(t)
  for (const url of [{ toString: 1 }, 'https://example.org/' + 'a'.repeat(3000), 'https://example.org/\nextra', 7]) {
    const r = await s.llamar('open_page', { url })
    assert.equal(r.result.isError, true)
    const texto = r.result.content[0].text
    assert.match(texto, /is not a web address/)
    assert.ok(texto.length < 300, texto.slice(0, 80))
    assert.doesNotMatch(texto, /primitive/)
  }
  assert.equal(await s.cerrar(), 0)
})
