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
//
// Reglas que sumo la auditoria del 2026-12-18 (el puente ahora recibe lo marcado):
// - Sin scripts, toda respuesta del sitio (no solo las paginas) sale con una politica que no deja
//   correr nada y con nosniff: un SVG o un XML abierto en un marco tambien es un documento.
// - Con un comando escuchando, /abrir pide la llave de esta sesion: un enlace de afuera no abre nada.
// - La clave con la que el marcador entrega los cambios se cambia cada vez que se abre un sitio.
// - Con soloLeer (el modo navegador) el puente no sirve paginas: solo entrega lo marcado.

import { randomUUID } from 'node:crypto'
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
  POLITICA_DE_RECURSO,
  esHtml,
  esCss,
  paginaDeAviso,
  paginaDeInicio,
  esSitioLocal,
  esHostPrivado,
  esDireccionPrivada,
  cabecerasDeIda,
  cookiesDeVuelta,
} from '../core/puente.js'
import { idiomaDe } from '../core/idioma/index.js'
import { leerAviso } from '../core/cuaderno.js'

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
 * Con un cuaderno (lo pasa el comando) el puente recibe del marcador lo que se va marcando y se lo
 * entrega a quien lo pida desde esta PC; clave es lo que el marcador tiene que mostrar para escribir.
 * llave, si viene, es lo que tiene que traer /abrir: la conocen el comando y la pagina de inicio.
 * @param {{ config: any, raiz: string, fetchFn?: typeof fetch, resolver?: (nombre: string) => Promise<string[]>, log?: (...datos: any[]) => void, cuaderno?: any, clave?: string, llave?: string }} opciones
 */
