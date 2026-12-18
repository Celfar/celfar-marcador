#!/usr/bin/env node
// El comando "marcador": lee lo que se pide (src/core/cli.js) y lo lleva a cabo. Arranca el puente
// en un puerto libre y abre el navegador, o le pasa el pedido al comando de escritorio.

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { CONFIG } from './config.js'
import { crearServidor } from './net/servidor.js'
import { abrirNavegador } from './net/navegador.js'
import { ejecutar } from './escritorio.js'
import { leerComando, idiomaPedido, versionDeNodeSirve, comandoParaAbrir, urlParaAbrir } from './core/cli.js'
import { falla, mensajeDe } from './core/errores.js'
import { idiomaDe } from './core/idioma/index.js'
import { traducir } from './core/registro.js'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Cuantos puertos se prueban, de a uno, si el pedido esta ocupado.
const PUERTOS_A_PROBAR = 20

/** Pone al servidor a escuchar en el primer puerto libre desde el pedido. Devuelve el puerto. */
function escuchar(servidor, desde) {
  return new Promise((listo, fallo) => {
    const probar = (puerto) => {
      if (puerto >= desde + PUERTOS_A_PROBAR) return fallo(falla('sinPuerto', { desde, hasta: desde + PUERTOS_A_PROBAR - 1 }))
      servidor.once('error', (error) => (error.code === 'EADDRINUSE' ? probar(puerto + 1) : fallo(error)))
      servidor.listen(puerto, CONFIG.host, () => {
        servidor.removeAllListeners('error')
        listo(puerto)
      })
    }
    probar(desde)
  })
}

/** Abre la direccion en el navegador de la persona. Si no se puede, no pasa nada: la direccion ya esta impresa. */
function abrirEnElNavegador(url) {
  const { comando, args } = comandoParaAbrir(process.platform, url)
  try {
    const hijo = spawn(comando, args, { stdio: 'ignore', detached: true })
    hijo.on('error', () => {})
    hijo.unref()
  } catch {
    // sin programa para abrir (un servidor sin escritorio): alcanza con la direccion impresa
  }
}

/** Modo navegador: la pagina real en una ventana nueva, con el marcador puesto desde afuera. */
async function abrirEnNavegador(pedido, t) {
  const navegador = await abrirNavegador({
    url: pedido.direccion,
    raiz: RAIZ,
    idioma: pedido.idioma,
    privado: pedido.privado,
    ejecutable: pedido.navegador,
    // Sin ventana, para las pruebas y para una maquina sin pantalla.
    sinVentana: process.env.MARCADOR_HEADLESS === '1',
  })
  console.log(t.listoNavegador(pedido.direccion))
  const cerrar = () => { navegador.cerrar() }
  process.once('SIGINT', cerrar)
  process.once('SIGTERM', cerrar)
  await navegador.termino
  await navegador.cerrar()
  console.log(t.cerrado)
}

async function abrir(pedido, t) {
  if (!pedido.puente) {
    try {
      return await abrirEnNavegador(pedido, t)
    } catch (error) {
      // Sin Chrome, Edge ni Brave se sigue con el puente. Cualquier otra falla se muestra.
      if (/** @type {any} */ (error)?.codigo !== 'sinNavegador') throw error
      console.log(t.usoElPuente)
    }
  }
  return abrirConPuente(pedido, t)
}

async function abrirConPuente(pedido, t) {
  // El puente necesita saber con que nombres lo van a llamar: se arma la configuracion antes de escuchar.
  /** @type {Record<string, any>} */
  const config = { ...CONFIG, idioma: pedido.idioma }
  const servidor = crearServidor({ config, raiz: RAIZ, log: () => {} })
  const pedidoDePuerto = pedido.puerto ?? CONFIG.puerto
  const puerto = await escuchar(servidor, pedidoDePuerto)
  config.puerto = puerto
  config.hostControl = `localhost:${puerto}`
  config.hostContenido = `127.0.0.1:${puerto}`
  if (puerto !== pedidoDePuerto) console.log(t.puertoOcupado(pedidoDePuerto, puerto))
  const url = urlParaAbrir(puerto, pedido.direccion)
  console.log(t.listo(url))
  if (pedido.abrirNavegador) abrirEnElNavegador(url)

  // Ctrl+C: se cierra el puente y sus conexiones, y el proceso termina solo. No queda nada escuchando.
  const cerrar = () => {
    servidor.close()
    servidor.closeAllConnections()
    console.log(t.cerrado)
  }
  process.once('SIGINT', cerrar)
  process.once('SIGTERM', cerrar)
}

async function main() {
  // Si el pedido no se entiende, el error igual sale en el idioma que se pidio.
  let idioma = idiomaDe(idiomaPedido(process.argv.slice(2), process.env))
  try {
    const pedido = leerComando(process.argv.slice(2), process.env)
    idioma = idiomaDe(pedido.idioma)
    const t = idioma.cli
    if (!versionDeNodeSirve(process.versions.node)) throw falla('nodeViejo', { version: process.versions.node })
    if (pedido.tipo === 'ayuda') return console.log(t.ayuda)
    if (pedido.tipo === 'version') return console.log(JSON.parse(readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).version)
    if (pedido.tipo === 'desktop') {
      const resultado = await ejecutar(pedido.argv)
      return console.log(JSON.stringify(idioma.json ? traducir(resultado, idioma.json) : resultado, null, 2))
    }
    await abrir(pedido, t)
  } catch (error) {
    console.error(idioma.cli.error(mensajeDe(error, idioma)))
    // Sin process.exit: cortar con conexiones cerrandose hace caer a Node 25 en Windows. El proceso termina solo.
    process.exitCode = 1
  }
}

await main()
