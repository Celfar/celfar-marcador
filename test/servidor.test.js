// El servidor del puente con un sitio de mentira: nada de esto sale a la red.
// Cubre el modo con ingreso (solo para sitios que corren en la PC), que afuera sea solo para mirar y
// las reglas de la auditoria: solo el sitio abierto, dos origenes, scripts apagados de verdad.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONFIG } from '../src/config.js'
import { crearServidor } from '../src/net/servidor.js'
import { crearCuaderno } from '../src/core/cuaderno.js'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ZE = 'http://localhost:8788'

/**
 * Levanta el puente en un puerto libre con un sitio de mentira detras.
 * @param {any} t
 * @param {any} [opciones]
 */
async function armar(t, { responder, extra = {}, resolver = async () => ['93.184.216.34'] } = {}) {
  const llamadas = []
  const fetchFn = async (url, init) => {
    llamadas.push({ url, init })
    return responder ? responder(url, init) : new Response('ok', { headers: { 'content-type': 'text/plain' } })
  }
  const config = { ...CONFIG, ...extra }
  const servidor = crearServidor({ config, raiz, fetchFn: /** @type {any} */ (fetchFn), resolver })
  await new Promise((listo) => { servidor.listen(0, '127.0.0.1', () => listo(undefined)) })
  const puerto = /** @type {import('node:net').AddressInfo} */ (servidor.address()).port
  config.hostControl = `localhost:${puerto}`
  config.hostContenido = `127.0.0.1:${puerto}`
  t.after(() => new Promise((listo) => { servidor.close(() => listo(undefined)) }))
  return { puerto, llamadas, control: `http://localhost:${puerto}`, contenido: `http://127.0.0.1:${puerto}` }
}

/**
 * Un pedido al puente. en dice a cual de sus dos nombres: 'control' (por defecto) o 'contenido'.
 * @param {number} puerto
 * @param {any} [opciones]
 */
function pedir(puerto, { metodo = 'GET', ruta = '/', cabeceras = {}, cuerpo, en = 'control' } = {}) {
  const host = en === 'contenido' ? `127.0.0.1:${puerto}` : en === 'control' ? `localhost:${puerto}` : en
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: puerto, method: metodo, path: ruta, headers: { host, ...cabeceras } }, (res) => {
      const partes = []
      res.on('data', (c) => partes.push(c))
      res.on('end', () => resolve({ estado: res.statusCode, cabeceras: res.headers, texto: Buffer.concat(partes).toString('utf8') }))
      res.on('error', reject)
      res.on('aborted', () => resolve({ estado: res.statusCode, cabeceras: res.headers, texto: '', cortado: true }))
    })
    req.on('error', reject)
    if (cuerpo !== undefined) req.write(cuerpo)
    req.end()
  })
}

const abrir = (puerto, sitio, { scripts = false, cabeceras = {} } = {}) =>
  pedir(puerto, { ruta: `/abrir?sitio=${encodeURIComponent(sitio)}${scripts ? '&scripts=si' : ''}`, cabeceras })

test('un POST al sitio de la PC abierto llega con cuerpo, cookie del sitio y origen del sitio', async (t) => {
  const { puerto, llamadas, control } = await armar(t, {
    responder: () => new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }),
  })
  await abrir(puerto, ZE + '/gestion/', { scripts: true })
  const cuerpo = JSON.stringify({ usuario: 'alguien', clave: 'una-clave' })
  const r = await pedir(puerto, {
    metodo: 'POST',
    ruta: '/s/http/localhost:8788/api/gestion/login',
    cabeceras: { cookie: 'ze_sesion=abc', origin: control, 'content-type': 'application/json' },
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
  const { puerto, llamadas, contenido } = await armar(t)
  await abrir(puerto, 'https://celfar.com.ar')
  const r = await pedir(puerto, {
    en: 'contenido',
    metodo: 'POST',
    ruta: '/s/https/celfar.com.ar/api/contacto',
    cabeceras: { cookie: 'sesion=abc', origin: contenido, 'content-type': 'application/json' },
    cuerpo: '{}',
  })
  assert.equal(r.estado, 405)
  assert.equal(llamadas.length, 0)
})

test('un GET a un sitio real no lleva cookie ni origen, y de vuelta pasan solo las cabeceras de la lista', async (t) => {
  const { puerto, llamadas, contenido } = await armar(t, {
    responder: () => new Response('hola', {
      headers: [
        ['content-type', 'text/plain'], ['set-cookie', 'rastreo=1; Path=/'], ['www-authenticate', 'Basic realm="x"'],
        ['refresh', '0; url=https://otro.example'], ['service-worker-allowed', '/'], ['access-control-allow-origin', '*'], ['x-propia', 'algo'],
      ],
    }),
  })
  await abrir(puerto, 'https://celfar.com.ar')
  const r = await pedir(puerto, {
    en: 'contenido',
    ruta: '/s/https/celfar.com.ar/algo.txt',
    cabeceras: { cookie: 'sesion=abc', origin: contenido, referer: `${contenido}/` },
  })
  assert.equal(r.estado, 200)
  assert.equal(llamadas.length, 1)
  assert.deepEqual(Object.keys(llamadas[0].init.headers).sort(), ['accept', 'accept-language', 'user-agent'])
  assert.equal(llamadas[0].init.body, undefined)
  for (const fuera of ['set-cookie', 'www-authenticate', 'refresh', 'service-worker-allowed', 'access-control-allow-origin', 'x-propia']) {
    assert.equal(r.cabeceras[fuera], undefined, fuera)
  }
  assert.equal(r.cabeceras['content-type'], 'text/plain')
})

