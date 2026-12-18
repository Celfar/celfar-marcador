import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerComando, idiomaPedido, versionDeNodeSirve, comandoParaAbrir, direccionDe, direccionParaMostrar, urlParaAbrir } from '../src/core/cli.js'
import { falla, mensajeDe, ErrorConCodigo } from '../src/core/errores.js'
import { ES } from '../src/core/idioma/es.js'
import { EN } from '../src/core/idioma/en.js'

const codigoDe = (f) => {
  try {
    f()
  } catch (e) {
    return /** @type {any} */ (e).codigo
  }
  return 'no fallo'
}

test('sin nada, o con help, muestra la ayuda; version con sus dos formas', () => {
  assert.deepEqual(leerComando([]), { tipo: 'ayuda', idioma: 'en' })
  assert.deepEqual(leerComando(['--help']), { tipo: 'ayuda', idioma: 'en' })
  assert.deepEqual(leerComando(['-h']), { tipo: 'ayuda', idioma: 'en' })
  assert.deepEqual(leerComando(['help', '--lang', 'es']), { tipo: 'ayuda', idioma: 'es' })
  assert.deepEqual(leerComando(['--version']), { tipo: 'version', idioma: 'en' })
  assert.deepEqual(leerComando(['-v']), { tipo: 'version', idioma: 'en' })
})

test('una direccion abre esa pagina, con sus opciones en cualquier orden', () => {
  assert.deepEqual(leerComando(['http://localhost:3000']), { tipo: 'abrir', direccion: 'http://localhost:3000', puerto: null, abrirNavegador: true, puente: false, privado: false, navegador: '', idioma: 'en' })
  assert.deepEqual(leerComando(['--port', '9100', 'https://example.org/precios?a=1', '--lang', 'es', '--no-open']), {
    tipo: 'abrir',
    direccion: 'https://example.org/precios?a=1',
    puerto: 9100,
    abrirNavegador: false,
    puente: true,
    privado: false,
    navegador: '',
    idioma: 'es',
  })
})

test('el modo: navegador por defecto, puente si se pide o si no se abre nada; privado y navegador a mano', () => {
  assert.equal(leerComando(['example.org']).puente, false)
  assert.equal(leerComando(['example.org', '--bridge']).puente, true)
  assert.equal(leerComando(['example.org', '--no-open']).puente, true)
  assert.equal(leerComando(['example.org', '--bridge']).abrirNavegador, true)
  assert.equal(leerComando(['example.org', '--private']).privado, true)
  assert.equal(leerComando(['example.org']).privado, false)
  assert.equal(leerComando(['example.org', '--browser', 'C:\\otro\\chrome.exe']).navegador, 'C:\\otro\\chrome.exe')
  assert.equal(codigoDe(() => leerComando(['example.org', '--browser'])), 'faltaValor')
})

test('el idioma sale de --lang, despues de MARCADOR_LANG, y si no es ingles', () => {
  assert.equal(leerComando(['example.org'], { MARCADOR_LANG: 'es' }).idioma, 'es')
  assert.equal(leerComando(['example.org', '--lang', 'en'], { MARCADOR_LANG: 'es' }).idioma, 'en')
  assert.equal(leerComando(['example.org', '--lang', 'fr']).idioma, 'en')
  assert.equal(leerComando(['example.org'], { MARCADOR_LANG: 'fr' }).idioma, 'en')
  assert.equal(leerComando(['example.org'], {}).idioma, 'en')
})

test('regresion: el idioma pedido se sabe aunque el resto del pedido no se entienda', () => {
  assert.equal(idiomaPedido(['example.org', '--port', '80', '--lang', 'es']), 'es')
  assert.equal(idiomaPedido(['desktop', 'borrar', '--idioma', 'es']), 'es')
  assert.equal(idiomaPedido(['algo'], { MARCADOR_LANG: 'es' }), 'es')
  assert.equal(idiomaPedido(['algo', '--lang', 'en'], { MARCADOR_LANG: 'es' }), 'en')
  assert.equal(idiomaPedido(['algo', '--lang']), 'en')
  assert.equal(idiomaPedido(['algo']), 'en')
  assert.equal(idiomaPedido([], {}), 'en')
  assert.equal(idiomaPedido(['--lang', 'es', 'algo']), 'es')
})

