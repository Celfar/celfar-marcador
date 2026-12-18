// El comando de verdad, corrido como lo corre una persona: un proceso aparte, su salida y su codigo.
// Cada espera tiene tope: un comando colgado hace fallar el test, no lo deja esperando.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.js')
const TOPE_MS = 15000

/** Corre el comando hasta que termina. Devuelve { codigo, salida, errores }. */
function correr(args, entorno = {}) {
  return new Promise((listo, fallo) => {
    const hijo = spawn(process.execPath, [CLI, ...args], { env: { ...process.env, MARCADOR_LANG: '', ...entorno } })
    let salida = ''
    let errores = ''
    hijo.stdout.on('data', (d) => { salida += d })
    hijo.stderr.on('data', (d) => { errores += d })
    const reloj = setTimeout(() => { hijo.kill(); fallo(new Error(`el comando no termino en ${TOPE_MS} ms: ${args.join(' ')}`)) }, TOPE_MS)
    hijo.on('error', fallo)
    hijo.on('close', (codigo) => { clearTimeout(reloj); listo({ codigo, salida, errores }) })
  })
}

test('la ayuda sale en ingles, o en castellano si se pide, y termina bien', async () => {
  const en = await correr(['--help'])
  assert.equal(en.codigo, 0)
  assert.match(en.salida, /^Marcador: mark a change on any screen/)
  assert.match(en.salida, /marcador <address>/)
  const es = await correr(['--help'], { MARCADOR_LANG: 'es' })
  assert.match(es.salida, /^Marcador: marca un cambio encima de cualquier pantalla/)
  const sinNada = await correr([])
  assert.equal(sinNada.codigo, 0)
  assert.match(sinNada.salida, /Usage:/)
})

test('la version es la del paquete', async () => {
  const r = await correr(['--version'])
  assert.equal(r.codigo, 0)
  assert.match(r.salida.trim(), /^\d+\.\d+\.\d+$/)
})

test('un pedido que no se entiende termina con codigo 1 y dice por que, sin abrir nada', async () => {
  const mala = await correr(['algo'])
  assert.equal(mala.codigo, 1)
  assert.match(mala.errores, /^Error: "algo" is not a web address/)
  assert.equal(mala.salida, '')
  const puerto = await correr(['example.org', '--port', '80', '--lang', 'es'])
  assert.equal(puerto.codigo, 1)
  assert.match(puerto.errores, /^Error: El puerto "80" no sirve/)
  const escritorio = await correr(['desktop', 'list', '--port', '9'])
  assert.equal(escritorio.codigo, 1)
  assert.match(escritorio.errores, /^Error: Port "9" will not work/)
})

test('con una direccion arranca el puente, dice donde, atiende y se cierra sin dejar nada', async (t) => {
  const pedido = 20000 + Math.floor(Math.random() * 20000)
  const hijo = spawn(process.execPath, [CLI, 'http://localhost:3999/panel', '--no-open', '--port', String(pedido)], { env: { ...process.env, MARCADOR_LANG: '' } })
  t.after(() => { if (hijo.exitCode === null) hijo.kill() })
  let salida = ''
  const direccion = await new Promise((listo, fallo) => {
    const reloj = setTimeout(() => fallo(new Error(`el puente no arranco en ${TOPE_MS} ms. Salida: ${salida}`)), TOPE_MS)
    hijo.stdout.on('data', (d) => {
      salida += d
      const m = /http:\/\/localhost:(\d+)\/abrir\?sitio=\S+/.exec(salida)
      if (m) { clearTimeout(reloj); listo({ url: m[0], puerto: Number(m[1]) }) }
    })
    hijo.on('error', fallo)
    hijo.on('close', () => fallo(new Error(`el comando se cerro antes de arrancar. Salida: ${salida}`)))
  })
  assert.match(salida, /Marcador is ready/)
  // Un sitio de esta PC se abre con sus scripts, para poder entrar.
  assert.equal(direccion.url, `http://localhost:${direccion.puerto}/abrir?sitio=http%3A%2F%2Flocalhost%3A3999%2Fpanel&scripts=si`)
  assert.ok(direccion.puerto >= pedido && direccion.puerto < pedido + 20)
  const inicio = await fetch(`http://localhost:${direccion.puerto}/`, { signal: AbortSignal.timeout(5000) })
  assert.equal(inicio.status, 200)
  assert.match(await inicio.text(), /Which screen do you want to mark\?/)
  // El otro nombre del puente (las copias de afuera) contesta en el mismo puerto.
  const contenido = await fetch(`http://127.0.0.1:${direccion.puerto}/`, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
  assert.equal(contenido.status, 302)
  assert.equal(contenido.headers.get('location'), `http://localhost:${direccion.puerto}/`)

  const cerrado = new Promise((listo) => { hijo.once('close', listo) })
  const tope = new Promise((_, fallo) => { setTimeout(() => fallo(new Error('el comando no se cerro')), 5000).unref() })
  hijo.kill()
  await Promise.race([cerrado, tope])
  await assert.rejects(fetch(`http://localhost:${direccion.puerto}/`, { signal: AbortSignal.timeout(3000) }))
})
