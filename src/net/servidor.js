// Capa de entrega: recibe los pedidos del navegador y delega en core/puente.js.
// Tres cosas: la pagina de inicio y los archivos del marcador, /abrir, y el proxy /s/...
// Para un sitio que corre en la PC (modo con ingreso) ademas reenvia las rutas de la raiz.
//
// Reglas de seguridad (auditoria del 2026-12-10):
// - Que sitio esta abierto, y si corre con scripts, vive en la memoria del puente. No hay cookies del
//   puente: una pagina no puede cambiarlo.
// - Solo se sirve el sitio que se abrio con /abrir (y a donde ese sitio redirige, si es publico).
// - Dos origenes: el de control (inicio, /abrir, sitio de la PC con ingreso) y el de contenido (copias
//   de sitios de afuera). Lo que corre en una copia de afuera no llega a lo de control.
// - Al origen de control solo se entra escribiendo la direccion o desde sus propias paginas.

import http from 'node:http'
import { lookup } from 'node:dns/promises'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  parsearSitio,
  prefijoDe,
  parsearRutaProxy,
  reescribirUrl,
  reescribirHtml,
  reescribirCss,
  cabecerasLimpias,
  politicaSinScripts,
  esHtml,
  esCss,
  paginaDeAviso,
  esSitioLocal,
  esHostPrivado,
  esDireccionPrivada,
  cabecerasDeIda,
  cookiesDeVuelta,
} from '../core/puente.js'

