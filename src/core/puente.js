// Logica pura del puente: entender direcciones, reescribir HTML y CSS para que la copia del
// sitio se sirva desde el puente, limpiar cabeceras y armar las paginas de aviso.
// No toca la red ni el disco: se prueba entero con node --test.

import { ES } from './idioma/es.js'

const ESQUEMAS = new Set(['http:', 'https:'])

/** Interpreta la direccion que se pego. Devuelve null si no es http ni https. */
export function parsearSitio(texto) {
  if (typeof texto !== 'string') return null
  let limpio = texto.trim()
  if (!limpio) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(limpio)) limpio = 'https://' + limpio
  let url
  try {
    url = new URL(limpio)
  } catch {
    return null
  }
  if (!ESQUEMAS.has(url.protocol) || !url.hostname) return null
  return {
    esquema: url.protocol.slice(0, -1),
    host: url.host,
    ruta: url.pathname || '/',
    busqueda: url.search || '',
    origen: url.origin,
  }
}

/** /s/https/celfar.com.ar */
export function prefijoDe(esquema, host, prefijoSitio = '/s') {
  return `${prefijoSitio}/${esquema}/${host}`
}

/** De /s/https/celfar.com.ar/proyectos a { esquema, host, ruta }. null si no es una ruta del puente. */
export function parsearRutaProxy(pathname, prefijoSitio = '/s') {
  if (!pathname.startsWith(prefijoSitio + '/')) return null
  const resto = pathname.slice(prefijoSitio.length + 1)
  const m = /^(https?)\/([^/]+)(\/.*)?$/.exec(resto)
  if (!m) return null
  return { esquema: m[1], host: m[2], ruta: m[3] || '/' }
}

