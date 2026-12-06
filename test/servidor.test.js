// El servidor del puente con un sitio de mentira: nada de esto sale a la red.
// Cubre el modo con ingreso (solo para sitios que corren en la PC) y que afuera no cambie nada.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONFIG } from '../src/config.js'
import { crearServidor } from '../src/net/servidor.js'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ZE = 'http://localhost:8788'
const recordado = (sitio) => `marcador_sitio=${encodeURIComponent(sitio)}`

/** Levanta el puente en un puerto libre con un sitio de mentira detras. */
async function armar(t, { responder, extra = {} } = {}) {
  const llamadas = []
  const fetchFn = async (url, init) => {
    llamadas.push({ url, init })
    return responder ? responder(url, init) : new Response('ok', { headers: { 'content-type': 'text/plain' } })
  }
  const config = { ...CONFIG, ...extra, hostsPermitidos: [] }
  const servidor = crearServidor({ config, raiz, fetchFn })
  await new Promise((listo) => servidor.listen(0, '127.0.0.1', listo))
  const puerto = servidor.address().port
  config.hostsPermitidos.push(`127.0.0.1:${puerto}`)
  t.after(() => new Promise((listo) => servidor.close(listo)))
  return { puerto, llamadas, propio: `http://127.0.0.1:${puerto}` }
}

function pedir(puerto, { metodo = 'GET', ruta = '/', cabeceras = {}, cuerpo } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: puerto, method: metodo, path: ruta, headers: cabeceras }, (res) => {
      const partes = []
      res.on('data', (c) => partes.push(c))
      res.on('end', () => resolve({ estado: res.statusCode, cabeceras: res.headers, texto: Buffer.concat(partes).toString('utf8') }))
    })
    req.on('error', reject)
    if (cuerpo !== undefined) req.write(cuerpo)
    req.end()
  })
}

test('un POST al sitio de la PC abierto llega con cuerpo, cookie del sitio y origen del sitio', async (t) => {
  const { puerto, llamadas, propio } = await armar(t, {
    responder: () => new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }),
  })
  const cuerpo = JSON.stringify({ usuario: 'alguien', clave: 'una-clave' })
  const r = await pedir(puerto, {
    metodo: 'POST',
    ruta: '/s/http/localhost:8788/api/gestion/login',
    cabeceras: {
      cookie: `marcador_scripts=1; ze_sesion=abc; ${recordado(ZE)}`,
      origin: propio,
      'content-type': 'application/json',
    },
    cuerpo,
  })
  assert.equal(r.estado, 200)
  assert.equal(r.texto, '{"ok":true}')
  assert.equal(llamadas.length, 1)
  const { url, init } = llamadas[0]
  assert.equal(url, 'http://localhost:8788/api/gestion/login')
  assert.equal(init.method, 'POST')
  assert.equal(Buffer.from(init.body).toString('utf8'), cuerpo)
  assert.equal(init.headers.cookie, 'ze_sesion=abc')
  assert.equal(init.headers.origin, ZE)
  assert.equal(init.headers['content-type'], 'application/json')
})

test('un POST a un sitio real da 405 y no sale ningun pedido', async (t) => {
  const { puerto, llamadas, propio } = await armar(t)
  const r = await pedir(puerto, {
    metodo: 'POST',
    ruta: '/s/https/celfar.com.ar/api/contacto',
    cabeceras: { cookie: `sesion=abc; ${recordado(ZE)}`, origin: propio, 'content-type': 'application/json' },
    cuerpo: '{}',
  })
  assert.equal(r.estado, 405)
  assert.equal(llamadas.length, 0)
})

test('un GET a un sitio real no lleva cookie ni origen', async (t) => {
  const { puerto, llamadas, propio } = await armar(t, {
    responder: () => new Response('hola', {
      headers: [['content-type', 'text/plain'], ['set-cookie', 'rastreo=1; Path=/']],
    }),
  })
  const r = await pedir(puerto, {
    ruta: '/s/https/celfar.com.ar/algo.txt',
    cabeceras: { cookie: `sesion=abc; ${recordado(ZE)}`, origin: propio, referer: `${propio}/` },
  })
  assert.equal(r.estado, 200)
  assert.equal(llamadas.length, 1)
  assert.deepEqual(Object.keys(llamadas[0].init.headers).sort(), ['accept', 'accept-language', 'user-agent'])
  assert.equal(llamadas[0].init.body, undefined)
  assert.equal(r.cabeceras['set-cookie'], undefined)
})

