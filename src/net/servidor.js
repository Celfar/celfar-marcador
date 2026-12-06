// Capa de entrega: recibe los pedidos del navegador y delega en core/puente.js.
// Tres cosas: la pagina de inicio y los archivos del marcador, /abrir, y el proxy /s/...
// Para un sitio que corre en la PC (modo con ingreso) ademas reenvia las rutas de la raiz.

import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import {
  parsearSitio,
  prefijoDe,
  parsearRutaProxy,
  reescribirUrl,
  reescribirHtml,
  reescribirCss,
  cabecerasLimpias,
  esHtml,
  esCss,
  paginaDeAviso,
  esSitioLocal,
  cabecerasDeIda,
  cookiesDeVuelta,
} from '../core/puente.js'

const NOMBRE_DE_COOKIE = /^[\w!#$%&'*+.^`|~-]+$/

/**
 * Crea el servidor. raiz es la carpeta del proyecto (para servir marcador/ y src/core/).
 * fetchFn se puede reemplazar en los tests.
 */
export function crearServidor({ config, raiz, fetchFn = globalThis.fetch, log = () => {} }) {
  const carpetaMarcador = path.join(raiz, 'marcador')
  const carpetaCore = path.join(raiz, 'src', 'core')
  // Las cookies del puente: nunca viajan al sitio y el sitio no puede pisarlas.
  const cookiesPropias = [config.cookieScripts, config.cookieSitio]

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

  function leerCookie(req, nombre) {
    const crudo = req.headers.cookie || ''
    for (const parte of crudo.split(';')) {
      const [k, ...v] = parte.trim().split('=')
      if (k === nombre) return v.join('=')
    }
    return ''
  }

  function nombresDeCookies(req) {
    const nombres = []
    for (const parte of (req.headers.cookie || '').split(';')) {
      const nombre = parte.split('=')[0].trim()
      if (NOMBRE_DE_COOKIE.test(nombre) && !nombres.includes(nombre)) nombres.push(nombre)
    }
    return nombres
  }

  /**
   * El sitio de la PC que quedo abierto (cookie marcador_sitio), o null.
   * A la cookie no se le cree: tiene que ser un origen exacto y de la propia PC.
   */
  function sitioRecordado(req) {
    if (!config.modoIngreso) return null
    let valor
    try {
      valor = decodeURIComponent(leerCookie(req, config.cookieSitio))
    } catch {
      return null
    }
    if (!/^https?:\/\//.test(valor)) return null
    const sitio = parsearSitio(valor)
    if (!sitio || !esSitioLocal(sitio.host)) return null
    if (`${sitio.esquema}://${sitio.host}` !== valor) return null
    return { esquema: sitio.esquema, host: sitio.host }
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

  /** destino es { esquema, host, ruta } y busqueda lo que viene despues del signo de pregunta. */
  async function proxy(req, res, destino, busqueda) {
    // Modo con ingreso: solo para el sitio de la PC que esta abierto. Para cualquier otro, solo mirar.
    const abierto = sitioRecordado(req)
    const conIngreso = !!abierto && abierto.esquema === destino.esquema && abierto.host === destino.host.toLowerCase()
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
    const origen = `${destino.esquema}://${destino.host}`
    const ctx = {
      esquema: destino.esquema,
      host: destino.host,
      prefijoSitio: config.prefijoSitio,
      prefijoMarcador: config.prefijoMarcador,
      sitioOriginal: origen,
      conScripts: leerCookie(req, config.cookieScripts) === '1',
      conIngreso,
    }
    const objetivo = `${origen}${destino.ruta}${busqueda}`
    const init = {
      method: req.method,
      redirect: 'manual',
      signal: AbortSignal.timeout(config.timeoutMs),
      headers: cabecerasDeIda(req.headers, { local: conIngreso, origen, cookiesPropias }),
    }
    if (cuerpo && cuerpo.length) init.body = cuerpo
    let respuesta
    try {
      respuesta = await fetchFn(objetivo, init)
    } catch (e) {
      log('sitio no responde', objetivo, e?.name || '')
      return responderHtml(res, 502, paginaDeAviso('La direccion no responde', `No se pudo cargar ${objetivo}. Revisa la direccion, o si el sitio esta en tu PC, que este corriendo.`))
    }

    const cabeceras = cabecerasLimpias(respuesta.headers)
    if (conIngreso) {
      const cookies = cookiesDeVuelta(respuesta.headers.getSetCookie?.() || [], cookiesPropias)
      if (cookies.length) cabeceras['set-cookie'] = cookies
    }
    const ubicacion = respuesta.headers.get('location')
    if (ubicacion && respuesta.status >= 300 && respuesta.status < 400) {
      let nueva
      try {
        const abs = new URL(ubicacion, objetivo)
        nueva = abs.host.toLowerCase() === destino.host.toLowerCase()
          ? reescribirUrl(abs.href, ctx)
          : `${prefijoDe(abs.protocol.slice(0, -1), abs.host, config.prefijoSitio)}${abs.pathname}${abs.search}`
      } catch {
        nueva = '/'
      }
      res.writeHead(302, { ...cabeceras, location: nueva })
      return res.end()
    }

    const tipo = respuesta.headers.get('content-type') || ''
    if (esHtml(tipo)) {
      const html = await respuesta.text()
      cabeceras['content-type'] = 'text/html; charset=utf-8'
      res.writeHead(respuesta.status, cabeceras)
      return res.end(reescribirHtml(html, ctx))
    }
    if (esCss(tipo)) {
      const css = await respuesta.text()
      cabeceras['content-type'] = 'text/css; charset=utf-8'
      res.writeHead(respuesta.status, cabeceras)
      return res.end(reescribirCss(css, ctx))
    }
    res.writeHead(respuesta.status, cabeceras)
    if (!respuesta.body || req.method === 'HEAD') return res.end()
    Readable.fromWeb(respuesta.body).pipe(res)
  }

  /** Las cookies que deja /abrir: los scripts, el sitio de la PC abierto y el vencimiento de las del anterior. */
  function cookiesDeAbrir(req, sitio, conScripts) {
    const cookies = [`${config.cookieScripts}=${conScripts ? '1' : '0'}; Path=/; SameSite=Lax`]
    if (!config.modoIngreso) return cookies
    const nuevo = esSitioLocal(sitio.host) ? `${sitio.esquema}://${sitio.host}` : ''
    const recordado = sitioRecordado(req)
    const anterior = recordado ? `${recordado.esquema}://${recordado.host}` : ''
    cookies.push(nuevo
      ? `${config.cookieSitio}=${encodeURIComponent(nuevo)}; Path=/; SameSite=Lax`
      : `${config.cookieSitio}=; Path=/; Max-Age=0`)
    // Al cambiar de sitio se vencen las cookies que dejo el anterior: las de dos sitios no se mezclan.
    if (nuevo !== anterior) {
      for (const nombre of nombresDeCookies(req)) {
        if (!cookiesPropias.includes(nombre)) cookies.push(`${nombre}=; Path=/; Max-Age=0`)
      }
    }
    return cookies
  }

  async function manejar(req, res) {
    const host = req.headers.host || ''
    if (!config.hostsPermitidos.includes(host)) {
      return responderHtml(res, 403, paginaDeAviso('Solo desde esta PC', 'El puente solo atiende a 127.0.0.1.'))
    }
    const url = new URL(req.url, `http://${host}`)
    const pm = config.prefijoMarcador

    if (url.pathname === '/') return servirArchivo(res, carpetaMarcador, 'inicio.html')

    if (url.pathname === '/abrir') {
      const sitio = parsearSitio(url.searchParams.get('sitio') || '')
      if (!sitio) {
        return responderHtml(res, 400, paginaDeAviso('Esa direccion no sirve', 'Tiene que empezar con http:// o https://, por ejemplo https://celfar.com.ar o http://localhost:8816.'))
      }
      const conScripts = url.searchParams.get('scripts') === 'si'
      res.writeHead(302, {
        location: prefijoDe(sitio.esquema, sitio.host, config.prefijoSitio) + sitio.ruta + sitio.busqueda,
        'set-cookie': cookiesDeAbrir(req, sitio, conScripts),
        'cache-control': 'no-store',
      })
      return res.end()
    }

    if (url.pathname.startsWith(pm + '/core/')) {
      return servirArchivo(res, carpetaCore, url.pathname.slice(pm.length + '/core/'.length))
    }
    if (url.pathname.startsWith(pm + '/')) {
      return servirArchivo(res, carpetaMarcador, url.pathname.slice(pm.length + 1))
    }
    if (url.pathname.startsWith(config.prefijoSitio + '/')) {
      const destino = parsearRutaProxy(url.pathname, config.prefijoSitio)
      if (!destino) return responderHtml(res, 404, paginaDeAviso('No existe', 'Esa ruta no es del puente.'))
      return proxy(req, res, destino, url.search)
    }

    // Una ruta sin prefijo (/api/..., /favicon.ico): solo se sabe de quien es si hay un sitio de la PC abierto.
    const abierto = sitioRecordado(req)
    if (abierto) return proxy(req, res, { ...abierto, ruta: url.pathname }, url.search)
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