test('un sitio que no se abrio no se sirve, en ninguno de los dos origenes, y no sale ningun pedido', async (t) => {
  const { puerto, llamadas } = await armar(t)
  // sin nada abierto
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/s/https/malo.example/p' })).estado, 403)
  // con un sitio de la PC abierto: ni otro de afuera, ni otro puerto de la PC, ni una direccion de la red
  await abrir(puerto, ZE, { scripts: true })
  for (const ruta of ['/s/https/malo.example/p', '/s/http/localhost:9999/algo.txt', '/s/http/127.0.0.1:9333/json', '/s/http/192.168.0.1/', '/s/http/169.254.169.254/latest/']) {
    assert.equal((await pedir(puerto, { en: 'contenido', ruta })).estado, 403, ruta)
    assert.equal((await pedir(puerto, { en: 'control', ruta })).estado, 403, ruta)
  }
  // con un sitio de afuera abierto, otro de afuera tampoco
  await abrir(puerto, 'https://celfar.com.ar')
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/s/https/malo.example/p' })).estado, 403)
  assert.equal(llamadas.length, 0)
})

test('el sitio de la PC abierto no se sirve en el origen de contenido', async (t) => {
  const { puerto, llamadas } = await armar(t)
  await abrir(puerto, ZE)
  const r = await pedir(puerto, { en: 'contenido', ruta: '/s/http/localhost:8788/gestion/', cabeceras: { cookie: 'ze_sesion=abc' } })
  assert.equal(r.estado, 403)
  assert.equal(llamadas.length, 0)
})

test('una ruta de la raiz con un sitio de la PC abierto se reenvia tal cual', async (t) => {
  const { puerto, llamadas } = await armar(t, {
    responder: () => new Response('{"href":"/gestion/","usuario":"x"}', { headers: { 'content-type': 'application/json' } }),
  })
  await abrir(puerto, ZE)
  const r = await pedir(puerto, { ruta: '/api/gestion/yo?x=1', cabeceras: { cookie: 'ze_sesion=abc', accept: 'application/json' } })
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
  await abrir(puerto, ZE)
  const r = await pedir(puerto, { ruta: '/gestion/' })
  assert.equal(r.estado, 200)
  assert.match(r.texto, /\/_marcador\/marcador\.js/)
  assert.match(r.texto, /href="\/s\/http\/localhost:8788\/gestion\/"/)
  assert.match(r.texto, /<meta name="marcador-ingreso" content="1">/)
})

test('una ruta de la raiz sin sitio de la PC abierto da 404 y no sale ningun pedido', async (t) => {
  const { puerto, llamadas } = await armar(t)
  assert.equal((await pedir(puerto, { ruta: '/api/gestion/yo', cabeceras: { cookie: 'ze_sesion=abc' } })).estado, 404)
  await abrir(puerto, 'https://celfar.com.ar')
  assert.equal((await pedir(puerto, { ruta: '/api/gestion/yo' })).estado, 404)
  // y en el origen de contenido nunca, aunque haya un sitio de la PC abierto
  await abrir(puerto, ZE)
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/api/gestion/yo', cabeceras: { cookie: 'ze_sesion=abc' } })).estado, 404)
  assert.equal(llamadas.length, 0)
})

test('set-cookie del sitio de la PC vuelve sin Domain', async (t) => {
  const { puerto } = await armar(t, {
    responder: () => new Response('{}', {
      headers: [['content-type', 'application/json'], ['set-cookie', 'ze_sesion=tok; HttpOnly; Secure; SameSite=Strict; Path=/; Domain=localhost; Max-Age=100']],
    }),
  })
  await abrir(puerto, ZE)
  const r = await pedir(puerto, { ruta: '/api/gestion/yo' })
  assert.deepEqual(r.cabeceras['set-cookie'], ['ze_sesion=tok; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=100'])
})

test('abrir un sitio de la PC lo deja en el origen de control; uno de afuera va al de contenido', async (t) => {
  const { puerto, contenido } = await armar(t)
  const local = await abrir(puerto, ZE + '/gestion/?x=1', { scripts: true })
  assert.equal(local.estado, 302)
  assert.equal(local.cabeceras.location, '/s/http/localhost:8788/gestion/?x=1')
  const real = await abrir(puerto, 'https://celfar.com.ar/proyectos')
  assert.equal(real.estado, 302)
  assert.equal(real.cabeceras.location, `${contenido}/s/https/celfar.com.ar/proyectos`)
})

test('el puente no deja ninguna cookie propia: lo abierto vive en su memoria', async (t) => {
  const { puerto, llamadas } = await armar(t)
  const r = await abrir(puerto, ZE, { scripts: true })
  assert.equal(r.cabeceras['set-cookie'], undefined)
  // una cookie con el nombre viejo, puesta por una pagina, no abre nada
  await abrir(puerto, 'https://celfar.com.ar')
  const falsa = `marcador_sitio=${encodeURIComponent(ZE)}; marcador_scripts=1`
  assert.equal((await pedir(puerto, { ruta: '/api/gestion/yo', cabeceras: { cookie: falsa } })).estado, 404)
  assert.equal((await pedir(puerto, { ruta: '/s/http/localhost:8788/gestion/', cabeceras: { cookie: falsa } })).estado, 403)
  assert.equal(llamadas.length, 0)
})

test('abrir otro sitio limpia lo que dejo el anterior; reabrir el mismo no', async (t) => {
  const { puerto } = await armar(t)
  await abrir(puerto, ZE)
  const cookie = 'ze_sesion=abc; otra=2'
  const otro = await abrir(puerto, 'http://localhost:8791/', { cabeceras: { cookie } })
  assert.equal(otro.cabeceras['clear-site-data'], '"cookies", "storage"')
  assert.deepEqual(otro.cabeceras['set-cookie'], ['ze_sesion=; Path=/; Max-Age=0', 'otra=; Path=/; Max-Age=0'])
  const mismo = await abrir(puerto, 'http://localhost:8791/otra', { cabeceras: { cookie } })
  assert.equal(mismo.cabeceras['clear-site-data'], undefined)
  assert.equal(mismo.cabeceras['set-cookie'], undefined)
})

