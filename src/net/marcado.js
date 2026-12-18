// Abrir una pagina para marcarla, como lo hacen el comando y el servidor MCP: arranca el puente en
// un puerto libre (por ahi se piden los cambios) y abre la pagina en un navegador nuevo con el
// marcador puesto, o, si no hay navegador o se pidio el puente, sirve la copia de la pagina.
// No escribe en la salida: lo que hay para decir se le pasa a decir(clave, ...datos).

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { CONFIG } from '../config.js'
import { crearServidor } from './servidor.js'
import { abrirNavegador } from './navegador.js'
import { comandoParaAbrir, urlParaAbrir } from '../core/cli.js'
import { falla } from '../core/errores.js'

// Cuantos puertos se prueban, de a uno, si el pedido esta ocupado. "marcador changes" busca en los mismos.
export const PUERTOS_A_PROBAR = 20

/**
 * Pone al servidor a escuchar en el primer puerto libre desde el pedido. Devuelve el puerto en el que
 * quedo de verdad. Cada intento escucha su propio resultado: el aviso de un intento que fallo no se
 * queda esperando para contestar con un puerto que es de otro programa.
 */
export function escuchar(servidor, desde, host = CONFIG.host) {
  return new Promise((listo, fallo) => {
    const probar = (puerto) => {
      if (puerto >= desde + PUERTOS_A_PROBAR) return fallo(falla('sinPuerto', { desde, hasta: desde + PUERTOS_A_PROBAR - 1 }))
      const alFallar = (error) => {
        servidor.removeListener('listening', alEscuchar)
        if (error.code === 'EADDRINUSE') probar(puerto + 1)
        else fallo(error)
      }
      const alEscuchar = () => {
        servidor.removeListener('error', alFallar)
        listo(servidor.address().port)
      }
      servidor.once('error', alFallar)
      servidor.once('listening', alEscuchar)
      servidor.listen(puerto, host)
    }
    probar(desde)
  })
}

/** Abre la direccion en el navegador de la persona. Si no se puede, no pasa nada: la direccion se le dice igual. */
function abrirEnElNavegador(url) {
  const { comando, args } = comandoParaAbrir(process.platform, url)
  try {
    const hijo = spawn(comando, args, { stdio: 'ignore', detached: true })
    hijo.on('error', () => {})
    hijo.unref()
  } catch {
    // sin programa para abrir (un servidor sin escritorio): alcanza con la direccion
  }
}

/**
 * Abre la direccion para marcarla. cuaderno es donde queda lo marcado. Devuelve:
 * - modo: 'navegador' (la pagina real en una ventana nueva) o 'puente' (una copia en el navegador de la persona);
 * - url: lo que hay que abrir si no se abrio solo (en el modo puente, la direccion del puente);
 * - puerto: el del puente, por donde "marcador changes" pide los cambios;
 * - termino: promesa que se cumple cuando la persona cierra la ventana (en el modo puente no se cumple);
 * - cerrar(): cierra todo. Se puede llamar mas de una vez.
 * @param {{ raiz: string, direccion: string, cuaderno: any, idioma?: string, privado?: boolean, puente?: boolean, navegador?: string, puerto?: number | null, abrirVentana?: boolean, sinPantalla?: boolean, decir?: (clave: string, ...datos: any[]) => void }} opciones
 */
export async function abrirMarcado({ raiz, direccion, cuaderno, idioma = 'en', privado = false, puente = false, navegador = '', puerto = null, abrirVentana = true, sinPantalla = false, decir = () => {} }) {
  // El puente lee con que nombres lo llaman en cada pedido: se completan despues de saber el puerto.
  /** @type {Record<string, any>} */
  // En el modo navegador el puente solo entrega lo marcado: no sirve paginas ni recibe nada de ellas.
  const config = { ...CONFIG, idioma, soloLeer: !puente }
  const llave = randomUUID()
  const servidor = crearServidor({ config, raiz, log: () => {}, cuaderno, llave })
  const pedido = puerto ?? CONFIG.puerto
  const usado = await escuchar(servidor, pedido)
  config.puerto = usado
  config.hostControl = `localhost:${usado}`
  config.hostContenido = `127.0.0.1:${usado}`
  if (usado !== pedido) decir('puertoOcupado', pedido, usado)
  const cerrarPuente = () => {
    servidor.close()
    servidor.closeAllConnections()
  }

  if (!puente) {
    try {
      const ventana = await abrirNavegador({ url: direccion, raiz, idioma, privado, ejecutable: navegador, cuaderno, sinVentana: sinPantalla })
      const cerrar = async () => {
        await ventana.cerrar()
        cerrarPuente()
      }
      return { modo: 'navegador', url: direccion, puerto: usado, termino: ventana.termino, cerrar }
    } catch (error) {
      // Sin Chrome, Edge ni Brave se sigue con el puente. Cualquier otra falla se muestra.
      if (/** @type {any} */ (error)?.codigo !== 'sinNavegador') {
        cerrarPuente()
        throw error
      }
      decir('usoElPuente')
      config.soloLeer = false
    }
  }
  const url = urlParaAbrir(usado, direccion, llave)
  if (abrirVentana && !sinPantalla) abrirEnElNavegador(url)
  return { modo: 'puente', url, puerto: usado, termino: new Promise(() => {}), cerrar: async () => cerrarPuente() }
}