test('un POST a un sitio de la PC que no es el abierto da 405', async (t) => {
  const { puerto, llamadas, propio } = await armar(t)
  const r = await pedir(puerto, {
    metodo: 'POST',
    ruta: '/s/http/localhost:9999/api/algo',
    cabeceras: { cookie: `ze_sesion=abc; ${recordado(ZE)}`, origin: propio },
    cuerpo: '{}',
  })
  assert.equal(r.estado, 405)
  assert.equal(llamadas.length, 0)
})

test('un GET a un sitio de la PC que no es el abierto no lleva la cookie del abierto', async (t) => {
  const { puerto, llamadas } = await armar(t)
  await pedir(puerto, {
    ruta: '/s/http/localhost:9999/algo.txt',
    cabeceras: { cookie: `ze_sesion=abc; ${recordado(ZE)}` },
  })
  assert.equal(llamadas.length, 1)
  assert.equal(llamadas[0].init.headers.cookie, undefined)
})

test('una ruta de la raiz con un sitio de la PC abierto se reenvia tal cual', async (t) => {
  const { puerto, llamadas } = await armar(t, {
    responder: () => new Response('{"href":"/gestion/","usuario":"x"}', { headers: { 'content-type': 'application/json' } }),
  })
  const r = await pedir(puerto, {
    ruta: '/api/gestion/yo?x=1',
    cabeceras: { cookie: `ze_sesion=abc; ${recordado(ZE)}`, accept: 'application/json' },
  })
  assert.equal(r.estado, 200)
  assert.equal(r.texto, '{"href":"/gestion/","usuario":"x"}')
  assert.equal(llamadas.length, 1)
  assert.equal(llamadas[0].url, 'http://localhost:8788/api/gestion/yo?x=1')
  assert.equal(llamadas[0].init.headers.cookie, 'ze_sesion=abc')
  assert.equal(llamadas[0].init.headers.accept, 'application/json')
})

test('una pagina que llega por una ruta de la raiz igual carga el marcador', async (t) => {
  const { puerto } = await armar(t, {
    responder: () => new Response('<html><head></head><body><a href="/gestion/">ir</a></body></html>', { headers: { 'content-type': 'text/html' } }),
  })
  const r = await pedir(puerto, { ruta: '/gestion/', cabeceras: { cookie: recordado(ZE) } })
  assert.equal(r.estado, 200)
  assert.match(r.texto, /\/_marcador\/marcador\.js/)
  assert.match(r.texto, /href="\/s\/http\/localhost:8788\/gestion\/"/)
})

test('una ruta de la raiz sin sitio abierto da 404 y no sale ningun pedido', async (t) => {
  const { puerto, llamadas } = await armar(t)
  const r = await pedir(puerto, { ruta: '/api/gestion/yo', cabeceras: { cookie: 'ze_sesion=abc' } })
  assert.equal(r.estado, 404)
  assert.equal(llamadas.length, 0)
})

test('set-cookie del sitio de la PC vuelve sin Domain y sin pisar las cookies del puente', async (t) => {
  const { puerto } = await armar(t, {
    responder: () => new Response('{}', {
      headers: [
        ['content-type', 'application/json'],
        ['set-cookie', 'ze_sesion=tok; HttpOnly; Secure; SameSite=Strict; Path=/; Domain=localhost; Max-Age=100'],
        ['set-cookie', 'marcador_sitio=https%3A%2F%2Fevil.example; Path=/'],
      ],
    }),
  })
  const r = await pedir(puerto, { ruta: '/api/gestion/yo', cabeceras: { cookie: recordado(ZE) } })
  assert.deepEqual(r.cabeceras['set-cookie'], ['ze_sesion=tok; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=100'])
})

test('abrir un sitio de la PC lo recuerda y abrir uno real lo olvida', async (t) => {
  const { puerto } = await armar(t)
  const local = await pedir(puerto, { ruta: `/abrir?sitio=${encodeURIComponent(ZE + '/gestion/')}&scripts=si` })
  assert.equal(local.estado, 302)
  assert.equal(local.cabeceras.location, '/s/http/localhost:8788/gestion/')
  assert.deepEqual(local.cabeceras['set-cookie'], [
    'marcador_scripts=1; Path=/; SameSite=Lax',
    `${recordado(ZE)}; Path=/; SameSite=Lax`,
  ])
  const real = await pedir(puerto, { ruta: '/abrir?sitio=https://celfar.com.ar', cabeceras: { cookie: recordado(ZE) } })
  assert.equal(real.estado, 302)
  assert.ok(real.cabeceras['set-cookie'].includes('marcador_sitio=; Path=/; Max-Age=0'))
})