const SIN_TOCAR = /^(#|data:|mailto:|tel:|javascript:|blob:|about:)/i

/**
 * Reescribe una sola direccion encontrada en la pagina para que apunte al puente cuando es del
 * mismo sitio. Las relativas quedan igual (resuelven bajo el prefijo). Las de otros dominios
 * quedan igual (se cargan directo).
 */
export function reescribirUrl(valor, ctx) {
  if (typeof valor !== 'string') return valor
  const v = valor.trim()
  if (!v || SIN_TOCAR.test(v)) return valor
  const prefijo = prefijoDe(ctx.esquema, ctx.host, ctx.prefijoSitio)
  if (v.startsWith('//')) {
    const resto = v.slice(2)
    const barra = resto.indexOf('/')
    const host = barra === -1 ? resto : resto.slice(0, barra)
    if (host.toLowerCase() !== ctx.host.toLowerCase()) return valor
    return prefijo + (barra === -1 ? '/' : resto.slice(barra))
  }
  if (v.startsWith('/')) return prefijo + v
  const abs = /^(https?):\/\/([^/?#]+)([/?#].*)?$/i.exec(v)
  if (abs) {
    if (abs[2].toLowerCase() !== ctx.host.toLowerCase()) return valor
    let resto = abs[3] || '/'
    if (!resto.startsWith('/')) resto = '/' + resto
    return prefijoDe(abs[1].toLowerCase(), ctx.host, ctx.prefijoSitio) + resto
  }
  return valor
}

const URL_CSS = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi
const IMPORT_CSS = /@import\s+(['"])([^'"]+)\1/gi

/** Reescribe las direcciones de un CSS: las de url(...) y las de los import. */
export function reescribirCss(css, ctx) {
  return css
    .replace(URL_CSS, (m, q, u) => `url(${q}${reescribirUrl(u, ctx)}${q})`)
    .replace(IMPORT_CSS, (m, q, u) => `@import ${q}${reescribirUrl(u, ctx)}${q}`)
}

const META_CSP = /<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi
// Las marcas con las que el puente le habla al marcador: si la pagina trae las suyas, se sacan.
const META_MARCADOR = /<meta\b[^>]*\bname\s*=\s*["']?marcador-[^>]*>/gi
const DOCTYPE = /^\s*<!doctype[^>]*>/i
const SCRIPTS = /<script\b[^>]*>[\s\S]*?<\/script\s*>|<script\b[^>]*\/>/gi
const HANDLERS = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi
const NOSCRIPT = /<\/?noscript\b[^>]*>/gi
const INTEGRIDAD = /\s+integrity\s*=\s*(?:"[^"]*"|'[^']*')/gi
const ATRIBUTOS_URL = /\b(href|src|poster|action|data-src|data-href|data-bg)(\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi
const SRCSET = /\b(srcset|imagesrcset)(\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi

function reescribirSrcset(valor, ctx) {
  return valor
    .split(',')
    .map((candidato) => {
      const partes = candidato.trim().split(/\s+/)
      if (!partes[0]) return candidato
      partes[0] = reescribirUrl(partes[0], ctx)
      return partes.join(' ')
    })
    .join(', ')
}

function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Deja la pagina lista para marcarla: sin CSP, con las direcciones del sitio apuntando al puente,
 * con el marcador cargado y, salvo que se pida lo contrario, sin los scripts del sitio.
 * ctx: { esquema, host, prefijoSitio, prefijoMarcador, sitioOriginal, conScripts, conIngreso }
 */
export function reescribirHtml(html, ctx) {
  let salida = html.replace(META_CSP, '').replace(META_MARCADOR, '')
  if (!ctx.conScripts) {
    salida = salida.replace(SCRIPTS, '').replace(HANDLERS, '').replace(NOSCRIPT, '')
  }
  salida = salida.replace(INTEGRIDAD, '')
  salida = salida.replace(ATRIBUTOS_URL, (m, attr, eq, d, s) => {
    const q = d !== undefined ? '"' : "'"
    return `${attr}${eq}${q}${reescribirUrl(d ?? s, ctx)}${q}`
  })
  salida = salida.replace(SRCSET, (m, attr, eq, d, s) => {
    const q = d !== undefined ? '"' : "'"
    return `${attr}${eq}${q}${reescribirSrcset(d ?? s, ctx)}${q}`
  })
  salida = reescribirCss(salida, ctx)

  const pm = ctx.prefijoMarcador || '/_marcador'
  const cabeza =
    `<meta name="marcador-sitio" content="${escaparHtml(ctx.sitioOriginal || '')}">` +
    `<link rel="stylesheet" href="${pm}/marcador.css">` +
    `<meta name="marcador-scripts" content="${ctx.conScripts ? '1' : '0'}">` +
    `<meta name="marcador-ingreso" content="${ctx.conIngreso ? '1' : '0'}">` +
    `<meta name="marcador-idioma" content="${ctx.idioma === 'es' ? 'es' : 'en'}">` +
    // Con un comando escuchando, la clave con la que el marcador le entrega los cambios.
    (ctx.clave ? `<meta name="marcador-clave" content="${escaparHtml(ctx.clave)}">` : '')
  const cuerpo = `<script type="module" src="${pm}/marcador.js"></script>`

  // Las marcas van primero que todo (despues del doctype) y el marcador al final de todo: asi nada de
  // lo que traiga la pagina (un comentario abierto, unas marcas propias) las puede tapar ni adelantarse.
  const doctype = DOCTYPE.exec(salida)
  salida = doctype ? doctype[0] + cabeza + salida.slice(doctype[0].length) : cabeza + salida
  return salida + cuerpo
}

// De un sitio de afuera pasan solo estas: lo demas (pedir usuario y clave para el puente, recargar a
// otro lado, permisos entre origenes) no hace falta para mirar una pagina.
const CABECERAS_DE_AFUERA = new Set(['content-type', 'content-language', 'content-disposition', 'x-content-type-options'])

// A un sitio de la PC (modo con ingreso) se le cree mas: pasa todo menos lo que bloquea o confunde.
const CABECERAS_FUERA = new Set([
  'service-worker-allowed',
  'clear-site-data',
  'www-authenticate',
  'refresh',
  'access-control-allow-origin',
  'access-control-allow-credentials',
  'content-security-policy',
  'content-security-policy-report-only',
  'x-frame-options',
  'content-length',
  'content-encoding',
  'transfer-encoding',
  'set-cookie',
  'strict-transport-security',
  'cross-origin-opener-policy',
  'cross-origin-embedder-policy',
  'cross-origin-resource-policy',
  'report-to',
  'reporting-endpoints',
  'nel',
  'link',
  'cache-control',
  'expires',
  'etag',
  'last-modified',
  'alt-svc',
  'connection',
  'keep-alive',
])

/**
 * Cabeceras que se le pasan al navegador. De un sitio de afuera, solo una lista corta. De un sitio de la
 * PC (local: true), las suyas menos las que bloquean o confunden.
 */
export function cabecerasLimpias(entradas, { local = false } = {}) {
  const salida = { 'cache-control': 'no-store' }
  for (const [nombre, valor] of entradas) {
    const n = nombre.toLowerCase()
    // El nombre lo elige el sitio: uno que no es de cabecera sino del objeto no se copia.
    if (n === '__proto__' || n === 'constructor' || n === 'prototype') continue
    if (local ? CABECERAS_FUERA.has(n) : !CABECERAS_DE_AFUERA.has(n)) continue
    salida[n] = valor
  }
  return salida
}

/**
 * La politica que apaga de verdad los scripts del sitio: solo corre lo que sale de la carpeta del
 * marcador. Frena scripts en linea, handlers, direcciones javascript: y un base que cambie las rutas.
 */
export function politicaSinScripts(hostDelPuente, prefijoMarcador = '/_marcador') {
  return `script-src http://${hostDelPuente}${prefijoMarcador}/; object-src 'none'; base-uri 'none'`
}

// Para lo que no es una pagina cuando el sitio se mira sin scripts: si el navegador lo abre como
// documento (un SVG o un XML en un marco), no corre nada y queda encerrado.
export const POLITICA_DE_RECURSO = "script-src 'none'; object-src 'none'; base-uri 'none'; sandbox"

export function esHtml(tipo) {
  return /^\s*text\/html\b/i.test(tipo || '')
}

export function esCss(tipo) {
  return /^\s*text\/css\b/i.test(tipo || '')
}

function cabezaDePagina(titulo, t) {
  return `<!doctype html>
<html lang="${escaparHtml(t.lang)}"><head><meta charset="utf-8"><title>${escaparHtml(titulo)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/_marcador/inicio.css"></head>`
}

const marcaDePagina = (t) => `<p class="marca"><span class="hex" aria-hidden="true"></span> ${escaparHtml(t.marca)}</p>`

/**
 * Pagina de aviso del puente (direccion que no responde, metodo no permitido, etc.). textos es la
 * parte `puente` del idioma (lang, marca, volver).
 */
export function paginaDeAviso(titulo, texto, { volver = '/', textos = ES.puente } = {}) {
  return `${cabezaDePagina(titulo, textos)}
<body class="aviso"><main class="tarjeta">
${marcaDePagina(textos)}
<h1>${escaparHtml(titulo)}</h1>
<p>${escaparHtml(texto)}</p>
<p><a href="${escaparHtml(volver)}">${escaparHtml(textos.volver)}</a></p>
</main></body></html>`
}

/** La pagina de inicio del puente: donde se pega la direccion que se quiere marcar. */
export function paginaDeInicio(textos = ES.puente, { llave = '' } = {}) {
  const t = textos.inicio
  const campoLlave = llave ? `\n<input type="hidden" name="llave" value="${escaparHtml(llave)}">` : ''
  return `${cabezaDePagina(textos.marca, textos)}
<body><main class="tarjeta">
${marcaDePagina(textos)}
<h1>${escaparHtml(t.titulo)}</h1>
<p>${escaparHtml(t.texto)}</p>
<form action="/abrir" method="get">${campoLlave}
<label for="sitio">${escaparHtml(t.direccion)}</label>
<input id="sitio" name="sitio" type="text" inputmode="url" placeholder="${escaparHtml(t.ejemplo)}" autofocus required>
<label class="opcion"><input type="checkbox" name="scripts" value="si"> ${escaparHtml(t.conScripts)}</label>
<button type="submit">${escaparHtml(t.abrir)}</button>
</form>
<p class="pie">${escaparHtml(t.pie)}</p>
</main></body></html>`
}

// Etapa 3: sitios que corren en la PC (modo con ingreso)

const SITIO_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i

/** true solo si el host es la propia PC (localhost, 127.0.0.1 o [::1], con o sin puerto). */
export function esSitioLocal(host) {
  return typeof host === 'string' && SITIO_LOCAL.test(host)
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

/** true si la direccion IP es de la propia PC o de una red privada (no es un sitio publico). */
export function esDireccionPrivada(ip) {
  const texto = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '')
  const m = IPV4.exec(texto.startsWith('::ffff:') ? texto.slice(7) : texto)
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])]
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
  }
  if (!texto.includes(':')) return false
  return texto === '::' || texto === '::1' || texto.startsWith('fc') || texto.startsWith('fd') || /^fe[89ab]/.test(texto)
}

/** true si el host (con o sin puerto) es la propia PC, un nombre .localhost o una IP privada escrita a mano. */
export function esHostPrivado(host) {
  const texto = String(host || '').toLowerCase()
  const nombre = texto.startsWith('[') ? texto.slice(1, texto.indexOf(']')) : texto.replace(/:\d{1,5}$/, '')
  if (!nombre) return true
  return nombre === 'localhost' || nombre.endsWith('.localhost') || esDireccionPrivada(nombre)
}

function cookieSinLasPropias(crudo, propias) {
  return String(crudo || '').split(';').map((p) => p.trim())
    .filter((p) => p && !propias.includes(p.split('=')[0].trim())).join('; ')
}

/**
 * Cabeceras con las que el puente le pide al sitio. A un sitio de afuera van solo tres, como siempre.
 * A un sitio de la PC (local) ademas viajan el tipo del cuerpo, la cookie del sitio (sin las del puente)
 * y, si el navegador los mando, el origen y el referer del propio sitio.
 */
export function cabecerasDeIda(entrantes, { local = false, origen = '', cookiesPropias = [] } = {}) {
  const e = entrantes || {}
  const salida = {
    'user-agent': e['user-agent'] || 'Celfar-Marcador',
    accept: e.accept || '*/*',
    'accept-language': e['accept-language'] || 'es-AR,es',
  }
  if (!local) return salida
  if (e['content-type']) salida['content-type'] = e['content-type']
  const cookie = cookieSinLasPropias(e.cookie, cookiesPropias)
  if (cookie) salida.cookie = cookie
  if (e.origin) salida.origin = origen
  if (e.referer) salida.referer = origen + '/'
  return salida
}

/**
 * Las cookies que el sitio de la PC quiere dejar, listas para el navegador: sin Domain (quedan a
 * nombre del puente) y sin las que se llaman como las del puente (el sitio no puede pisarlas).
 */
export function cookiesDeVuelta(lista, cookiesPropias = []) {
  const salida = []
  for (const cruda of lista || []) {
    const partes = String(cruda).split(';').map((p) => p.trim()).filter(Boolean)
    if (!partes.length) continue
    const nombre = partes[0].split('=')[0].trim()
    if (!nombre || cookiesPropias.includes(nombre)) continue
    salida.push(partes.filter((p, i) => i === 0 || !/^domain\s*=/i.test(p)).join('; '))
  }
  return salida
}