export function crearServidor({ config, raiz, fetchFn = globalThis.fetch, resolver = resolverDns, log = () => {}, cuaderno = null, clave = randomUUID(), llave = '' }) {
  // La clave de escritura dura lo que dura un sitio abierto: la pagina anterior no se la queda.
  let claveActual = clave
  const carpetaMarcador = path.join(raiz, 'marcador')
  const carpetaCore = path.join(raiz, 'src', 'core')

  // Lo que esta abierto. principal es el origen que se pidio en /abrir; origenes suma a donde redirige.
  let abierto = { principal: '', esquema: '', host: '', local: false, scripts: false, origenes: new Set() }
  // El origen de contenido guarda cosas del sitio anterior hasta que se limpia con el siguiente documento.
  let limpiarContenido = false

  // En que idioma habla el puente y el marcador que sirve: lo dice la configuracion.
  const idioma = idiomaDe(config.idioma)
  const textos = idioma.puente

  /** Un aviso del puente por su clave. dato completa el texto cuando hace falta (la direccion que no responde). */
  function aviso(clave, { dato = '', volver = '/' } = {}) {
    const [titulo, texto] = textos.avisos[clave]
    return paginaDeAviso(titulo, typeof texto === 'function' ? texto(dato) : texto, { volver, textos })
  }

  function responderHtml(res, estado, html) {
    res.writeHead(estado, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(html)
  }

  async function servirArchivo(res, carpeta, nombre) {
    const limpio = path.normalize(nombre).replace(/^(\.\.(\/|\\|$))+/, '')
    const completo = path.join(carpeta, limpio)
    if (!completo.startsWith(carpeta + path.sep) && completo !== carpeta) {
      return responderHtml(res, 404, aviso('archivoAjeno'))
    }
    const tipo = config.tiposMime[path.extname(completo).toLowerCase()]
    if (!tipo) return responderHtml(res, 404, aviso('archivoAjeno'))
    try {
      const datos = await readFile(completo)
      res.writeHead(200, { 'content-type': tipo, 'cache-control': 'no-store' })
      res.end(datos)
    } catch {
      responderHtml(res, 404, aviso('archivoAjeno'))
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
      return responderHtml(res, 405, aviso('soloMirar'))
    }
    let cuerpo
    if (!lectura) {
      // El puente le cambia el origen al pedido, asi que antes revisa que venga de su propia pagina.
      if (req.headers.origin !== `http://${req.headers.host}`) {
        return responderHtml(res, 403, aviso('otroSitio'))
      }
      cuerpo = await leerCuerpo(req, config.cuerpoMaxBytes)
      if (cuerpo === null) {
        return responderHtml(res, 413, aviso('cuerpoGrande'))
      }
    }
    const origen = origenDe(destino.esquema, destino.host)
    const ctx = {
      esquema: destino.esquema,
      host: destino.host,
      prefijoSitio: config.prefijoSitio,
      prefijoMarcador: config.prefijoMarcador,
      sitioOriginal: origen,
      idioma: idioma.codigo,
      clave: cuaderno ? claveActual : '',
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
      return responderHtml(res, 502, aviso('noResponde', { dato: objetivo }))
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
        return responderHtml(res, 502, aviso('redireccionRara'))
      }
      const esquema = abs.protocol.slice(0, -1)
      if (origenDe(esquema, abs.host) === origen) {
        res.writeHead(302, { ...cabeceras, location: reescribirUrl(abs.href, ctx) })
        return res.end()
      }
      // A otro sitio: se sigue solo si es de internet. Asi una pagina no usa una redireccion para
      // llegar a otro programa de esta PC o de la red de la casa.
      if (!(await esPublico(abs.host))) {
        return responderHtml(res, 403, aviso('redireccionLocal'))
      }
      abierto.origenes.add(origenDe(esquema, abs.host))
      const rutaNueva = `${prefijoDe(esquema, abs.host, config.prefijoSitio)}${abs.pathname}${abs.search}`
      // Un sitio de afuera siempre se mira en el origen de contenido.
      res.writeHead(302, { ...cabeceras, location: `http://${config.hostContenido}${rutaNueva}` })
      return res.end()
    }

    const tipo = respuesta.headers.get('content-type') || ''
    if (!ctx.conScripts) {
      // Sin scripts quiere decir sin scripts en todo lo que venga del sitio: un SVG, un XML o un archivo
      // sin tipo abiertos en un marco son documentos y correrian lo suyo. Las paginas llevan mas abajo
      // su propia politica, que deja pasar solo al marcador.
      cabeceras['content-security-policy'] = POLITICA_DE_RECURSO
      cabeceras['x-content-type-options'] = 'nosniff'
      if (!tipo.trim()) cabeceras['content-type'] = 'application/octet-stream'
    }
    if (esHtml(tipo) || esCss(tipo)) {
      const texto = await leerTexto(respuesta)
      if (texto === null) {
        return responderHtml(res, 502, aviso('paginaGrande'))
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
    // Con un comando escuchando, abrir un sitio es decidir que va a leer el agente: lo pide la persona
    // (el comando o la pagina de inicio, que traen la llave), no un enlace que llego de otro lado.
    if (llave && url.searchParams.get('llave') !== llave) {
      return responderHtml(res, 403, aviso('sinLlave'))
    }
    const sitio = parsearSitio(url.searchParams.get('sitio') || '')
    if (!sitio) {
      return responderHtml(res, 400, aviso('direccionMala'))
    }
    claveActual = randomUUID()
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

  function responderJson(res, estado, dato) {
    res.writeHead(estado, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    res.end(JSON.stringify(dato))
  }

  /**
   * Lo marcado. Escribe solo el marcador de la pagina abierta (mismo origen y con la clave). Lee solo
   * quien no es una pagina web: el comando "marcador changes", o la direccion escrita a mano.
   */
  async function cambios(req, res, url, enControl) {
    const desde = req.headers['sec-fetch-site']
    if (req.method === 'POST') {
      if (config.soloLeer || desde !== 'same-origin' || req.headers['x-marcador-clave'] !== claveActual) return responderJson(res, 403, { error: 'no' })
      let cuerpo
      try {
        cuerpo = await leerCuerpo(req, config.avisoMaxBytes)
      } catch {
        return responderJson(res, 413, { error: 'grande' })
      }
      if (cuerpo === null) return responderJson(res, 413, { error: 'grande' })
      const estado = leerAviso(cuerpo.toString('utf8'))
      if (!estado) return responderJson(res, 400, { error: 'forma' })
      cuaderno.anotar(estado)
      return responderJson(res, 200, { ok: true })
    }
    if (req.method !== 'GET' || !enControl || (desde && desde !== 'none')) return responderJson(res, 403, { error: 'no' })
    // Con ?esperar=segundos&desde=numero se espera a que haya una tanda mas nueva que esa.
    const numero = Number(url.searchParams.get('desde')) || 0
    const limite = Date.now() + Math.min(Math.max(Number(url.searchParams.get('esperar')) || 0, 0), config.esperaMaxSegundos) * 1000
    while (Date.now() < limite && (cuaderno.leer().tanda?.numero ?? 0) <= numero && !res.destroyed) {
      await new Promise((listo) => { setTimeout(listo, 200) })
    }
    return responderJson(res, 200, { marcador: true, ...cuaderno.leer() })
  }

  async function manejar(req, res) {
    const host = req.headers.host || ''
    const enControl = host === config.hostControl
    if (!enControl && host !== config.hostContenido) {
      return responderHtml(res, 403, aviso('soloEstaPc'))
    }
    // Un service worker instalado desde una copia quedaria interceptando todo lo que se abra despues.
    if (req.headers['service-worker']) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      return res.end('El marcador no deja instalar service workers.')
    }
    const url = new URL(req.url, `http://${host}`)
    const pm = config.prefijoMarcador

    if (cuaderno && url.pathname === pm + '/cambios') return cambios(req, res, url, enControl)
    // En el modo navegador la pagina se marca en su propia ventana: el puente solo entrega lo marcado.
    if (config.soloLeer) return responderHtml(res, 404, aviso('soloCambios'))
    if (url.pathname.startsWith(pm + '/core/')) {
      return servirArchivo(res, carpetaCore, url.pathname.slice(pm.length + '/core/'.length))
    }
    if (url.pathname.startsWith(pm + '/')) {
      return servirArchivo(res, carpetaMarcador, url.pathname.slice(pm.length + 1))
    }

    const destino = url.pathname.startsWith(config.prefijoSitio + '/') ? parsearRutaProxy(url.pathname, config.prefijoSitio) : null
    if (url.pathname.startsWith(config.prefijoSitio + '/') && !destino) {
      return responderHtml(res, 404, aviso('rutaAjena'))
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
      return responderHtml(res, destino ? 403 : 404, aviso('sitioCerrado', { volver: `http://${config.hostControl}/` }))
    }

    // Origen de control: lo que llega desde otro sitio (un enlace, una pagina que redirige) no entra.
    const desde = req.headers['sec-fetch-site']
    if (desde && desde !== 'same-origin' && desde !== 'none') {
      return responderHtml(res, 403, aviso('entrarEscribiendo'))
    }

    if (url.pathname === '/') return responderHtml(res, 200, paginaDeInicio(textos, { llave }))
    if (url.pathname === '/abrir') return abrir(req, res, url)

    if (destino) {
      if (esElLocalAbierto) return proxy(req, res, destino, url.search, { conIngreso: true })
      if (abierto.origenes.has(origenPedido)) {
        // Un sitio de afuera pedido en el origen de control: se lo manda al de contenido.
        res.writeHead(302, { location: `http://${config.hostContenido}${req.url}`, 'cache-control': 'no-store' })
        return res.end()
      }
      return responderHtml(res, 403, aviso('sitioCerrado'))
    }

    // Una ruta sin prefijo (/api/..., /favicon.ico): solo se sabe de quien es si hay un sitio de la PC abierto.
    if (abierto.local) return proxy(req, res, { esquema: abierto.esquema, host: abierto.host, ruta: url.pathname }, url.search, { conIngreso: true })
    responderHtml(res, 404, aviso('rutaAjenaInicio'))
  }

  return http.createServer((req, res) => {
    manejar(req, res).catch((e) => {
      log('error', e?.message || e)
      if (!res.headersSent) responderHtml(res, 500, aviso('fallo'))
      else res.end()
    })
  })
}