test('una direccion sin esquema: http si es de esta PC, https si es de afuera', () => {
  assert.equal(direccionDe('localhost:3000'), 'http://localhost:3000')
  assert.equal(direccionDe('127.0.0.1:5173/panel'), 'http://127.0.0.1:5173/panel')
  assert.equal(direccionDe('example.org'), 'https://example.org')
  assert.equal(direccionDe(' https://example.org/a '), 'https://example.org/a')
  // Una direccion es corta y de un solo renglon.
  assert.equal(direccionDe('https://example.org/' + 'a'.repeat(1980)), 'https://example.org/' + 'a'.repeat(1980))
  assert.equal(direccionDe('https://example.org/' + 'a'.repeat(1981)), null)
  assert.equal(direccionDe('https://example.org/\n--flag'), null)
  assert.equal(direccionDe('https://example.org/a\tb'), null)
  assert.equal(direccionDe('https://example.org/a b'), null)
  assert.equal(direccionDe('https://example.org/\u0000'), null)
  assert.equal(direccionDe('http://example.org'), 'http://example.org')
  // Lo que no es una pagina web, o no parece una direccion, no sirve.
  assert.equal(direccionDe('file:///c:/x'), null)
  assert.equal(direccionDe('javascript:alert(1)'), null)
  assert.equal(direccionDe('algo'), null)
  assert.equal(direccionDe(''), null)
  assert.equal(direccionDe('localhost'), 'http://localhost')
})

test('lo que no se entiende falla con su codigo, antes de abrir nada', () => {
  assert.equal(codigoDe(() => leerComando(['algo'])), 'direccionMala')
  assert.equal(codigoDe(() => leerComando(['file:///c:/x'])), 'direccionMala')
  assert.equal(codigoDe(() => leerComando(['example.org', 'otra.org'])), 'noEntiendo')
  assert.equal(codigoDe(() => leerComando(['example.org', '--raro'])), 'noEntiendo')
  assert.equal(codigoDe(() => leerComando(['example.org', '--port'])), 'faltaValor')
  assert.equal(codigoDe(() => leerComando(['example.org', '--port', '--lang'])), 'faltaValor')
  assert.equal(codigoDe(() => leerComando(['example.org', '--lang'])), 'faltaValor')
  assert.equal(codigoDe(() => leerComando(['example.org', '--port', '80'])), 'puertoMalo')
  assert.equal(codigoDe(() => leerComando(['example.org', '--port', '70000'])), 'puertoMalo')
  assert.equal(codigoDe(() => leerComando(['example.org', '--port', '9100.5'])), 'puertoMalo')
  assert.equal(codigoDe(() => leerComando(['example.org', '--port', 'abc'])), 'puertoMalo')
  assert.equal(leerComando(['example.org', '--port', '1024']).puerto, 1024)
  assert.equal(leerComando(['example.org', '--port', '65535']).puerto, 65535)
  // Solo opciones, sin direccion: no hay nada que abrir.
  assert.deepEqual(leerComando(['--lang', 'es']), { tipo: 'ayuda', idioma: 'es' })
})

test('desktop pasa el comando y las opciones al de escritorio, en ingles o en castellano', () => {
  assert.deepEqual(leerComando(['desktop', 'list']), { tipo: 'desktop', argv: ['listar'], idioma: 'en' })
  assert.deepEqual(leerComando(['desktop', 'inject', '--port', '9444', '--login', 'no']), { tipo: 'desktop', argv: ['inyectar', '--puerto', '9444', '--ingreso', 'no'], idioma: 'en' })
  assert.deepEqual(leerComando(['desktop', 'read', '--title', 'My app']).argv, ['leer', '--titulo', 'My app'])
  assert.deepEqual(leerComando(['desktop', 'screenshot', '--file', 'a.png', '--url', 'index']).argv, ['captura', '--archivo', 'a.png', '--url', 'index'])
  assert.deepEqual(leerComando(['desktop', 'close']).argv, ['cerrar'])
  // Los nombres de siempre siguen andando.
  assert.deepEqual(leerComando(['desktop', 'inyectar', '--puerto', '9444', '--titulo', 'X']).argv, ['inyectar', '--puerto', '9444', '--titulo', 'X'])
  // --lang elige el idioma del comando y tambien el del marcador que se inyecta.
  assert.deepEqual(leerComando(['desktop', 'inject', '--lang', 'es']), { tipo: 'desktop', argv: ['inyectar', '--idioma', 'es'], idioma: 'es' })
  assert.deepEqual(leerComando(['desktop', 'inject'], { MARCADOR_LANG: 'es' }), { tipo: 'desktop', argv: ['inyectar', '--idioma', 'es'], idioma: 'es' })
  assert.deepEqual(leerComando(['desktop', 'inject', '--idioma', 'es']), { tipo: 'desktop', argv: ['inyectar', '--idioma', 'es'], idioma: 'es' })
  assert.deepEqual(leerComando(['desktop', 'list', '--lang', 'en'], { MARCADOR_LANG: 'es' }), { tipo: 'desktop', argv: ['listar', '--idioma', 'en'], idioma: 'en' })
})