test('el primer documento de un sitio de afuera limpia lo que guardo el anterior, y solo el primero', async (t) => {
  const { puerto } = await armar(t, { responder: () => new Response('<html><body>hola</body></html>', { headers: { 'content-type': 'text/html' } }) })
  await abrir(puerto, 'https://celfar.com.ar')
  const primero = await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/' })
  assert.equal(primero.cabeceras['clear-site-data'], '"cookies", "storage"')
  const segundo = await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/otra' })
  assert.equal(segundo.cabeceras['clear-site-data'], undefined)
})

test('un POST que viene de otro sitio o sin origen da 403 y no sale ningun pedido', async (t) => {
  const { puerto, llamadas } = await armar(t)
  await abrir(puerto, ZE)
  const base = { metodo: 'POST', ruta: '/api/gestion/login', cuerpo: '{}' }
  assert.equal((await pedir(puerto, { ...base, cabeceras: { cookie: 'ze_sesion=abc', origin: 'https://evil.example' } })).estado, 403)
  assert.equal((await pedir(puerto, { ...base, cabeceras: { cookie: 'ze_sesion=abc' } })).estado, 403)
  assert.equal(llamadas.length, 0)
})

test('al origen de control no se entra desde otra pagina: ni al inicio, ni a /abrir, ni al sitio abierto', async (t) => {
  const { puerto, llamadas } = await armar(t)
  await abrir(puerto, ZE)
  for (const desde of ['cross-site', 'same-site']) {
    const cabeceras = { 'sec-fetch-site': desde, cookie: 'ze_sesion=abc' }
    assert.equal((await pedir(puerto, { ruta: '/', cabeceras })).estado, 403, desde)
    assert.equal((await pedir(puerto, { ruta: '/abrir?sitio=https://malo.example/p&scripts=si', cabeceras })).estado, 403, desde)
    assert.equal((await pedir(puerto, { ruta: '/api/gestion/yo', cabeceras })).estado, 403, desde)
    assert.equal((await pedir(puerto, { ruta: '/s/http/localhost:8788/gestion/', cabeceras })).estado, 403, desde)
  }
  assert.equal(llamadas.length, 0)
  // /abrir desde otra pagina no cambio nada: el sitio de la PC sigue abierto y el de afuera no
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/s/https/malo.example/p' })).estado, 403)
  assert.equal((await pedir(puerto, { ruta: '/api/gestion/yo' })).estado, 200)
  // escribiendo la direccion (none) o desde sus propias paginas (same-origin) si se entra
  assert.equal((await pedir(puerto, { ruta: '/', cabeceras: { 'sec-fetch-site': 'none' } })).estado, 200)
  assert.equal((await pedir(puerto, { ruta: '/api/gestion/yo', cabeceras: { 'sec-fetch-site': 'same-origin' } })).estado, 200)
})

test('con modoIngreso apagado un sitio de la PC se trata como uno de afuera: solo mirar, sin cookies', async (t) => {
  const { puerto, llamadas, contenido } = await armar(t, { extra: { modoIngreso: false } })
  const r = await abrir(puerto, ZE + '/gestion/')
  assert.equal(r.cabeceras.location, `${contenido}/s/http/localhost:8788/gestion/`)
  const cookie = 'ze_sesion=abc'
  const post = await pedir(puerto, { en: 'contenido', metodo: 'POST', ruta: '/s/http/localhost:8788/api/gestion/login', cabeceras: { cookie, origin: contenido }, cuerpo: '{}' })
  assert.equal(post.estado, 405)
  assert.equal((await pedir(puerto, { ruta: '/api/gestion/yo', cabeceras: { cookie } })).estado, 404)
  assert.equal(llamadas.length, 0)
  const get = await pedir(puerto, { en: 'contenido', ruta: '/s/http/localhost:8788/gestion/', cabeceras: { cookie } })
  assert.equal(get.estado, 200)
  assert.equal(llamadas[0].init.headers.cookie, undefined)
})

test('un cuerpo mas grande que el tope da 413 y no sale ningun pedido', async (t) => {
  const { puerto, llamadas, control } = await armar(t, { extra: { cuerpoMaxBytes: 16 } })
  await abrir(puerto, ZE)
  const r = await pedir(puerto, { metodo: 'POST', ruta: '/api/gestion/algo', cabeceras: { origin: control }, cuerpo: 'x'.repeat(64) })
  assert.equal(r.estado, 413)
  assert.equal(llamadas.length, 0)
})

test('con los scripts apagados la pagina sale con una politica que solo deja correr el marcador', async (t) => {
  const pagina = '<html><head></head><body><img src=x onerror=alert(1)><script>alert(2)</script x></body></html>'
  const { puerto } = await armar(t, { responder: () => new Response(pagina, { headers: { 'content-type': 'text/html' } }) })
  await abrir(puerto, 'https://celfar.com.ar')
  const sin = await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/' })
  assert.equal(sin.cabeceras['content-security-policy'], `script-src http://127.0.0.1:${puerto}/_marcador/; object-src 'none'; base-uri 'none'`)
  // en el sitio de la PC, igual, con el nombre del origen de control
  await abrir(puerto, ZE)
  const local = await pedir(puerto, { ruta: '/gestion/' })
  assert.equal(local.cabeceras['content-security-policy'], `script-src http://localhost:${puerto}/_marcador/; object-src 'none'; base-uri 'none'`)
  // con los scripts prendidos a pedido, no va
  await abrir(puerto, 'https://celfar.com.ar', { scripts: true })
  const con = await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/' })
  assert.equal(con.cabeceras['content-security-policy'], undefined)
})