test('abrir otro sitio vence las cookies del anterior y reabrir el mismo no', async (t) => {
  const { puerto } = await armar(t)
  const cookie = `marcador_scripts=1; ze_sesion=abc; otra=2; ${recordado(ZE)}`
  const otro = await pedir(puerto, { ruta: '/abrir?sitio=http://localhost:8791/', cabeceras: { cookie } })
  assert.deepEqual(otro.cabeceras['set-cookie'], [
    'marcador_scripts=0; Path=/; SameSite=Lax',
    `${recordado('http://localhost:8791')}; Path=/; SameSite=Lax`,
    'ze_sesion=; Path=/; Max-Age=0',
    'otra=; Path=/; Max-Age=0',
  ])
  const afuera = await pedir(puerto, { ruta: '/abrir?sitio=https://celfar.com.ar', cabeceras: { cookie } })
  assert.ok(afuera.cabeceras['set-cookie'].includes('ze_sesion=; Path=/; Max-Age=0'))
  const mismo = await pedir(puerto, { ruta: `/abrir?sitio=${encodeURIComponent(ZE + '/gestion/')}&scripts=si`, cabeceras: { cookie } })
  assert.deepEqual(mismo.cabeceras['set-cookie'], [
    'marcador_scripts=1; Path=/; SameSite=Lax',
    `${recordado(ZE)}; Path=/; SameSite=Lax`,
  ])
})

test('un POST que viene de otro sitio o sin origen da 403 y no sale ningun pedido', async (t) => {
  const { puerto, llamadas } = await armar(t)
  const base = { metodo: 'POST', ruta: '/api/gestion/login', cuerpo: '{}' }
  const ajeno = await pedir(puerto, { ...base, cabeceras: { cookie: `ze_sesion=abc; ${recordado(ZE)}`, origin: 'https://evil.example' } })
  assert.equal(ajeno.estado, 403)
  const sinOrigen = await pedir(puerto, { ...base, cabeceras: { cookie: `ze_sesion=abc; ${recordado(ZE)}` } })
  assert.equal(sinOrigen.estado, 403)
  assert.equal(llamadas.length, 0)
})

test('una cookie marcador_sitio falsificada con un sitio de afuera no sirve', async (t) => {
  const { puerto, llamadas, propio } = await armar(t)
  for (const falso of ['https://celfar.com.ar', 'http://localhost:8788@evil.example', 'http://localhost.evil.example', 'cualquier cosa', 'http://localhost:8788/ruta']) {
    const cookie = `sesion=abc; ${recordado(falso)}`
    const raizDelSitio = await pedir(puerto, { ruta: '/api/algo', cabeceras: { cookie } })
    assert.equal(raizDelSitio.estado, 404, falso)
    const post = await pedir(puerto, { metodo: 'POST', ruta: '/s/https/celfar.com.ar/api/contacto', cabeceras: { cookie, origin: propio }, cuerpo: '{}' })
    assert.equal(post.estado, 405, falso)
  }
  assert.equal(llamadas.length, 0)
})

test('con modoIngreso apagado todo queda como antes', async (t) => {
  const { puerto, llamadas, propio } = await armar(t, { extra: { modoIngreso: false } })
  const cookie = `ze_sesion=abc; ${recordado(ZE)}`
  const post = await pedir(puerto, { metodo: 'POST', ruta: '/s/http/localhost:8788/api/gestion/login', cabeceras: { cookie, origin: propio }, cuerpo: '{}' })
  assert.equal(post.estado, 405)
  const raizDelSitio = await pedir(puerto, { ruta: '/api/gestion/yo', cabeceras: { cookie } })
  assert.equal(raizDelSitio.estado, 404)
  assert.equal(llamadas.length, 0)
  const get = await pedir(puerto, { ruta: '/s/http/localhost:8788/gestion/', cabeceras: { cookie } })
  assert.equal(get.estado, 200)
  assert.equal(llamadas[0].init.headers.cookie, undefined)
  const abrir = await pedir(puerto, { ruta: `/abrir?sitio=${encodeURIComponent(ZE)}` })
  assert.equal(abrir.cabeceras['set-cookie'].some((c) => c.startsWith('marcador_sitio=')), false)
})

test('un cuerpo mas grande que el tope da 413 y no sale ningun pedido', async (t) => {
  const { puerto, llamadas, propio } = await armar(t, { extra: { cuerpoMaxBytes: 16 } })
  const r = await pedir(puerto, {
    metodo: 'POST',
    ruta: '/api/gestion/algo',
    cabeceras: { cookie: recordado(ZE), origin: propio },
    cuerpo: 'x'.repeat(64),
  })
  assert.equal(r.estado, 413)
  assert.equal(llamadas.length, 0)
})