test('desktop sin comando o con uno que no existe dice cuales hay, en el idioma pedido', () => {
  const sin = (() => { try { leerComando(['desktop']) } catch (e) { return /** @type {any} */ (e) } })()
  assert.equal(sin.codigo, 'comandoDesconocido')
  assert.deepEqual(sin.datos.comandos, ['list', 'inject', 'read', 'screenshot', 'close'])
  assert.equal(mensajeDe(sin, EN), 'Unknown command "". Use: list, inject, read, screenshot, close')
  const otro = (() => { try { leerComando(['desktop', 'borrar', '--lang', 'es']) } catch (e) { return /** @type {any} */ (e) } })()
  assert.deepEqual(otro.datos.comandos, ['listar', 'inyectar', 'leer', 'captura', 'cerrar'])
  assert.equal(mensajeDe(otro, ES), 'Comando "borrar" desconocido. Uso: listar, inyectar, leer, captura, cerrar')
})

test('versionDeNodeSirve pide 22 o mas', () => {
  assert.equal(versionDeNodeSirve('22.0.0'), true)
  assert.equal(versionDeNodeSirve('24.21.0'), true)
  assert.equal(versionDeNodeSirve('21.7.3'), false)
  assert.equal(versionDeNodeSirve('18.20.0'), false)
  assert.equal(versionDeNodeSirve('v22.1.0'), true)
  assert.equal(versionDeNodeSirve(''), false)
  assert.equal(versionDeNodeSirve('20.0.0', 20), true)
})

test('como se abre el navegador en cada sistema, sin pasar por una consola', () => {
  const url = 'http://localhost:8900/abrir?sitio=https%3A%2F%2Fexample.org%2F%3Fa%3D1%26b%3D2'
  assert.deepEqual(comandoParaAbrir('win32', url), { comando: 'rundll32', args: ['url.dll,FileProtocolHandler', url] })
  assert.deepEqual(comandoParaAbrir('darwin', url), { comando: 'open', args: [url] })
  assert.deepEqual(comandoParaAbrir('linux', url), { comando: 'xdg-open', args: [url] })
  assert.deepEqual(comandoParaAbrir('freebsd', url), { comando: 'xdg-open', args: [url] })
})

test('la direccion que se abre en el puente: el sitio codificado, y con scripts solo si corre en esta PC', () => {
  assert.equal(urlParaAbrir(8900, 'https://example.org/precios?a=1&b=2'), 'http://localhost:8900/abrir?sitio=https%3A%2F%2Fexample.org%2Fprecios%3Fa%3D1%26b%3D2')
  assert.equal(urlParaAbrir(9100, 'http://localhost:3000/'), 'http://localhost:9100/abrir?sitio=http%3A%2F%2Flocalhost%3A3000%2F&scripts=si')
  assert.equal(urlParaAbrir(9100, 'http://127.0.0.1:5173/panel'), 'http://localhost:9100/abrir?sitio=http%3A%2F%2F127.0.0.1%3A5173%2Fpanel&scripts=si')
  // Con la llave de la sesion (la pone el comando): sin ella su puente no abre nada.
  assert.equal(urlParaAbrir(8900, 'https://example.org/', 'abc-123'), 'http://localhost:8900/abrir?sitio=https%3A%2F%2Fexample.org%2F&llave=abc-123')
  assert.equal(urlParaAbrir(8900, 'http://localhost:3000/', 'a&b'), 'http://localhost:8900/abrir?sitio=http%3A%2F%2Flocalhost%3A3000%2F&scripts=si&llave=a%26b')
})

// ---------- errores con codigo ----------

test('falla arma el error con su codigo, sus datos y el mensaje en castellano', () => {
  const e = falla('puertoMalo', { puerto: 80 })
  assert.ok(e instanceof ErrorConCodigo)
  assert.ok(e instanceof Error)
  assert.equal(e.codigo, 'puertoMalo')
  assert.deepEqual(e.datos, { puerto: 80 })
  assert.equal(e.message, 'El puerto "80" no sirve (de 1024 a 65535)')
  const causa = new Error('abajo')
  assert.equal(falla('yaExiste', { archivo: 'a.png' }, { cause: causa }).cause, causa)
  assert.deepEqual(falla('sinVentana').datos, {})
})

test('mensajeDe lo dice en el idioma pedido; un error sin codigo sale tal cual', () => {
  const e = falla('puertoMalo', { puerto: 80 })
  assert.equal(mensajeDe(e, EN), 'Port "80" will not work (1024 to 65535)')
  assert.equal(mensajeDe(e, ES), 'El puerto "80" no sirve (de 1024 a 65535)')
  assert.equal(mensajeDe(e), 'El puerto "80" no sirve (de 1024 a 65535)')
  assert.equal(mensajeDe(new Error('ReferenceError: x is not defined'), EN), 'ReferenceError: x is not defined')
  assert.equal(mensajeDe('texto suelto', EN), 'texto suelto')
  // Un codigo que el idioma no conoce (o uno heredado, como constructor) no rompe: sale el mensaje.
  assert.equal(mensajeDe(Object.assign(new Error('raro'), { codigo: 'noExiste' }), EN), 'raro')
  assert.equal(mensajeDe(Object.assign(new Error('raro'), { codigo: 'constructor' }), EN), 'raro')
  assert.equal(mensajeDe(falla('nodeViejo', { version: '18.1.0' }), EN), 'Marcador needs Node 22 or newer. This machine has 18.1.0.')
})