test('una redireccion a otro sitio publico se sigue, en el origen de contenido', async (t) => {
  const { puerto, llamadas, contenido } = await armar(t, {
    responder: (url) => url === 'https://celfar.com.ar/'
      ? new Response(null, { status: 301, headers: { location: 'https://www.celfar.com.ar/inicio?x=1' } })
      : new Response('ok', { headers: { 'content-type': 'text/plain' } }),
  })
  await abrir(puerto, 'https://celfar.com.ar')
  const r = await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/' })
  assert.equal(r.estado, 302)
  assert.equal(r.cabeceras.location, `${contenido}/s/https/www.celfar.com.ar/inicio?x=1`)
  const sigue = await pedir(puerto, { en: 'contenido', ruta: '/s/https/www.celfar.com.ar/inicio?x=1' })
  assert.equal(sigue.estado, 200)
  assert.equal(llamadas[1].url, 'https://www.celfar.com.ar/inicio?x=1')
})

test('una redireccion dentro del mismo sitio queda en el mismo origen', async (t) => {
  const { puerto } = await armar(t, { responder: () => new Response(null, { status: 302, headers: { location: '/gestion/entrar' } }) })
  await abrir(puerto, ZE)
  const r = await pedir(puerto, { ruta: '/gestion/' })
  assert.equal(r.estado, 302)
  assert.equal(r.cabeceras.location, '/s/http/localhost:8788/gestion/entrar')
})

test('una redireccion a esta PC o a la red local no se sigue, tampoco con un nombre que apunta ahi', async (t) => {
  const destinos = ['http://127.0.0.1:9333/json', 'http://localhost:8788/api', 'http://192.168.0.1/', 'http://169.254.169.254/latest/', 'http://[::1]:9333/', 'https://interno.malo.example/', 'ftp://malo.example/x']
  let i = 0
  const { puerto, llamadas } = await armar(t, {
    responder: () => new Response(null, { status: 302, headers: { location: destinos[i] } }),
    resolver: async (nombre) => (nombre === 'interno.malo.example' ? ['93.184.216.34', '10.0.0.5'] : ['93.184.216.34']),
  })
  await abrir(puerto, 'https://malo.example', { scripts: true })
  for (i = 0; i < destinos.length; i++) {
    const r = await pedir(puerto, { en: 'contenido', ruta: '/s/https/malo.example/salto' })
    assert.ok(r.estado === 403 || r.estado === 502, `${destinos[i]} dio ${r.estado}`)
    assert.equal(r.cabeceras.location, undefined, destinos[i])
  }
  const antes = llamadas.length
  // y el destino no quedo abierto
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/s/http/127.0.0.1:9333/json' })).estado, 403)
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/s/https/interno.malo.example/' })).estado, 403)
  assert.equal(llamadas.length, antes)
})

test('un nombre que no se puede resolver no se sigue', async (t) => {
  const { puerto } = await armar(t, {
    responder: () => new Response(null, { status: 302, headers: { location: 'https://no-existe.example/' } }),
    resolver: async () => [],
  })
  await abrir(puerto, 'https://celfar.com.ar')
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/' })).estado, 403)
})

test('un pedido para instalar un service worker se rechaza y no sale', async (t) => {
  const { puerto, llamadas } = await armar(t)
  await abrir(puerto, 'https://celfar.com.ar', { scripts: true })
  const r = await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/sw.js', cabeceras: { 'service-worker': 'script' } })
  assert.equal(r.estado, 403)
  await abrir(puerto, ZE, { scripts: true })
  assert.equal((await pedir(puerto, { ruta: '/sw.js', cabeceras: { 'service-worker': 'script' } })).estado, 403)
  assert.equal(llamadas.length, 0)
})

test('el inicio y /abrir pedidos en el origen de contenido mandan al de control', async (t) => {
  const { puerto, control } = await armar(t)
  const inicio = await pedir(puerto, { en: 'contenido', ruta: '/' })
  assert.equal(inicio.estado, 302)
  assert.equal(inicio.cabeceras.location, `${control}/`)
  const abre = await pedir(puerto, { en: 'contenido', ruta: '/abrir?sitio=celfar.com.ar' })
  assert.equal(abre.cabeceras.location, `${control}/abrir?sitio=celfar.com.ar`)
  // y eso no abrio nada
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/' })).estado, 403)
})

test('un sitio de afuera pedido en el origen de control se manda al de contenido', async (t) => {
  const { puerto, llamadas, contenido } = await armar(t)
  await abrir(puerto, 'https://celfar.com.ar')
  const r = await pedir(puerto, { ruta: '/s/https/celfar.com.ar/proyectos?x=1' })
  assert.equal(r.estado, 302)
  assert.equal(r.cabeceras.location, `${contenido}/s/https/celfar.com.ar/proyectos?x=1`)
  assert.equal(llamadas.length, 0)
})

test('un nombre de host que no es ninguno de los dos del puente se rechaza', async (t) => {
  const { puerto, llamadas } = await armar(t)
  await abrir(puerto, ZE)
  for (const en of ['evil.example', `evil.example:${puerto}`, 'localhost', `127.0.0.1.evil.example:${puerto}`]) {
    assert.equal((await pedir(puerto, { en, ruta: '/api/gestion/yo' })).estado, 403, en)
  }
  assert.equal(llamadas.length, 0)
})

test('los archivos del marcador se sirven en los dos origenes y de ahi no se sale', async (t) => {
  const { puerto } = await armar(t)
  for (const en of ['control', 'contenido']) {
    assert.equal((await pedir(puerto, { en, ruta: '/_marcador/marcador.js' })).estado, 200, en)
    assert.equal((await pedir(puerto, { en, ruta: '/_marcador/core/registro.js' })).estado, 200, en)
    assert.equal((await pedir(puerto, { en, ruta: '/_marcador/..%2f..%2fpackage.json' })).estado, 404, en)
    assert.equal((await pedir(puerto, { en, ruta: '/_marcador/core/../../package.json' })).estado, 404, en)
  }
})

