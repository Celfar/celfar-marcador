#!/usr/bin/env node
// El comando "marcador": lee lo que se pide (src/core/cli.js) y lo lleva a cabo. Abre la pagina en
// un navegador con el marcador puesto (o en el puente), guarda lo que se marca y se lo entrega a
// quien lo pida con "marcador changes"; o le pasa el pedido al comando de escritorio.

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { CONFIG } from './config.js'
import { crearServidor } from './net/servidor.js'
import { abrirNavegador } from './net/navegador.js'
import { ejecutar } from './escritorio.js'
import { leerComando, idiomaPedido, versionDeNodeSirve, comandoParaAbrir, urlParaAbrir } from './core/cli.js'
import { crearCuaderno, paraElAgente } from './core/cuaderno.js'
import { falla, mensajeDe } from './core/errores.js'
import { idiomaDe } from './core/idioma/index.js'
import { traducir } from './core/registro.js'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Cuantos puertos se prueban, de a uno, si el pedido esta ocupado. "changes" busca en los mismos.
const PUERTOS_A_PROBAR = 20
// Cuanto se espera a cada puerto cuando se busca un marcador abierto.
const ESPERA_BUSQUEDA_MS = 1500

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

/**
 * Arranca el puente en un puerto libre, con el cuaderno donde queda lo marcado. En el modo puente
 * sirve la copia de la pagina; en los dos modos es por donde "marcador changes" pide los cambios.
 */
async function arrancarPuente(pedido, cuaderno, t) {
  // El puente lee con que nombres lo llaman en cada pedido: se completan despues de saber el puerto.
  /** @type {Record<string, any>} */
  const config = { ...CONFIG, idioma: pedido.idioma }
  const servidor = crearServidor({ config, raiz: RAIZ, log: () => {}, cuaderno })
  const pedidoDePuerto = pedido.puerto ?? CONFIG.puerto
  const puerto = await escuchar(servidor, pedidoDePuerto)
  config.puerto = puerto
  config.hostControl = `localhost:${puerto}`
  config.hostContenido = `127.0.0.1:${puerto}`
  if (puerto !== pedidoDePuerto) console.log(t.puertoOcupado(pedidoDePuerto, puerto))
  const cerrar = () => {
    servidor.close()
    servidor.closeAllConnections()
  }
  return { puerto, cerrar }
}

/** Modo navegador: la pagina real en una ventana nueva, con el marcador puesto desde afuera. */
async function abrirEnNavegador(pedido, cuaderno, puente, t) {
  const navegador = await abrirNavegador({
    url: pedido.direccion,
    raiz: RAIZ,
    idioma: pedido.idioma,
    privado: pedido.privado,
    ejecutable: pedido.navegador,
    cuaderno,
    // Sin ventana, para las pruebas y para una maquina sin pantalla.
    sinVentana: process.env.MARCADOR_HEADLESS === '1',
  })
  console.log(t.listoNavegador(pedido.direccion))
  // Ctrl+C: se cierra el navegador y se borra su perfil. Cerrar la ventana hace lo mismo.
  const cerrar = () => { navegador.cerrar() }
  process.once('SIGINT', cerrar)
  process.once('SIGTERM', cerrar)
  await navegador.termino
  await navegador.cerrar()
  puente.cerrar()
  console.log(t.cerrado)
}

async function abrir(pedido, t) {
  const cuaderno = crearCuaderno({ alEnviar: (tanda) => console.log(t.mandados(tanda.cambios)) })
  const puente = await arrancarPuente(pedido, cuaderno, t)
  if (!pedido.puente) {
    try {
      return await abrirEnNavegador(pedido, cuaderno, puente, t)
    } catch (error) {
      // Sin Chrome, Edge ni Brave se sigue con el puente. Cualquier otra falla se muestra.
      if (/** @type {any} */ (error)?.codigo !== 'sinNavegador') {
        puente.cerrar()
        throw error
      }
      console.log(t.usoElPuente)
    }
  }
  const url = urlParaAbrir(puente.puerto, pedido.direccion)
  console.log(t.listo(url))
  if (pedido.abrirNavegador) abrirEnElNavegador(url)
  // Ctrl+C: se cierra el puente y sus conexiones, y el proceso termina solo. No queda nada escuchando.
  const cerrar = () => {
    puente.cerrar()
    console.log(t.cerrado)
  }
  process.once('SIGINT', cerrar)
  process.once('SIGTERM', cerrar)
}

/** Pide lo marcado a un marcador abierto en esta PC. null si en ese puerto no hay uno. */
async function pedirCambios(puerto, consulta = '', esperaMs = ESPERA_BUSQUEDA_MS) {
  try {
    const respuesta = await fetch(`http://localhost:${puerto}${CONFIG.prefijoMarcador}/cambios${consulta}`, { signal: AbortSignal.timeout(esperaMs), redirect: 'error' })
    const dato = respuesta.ok ? await respuesta.json() : null
    return dato && dato.marcador === true ? dato : null
  } catch {
    return null
  }
}

/** "marcador changes": busca el marcador abierto y muestra lo marcado, para el agente. */
async function cambios(pedido, idioma) {
  const desde = pedido.puerto ?? CONFIG.puerto
  const puertos = pedido.puerto ? [pedido.puerto] : Array.from({ length: PUERTOS_A_PROBAR }, (_, i) => desde + i)
  let puerto = null
  let lectura = null
  for (const candidato of puertos) {
    lectura = await pedirCambios(candidato)
    if (lectura) {
      puerto = candidato
      break
    }
  }
  if (!lectura) throw falla('sinMarcador', { desde, hasta: puertos[puertos.length - 1] })
  if (pedido.esperar) {
    // Espera a que la persona mande una tanda mas nueva que la que ya habia. Si no llega, muestra lo que hay.
    const consulta = `?esperar=${pedido.esperar}&desde=${lectura.tanda?.numero ?? 0}`
    lectura = (await pedirCambios(puerto, consulta, (pedido.esperar + 5) * 1000)) ?? lectura
  }
  if (pedido.json) return console.log(JSON.stringify({ tanda: lectura.tanda, sinMandar: lectura.sinMandar }, null, 2))
  process.stdout.write(paraElAgente(lectura, idioma))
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
    if (pedido.tipo === 'cambios') return await cambios(pedido, idioma)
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
