import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parsearSitio,
  prefijoDe,
  parsearRutaProxy,
  reescribirUrl,
  reescribirCss,
  reescribirHtml,
  cabecerasLimpias,
  esHtml,
  esCss,
  paginaDeAviso,
  esSitioLocal,
  cabecerasDeIda,
  cookiesDeVuelta,
} from '../src/core/puente.js'

const ctx = { esquema: 'https', host: 'celfar.com.ar', prefijoSitio: '/s', prefijoMarcador: '/_marcador', sitioOriginal: 'https://celfar.com.ar' }

test('parsearSitio entiende direcciones con y sin esquema y rechaza lo que no es web', () => {
  assert.deepEqual(parsearSitio(' https://celfar.com.ar/proyectos?x=1 '), {
    esquema: 'https', host: 'celfar.com.ar', ruta: '/proyectos', busqueda: '?x=1', origen: 'https://celfar.com.ar',
  })
  assert.equal(parsearSitio('celfar.com.ar').esquema, 'https')
  assert.equal(parsearSitio('http://localhost:8816').host, 'localhost:8816')
  assert.equal(parsearSitio('ftp://x.y'), null)
  assert.equal(parsearSitio('file:///C:/algo.html'), null)
  assert.equal(parsearSitio('javascript:alert(1)'), null)
  assert.equal(parsearSitio(''), null)
  assert.equal(parsearSitio(null), null)
})

test('prefijo y ruta del proxy van y vuelven', () => {
  assert.equal(prefijoDe('https', 'celfar.com.ar'), '/s/https/celfar.com.ar')
  assert.deepEqual(parsearRutaProxy('/s/https/celfar.com.ar/proyectos'), { esquema: 'https', host: 'celfar.com.ar', ruta: '/proyectos' })
  assert.deepEqual(parsearRutaProxy('/s/http/localhost:8816'), { esquema: 'http', host: 'localhost:8816', ruta: '/' })
  assert.equal(parsearRutaProxy('/s/ftp/x/y'), null)
  assert.equal(parsearRutaProxy('/otra'), null)
})

test('reescribirUrl: las del sitio van al puente, las ajenas y las relativas quedan', () => {
  assert.equal(reescribirUrl('/assets/css/a.css', ctx), '/s/https/celfar.com.ar/assets/css/a.css')
  assert.equal(reescribirUrl('https://celfar.com.ar/proyectos#kummel', ctx), '/s/https/celfar.com.ar/proyectos#kummel')
  assert.equal(reescribirUrl('HTTPS://CELFAR.COM.AR', ctx), '/s/https/celfar.com.ar/')
  assert.equal(reescribirUrl('//celfar.com.ar/x.png', ctx), '/s/https/celfar.com.ar/x.png')
  assert.equal(reescribirUrl('https://fonts.gstatic.com/a.woff2', ctx), 'https://fonts.gstatic.com/a.woff2')
  assert.equal(reescribirUrl('assets/x.png', ctx), 'assets/x.png')
  assert.equal(reescribirUrl('../x.png', ctx), '../x.png')
  assert.equal(reescribirUrl('#casos', ctx), '#casos')
  assert.equal(reescribirUrl('mailto:hola@example.com', ctx), 'mailto:hola@example.com')
  assert.equal(reescribirUrl('data:image/png;base64,AAA', ctx), 'data:image/png;base64,AAA')
})

test('reescribirCss toca url() e @import', () => {
  const css = `@import "/assets/base.css"; .a{background:url(/img/a.png)} .b{background:url("../b.png")} @font-face{src:url('https://celfar.com.ar/f.woff2')}`
  const salida = reescribirCss(css, ctx)
  assert.match(salida, /@import "\/s\/https\/celfar\.com\.ar\/assets\/base\.css"/)
  assert.match(salida, /url\(\/s\/https\/celfar\.com\.ar\/img\/a\.png\)/)
  assert.match(salida, /url\("\.\.\/b\.png"\)/)
  assert.match(salida, /url\('\/s\/https\/celfar\.com\.ar\/f\.woff2'\)/)
})

