// Capa de entrega del cliente de depuracion: el WebSocket de Node (22 o mas) y el pedido de la lista.
// Solo 127.0.0.1: la validacion de host y de puerto esta en core/cdp.js y se hace antes de llegar aca.

import { crearSesion } from '../core/cdp.js'
import { falla } from '../core/errores.js'

const ESPERA_CONEXION_MS = 5000

async function pedirJson(url) {
  let respuesta
  try {
    // Sin seguir redirecciones: lo que escucha en el puerto no puede mandar el pedido a otra maquina.
    respuesta = await fetch(url, { signal: AbortSignal.timeout(ESPERA_CONEXION_MS), redirect: 'error' })
  } catch {
    throw falla('nadieEn', { url })
  }
  if (!respuesta.ok) throw falla('contesto', { url, estado: respuesta.status })
  return respuesta.json()
}

/** Pide la lista de destinos del programa. Devuelve el arreglo que contesta, o lanza con el motivo. */
export async function pedirLista(url) {
  const lista = await pedirJson(url)
  if (!Array.isArray(lista)) throw falla('sinLista', { url })
  return lista
}

/** Pide los datos del programa (trae la conexion de navegador). */
export async function pedirVersion(url) {
  const version = await pedirJson(url)
  if (!version || typeof version !== 'object' || Array.isArray(version)) throw falla('sinDatos', { url })
  return version
}

/**
 * Abre un destino. Devuelve { pedir(metodo, parametros), cerrar() }. opciones.alEvento recibe los
 * avisos del programa y opciones.alCerrar se llama cuando la conexion se corta.
 * @param {string} url
 * @param {{ esperaMs?: number, alEvento?: (evento: { method: string, params: any }) => void, alCerrar?: () => void }} [opciones]
 */
export function conectarSocket(url, opciones) {
  return new Promise((resolver, rechazar) => {
    const ws = new WebSocket(url)
    const sesion = crearSesion((texto) => ws.send(texto), opciones)
    const reloj = setTimeout(() => {
      rechazar(falla('noConectaEn', { url, ms: ESPERA_CONEXION_MS }))
      ws.close()
    }, ESPERA_CONEXION_MS)
    ws.onmessage = (evento) => sesion.recibir(String(evento.data))
    ws.onclose = () => {
      sesion.fallar(falla('conexionCerrada'))
      opciones?.alCerrar?.()
    }
    ws.onerror = () => {
      clearTimeout(reloj)
      rechazar(falla('noConecta', { url }))
    }
    ws.onopen = () => {
      clearTimeout(reloj)
      resolver({ pedir: sesion.pedir, cerrar: () => ws.close() })
    }
  })
}
