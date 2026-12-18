import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ejecutar, leerArgumentos } from '../src/escritorio.js'

// los ocho bytes con los que empieza todo PNG, y algo mas
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])

const DESTINOS = [
  { type: 'page', title: 'ZE Mostrador', url: 'file:///C:/ze/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/page/1' },
  { type: 'page', title: 'Gestion de ZE', url: 'http://localhost:8788/gestion/?embebido=1', webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/page/2' },
]

/** Dependencias de mentira que anotan todo lo que se les pide. */
function entorno({ destinos = DESTINOS, respuestas = {}, version = { webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/browser/abc' } } = {}) {
  const registro = { listas: [], conexiones: [], pedidos: [], archivos: [], cerradas: 0 }
  const deps = {
    pedirLista: async (url) => {
      registro.listas.push(url)
      return destinos
    },
    conectarSocket: async (url) => {
      registro.conexiones.push(url)
      return {
        pedir: async (metodo, parametros) => {
          registro.pedidos.push({ url, metodo, parametros })
          const quien = respuestas[`${metodo}@${url}`] ?? respuestas[metodo]
          if (quien instanceof Error) throw quien
          return typeof quien === 'function' ? quien(parametros) : (quien ?? { result: { value: undefined } })
        },
        cerrar: () => {
          registro.cerradas++
        },
      }
    },
    pedirVersion: async (url) => {
      registro.listas.push(url)
      return version
    },
    codigoInyectable: () => '/* marcador */',
    escribirArchivo: (ruta, datos) => registro.archivos.push({ ruta, datos }),
  }
  return { deps, registro }
}

test('los argumentos: un comando y opciones con valor', () => {
  assert.deepEqual(leerArgumentos(['leer', '--puerto', '9444', '--titulo', 'ZE']), { comando: 'leer', opciones: { puerto: '9444', titulo: 'ZE' } })
  assert.throws(() => leerArgumentos(['borrar']), /desconocido/)
  assert.throws(() => leerArgumentos([]), /desconocido/)
  assert.throws(() => leerArgumentos(['leer', '--puerto']), /Falta el valor/)
  assert.throws(() => leerArgumentos(['leer', 'suelto']), /No entiendo/)
})

test('un host que no es de esta PC se rechaza antes de tocar la red', async () => {
  for (const host of ['192.168.0.9', '0.0.0.0', 'example.com', '127.0.0.1.evil.com']) {
    const { deps, registro } = entorno()
    await assert.rejects(ejecutar(['listar', '--host', host], deps), /127\.0\.0\.1/, host)
    assert.deepEqual(registro.listas, [])
    assert.deepEqual(registro.conexiones, [])
  }
})

test('un puerto fuera de rango se rechaza antes de tocar la red', async () => {
  const { deps, registro } = entorno()
  await assert.rejects(ejecutar(['listar', '--puerto', '80'], deps), /puerto/)
  assert.deepEqual(registro.listas, [])
})

test('listar muestra titulo y direccion de cada ventana, sin conectarse', async () => {
  const { deps, registro } = entorno()
  const salida = await ejecutar(['listar'], deps)
  assert.deepEqual(salida, [
    { titulo: 'ZE Mostrador', url: 'file:///C:/ze/index.html' },
    { titulo: 'Gestion de ZE', url: 'http://localhost:8788/gestion/?embebido=1' },
  ])
  assert.deepEqual(registro.listas, ['http://127.0.0.1:9333/json'])
  assert.deepEqual(registro.conexiones, [])
})

test('inyectar manda la configuracion y el codigo a cada ventana, con ingreso encendido', async () => {
  const { deps, registro } = entorno({ respuestas: { 'Runtime.evaluate': { result: { value: 'object' } } } })
  const salida = await ejecutar(['inyectar'], deps)
  assert.equal(registro.conexiones.length, 2)
  // por ventana: esperar la pagina, inyectar, comprobar
  assert.match(registro.pedidos[0].parametros.expression, /readyState/)
  assert.equal(registro.pedidos[0].parametros.awaitPromise, true)
  const primera = registro.pedidos[1].parametros.expression
  assert.match(primera, /^window\.__marcadorConfig = \{"sitio":"programa","pagina":"file:\/\/\/C:\/ze\/index\.html","scripts":true,"ingreso":true,"idioma":"en"\}/)
  assert.match(primera, /\/\* marcador \*\/$/)
  assert.match(registro.pedidos[4].parametros.expression, /"sitio":"http:\/\/localhost:8788"/)
  assert.equal(salida.every((r) => r.marcador && r.ingreso), true)
  assert.equal(registro.cerradas, 2)
})

test('inyectar con --ingreso no deja el ingreso apagado', async () => {
  const { deps, registro } = entorno({ respuestas: { 'Runtime.evaluate': { result: { value: 'object' } } } })
  await ejecutar(['inyectar', '--titulo', 'Mostrador', '--ingreso', 'no'], deps)
  assert.match(registro.pedidos[1].parametros.expression, /"ingreso":false/)
  assert.equal(registro.conexiones.length, 1)
})

test('si la pagina lanza un error al inyectar, el comando falla con ese error y cierra la conexion', async () => {
  let pedido = 0
  const { deps, registro } = entorno({
    // la pagina esta lista (primer pedido) y despues el codigo inyectado lanza
    respuestas: { 'Runtime.evaluate': () => (pedido++ === 0 ? { result: { value: true } } : { result: {}, exceptionDetails: { exception: { description: 'SyntaxError: algo' } } }) },
  })
  await assert.rejects(ejecutar(['inyectar'], deps), /SyntaxError: algo/)
  assert.equal(registro.cerradas, 1)
})

test('leer junta lo marcado en cada ventana', async () => {
  const salidas = {
    'Runtime.evaluate@ws://127.0.0.1:9333/devtools/page/1': { result: { value: { cambios: 2, md: '- uno\n- dos', json: '{}', sitio: 'programa', pagina: 'file:///C:/ze/index.html' } } },
    'Runtime.evaluate@ws://127.0.0.1:9333/devtools/page/2': { result: { value: null } },
  }
  const { deps } = entorno({ respuestas: salidas })
  const lectura = await ejecutar(['leer'], deps)
  assert.equal(lectura.cambios, 2)
  assert.deepEqual(lectura.destinos.map((d) => d.marcador), [true, false])
  assert.match(lectura.md, /## ZE Mostrador/)
})

test('una ventana que no existe da un error que explica que hacer', async () => {
  const { deps } = entorno()
  await assert.rejects(ejecutar(['leer', '--titulo', 'nada'], deps), /listar/)
})

test('si el programa manda una conexion de otro lado, no se conecta', async () => {
  const malo = [{ type: 'page', title: 'X', url: 'http://x', webSocketDebuggerUrl: 'ws://evil.example:9333/devtools/page/1' }]
  const { deps, registro } = entorno({ destinos: malo })
  await assert.rejects(ejecutar(['leer'], deps), /no es de esta PC/)
  assert.deepEqual(registro.conexiones, [])
})

test('solo captura escribe un archivo, y solo el que se pidio', async () => {
  for (const comando of [['listar'], ['inyectar'], ['leer']]) {
    const valor = comando[0] === 'inyectar' ? 'object' : null
    const { deps, registro } = entorno({ respuestas: { 'Runtime.evaluate': { result: { value: valor } } } })
    await ejecutar(comando, deps)
    assert.deepEqual(registro.archivos, [], comando[0])
  }
  const { deps, registro } = entorno({ respuestas: { 'Page.captureScreenshot': { data: PNG.toString('base64') } } })
  const salida = await ejecutar(['captura', '--titulo', 'Mostrador', '--archivo', 'pantalla.png'], deps)
  assert.equal(registro.archivos.length, 1)
  assert.equal(registro.archivos[0].ruta, 'pantalla.png')
  assert.deepEqual(registro.archivos[0].datos, PNG)
  assert.equal(salida.archivo, 'pantalla.png')
})

test('captura pide un nombre .png y una sola ventana', async () => {
  const { deps, registro } = entorno()
  await assert.rejects(ejecutar(['captura'], deps), /\.png/)
  await assert.rejects(ejecutar(['captura', '--archivo', 'x.txt'], deps), /\.png/)
  await assert.rejects(ejecutar(['captura', '--archivo', 'x.png'], deps), /elegí una/)
  assert.deepEqual(registro.archivos, [])
})

test('si la pantalla no termina de cargar, no se inyecta y se dice por que', async () => {
  const { deps, registro } = entorno({ respuestas: { 'Runtime.evaluate': { result: { value: false } } } })
  await assert.rejects(ejecutar(['inyectar', '--titulo', 'Mostrador'], deps), /no termino de cargar/)
  assert.equal(registro.pedidos.length, 1)
  assert.equal(registro.cerradas, 1)
})

test('cerrar le pide al programa que se cierre, por su conexion de navegador', async () => {
  const { deps, registro } = entorno()
  const salida = await ejecutar(['cerrar'], deps)
  assert.deepEqual(registro.listas, ['http://127.0.0.1:9333/json/version'])
  assert.deepEqual(registro.conexiones, ['ws://127.0.0.1:9333/devtools/browser/abc'])
  assert.equal(registro.pedidos[0].metodo, 'Browser.close')
  assert.deepEqual(salida, { cerrado: true })
  assert.deepEqual(registro.archivos, [])
})

test('cerrar: si el programa corta la conexion al cerrarse, igual cuenta como cerrado', async () => {
  const { deps } = entorno({ respuestas: { 'Browser.close': new Error('La conexion con el programa se cerro') } })
  assert.deepEqual(await ejecutar(['cerrar'], deps), { cerrado: true })
})

test('cerrar no se conecta si la conexion que informa el programa no es de esta PC', async () => {
  const { deps, registro } = entorno({ version: { webSocketDebuggerUrl: 'ws://evil.example:9333/devtools/browser/abc' } })
  await assert.rejects(ejecutar(['cerrar'], deps), /no es de esta PC/)
  assert.deepEqual(registro.conexiones, [])
})

test('captura no escribe en una carpeta de red, ni algo que no sea una imagen, ni pisa un archivo que ya esta', async () => {
  const png = { 'Page.captureScreenshot': { data: PNG.toString('base64') } }
  const red = entorno({ respuestas: png })
  await assert.rejects(ejecutar(['captura', '--titulo', 'Mostrador', '--archivo', '\\\\servidor\\compartida\\x.png'], red.deps), /red/)
  assert.deepEqual(red.registro.listas, [], 'ni siquiera sale a buscar la ventana')
  const noImagen = entorno({ respuestas: { 'Page.captureScreenshot': { data: Buffer.from('<html>').toString('base64') } } })
  await assert.rejects(ejecutar(['captura', '--titulo', 'Mostrador', '--archivo', 'x.png'], noImagen.deps), /imagen/)
  assert.deepEqual(noImagen.registro.archivos, [])
  const yaEsta = entorno({ respuestas: png })
  yaEsta.deps.escribirArchivo = () => { throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' }) }
  await assert.rejects(ejecutar(['captura', '--titulo', 'Mostrador', '--archivo', 'x.png'], yaEsta.deps), /ya existe/)
  assert.equal(yaEsta.registro.cerradas, 1)
})

test('inyectar con --idioma es le pide castellano al marcador; cualquier otro valor es ingles', async () => {
  const es = entorno({ respuestas: { 'Runtime.evaluate': { result: { value: 'object' } } } })
  await ejecutar(['inyectar', '--idioma', 'es'], es.deps)
  assert.match(es.registro.pedidos[1].parametros.expression, /"idioma":"es"\}/)
  const otro = entorno({ respuestas: { 'Runtime.evaluate': { result: { value: 'object' } } } })
  await ejecutar(['inyectar', '--idioma', 'fr'], otro.deps)
  assert.match(otro.registro.pedidos[1].parametros.expression, /"idioma":"en"\}/)
})