test('reescribirHtml quita la CSP, los scripts y los handlers, y carga el marcador', () => {
  const html = `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'self'">
<link rel="stylesheet" href="/assets/css/a.css" integrity="sha384-abc" crossorigin>
<script src="/assets/js/app.js"></script>
<style>.h{background:url(/img/h.webp)}</style>
</head><body onload="init()">
<a href="https://celfar.com.ar/proyectos">Proyectos</a>
<img src="/img/a.png" srcset="/img/a.png 1x, /img/a@2x.png 2x">
<button onclick="go()">Ir</button>
<noscript><p>Sin JS</p></noscript>
<script>console.log(1)</script>
</body></html>`
  const salida = reescribirHtml(html, ctx)
  assert.doesNotMatch(salida, /Content-Security-Policy/i)
  assert.doesNotMatch(salida, /<script src="\/assets/)
  assert.doesNotMatch(salida, /console\.log/)
  assert.doesNotMatch(salida, /onload=|onclick=/)
  assert.doesNotMatch(salida, /integrity=/)
  assert.doesNotMatch(salida, /<noscript>/)
  assert.match(salida, /<p>Sin JS<\/p>/)
  assert.match(salida, /href="\/s\/https\/celfar\.com\.ar\/assets\/css\/a\.css"/)
  assert.match(salida, /href="\/s\/https\/celfar\.com\.ar\/proyectos"/)
  assert.match(salida, /srcset="\/s\/https\/celfar\.com\.ar\/img\/a\.png 1x, \/s\/https\/celfar\.com\.ar\/img\/a@2x\.png 2x"/)
  assert.match(salida, /url\(\/s\/https\/celfar\.com\.ar\/img\/h\.webp\)/)
  assert.match(salida, /<meta name="marcador-sitio" content="https:\/\/celfar\.com\.ar"><link rel="stylesheet" href="\/_marcador\/marcador\.css">/)
  assert.match(salida, /<script type="module" src="\/_marcador\/marcador\.js"><\/script><\/body>/)
})

test('reescribirHtml avisa al marcador si la pagina corre con scripts y con ingreso', () => {
  const html = '<html><head></head><body></body></html>'
  const solo = reescribirHtml(html, ctx)
  assert.match(solo, /<meta name="marcador-scripts" content="0"><meta name="marcador-ingreso" content="0"><\/head>/)
  const todo = reescribirHtml(html, { ...ctx, conScripts: true, conIngreso: true })
  assert.match(todo, /<meta name="marcador-scripts" content="1"><meta name="marcador-ingreso" content="1"><\/head>/)
})

test('reescribirHtml conserva los scripts del sitio si se pide', () => {
  const salida = reescribirHtml('<html><head></head><body><script src="/a.js"></script><b onclick="x()">b</b></body></html>', { ...ctx, conScripts: true })
  assert.match(salida, /<script src="\/s\/https\/celfar\.com\.ar\/a\.js"><\/script>/)
  assert.match(salida, /onclick="x\(\)"/)
})

test('reescribirHtml sin head ni body igual carga el marcador', () => {
  const salida = reescribirHtml('<p>hola</p>', ctx)
  assert.match(salida, /^<meta name="marcador-sitio"/)
  assert.match(salida, /<\/script>$/)
})

test('cabecerasLimpias saca lo que bloquea y deja el tipo', () => {
  const entradas = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'self'",
    'x-frame-options': 'DENY',
    'set-cookie': 'a=b',
    'content-encoding': 'br',
    'content-length': '123',
    'x-content-type-options': 'nosniff',
    'strict-transport-security': 'max-age=1',
    'cache-control': 'public, max-age=31536000, immutable',
  })
  const salida = cabecerasLimpias(entradas)
  assert.deepEqual(salida, {
    'cache-control': 'no-store',
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
  })
})

test('esHtml y esCss miran el tipo de contenido', () => {
  assert.equal(esHtml('text/html; charset=utf-8'), true)
  assert.equal(esHtml('text/css'), false)
  assert.equal(esCss('text/css; charset=utf-8'), true)
  assert.equal(esCss(undefined), false)
})

test('paginaDeAviso escapa lo que viene de afuera', () => {
  const salida = paginaDeAviso('Titulo', 'No se pudo cargar https://x/<script>alert(1)</script>')
  assert.doesNotMatch(salida, /<script>alert/)
  assert.match(salida, /&lt;script&gt;/)
})

// Etapa 3: sitios que corren en la PC (modo con ingreso)

