// Nucleo del cliente de depuracion: habla el protocolo de las herramientas de desarrollo de Chrome
// (CDP) con un programa de escritorio que se abrio con el puerto de depuracion. Todo puro: arma y lee
// mensajes, empareja respuestas con pedidos y elige destinos. La conexion real esta en net/cdp-ws.js.
// Regla de la etapa 4 (R35): solo se habla con esta misma PC.

import { falla } from './errores.js'

const HOSTS_PROPIOS = new Set(['127.0.0.1', 'localhost'])
const ESPERA_POR_DEFECTO_MS = 8000

/** Solo la propia PC. Nada de nombres que solo empiezan parecido. */
export function hostPermitido(host) {
  return typeof host === 'string' && HOSTS_PROPIOS.has(host)
}

function base(host, puerto) {
  if (!hostPermitido(host)) throw falla('soloLocal', { host })
  const n = Number(puerto)
  if (!Number.isInteger(n) || n < 1024 || n > 65535) throw falla('puertoMalo', { puerto })
  return `http://${host}:${n}`
}

/** La direccion donde el programa lista sus destinos. */
export function urlDeLista(host, puerto) {
  return `${base(host, puerto)}/json`
}

/** La direccion donde el programa informa su conexion de navegador (para pedirle que se cierre). */
export function urlDeVersion(host, puerto) {
  return `${base(host, puerto)}/json/version`
}

/** Las paginas a las que se puede conectar, filtradas por titulo o direccion (parte del texto, sin mayusculas). */
export function elegirDestinos(destinos, criterio = {}) {
  if (!Array.isArray(destinos)) return []
  const quiere = (texto, parte) => !parte || String(texto || '').toLowerCase().includes(String(parte).toLowerCase())
  return destinos.filter(
    (d) => d && d.type === 'page' && typeof d.webSocketDebuggerUrl === 'string' && quiere(d.title, criterio.titulo) && quiere(d.url, criterio.url),
  )
}

/** El socket que el programa dice tiene que ser de esta PC y del mismo puerto: la lista no manda a otro lado. */
export function urlSocketValida(url, puerto) {
  let u
  try {
    u = new URL(url)
  } catch {
    return false
  }
  return u.protocol === 'ws:' && hostPermitido(u.hostname) && Number(u.port) === Number(puerto)
}

/**
 * Una sesion sobre un socket. enviar(texto) manda un mensaje; recibir(texto) se llama con cada mensaje que llega.
 * pedir() devuelve una promesa que se resuelve con la respuesta que tiene el mismo numero.
 * alEvento({ method, params }) recibe lo que el programa avisa sin que se lo pidan.
 * @param {(texto: string) => void} enviar
 * @param {{ esperaMs?: number, alEvento?: (evento: { method: string, params: any }) => void, alCerrar?: () => void }} [opciones]
 */
export function crearSesion(enviar, { esperaMs = ESPERA_POR_DEFECTO_MS, alEvento } = {}) {
  const esperando = new Map()
  let siguiente = 0
  let roto = null

  /** opciones.esperaMs cambia el tope para ese pedido solo (una pagina que tarda en cargar). */
  function pedir(method, params = {}, opciones = {}) {
    if (roto) return Promise.reject(roto)
    const id = ++siguiente
    const tope = opciones.esperaMs ?? esperaMs
    return new Promise((resolver, rechazar) => {
      const reloj = setTimeout(() => {
        esperando.delete(id)
        rechazar(falla('noContesto', { metodo: method, ms: tope }))
      }, tope)
      esperando.set(id, { resolver, rechazar, reloj })
      try {
        enviar(JSON.stringify({ id, method, params }))
      } catch (error) {
        clearTimeout(reloj)
        esperando.delete(id)
        rechazar(error)
      }
    })
  }

  function recibir(texto) {
    let mensaje
    try {
      mensaje = JSON.parse(texto)
    } catch {
      return
    }
    if (!mensaje || typeof mensaje !== 'object' || Array.isArray(mensaje)) return
    if (mensaje.id === undefined && typeof mensaje.method === 'string') {
      // Un aviso del programa. Si quien escucha falla, la sesion sigue: es un problema de el.
      try {
        alEvento?.({ method: mensaje.method, params: mensaje.params ?? {} })
      } catch {
        // nada: el aviso se pierde y la sesion sigue
      }
      return
    }
    if (!esperando.has(mensaje.id)) return
    const { resolver, rechazar, reloj } = esperando.get(mensaje.id)
    clearTimeout(reloj)
    esperando.delete(mensaje.id)
    if (mensaje.error) rechazar(new Error(mensaje.error.message || JSON.stringify(mensaje.error)))
    else resolver(mensaje.result ?? {})
  }

  function fallar(error) {
    roto = error
    for (const { rechazar, reloj } of esperando.values()) {
      clearTimeout(reloj)
      rechazar(error)
    }
    esperando.clear()
  }

  return { pedir, recibir, fallar, pendientes: () => esperando.size }
}

/** El texto que se evalua en la pagina: primero la configuracion del marcador, despues su codigo. */
export function expresionDeInyeccion(config, codigo) {
  return `window.__marcadorConfig = ${JSON.stringify(config)};\n${codigo}`
}

/** El valor de una respuesta de Runtime.evaluate, o el error de la pagina. */
export function valorDe(respuesta) {
  if (!respuesta) throw falla('sinResultado')
  const excepcion = respuesta.exceptionDetails
  if (excepcion) {
    // Lo que dice la pagina va tal cual; si no dice nada, el aviso propio.
    const dicho = excepcion.exception?.description || excepcion.text
    throw dicho ? new Error(dicho) : falla('errorDePagina')
  }
  return respuesta.result?.value
}

/** Junta lo que dijo cada destino: los cambios sumados, cada destino aparte y un solo texto en castellano. */
export function juntarLecturas(lecturas) {
  const destinos = lecturas.map(({ titulo, url, salida }) => ({
    titulo,
    url,
    marcador: Boolean(salida),
    cambios: salida?.cambios ?? 0,
    sitio: salida?.sitio ?? null,
    pagina: salida?.pagina ?? null,
    json: salida?.json ?? null,
    md: salida?.md ?? '',
  }))
  const md = destinos
    .filter((d) => d.marcador && d.cambios > 0)
    .map((d) => `## ${d.titulo}\n\n${d.md.trim()}`)
    .join('\n\n')
  return { cambios: destinos.reduce((suma, d) => suma + d.cambios, 0), md, destinos }
}

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** El codigo de por que no sirve el archivo pedido para la captura, o null si sirve: un .png de esta PC. */
export function codigoDeArchivo(ruta) {
  const texto = String(ruta ?? '')
  if (!/\.png$/i.test(texto)) return 'archivoSinPng'
  if (texto.includes('\u0000')) return 'archivoMalo'
  // Dos barras al principio es una carpeta de red: la captura no sale de esta PC.
  if (/^[\\/]{2}/.test(texto)) return 'archivoDeRed'
  return null
}

/** Lo mismo, dicho en castellano: por que no sirve el archivo, o null si sirve. */
export function problemaDeArchivo(ruta) {
  const codigo = codigoDeArchivo(ruta)
  return codigo ? falla(codigo).message : null
}

/** true si los bytes empiezan como un PNG. */
export function esPng(bytes) {
  return bytes.length >= FIRMA_PNG.length && FIRMA_PNG.every((b, i) => bytes[i] === b)
}
