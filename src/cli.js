#!/usr/bin/env node
// El comando "marcador": lee lo que se pide (src/core/cli.js) y lo lleva a cabo. Abre la pagina en
// un navegador con el marcador puesto (o en el puente), guarda lo que se marca y se lo entrega a
// quien lo pida con "marcador changes" o por el servidor MCP; o le pasa el pedido al comando de
// escritorio.

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CONFIG } from './config.js'
import { abrirMarcado, PUERTOS_A_PROBAR } from './net/marcado.js'
import { servirMcp } from './mcp.js'
import { ejecutar } from './escritorio.js'
import { leerComando, idiomaPedido, versionDeNodeSirve } from './core/cli.js'
import { crearCuaderno, paraElAgente } from './core/cuaderno.js'
import { falla, mensajeDe } from './core/errores.js'
import { idiomaDe } from './core/idioma/index.js'
import { traducir } from './core/registro.js'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Cuanto se espera a cada puerto cuando se busca un marcador abierto.
const ESPERA_BUSQUEDA_MS = 1500
// Sin ventana ni navegador que se abra solo: para las pruebas y para una maquina sin pantalla.
const SIN_PANTALLA = process.env.MARCADOR_HEADLESS === '1'

const version = () => JSON.parse(readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).version

/** "marcador <direccion>": abre la pagina para marcarla y se queda hasta que se cierra. */
async function abrir(pedido, t) {
  const cuaderno = crearCuaderno({ alEnviar: (tanda) => console.log(t.mandados(tanda.cambios)) })
  const marcado = await abrirMarcado({
    raiz: RAIZ,
    direccion: pedido.direccion,
    cuaderno,
    idioma: pedido.idioma,
    privado: pedido.privado,
    puente: pedido.puente,
    navegador: pedido.navegador,
    puerto: pedido.puerto,
    abrirVentana: pedido.abrirNavegador,
    sinPantalla: SIN_PANTALLA,
    decir: (clave, ...datos) => console.log(typeof t[clave] === 'function' ? t[clave](...datos) : t[clave]),
  })
  console.log(marcado.modo === 'navegador' ? t.listoNavegador(pedido.direccion) : t.listo(marcado.url))
  // Ctrl+C, o cerrar la ventana en el modo navegador: se cierra todo y el proceso termina solo.
  let cerrando = null
  const cerrar = () => {
    cerrando ??= marcado.cerrar().then(() => console.log(t.cerrado))
    return cerrando
  }
  process.once('SIGINT', cerrar)
  process.once('SIGTERM', cerrar)
  if (marcado.modo === 'navegador') {
    await marcado.termino
    await cerrar()
  }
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
    if (pedido.tipo === 'version') return console.log(version())
    if (pedido.tipo === 'cambios') return await cambios(pedido, idioma)
    if (pedido.tipo === 'mcp') return await servirMcp({ raiz: RAIZ, version: version(), idioma: pedido.idioma, puerto: pedido.puerto, sinPantalla: SIN_PANTALLA })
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