test('esSitioLocal acepta solo la propia PC', () => {
  for (const host of ['localhost', 'localhost:8788', 'LOCALHOST:8788', '127.0.0.1', '127.0.0.1:8900', '[::1]', '[::1]:3000']) {
    assert.equal(esSitioLocal(host), true, host)
  }
  const afuera = ['', 'celfar.com.ar', 'localhost.evil.com', '127.0.0.1.evil.com', 'localhost:8788@evil.com',
    'evil.com:localhost', 'localhost:', 'localhost:999999', 'mi.localhost', null, undefined, 8788]
  for (const host of afuera) assert.equal(esSitioLocal(host), false, String(host))
})

test('cabecerasDeIda a un sitio de afuera no lleva cookie ni origen ni tipo', () => {
  const salida = cabecerasDeIda({
    'user-agent': 'Chrome',
    accept: 'text/html',
    'accept-language': 'es',
    cookie: 'sesion=abc',
    origin: 'http://localhost:8900',
    referer: 'http://localhost:8900/s/https/celfar.com.ar/',
    'content-type': 'application/json',
    authorization: 'Bearer x',
  })
  assert.deepEqual(salida, { 'user-agent': 'Chrome', accept: 'text/html', 'accept-language': 'es' })
})

test('cabecerasDeIda sin nada pone los valores por defecto', () => {
  assert.deepEqual(cabecerasDeIda({}), { 'user-agent': 'Celfar-Marcador', accept: '*/*', 'accept-language': 'es-AR,es' })
  assert.deepEqual(cabecerasDeIda(undefined), { 'user-agent': 'Celfar-Marcador', accept: '*/*', 'accept-language': 'es-AR,es' })
})

test('cabecerasDeIda a un sitio de la PC lleva la cookie del sitio y su propio origen', () => {
  const salida = cabecerasDeIda({
    'user-agent': 'Chrome',
    accept: 'application/json',
    'accept-language': 'es',
    cookie: 'marcador_scripts=1; ze_sesion=abc=def; marcador_sitio=http%3A%2F%2Flocalhost%3A8788; otra=2',
    origin: 'http://localhost:8900',
    referer: 'http://localhost:8900/s/http/localhost:8788/gestion/',
    'content-type': 'application/json',
    authorization: 'Bearer x',
  }, { local: true, origen: 'http://localhost:8788', cookiesPropias: ['marcador_scripts', 'marcador_sitio'] })
  assert.deepEqual(salida, {
    'user-agent': 'Chrome',
    accept: 'application/json',
    'accept-language': 'es',
    'content-type': 'application/json',
    cookie: 'ze_sesion=abc=def; otra=2',
    origin: 'http://localhost:8788',
    referer: 'http://localhost:8788/',
  })
})

test('cabecerasDeIda a un sitio de la PC no inventa cookie, origen ni referer', () => {
  const salida = cabecerasDeIda({ cookie: 'marcador_scripts=1' }, { local: true, origen: 'http://localhost:8788', cookiesPropias: ['marcador_scripts'] })
  assert.deepEqual(salida, { 'user-agent': 'Celfar-Marcador', accept: '*/*', 'accept-language': 'es-AR,es' })
})

test('cookiesDeVuelta saca el Domain y deja lo demas', () => {
  const salida = cookiesDeVuelta([
    'ze_sesion=tok; HttpOnly; Secure; SameSite=Strict; Path=/; Domain=localhost; Max-Age=100',
    'a=b; domain=.ejemplo.test',
    'c=d=e; Path=/',
  ], [])
  assert.deepEqual(salida, [
    'ze_sesion=tok; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=100',
    'a=b',
    'c=d=e; Path=/',
  ])
})

test('cookiesDeVuelta no deja que el sitio pise las cookies del puente', () => {
  const salida = cookiesDeVuelta(['marcador_sitio=https%3A%2F%2Fevil.example; Path=/', ' marcador_scripts=1', 'ze_sesion=tok'], ['marcador_scripts', 'marcador_sitio'])
  assert.deepEqual(salida, ['ze_sesion=tok'])
})

test('cookiesDeVuelta con nada devuelve una lista vacia', () => {
  assert.deepEqual(cookiesDeVuelta(undefined, []), [])
  assert.deepEqual(cookiesDeVuelta(['', '=sin-nombre'], []), [])
})
