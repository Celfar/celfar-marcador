// Marcar un programa de escritorio (Electron) desde afuera, por su puerto de depuracion.
// Uso: node src/escritorio.js <listar|inyectar|leer|captura|cerrar> [--puerto 9333] [--titulo X] [--url X] [--archivo foto.png] [--ingreso no] [--idioma es]
// El programa se abre aparte con --remote-debugging-port. Este comando solo habla con 127.0.0.1, no abre
// puertos y no guarda nada en disco salvo la captura que se pide con --archivo.

import path from 'node:path'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  urlDeLista,
  urlDeVersion,
  elegirDestinos,
  urlSocketValida,
  expresionDeInyeccion,
  valorDe,
  juntarLecturas,
  codigoDeArchivo,
  esPng,
} from './core/cdp.js'
import { pedirLista, pedirVersion, conectarSocket } from './net/cdp-ws.js'
import { empaquetar } from '../scripts/empaquetar.mjs'
import { falla } from './core/errores.js'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const COMANDOS = ['listar', 'inyectar', 'leer', 'captura', 'cerrar']
const PUERTO_POR_DEFECTO = 9333

const LECTURA = `(() => {
  const m = window.__marcador
  if (!m) return null
  const s = m.exportar()
  return { cambios: s.cambios, md: s.md, json: s.json, sitio: s.sitio, pagina: s.pagina }
})()`

// Espera a que la pantalla tenga cuerpo: un programa recien abierto todavia esta cargando.
const PAGINA_LISTA = `new Promise((ok) => {
  const lista = () => Boolean(document.body) && document.readyState !== 'loading'
  if (lista()) return ok(true)
  const reloj = setInterval(() => { if (lista()) { clearInterval(reloj); ok(true) } }, 50)
  setTimeout(() => { clearInterval(reloj); ok(lista()) }, 6000)
})`

/** Separa el comando de las opciones "--nombre valor". */
export function leerArgumentos(argv) {
  const [comando, ...resto] = argv
  if (!COMANDOS.includes(comando)) throw falla('comandoDesconocido', { comando, comandos: COMANDOS })
  const opciones = {}
  for (let i = 0; i < resto.length; i++) {
    const clave = resto[i]
    if (!clave.startsWith('--')) throw falla('noEntiendo', { clave })
    const valor = resto[i + 1]
    if (valor === undefined || valor.startsWith('--')) throw falla('faltaValor', { clave })
    opciones[clave.slice(2)] = valor
    i++
  }
  return { comando, opciones }
}

/** El sitio que se anota en el registro: el origen si el destino es una pagina web, "programa" si es un archivo. */
function sitioDe(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : 'programa'
  } catch {
    return 'programa'
  }
}

const DEPENDENCIAS = {
  pedirLista,
  pedirVersion,
  conectarSocket,
  codigoInyectable: () => empaquetar(RAIZ),
  // wx: si el archivo ya existe no lo pisa
  escribirArchivo: (ruta, datos) => writeFileSync(ruta, datos, { flag: 'wx' }),
}

/**
 * Corre un comando. Las dependencias se pueden reemplazar en los tests. Devuelve lo que se imprime.
 * @returns {Promise<any>}
 */