test('una pagina mas grande que el tope no se prepara', async (t) => {
  const { puerto } = await armar(t, {
    extra: { textoMaxBytes: 50 },
    responder: () => new Response('<html><body>' + 'x'.repeat(200) + '</body></html>', { headers: { 'content-type': 'text/html' } }),
  })
  await abrir(puerto, 'https://celfar.com.ar')
  assert.equal((await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/' })).estado, 502)
})

test('una respuesta que se corta a mitad de camino no tumba el puente', async (t) => {
  let cortar = true
  const { puerto } = await armar(t, {
    responder: () => {
      if (!cortar) return new Response('entero', { headers: { 'content-type': 'application/octet-stream' } })
      const cuerpo = new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode('medio')) },
        pull(c) { c.error(new Error('se corto')) },
      })
      return new Response(cuerpo, { headers: { 'content-type': 'application/octet-stream' } })
    },
  })
  await abrir(puerto, 'https://celfar.com.ar')
  await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/video.bin' }).catch(() => null)
  cortar = false
  const despues = await pedir(puerto, { en: 'contenido', ruta: '/s/https/celfar.com.ar/otro.bin' })
  assert.equal(despues.estado, 200)
  assert.equal(despues.texto, 'entero')
})

// ---------- idioma ----------

test('el puente habla ingles por defecto: inicio, avisos y la marca que le deja al marcador', async (t) => {
  const { puerto } = await armar(t, { responder: () => new Response('<html><head></head><body><p>hola</p></body></html>', { headers: { 'content-type': 'text/html' } }) })
  const inicio = await pedir(puerto)
  assert.equal(inicio.estado, 200)
  assert.match(inicio.texto, /<html lang="en">/)
  assert.match(inicio.texto, /Which screen do you want to mark\?/)
  assert.match(inicio.texto, /<form action="\/abrir" method="get">/)
  assert.match(inicio.cabeceras['cache-control'], /no-store/)
  const mala = await pedir(puerto, { ruta: '/abrir?sitio=ftp%3A%2F%2Fx' })
  assert.equal(mala.estado, 400)
  assert.match(mala.texto, /That address will not work/)
  assert.match(mala.texto, /Back to start/)
  await abrir(puerto, 'https://ejemplo.test/')
  const copia = await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido' })
  assert.match(copia.texto, /<meta name="marcador-idioma" content="en">/)
})

test('con idioma es el puente habla castellano y se lo avisa al marcador', async (t) => {
  const { puerto } = await armar(t, { extra: { idioma: 'es' }, responder: () => new Response('<html><head></head><body><p>hola</p></body></html>', { headers: { 'content-type': 'text/html' } }) })
  const inicio = await pedir(puerto)
  assert.match(inicio.texto, /<html lang="es">/)
  assert.match(inicio.texto, /Que pantalla queres marcar/)
  const mala = await pedir(puerto, { ruta: '/abrir?sitio=ftp%3A%2F%2Fx' })
  assert.match(mala.texto, /Esa direccion no sirve/)
  assert.match(mala.texto, /Volver al inicio/)
  await abrir(puerto, 'https://ejemplo.test/')
  const copia = await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido' })
  assert.match(copia.texto, /<meta name="marcador-idioma" content="es">/)
})

test('si la direccion no responde, el aviso la nombra y dice que puede ser el DNS', async (t) => {
  const { puerto } = await armar(t, { responder: () => { throw new TypeError('fetch failed') } })
  await abrir(puerto, 'https://ejemplo.test/')
  const r = await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido' })
  assert.equal(r.estado, 502)
  assert.match(r.texto, /Could not load https:\/\/ejemplo\.test\//)
  assert.match(r.texto, /DNS/)
})

// ---------- lo marcado: la ruta del comando ----------

const PAGINA = () => new Response('<html><head></head><body><p>hola</p></body></html>', { headers: { 'content-type': 'text/html' } })
const AVISO = (extra = {}) => JSON.stringify({ cambios: 1, md: '1. Hide "Send" button.', json: '{}', pagina: 'https://ejemplo.test/', sitio: 'https://ejemplo.test', ...extra })
const RUTA = '/_marcador/cambios'

/** Arma el puente con un cuaderno y deja la copia de un sitio abierta. Devuelve tambien la clave que recibio el marcador. */
async function conCuaderno(t, extra = {}) {
  const cuaderno = crearCuaderno()
  /** @type {Record<string, any>} */
  const config = { ...CONFIG }
  const servidor = crearServidor({ config, raiz, fetchFn: /** @type {any} */ (async () => PAGINA()), resolver: async () => ['93.184.216.34'], cuaderno, ...extra })
  await new Promise((listo) => { servidor.listen(0, '127.0.0.1', () => listo(undefined)) })
  const puerto = /** @type {import('node:net').AddressInfo} */ (servidor.address()).port
  config.hostControl = `localhost:${puerto}`
  config.hostContenido = `127.0.0.1:${puerto}`
  t.after(() => new Promise((listo) => { servidor.closeAllConnections(); servidor.close(() => listo(undefined)) }))
  await abrir(puerto, 'https://ejemplo.test/')
  const copia = await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido', cabeceras: { 'sec-fetch-dest': 'document' } })
  const clave = /<meta name="marcador-clave" content="([^"]+)">/.exec(copia.texto)?.[1] ?? ''
  const mandar = (cuerpo, cabeceras = {}, en = 'contenido') =>
    pedir(puerto, { metodo: 'POST', ruta: RUTA, en, cuerpo, cabeceras: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'x-marcador-clave': clave, ...cabeceras } })
  return { puerto, cuaderno, clave, mandar }
}