const NOMBRE_DE_COOKIE = /^[\w!#$%&'*+.^`|~-]+$/
const LIMPIAR = '"cookies", "storage"'

/** Las direcciones IP de un nombre. Si no se puede saber, ninguna. */
async function resolverDns(nombre) {
  try {
    return (await lookup(nombre, { all: true })).map((d) => d.address)
  } catch {
    return []
  }
}

const origenDe = (esquema, host) => `${esquema}://${String(host).toLowerCase()}`

/**
 * Crea el servidor. raiz es la carpeta del proyecto (para servir marcador/ y src/core/).
 * fetchFn y resolver se pueden reemplazar en los tests.
 * @param {{ config: any, raiz: string, fetchFn?: typeof fetch, resolver?: (nombre: string) => Promise<string[]>, log?: (...datos: any[]) => void }} opciones
 */
export function crearServidor({ config, raiz, fetchFn = globalThis.fetch, resolver = resolverDns, log = () => {} }) {
  const carpetaMarcador = path.join(raiz, 'marcador')
  const carpetaCore = path.join(raiz, 'src', 'core')

  // Lo que esta abierto. principal es el origen que se pidio en /abrir; origenes suma a donde redirige.
  let abierto = { principal: '', esquema: '', host: '', local: false, scripts: false, origenes: new Set() }
  // El origen de contenido guarda cosas del sitio anterior hasta que se limpia con el siguiente documento.
  let limpiarContenido = false

  function responderHtml(res, estado, html) {
    res.writeHead(estado, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(html)
  }

  async function servirArchivo(res, carpeta, nombre) {
    const limpio = path.normalize(nombre).replace(/^(\.\.(\/|\\|$))+/, '')
    const completo = path.join(carpeta, limpio)
    if (!completo.startsWith(carpeta + path.sep) && completo !== carpeta) {
      return responderHtml(res, 404, paginaDeAviso('No existe', 'Ese archivo no es del marcador.'))
    }
    const tipo = config.tiposMime[path.extname(completo).toLowerCase()]
    if (!tipo) return responderHtml(res, 404, paginaDeAviso('No existe', 'Ese archivo no es del marcador.'))
    try {
      const datos = await readFile(completo)
      res.writeHead(200, { 'content-type': tipo, 'cache-control': 'no-store' })
      res.end(datos)
    } catch {
      responderHtml(res, 404, paginaDeAviso('No existe', 'Ese archivo no es del marcador.'))
    }
  }

  function nombresDeCookies(req) {
    const nombres = []
    for (const parte of (req.headers.cookie || '').split(';')) {
      const nombre = parte.split('=')[0].trim()
      if (NOMBRE_DE_COOKIE.test(nombre) && !nombres.includes(nombre)) nombres.push(nombre)
    }
    return nombres
  }

  /** Junta el cuerpo del pedido. Si pasa el tope devuelve null (lo termina de recibir sin guardarlo). */
  function leerCuerpo(req, tope) {
    return new Promise((resolve, reject) => {
      const partes = []
      let total = 0
      req.on('data', (parte) => {
        total += parte.length
        if (total <= tope) partes.push(parte)
        else partes.length = 0
      })
      req.on('end', () => resolve(total > tope ? null : Buffer.concat(partes)))
      req.on('error', reject)
    })
  }

  /** true si el host es de internet: ni la propia PC ni una red privada, tampoco despues de resolver el nombre. */
  async function esPublico(host) {
    if (esHostPrivado(host)) return false
    const nombre = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.replace(/:\d{1,5}$/, '')
    if (/^[\d.]+$/.test(nombre) || nombre.includes(':')) return true
    const direcciones = await resolver(nombre)
    return direcciones.length > 0 && !direcciones.some(esDireccionPrivada)
  }

  /** El texto de una respuesta, o null si pasa el tope. */
  async function leerTexto(respuesta) {
    if (Number(respuesta.headers.get('content-length')) > config.textoMaxBytes) return null
    const texto = await respuesta.text()
    return texto.length > config.textoMaxBytes ? null : texto
  }

  /**
   * destino es { esquema, host, ruta } y busqueda lo que viene despues del signo de pregunta.
   * conIngreso: el destino es el sitio de la PC que esta abierto (pasan cookies, cuerpos y metodos).
   */
  async function proxy(req, res, destino, busqueda, { conIngreso }) {
    const lectura = req.method === 'GET' || req.method === 'HEAD'
    if (!lectura && !conIngreso) {
      return responderHtml(res, 405, paginaDeAviso('Solo para mirar', 'El marcador no envia formularios ni cambia nada en el sitio real.'))
    }
    let cuerpo
    if (!lectura) {
      // El puente le cambia el origen al pedido, asi que antes revisa que venga de su propia pagina.
      if (req.headers.origin !== `http://${req.headers.host}`) {
        return responderHtml(res, 403, paginaDeAviso('Pedido de otro sitio', 'El puente solo envia lo que sale de la pagina abierta en el marcador.'))
      }
      cuerpo = await leerCuerpo(req, config.cuerpoMaxBytes)
      if (cuerpo === null) {
        return responderHtml(res, 413, paginaDeAviso('Demasiado grande', 'Eso que se quiso enviar es mas grande de lo que el puente deja pasar.'))
      }
    }
    const origen = origenDe(destino.esquema, destino.host)
    const ctx = {
      esquema: destino.esquema,
      host: destino.host,
      prefijoSitio: config.prefijoSitio,
      prefijoMarcador: config.prefijoMarcador,
      sitioOriginal: origen,
      conScripts: abierto.scripts,
      conIngreso,
    }
    const objetivo = `${origen}${destino.ruta}${busqueda}`
    /** @type {RequestInit} */
    const init = {
      method: req.method,
      redirect: 'manual',
      signal: AbortSignal.timeout(config.timeoutMs),
      headers: cabecerasDeIda(req.headers, { local: conIngreso, origen }),
    }
    if (cuerpo && cuerpo.length) init.body = cuerpo
    let respuesta
    try {
      respuesta = await fetchFn(objetivo, init)
    } catch (e) {
      log('sitio no responde', objetivo, e?.name || '')
      return responderHtml(res, 502, paginaDeAviso('La direccion no responde', `No se pudo cargar ${objetivo}. Revisa la direccion, o si el sitio esta en tu PC, que este corriendo.`))
    }

    const cabeceras = cabecerasLimpias(respuesta.headers, { local: conIngreso })
    if (conIngreso) {
      const cookies = cookiesDeVuelta(respuesta.headers.getSetCookie?.() || [])
      if (cookies.length) cabeceras['set-cookie'] = cookies
    }
    const ubicacion = respuesta.headers.get('location')
    if (ubicacion && respuesta.status >= 300 && respuesta.status < 400) {
      let abs
      try {
        abs = new URL(ubicacion, objetivo)
      } catch {
        res.writeHead(302, { ...cabeceras, location: '/' })
        return res.end()
      }
      if (abs.protocol !== 'http:' && abs.protocol !== 'https:') {
        return responderHtml(res, 502, paginaDeAviso('Redireccion que no se sigue', 'El sitio mando a una direccion que no es una pagina web.'))
      }
      const esquema = abs.protocol.slice(0, -1)
      if (origenDe(esquema, abs.host) === origen) {
        res.writeHead(302, { ...cabeceras, location: reescribirUrl(abs.href, ctx) })
        return res.end()
      }
      // A otro sitio: se sigue solo si es de internet. Asi una pagina no usa una redireccion para
      // llegar a otro programa de esta PC o de la red de la casa.
      if (!(await esPublico(abs.host))) {
        return responderHtml(res, 403, paginaDeAviso('Redireccion que no se sigue', 'El sitio quiso mandar a una direccion de esta PC o de la red local. Si la queres ver, abrila desde el inicio.'))
      }
      abierto.origenes.add(origenDe(esquema, abs.host))
      const rutaNueva = `${prefijoDe(esquema, abs.host, config.prefijoSitio)}${abs.pathname}${abs.search}`
      // Un sitio de afuera siempre se mira en el origen de contenido.
      res.writeHead(302, { ...cabeceras, location: `http://${config.hostContenido}${rutaNueva}` })
      return res.end()
    }

    const tipo = respuesta.headers.get('content-type') || ''
    if (esHtml(tipo) || esCss(tipo)) {
      const texto = await leerTexto(respuesta)
      if (texto === null) {
        return responderHtml(res, 502, paginaDeAviso('Demasiado grande', 'Esa pagina es mas grande de lo que el puente puede preparar.'))
      }
      if (esCss(tipo)) {
        cabeceras['content-type'] = 'text/css; charset=utf-8'
        res.writeHead(respuesta.status, cabeceras)
        return res.end(reescribirCss(texto, ctx))
      }
      cabeceras['content-type'] = 'text/html; charset=utf-8'
      // Sin scripts quiere decir sin scripts: lo que el filtro no saque, el navegador no lo corre.
      if (!ctx.conScripts) cabeceras['content-security-policy'] = politicaSinScripts(req.headers.host, config.prefijoMarcador)
      if (!conIngreso && limpiarContenido) {
        // Lo que guardo en el navegador el sitio anterior no le queda al siguiente.
        cabeceras['clear-site-data'] = LIMPIAR
        limpiarContenido = false
      }
      res.writeHead(respuesta.status, cabeceras)
      return res.end(reescribirHtml(texto, ctx))
    }
    res.writeHead(respuesta.status, cabeceras)
    if (!respuesta.body || req.method === 'HEAD') return res.end()
    // Si el sitio corta a mitad de camino (o vence el tiempo), se corta esta respuesta y nada mas.
    await pipeline(Readable.fromWeb(/** @type {any} */ (respuesta.body)), res).catch((e) => log('respuesta cortada', objetivo, e?.name || ''))
  }

  function abrir(req, res, url) {
    const sitio = parsearSitio(url.searchParams.get('sitio') || '')
    if (!sitio) {
      return responderHtml(res, 400, paginaDeAviso('Esa direccion no sirve', 'Tiene que empezar con http:// o https://, por ejemplo https://celfar.com.ar o http://localhost:8816.'))
    }
    const principal = origenDe(sitio.esquema, sitio.host)
    const cambio = principal !== abierto.principal
    abierto = {
      principal,
      esquema: sitio.esquema,
      host: sitio.host,
      local: config.modoIngreso && esSitioLocal(sitio.host),
      scripts: url.searchParams.get('scripts') === 'si',
      origenes: new Set([principal]),
    }
    const ruta = prefijoDe(sitio.esquema, sitio.host, config.prefijoSitio) + sitio.ruta + sitio.busqueda
    /** @type {Record<string, any>} */
    const cabeceras = {
      // El sitio de la PC se mira en el origen de control; uno de afuera, en el de contenido.
      location: abierto.local ? ruta : `http://${config.hostContenido}${ruta}`,
      'cache-control': 'no-store',
    }
    if (cambio) {
      // Al cambiar de sitio no queda nada del anterior: ni sus cookies ni lo que guardo en el navegador.
      limpiarContenido = true
      cabeceras['clear-site-data'] = LIMPIAR
      const vencidas = nombresDeCookies(req).map((nombre) => `${nombre}=; Path=/; Max-Age=0`)
      if (vencidas.length) cabeceras['set-cookie'] = vencidas
    }
    res.writeHead(302, cabeceras)
    return res.end()
  }

  async function manejar(req, res) {
    const host = req.headers.host || ''
    const enControl = host === config.hostControl
    if (!enControl && host !== config.hostContenido) {
      return responderHtml(res, 403, paginaDeAviso('Solo desde esta PC', 'El puente solo atiende a 127.0.0.1.'))
    }
    // Un service worker instalado desde una copia quedaria interceptando todo lo que se abra despues.
    if (req.headers['service-worker']) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      return res.end('El marcador no deja instalar service workers.')
    }
    const url = new URL(req.url, `http://${host}`)
    const pm = config.prefijoMarcador

    if (url.pathname.startsWith(pm + '/core/')) {
      return servirArchivo(res, carpetaCore, url.pathname.slice(pm.length + '/core/'.length))
    }
    if (url.pathname.startsWith(pm + '/')) {
      return servirArchivo(res, carpetaMarcador, url.pathname.slice(pm.length + 1))
    }

    const destino = url.pathname.startsWith(config.prefijoSitio + '/') ? parsearRutaProxy(url.pathname, config.prefijoSitio) : null
    if (url.pathname.startsWith(config.prefijoSitio + '/') && !destino) {
      return responderHtml(res, 404, paginaDeAviso('No existe', 'Esa ruta no es del puente.'))
    }
    const origenPedido = destino ? origenDe(destino.esquema, destino.host) : ''
    const esElLocalAbierto = abierto.local && origenPedido === abierto.principal

    if (!enControl) {
      // Origen de contenido: solo copias de sitios de afuera que esten abiertos.
      if (url.pathname === '/' || url.pathname === '/abrir') {
        res.writeHead(302, { location: `http://${config.hostControl}${req.url}`, 'cache-control': 'no-store' })
        return res.end()
      }
      if (destino && abierto.origenes.has(origenPedido) && !esElLocalAbierto) {
        return proxy(req, res, destino, url.search, { conIngreso: false })
      }
      return responderHtml(res, destino ? 403 : 404, paginaDeAviso('Ese sitio no esta abierto', 'El marcador solo muestra el sitio que abriste. Abrilo desde el inicio.', { volver: `http://${config.hostControl}/` }))
    }

    // Origen de control: lo que llega desde otro sitio (un enlace, una pagina que redirige) no entra.
    const desde = req.headers['sec-fetch-site']
    if (desde && desde !== 'same-origin' && desde !== 'none') {
      return responderHtml(res, 403, paginaDeAviso('Pedido de otro sitio', 'Al marcador se entra escribiendo su direccion, no desde otra pagina.'))
    }

    if (url.pathname === '/') return servirArchivo(res, carpetaMarcador, 'inicio.html')
    if (url.pathname === '/abrir') return abrir(req, res, url)

    if (destino) {
      if (esElLocalAbierto) return proxy(req, res, destino, url.search, { conIngreso: true })
      if (abierto.origenes.has(origenPedido)) {
        // Un sitio de afuera pedido en el origen de control: se lo manda al de contenido.
        res.writeHead(302, { location: `http://${config.hostContenido}${req.url}`, 'cache-control': 'no-store' })
        return res.end()
      }
      return responderHtml(res, 403, paginaDeAviso('Ese sitio no esta abierto', 'El marcador solo muestra el sitio que abriste. Abrilo desde el inicio.'))
    }

    // Una ruta sin prefijo (/api/..., /favicon.ico): solo se sabe de quien es si hay un sitio de la PC abierto.
    if (abierto.local) return proxy(req, res, { esquema: abierto.esquema, host: abierto.host, ruta: url.pathname }, url.search, { conIngreso: true })
    responderHtml(res, 404, paginaDeAviso('No existe', 'Esa ruta no es del puente. Abri un sitio desde el inicio.'))
  }

  return http.createServer((req, res) => {
    manejar(req, res).catch((e) => {
      log('error', e?.message || e)
      if (!res.headersSent) responderHtml(res, 500, paginaDeAviso('Algo fallo en el puente', 'Volve a intentar. Si sigue, cerra y volve a abrir el marcador.'))
      else res.end()
    })
  })
}