export async function ejecutar(argv, deps = DEPENDENCIAS) {
  const { comando, opciones } = leerArgumentos(argv)
  const host = opciones.host ?? '127.0.0.1'
  const puerto = Number(opciones.puerto ?? PUERTO_POR_DEFECTO)
  // Antes de tocar la red: si el host o el puerto no sirven, no se sale a ningun lado.
  const lista = urlDeLista(host, puerto)
  if (comando === 'captura') {
    const problema = codigoDeArchivo(opciones.archivo)
    if (problema) throw falla(problema)
  }

  if (comando === 'cerrar') {
    // Cierra el programa que se abrio para marcar: no queda un puerto de depuracion abierto (D25).
    const version = await deps.pedirVersion(urlDeVersion(host, puerto))
    if (!urlSocketValida(version.webSocketDebuggerUrl, puerto)) throw falla('conexionAjena', { url: version.webSocketDebuggerUrl })
    const conexion = await deps.conectarSocket(version.webSocketDebuggerUrl)
    try {
      await conexion.pedir('Browser.close')
    } catch {
      // al cerrarse corta la conexion antes de contestar: es lo esperado
    } finally {
      conexion.cerrar()
    }
    return { cerrado: true }
  }

  const crudo = await deps.pedirLista(lista)
  if (comando === 'listar') {
    return crudo.filter((d) => d.type === 'page').map((d) => ({ titulo: d.title, url: d.url }))
  }

  const destinos = elegirDestinos(crudo, { titulo: opciones.titulo, url: opciones.url })
  if (destinos.length === 0) throw falla('sinVentana')
  for (const d of destinos) {
    if (!urlSocketValida(d.webSocketDebuggerUrl, puerto)) throw falla('conexionAjena', { url: d.webSocketDebuggerUrl })
  }

  if (comando === 'captura') {
    if (destinos.length > 1) throw falla('variasVentanas', { cuantas: destinos.length })
    const conexion = await deps.conectarSocket(destinos[0].webSocketDebuggerUrl)
    try {
      const { data } = await conexion.pedir('Page.captureScreenshot', { format: 'png' })
      const bytes = Buffer.from(String(data ?? ''), 'base64')
      if (!esPng(bytes)) throw falla('noEsImagen')
      try {
        deps.escribirArchivo(opciones.archivo, bytes)
      } catch (error) {
        if (error?.code === 'EEXIST') throw falla('yaExiste', { archivo: opciones.archivo }, { cause: error })
        throw error
      }
    } finally {
      conexion.cerrar()
    }
    return { archivo: opciones.archivo, titulo: destinos[0].title }
  }

  const codigo = comando === 'inyectar' ? deps.codigoInyectable() : null
  const resultados = []
  for (const d of destinos) {
    const conexion = await deps.conectarSocket(d.webSocketDebuggerUrl)
    try {
      if (comando === 'inyectar') {
        const lista = valorDe(await conexion.pedir('Runtime.evaluate', { expression: PAGINA_LISTA, returnByValue: true, awaitPromise: true }))
        if (!lista) throw falla('noTerminoDeCargar', { ventana: d.title || d.url })
        // El marcador sale en ingles salvo que se pida castellano con --idioma es o MARCADOR_LANG=es.
        const idioma = (opciones.idioma ?? process.env.MARCADOR_LANG) === 'es' ? 'es' : 'en'
        const config = { sitio: sitioDe(d.url), pagina: d.url, scripts: true, ingreso: opciones.ingreso !== 'no', idioma }
        valorDe(await conexion.pedir('Runtime.evaluate', { expression: expresionDeInyeccion(config, codigo), returnByValue: true }))
        const estado = valorDe(await conexion.pedir('Runtime.evaluate', { expression: "typeof window.__marcador", returnByValue: true }))
        resultados.push({ titulo: d.title, url: d.url, marcador: estado === 'object', ingreso: config.ingreso })
      } else {
        const salida = valorDe(await conexion.pedir('Runtime.evaluate', { expression: LECTURA, returnByValue: true }))
        resultados.push({ titulo: d.title, url: d.url, salida })
      }
    } finally {
      conexion.cerrar()
    }
  }
  return comando === 'inyectar' ? resultados : juntarLecturas(resultados)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const resultado = await ejecutar(process.argv.slice(2))
    console.log(JSON.stringify(resultado, null, 2))
  } catch (error) {
    console.error(`Error: ${error.message}`)
    // Sin process.exit: cortar con conexiones cerrandose hace caer a Node 25 en Windows. El proceso termina solo.
    process.exitCode = 1
  }
}
