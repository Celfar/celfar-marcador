// Abrir una pagina para marcarla: en que puerto queda escuchando el puente del comando.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { escuchar, PUERTOS_A_PROBAR } from '../src/net/marcado.js'

const cerrar = (servidor) => new Promise((listo) => { servidor.close(() => listo(undefined)) })

/** Un servidor escuchando en un puerto libre cualquiera. */
async function ocupado(t) {
  const servidor = http.createServer((req, res) => res.end('otro programa'))
  await new Promise((listo) => { servidor.listen(0, '127.0.0.1', () => listo(undefined)) })
  t.after(() => cerrar(servidor))
  return /** @type {import('node:net').AddressInfo} */ (servidor.address()).port
}

test('con el puerto libre se escucha en el pedido', async (t) => {
  const libre = await ocupado(t)
  const servidor = http.createServer()
  t.after(() => cerrar(servidor))
  // El de al lado del que se acaba de tomar: si justo esta ocupado, igual tiene que decir la verdad.
  const puerto = await escuchar(servidor, libre + 1, '127.0.0.1')
  assert.equal(puerto, /** @type {import('node:net').AddressInfo} */ (servidor.address()).port)
})

test('regresion: con el puerto ocupado se dice el puerto en el que quedo, no el que se pidio', async (t) => {
  // El aviso del primer intento quedaba enganchado y contestaba con el puerto pedido: el comando
  // anunciaba la direccion de otro programa y "marcador changes" leia los cambios de otra sesion.
  const tomado = await ocupado(t)
  const servidor = http.createServer()
  t.after(() => cerrar(servidor))
  const antes = [servidor.listenerCount('error'), servidor.listenerCount('listening')]
  const puerto = await escuchar(servidor, tomado, '127.0.0.1')
  assert.notEqual(puerto, tomado)
  assert.equal(puerto, /** @type {import('node:net').AddressInfo} */ (servidor.address()).port)
  assert.ok(puerto > tomado && puerto < tomado + PUERTOS_A_PROBAR)
  // No quedan avisos colgados de los intentos que fallaron.
  assert.deepEqual([servidor.listenerCount('error'), servidor.listenerCount('listening')], antes)
})

test('si no hay ninguno libre entre los que se prueban, falla con su codigo', async () => {
  const servidor = http.createServer()
  // Un servidor que dice que todo puerto esta ocupado.
  servidor.listen = /** @type {any} */ (() => {
    queueMicrotask(() => servidor.emit('error', Object.assign(new Error('ocupado'), { code: 'EADDRINUSE' })))
    return servidor
  })
  const antes = [servidor.listenerCount('error'), servidor.listenerCount('listening')]
  await assert.rejects(escuchar(servidor, 9000, '127.0.0.1'), (error) => /** @type {any} */ (error).codigo === 'sinPuerto')
  assert.deepEqual([servidor.listenerCount('error'), servidor.listenerCount('listening')], antes)
})

test('otra falla al escuchar no se disfraza de puerto ocupado', async () => {
  const servidor = http.createServer()
  servidor.listen = /** @type {any} */ (() => {
    queueMicrotask(() => servidor.emit('error', Object.assign(new Error('sin permiso'), { code: 'EACCES' })))
    return servidor
  })
  await assert.rejects(escuchar(servidor, 9000, '127.0.0.1'), /sin permiso/)
})