test('sin cuaderno el puente no tiene ruta de cambios ni le da una clave al marcador', async (t) => {
  const { puerto } = await armar(t, { responder: PAGINA })
  await abrir(puerto, 'https://ejemplo.test/')
  const copia = await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido' })
  assert.doesNotMatch(copia.texto, /marcador-clave/)
  assert.equal((await pedir(puerto, { ruta: RUTA })).estado, 404)
  assert.equal((await pedir(puerto, { metodo: 'POST', ruta: RUTA, cuerpo: AVISO(), cabeceras: { 'sec-fetch-site': 'same-origin' } })).estado, 404)
})

test('el marcador de la pagina abierta entrega sus cambios con la clave, y quedan en el cuaderno', async (t) => {
  const { cuaderno, clave, mandar } = await conCuaderno(t)
  assert.match(clave, /^[0-9a-f-]{36}$/)
  const r = await mandar(AVISO())
  assert.equal(r.estado, 200)
  assert.equal(cuaderno.leer().sinMandar.cambios, 1)
  assert.equal(cuaderno.leer().tanda, null)
  assert.equal((await mandar(AVISO({ cambios: 2, enviado: true }))).estado, 200)
  assert.equal(cuaderno.leer().tanda.cambios, 2)
  // Desde el origen de control (un sitio de la PC abierto con ingreso) tambien se entrega.
  assert.equal((await mandar(AVISO(), {}, 'control')).estado, 200)
})

test('sin la clave, con otra, o desde otro sitio, nadie escribe en el cuaderno', async (t) => {
  const { cuaderno, mandar } = await conCuaderno(t)
  assert.equal((await mandar(AVISO(), { 'x-marcador-clave': '' })).estado, 403)
  assert.equal((await mandar(AVISO(), { 'x-marcador-clave': '00000000-0000-0000-0000-000000000000' })).estado, 403)
  assert.equal((await mandar(AVISO(), { 'sec-fetch-site': 'cross-site' })).estado, 403)
  assert.equal((await mandar(AVISO(), { 'sec-fetch-site': 'same-site' })).estado, 403)
  assert.equal((await mandar(AVISO(), { 'sec-fetch-site': 'none' })).estado, 403)
  // Sin la cabecera del navegador tampoco: quien escribe es siempre una pagina.
  assert.equal((await mandar(AVISO(), { 'sec-fetch-site': '' })).estado, 403)
  assert.deepEqual(cuaderno.leer(), { tanda: null, sinMandar: { cambios: 0, md: '', paginas: [] } })
})

test('lo que no tiene forma de lista de cambios, o es enorme, no entra', async (t) => {
  const { cuaderno, mandar } = await conCuaderno(t)
  assert.equal((await mandar('no es json')).estado, 400)
  assert.equal((await mandar(JSON.stringify({ cambios: 'muchos' }))).estado, 400)
  assert.equal((await mandar('')).estado, 400)
  assert.equal((await mandar(JSON.stringify({ relleno: 'x'.repeat(CONFIG.avisoMaxBytes) }))).estado, 413)
  assert.equal(cuaderno.leer().sinMandar.cambios, 0)
})

test('lo marcado lo lee el comando desde esta PC, nunca una pagina', async (t) => {
  const { puerto, mandar } = await conCuaderno(t)
  await mandar(AVISO({ cambios: 2, enviado: true }))
  const r = await pedir(puerto, { ruta: RUTA })
  assert.equal(r.estado, 200)
  assert.match(r.cabeceras['content-type'], /application\/json/)
  assert.match(r.cabeceras['cache-control'], /no-store/)
  assert.equal(r.cabeceras['access-control-allow-origin'], undefined)
  const dato = JSON.parse(r.texto)
  assert.equal(dato.marcador, true)
  assert.equal(dato.tanda.cambios, 2)
  assert.equal(dato.tanda.md, '1. Hide "Send" button.')
  assert.deepEqual(dato.sinMandar, { cambios: 0, md: '', paginas: [] })
  // La direccion escrita a mano en el navegador tambien vale.
  assert.equal((await pedir(puerto, { ruta: RUTA, cabeceras: { 'sec-fetch-site': 'none' } })).estado, 200)
  // Una pagina no: ni la copia abierta, ni otro sitio, ni por el otro nombre del puente.
  assert.equal((await pedir(puerto, { ruta: RUTA, cabeceras: { 'sec-fetch-site': 'same-origin' } })).estado, 403)
  assert.equal((await pedir(puerto, { ruta: RUTA, cabeceras: { 'sec-fetch-site': 'cross-site' } })).estado, 403)
  assert.equal((await pedir(puerto, { ruta: RUTA, en: 'contenido' })).estado, 403)
  assert.equal((await pedir(puerto, { metodo: 'DELETE', ruta: RUTA })).estado, 403)
  // Con otro nombre de host no se llega ni a la ruta.
  assert.equal((await pedir(puerto, { ruta: RUTA, en: 'atacante.test' })).estado, 403)
})

test('quien pide puede esperar a que se mande una tanda nueva, con tope', async (t) => {
  const { puerto, mandar } = await conCuaderno(t)
  const antes = Date.now()
  const sinNada = JSON.parse((await pedir(puerto, { ruta: `${RUTA}?esperar=1&desde=0` })).texto)
  assert.equal(sinNada.tanda, null)
  assert.ok(Date.now() - antes >= 900)
  const espera = pedir(puerto, { ruta: `${RUTA}?esperar=20&desde=0` })
  setTimeout(() => { mandar(AVISO({ enviado: true })) }, 300)
  const empieza = Date.now()
  const llego = JSON.parse((await espera).texto)
  assert.equal(llego.tanda.numero, 1)
  assert.ok(Date.now() - empieza < 5000)
  // Si ya hay una mas nueva que la que se tiene, contesta en el momento.
  const yaEsta = Date.now()
  assert.equal(JSON.parse((await pedir(puerto, { ruta: `${RUTA}?esperar=20&desde=0` })).texto).tanda.numero, 1)
  assert.ok(Date.now() - yaEsta < 1000)
})

