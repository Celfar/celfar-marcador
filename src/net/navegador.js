// Capa de entrega del modo navegador: busca Chrome, Edge o Brave, lo lanza con un perfil temporal y
// un puerto de depuracion que elige el navegador, mete el marcador en cada pagina (en un mundo
// aislado) y guarda lo que la pagina va avisando. Solo habla con 127.0.0.1. Todo lo que espera tiene tope.

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { candidatosDeNavegador, argumentosDeNavegador, leerPuertoActivo, expresionParaCadaPagina, MUNDO, AVISO } from '../core/navegador.js'
import { leerAviso, crearCuaderno } from '../core/cuaderno.js'
import { urlDeLista, urlDeVersion, urlSocketValida, valorDe } from '../core/cdp.js'
import { pedirLista, pedirVersion, conectarSocket } from './cdp-ws.js'
import { falla } from '../core/errores.js'
import { empaquetar } from '../../scripts/empaquetar.mjs'

const ESPERA_ARRANQUE_MS = 15000
const ESPERA_CIERRE_MS = 3000
// La primera carga puede tardar: un servidor de desarrollo compila la pagina cuando se la piden.
const ESPERA_PAGINA_MS = 60000
const HOST = '127.0.0.1'

const pausa = (ms) => new Promise((listo) => { setTimeout(listo, ms) })

/** El primer navegador de la lista que existe en esta PC, o null. */
export function buscarNavegador(elegido = '', { plataforma = process.platform, entorno = process.env, existe = existsSync } = {}) {
  return candidatosDeNavegador(plataforma, entorno, elegido).find((ruta) => existe(ruta)) || null
}

/** Espera a que el navegador deje escrito el puerto que eligio. */
async function esperarPuerto(perfil, proceso) {
  const archivo = path.join(perfil, 'DevToolsActivePort')
  const limite = Date.now() + ESPERA_ARRANQUE_MS
  while (Date.now() < limite && proceso.exitCode === null) {
    let escrito = ''
    try {
      escrito = readFileSync(archivo, 'utf8')
    } catch {
      // todavia no lo escribio
    }
    const puerto = leerPuertoActivo(escrito)
    if (puerto) return puerto
    await pausa(100)
  }
  throw falla('navegadorNoArranco')
}

/** Espera a que el navegador tenga su primera pestana y devuelve como conectarse a ella. */
async function esperarPagina(puerto) {
  const limite = Date.now() + ESPERA_ARRANQUE_MS
  while (Date.now() < limite) {
    const lista = await pedirLista(urlDeLista(HOST, puerto)).catch(() => [])
    const pagina = lista.find((d) => d.type === 'page' && urlSocketValida(d.webSocketDebuggerUrl, puerto))
    if (pagina) return pagina
    await pausa(150)
  }
  throw falla('navegadorNoArranco')
}

/**
 * Borra la carpeta del perfil temporal. Los procesos del navegador pueden tardar unos segundos en
 * soltarla (mas con la maquina cargada), y alguno que todavia no termino puede volver a crearla
 * despues de borrada. Por eso se da por borrada recien cuando falta dos veces seguidas, y se
 * insiste hasta unos 9 segundos antes de dejarla.
 */
export async function borrarPerfil(perfil, { pausaMs = 250, intentos = 36 } = {}) {
  let faltaba = 0
  for (let intento = 0; intento < intentos; intento++) {
    if (existsSync(perfil)) {
      faltaba = 0
      try {
        rmSync(perfil, { recursive: true, force: true })
      } catch {
        // todavia la tiene tomada: se espera y se prueba de nuevo
      }
    } else if (++faltaba >= 2) {
      return
    }
    await pausa(pausaMs)
  }
}

/**
 * Abre la direccion en un navegador nuevo con el marcador puesto. Devuelve:
 * - cuaderno: lo marcado hasta ahora (cuaderno.leer());
 * - evaluar(expresion): corre algo en el mundo del marcador de la pagina abierta;
 * - termino: promesa que se cumple cuando la persona cierra la ventana;
 * - cerrar(): cierra el navegador y borra el perfil temporal. Se puede llamar mas de una vez.
 * cuaderno: donde se guarda lo marcado; si no se pasa, se crea uno.
 * pruebas: deja en el mundo del marcador (nunca en el de la pagina) por donde llegar a su interfaz.
 * @param {{ url: string, raiz: string, idioma?: string, privado?: boolean, sinVentana?: boolean, ejecutable?: string, alCambiar?: (todo: any) => void, cuaderno?: any, pruebas?: boolean }} opciones
 */
