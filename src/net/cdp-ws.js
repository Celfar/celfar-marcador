// Capa de entrega del cliente de depuracion: el WebSocket de Node (22 o mas) y el pedido de la lista.
// Solo 127.0.0.1: la validacion de host y de puerto esta en core/cdp.js y se hace antes de llegar aca.

import { crearSesion } from '../core/cdp.js'

const ESPERA_CONEXION_MS = 5000

/** Pide la lista de destinos del programa. Devuelve el arreglo que contesta, o lanza con el motivo. */
export async function pedirLista(url) {
  let respuesta
  try {
    respuesta = await fetch(url, { signal: AbortSignal.timeout(ESPERA_CONEXION_MS) })
  } catch {
    throw new Error(`No hay nadie en ${url}. El programa tiene que estar abierto con el puerto de depuracion.`)
  }
  if (!respuesta.ok) throw new Error(`${url} contesto ${respuesta.status}`)
  const lista = await respuesta.json()
  if (!Array.isArray(lista)) throw new Error(`${url} no devolvio una lista de destinos`)
  return lista
}

/** Abre un destino. Devuelve { pedir(metodo, parametros), cerrar() }. */
export function conectarSocket(url, opciones) {
  return new Promise((resolver, rechazar) => {
    const ws = new WebSocket(url)
    const sesion = crearSesion((texto) => ws.send(texto), opciones)
    const reloj = setTimeout(() => {
      rechazar(new Error(`No se pudo conectar a ${url} en ${ESPERA_CONEXION_MS} ms`))
      ws.close()
    }, ESPERA_CONEXION_MS)
    ws.onmessage = (evento) => sesion.recibir(String(evento.data))
    ws.onclose = () => sesion.fallar(new Error('La conexion con el programa se cerro'))
    ws.onerror = () => {
      clearTimeout(reloj)
      rechazar(new Error(`No se pudo conectar a ${url}`))
    }
    ws.onopen = () => {
      clearTimeout(reloj)
      resolver({ pedir: sesion.pedir, cerrar: () => ws.close() })
    }
  })
}