test('cada documento reemplaza su propia lista y guarda la de los otros', async (t) => {
  const { cuaderno, mandar } = await conCuaderno(t)
  await mandar(AVISO({ md: 'pagina uno', doc: 'doc-1' }))
  await mandar(AVISO({ md: 'pagina uno, de nuevo', doc: 'doc-1' }))
  assert.equal(cuaderno.leer().sinMandar.paginas.length, 1)
  // Otro documento (una recarga, otra pagina): lo marcado en el anterior queda guardado.
  await mandar(AVISO({ md: 'pagina dos', doc: 'doc-2' }))
  assert.equal(cuaderno.leer().sinMandar.cambios, 2)
  assert.equal(cuaderno.leer().sinMandar.md, 'pagina uno, de nuevo\n\npagina dos')
})

test('regresion: un pedido de documento que no es de la persona no repite lo marcado', async (t) => {
  // Antes cada pedido de pagina con Sec-Fetch-Dest: document guardaba lo marcado como "pagina anterior":
  // otra pestana, o un enlace desde otro sitio, dejaba el mismo cambio dos veces en la tanda.
  const { puerto, cuaderno, mandar } = await conCuaderno(t)
  await mandar(AVISO({ md: '1. Hide "Buy" button.', doc: 'doc-1' }))
  await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido', cabeceras: { 'sec-fetch-dest': 'document', 'sec-fetch-site': 'cross-site' } })
  await mandar(AVISO({ cambios: 2, md: '1. Hide "Buy" button.\n2. Hide "Menu" link.', doc: 'doc-1', enviado: true }))
  assert.equal(cuaderno.leer().tanda.cambios, 2)
  assert.equal(cuaderno.leer().tanda.md, '1. Hide "Buy" button.\n2. Hide "Menu" link.')
})

// ---------- auditoria del 2026-12-18 ----------

const SVG_CON_SCRIPT = '<svg xmlns="http://www.w3.org/2000/svg"><script>parent.document.title = "corrio"</script></svg>'

test('regresion: sin scripts, lo que no es una pagina tampoco puede correr nada', async (t) => {
  // Un SVG, un XHTML, un XML o un archivo sin tipo abiertos en un marco son documentos del mismo origen
  // que la copia: corrian su script, leian la clave del marcador y mandaban cambios inventados.
  const tipos = { '/x.svg': 'image/svg+xml', '/x.xhtml': 'application/xhtml+xml', '/x.xml': 'text/xml', '/x.js': 'text/javascript', '/x.css': 'text/css', '/sin-tipo': null }
  const { puerto } = await armar(t, {
    responder: (url) => {
      const ruta = new URL(url).pathname
      const tipo = tipos[ruta]
      // Response le pone text/plain a un texto sin tipo: se arma con bytes para que salga sin cabecera.
      return new Response(new TextEncoder().encode(SVG_CON_SCRIPT), tipo ? { headers: { 'content-type': tipo } } : undefined)
    },
  })
  await abrir(puerto, 'https://ejemplo.test/')
  for (const ruta of Object.keys(tipos)) {
    const r = await pedir(puerto, { ruta: '/s/https/ejemplo.test' + ruta, en: 'contenido' })
    assert.equal(r.estado, 200, ruta)
    assert.match(r.cabeceras['content-security-policy'], /script-src 'none'/, ruta)
    assert.match(r.cabeceras['content-security-policy'], /(^|; )sandbox($|;)/, ruta)
    assert.equal(r.cabeceras['x-content-type-options'], 'nosniff', ruta)
  }
  // Sin tipo, el navegador no adivina: se le dice que son bytes.
  assert.equal((await pedir(puerto, { ruta: '/s/https/ejemplo.test/sin-tipo', en: 'contenido' })).cabeceras['content-type'], 'application/octet-stream')
})

test('sin scripts, una pagina lleva la politica que deja pasar solo al marcador, y nosniff', async (t) => {
  const { puerto } = await armar(t, { responder: PAGINA })
  await abrir(puerto, 'https://ejemplo.test/')
  const r = await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido' })
  assert.match(r.cabeceras['content-security-policy'], new RegExp(`^script-src http://127\\.0\\.0\\.1:${puerto}/_marcador/; object-src 'none'; base-uri 'none'$`))
  assert.equal(r.cabeceras['x-content-type-options'], 'nosniff')
})

test('con scripts (un sitio de la PC para entrar) los recursos pasan como vienen', async (t) => {
  const { puerto } = await armar(t, { responder: () => new Response(SVG_CON_SCRIPT, { headers: { 'content-type': 'image/svg+xml' } }) })
  await abrir(puerto, ZE + '/', { scripts: true })
  const r = await pedir(puerto, { ruta: '/s/http/localhost:8788/x.svg' })
  assert.equal(r.estado, 200)
  assert.equal(r.cabeceras['content-security-policy'], undefined)
})