export async function abrirNavegador({ url, raiz, idioma = 'en', privado = false, sinVentana = false, ejecutable = '', alCambiar = () => {}, cuaderno = crearCuaderno(), pruebas = false }) {
  const programa = buscarNavegador(ejecutable)
  if (!programa) throw falla('sinNavegador')

  const perfil = mkdtempSync(path.join(tmpdir(), 'marcador-'))
  const proceso = spawn(programa, argumentosDeNavegador(perfil, { sinVentana }), { stdio: 'ignore' })
  let puerto = null
  let sesion = null
  let marco = null // el marco principal de la pestana
  let contexto = null // el mundo del marcador en el documento abierto
  let cerrando = null

  let avisarFin = () => {}
  const termino = new Promise((listo) => { avisarFin = () => listo(undefined) })
  proceso.once('exit', avisarFin)
  proceso.once('error', avisarFin)

  function alEvento({ method, params }) {
    if (method === 'Runtime.executionContextCreated') {
      const c = params.context
      if (c.name === MUNDO && c.auxData?.frameId === marco) contexto = c.id
    } else if (method === 'Runtime.executionContextDestroyed') {
      if (params.executionContextId === contexto) contexto = null
    } else if (method === 'Runtime.executionContextsCleared') {
      contexto = null
    } else if (method === 'Page.frameNavigated' && !params.frame.parentId) {
      // Documento nuevo en la pestana (otra pagina o una recarga): lo marcado en el anterior se guarda.
      marco = params.frame.id
      cuaderno.paginaNueva()
    } else if (method === 'Runtime.bindingCalled' && params.name === AVISO) {
      const estado = leerAviso(params.payload)
      if (!estado) return
      cuaderno.anotar(estado)
      alCambiar(cuaderno.leer())
    }
  }

  /** Corre una expresion en el mundo del marcador. Devuelve undefined si la pagina todavia no lo tiene. */
  async function evaluar(expresion) {
    if (!sesion || contexto === null) return undefined
    return valorDe(await sesion.pedir('Runtime.evaluate', { expression: expresion, contextId: contexto, returnByValue: true, awaitPromise: true }))
  }

  function cerrar() {
    if (!cerrando) {
      cerrando = (async () => {
        if (puerto && proceso.exitCode === null) {
          try {
            const version = await pedirVersion(urlDeVersion(HOST, puerto))
            if (urlSocketValida(version.webSocketDebuggerUrl, puerto)) {
              const navegador = await conectarSocket(version.webSocketDebuggerUrl, { esperaMs: ESPERA_CIERRE_MS })
              await navegador.pedir('Browser.close').catch(() => {})
              navegador.cerrar()
            }
          } catch {
            // no contesta: se corta el proceso mas abajo
          }
        }
        if (sesion) sesion.cerrar()
        await Promise.race([termino, pausa(ESPERA_CIERRE_MS)])
        if (proceso.exitCode === null) proceso.kill()
        await Promise.race([termino, pausa(ESPERA_CIERRE_MS)])
        await borrarPerfil(perfil)
      })()
    }
    return cerrando
  }

  try {
    puerto = await esperarPuerto(perfil, proceso)
    const pagina = await esperarPagina(puerto)
    // Si la persona cierra la pestana, la conexion se corta: es lo mismo que cerrar la ventana.
    sesion = await conectarSocket(pagina.webSocketDebuggerUrl, { alEvento, alCerrar: avisarFin })
    await sesion.pedir('Page.enable')
    marco = (await sesion.pedir('Page.getFrameTree')).frameTree.frame.id
    await sesion.pedir('Runtime.enable')
    await sesion.pedir('Runtime.addBinding', { name: AVISO, executionContextName: MUNDO })
    const config = { scripts: true, ingreso: privado, idioma: idioma === 'es' ? 'es' : 'en', ...(pruebas ? { pruebas: true } : {}) }
    await sesion.pedir('Page.addScriptToEvaluateOnNewDocument', { source: expresionParaCadaPagina(config, empaquetar(raiz)), worldName: MUNDO })
    await sesion.pedir('Page.navigate', { url }, { esperaMs: ESPERA_PAGINA_MS }).catch((error) => {
      // Si la pagina tarda mas que eso, la ventana queda abierta igual: el marcador entra cuando cargue.
      if (/** @type {any} */ (error)?.codigo !== 'noContesto') throw error
    })
  } catch (error) {
    await cerrar()
    throw error
  }

  return { programa, puerto, perfil, sesion, cuaderno, evaluar, termino, cerrar }
}