test('cada error tiene texto en los dos idiomas con los mismos datos', () => {
  const datos = { comando: 'x', comandos: ['a', 'b'], clave: '--x', url: 'http://127.0.0.1:9333/json', cuantas: 2, archivo: 'a.png', ventana: 'App', host: 'otra', puerto: 80, metodo: 'Page.navigate', ms: 12000, estado: 404, version: '18.0.0', direccion: 'algo', desde: 8900, hasta: 8920, valor: 'x', nombre: 'bridge' }
  for (const codigo of Object.keys(ES.cli.errores)) {
    const es = ES.cli.errores[codigo](datos)
    const en = EN.cli.errores[codigo](datos)
    assert.ok(es && en && es !== en, codigo)
    assert.doesNotMatch(es + en, /undefined/, codigo)
  }
})

test('changes pide lo marcado: puerto, espera y formato', () => {
  assert.deepEqual(leerComando(['changes']), { tipo: 'cambios', puerto: null, esperar: 0, json: false, idioma: 'en' })
  assert.deepEqual(leerComando(['changes', '--wait', '30', '--port', '8905', '--json', '--lang', 'es']), { tipo: 'cambios', puerto: 8905, esperar: 30, json: true, idioma: 'es' })
  assert.equal(leerComando(['changes'], { MARCADOR_LANG: 'es' }).idioma, 'es')
  assert.equal(leerComando(['changes', '--wait', '1']).esperar, 1)
  assert.equal(leerComando(['changes', '--wait', '50']).esperar, 50)
  assert.equal(codigoDe(() => leerComando(['changes', '--wait', '0'])), 'esperaMala')
  assert.equal(codigoDe(() => leerComando(['changes', '--wait', '51'])), 'esperaMala')
  assert.equal(codigoDe(() => leerComando(['changes', '--wait', '2.5'])), 'esperaMala')
  assert.equal(codigoDe(() => leerComando(['changes', '--wait', 'mucho'])), 'esperaMala')
  assert.equal(codigoDe(() => leerComando(['changes', '--wait'])), 'faltaValor')
  assert.equal(codigoDe(() => leerComando(['changes', '--port', '80'])), 'puertoMalo')
  assert.equal(codigoDe(() => leerComando(['changes', 'example.org'])), 'noEntiendo')
  assert.equal(codigoDe(() => leerComando(['changes', '--raro'])), 'noEntiendo')
  assert.equal(mensajeDe(falla('esperaMala', { valor: '99' }), EN), '--wait takes seconds, from 1 to 50, not "99"')
  assert.equal(mensajeDe(falla('sinMarcador', { desde: 8900, hasta: 8919 }), EN), 'No marker is open (tried ports 8900 to 8919). Open one with: marcador <address>')
})

test('mcp arranca el servidor para el agente: idioma y puerto del puente', () => {
  assert.deepEqual(leerComando(['mcp']), { tipo: 'mcp', puerto: null, idioma: 'en' })
  assert.deepEqual(leerComando(['mcp', '--lang', 'es', '--port', '8950']), { tipo: 'mcp', puerto: 8950, idioma: 'es' })
  assert.equal(leerComando(['mcp'], { MARCADOR_LANG: 'es' }).idioma, 'es')
  assert.equal(codigoDe(() => leerComando(['mcp', 'example.org'])), 'noEntiendo')
  assert.equal(codigoDe(() => leerComando(['mcp', '--port', '9'])), 'puertoMalo')
  assert.equal(codigoDe(() => leerComando(['mcp', '--lang'])), 'faltaValor')
})

test('lo que se pidio abrir se nombra corto y en un renglon en el mensaje de error', () => {
  assert.equal(direccionParaMostrar('  no es\n una direccion  '), 'no es una direccion')
  assert.equal(direccionParaMostrar('a'.repeat(120)), 'a'.repeat(120))
  assert.equal(direccionParaMostrar('a'.repeat(121)), 'a'.repeat(120) + '...')
  // Lo que no es texto no se convierte: un objeto con su propio toString lanzaba un error crudo.
  assert.equal(direccionParaMostrar({ toString: 1 }), '')
  assert.equal(direccionParaMostrar(undefined), '')
  assert.equal(direccionParaMostrar(7), '')
})