/** El puente como lo arma el comando: con cuaderno y con la llave de la sesion. */
async function conLlave(t, extra = {}) {
  const cuaderno = crearCuaderno()
  /** @type {Record<string, any>} */
  const config = { ...CONFIG, ...extra }
  const servidor = crearServidor({ config, raiz, fetchFn: /** @type {any} */ (async () => PAGINA()), resolver: async () => ['93.184.216.34'], cuaderno, llave: 'la-llave-de-esta-sesion' })
  await new Promise((listo) => { servidor.listen(0, '127.0.0.1', () => listo(undefined)) })
  const puerto = /** @type {import('node:net').AddressInfo} */ (servidor.address()).port
  config.hostControl = `localhost:${puerto}`
  config.hostContenido = `127.0.0.1:${puerto}`
  t.after(() => new Promise((listo) => { servidor.closeAllConnections(); servidor.close(() => listo(undefined)) }))
  const claveDe = async () => /<meta name="marcador-clave" content="([^"]+)">/.exec((await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido' })).texto)?.[1] ?? ''
  return { puerto, cuaderno, config, claveDe }
}

test('regresion: con un comando escuchando, /abrir no abre nada sin la llave de la sesion', async (t) => {
  // Un enlace seguido desde otro programa (o una redireccion que arranca ahi) llega como si la persona
  // hubiera escrito la direccion: abria la pagina de un atacante con scripts y con la clave de escritura.
  const { puerto } = await conLlave(t)
  const ataque = `/abrir?sitio=${encodeURIComponent('https://atacante.test/')}&scripts=si`
  for (const ruta of [ataque, ataque + '&llave=', ataque + '&llave=otra']) {
    const r = await pedir(puerto, { ruta, cabeceras: { 'sec-fetch-site': 'none' } })
    assert.equal(r.estado, 403, ruta)
    assert.match(r.texto, /start page/)
  }
  // Nada quedo abierto.
  assert.equal((await pedir(puerto, { ruta: '/s/https/atacante.test/', en: 'contenido' })).estado, 403)
  // Con la llave (la trae la direccion que arma el comando) se abre.
  const bien = await pedir(puerto, { ruta: `/abrir?sitio=${encodeURIComponent('https://ejemplo.test/')}&llave=la-llave-de-esta-sesion` })
  assert.equal(bien.estado, 302)
})

test('la pagina de inicio del comando lleva la llave en su formulario, y solo se ve en el origen de control', async (t) => {
  const { puerto } = await conLlave(t)
  const inicio = await pedir(puerto, { ruta: '/' })
  assert.match(inicio.texto, /<input type="hidden" name="llave" value="la-llave-de-esta-sesion">/)
  // Una pagina de otro sitio (o la copia abierta) no llega a leerla.
  assert.equal((await pedir(puerto, { ruta: '/', cabeceras: { 'sec-fetch-site': 'cross-site' } })).estado, 403)
  assert.equal((await pedir(puerto, { ruta: '/', cabeceras: { 'sec-fetch-site': 'same-site' } })).estado, 403)
  assert.doesNotMatch((await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido' })).texto, /la-llave-de-esta-sesion/)
})

test('sin comando (el puente suelto) el inicio no lleva llave y /abrir anda como siempre', async (t) => {
  const { puerto } = await armar(t, { responder: PAGINA })
  assert.doesNotMatch((await pedir(puerto, { ruta: '/' })).texto, /name="llave"/)
  assert.equal((await abrir(puerto, 'https://ejemplo.test/')).estado, 302)
})

test('regresion: la clave de escritura cambia cada vez que se abre un sitio', async (t) => {
  // La clave era una sola por proceso: una pagina abierta antes la conservaba y seguia pudiendo escribir.
  const { puerto, cuaderno, claveDe } = await conLlave(t)
  const abrirCon = (sitio) => pedir(puerto, { ruta: `/abrir?sitio=${encodeURIComponent(sitio)}&llave=la-llave-de-esta-sesion` })
  await abrirCon('https://ejemplo.test/')
  const vieja = await claveDe()
  await abrirCon('https://ejemplo.test/')
  const nueva = await claveDe()
  assert.match(vieja, /^[0-9a-f-]{36}$/)
  assert.notEqual(vieja, nueva)
  const mandar = (clave) => pedir(puerto, { metodo: 'POST', ruta: RUTA, en: 'contenido', cuerpo: AVISO(), cabeceras: { 'sec-fetch-site': 'same-origin', 'x-marcador-clave': clave } })
  assert.equal((await mandar(vieja)).estado, 403)
  assert.equal(cuaderno.leer().sinMandar.cambios, 0)
  assert.equal((await mandar(nueva)).estado, 200)
})

test('regresion: en el modo navegador el puente solo entrega lo marcado', async (t) => {
  // El puente completo quedaba arrancado al lado del navegador: por /abrir se llegaba a escribir en el
  // cuaderno de una sesion que no usa el puente.
  const { puerto, cuaderno, config } = await conLlave(t, { soloLeer: true })
  for (const ruta of ['/', `/abrir?sitio=${encodeURIComponent('https://ejemplo.test/')}&llave=la-llave-de-esta-sesion`, '/_marcador/marcador.js', '/s/https/ejemplo.test/']) {
    assert.equal((await pedir(puerto, { ruta })).estado, 404, ruta)
  }
  assert.equal((await pedir(puerto, { ruta: '/s/https/ejemplo.test/', en: 'contenido' })).estado, 404)
  const escribir = await pedir(puerto, { metodo: 'POST', ruta: RUTA, en: 'contenido', cuerpo: AVISO(), cabeceras: { 'sec-fetch-site': 'same-origin', 'x-marcador-clave': '' } })
  assert.equal(escribir.estado, 403)
  assert.equal(cuaderno.leer().sinMandar.cambios, 0)
  // Leer si: es lo que usa "marcador changes".
  assert.equal(JSON.parse((await pedir(puerto, { ruta: RUTA })).texto).marcador, true)
  // Si no hubo navegador y se sigue con el puente, vuelve a servir.
  config.soloLeer = false
  assert.equal((await pedir(puerto, { ruta: '/' })).estado, 200)
})
