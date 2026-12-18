// Lo que pide la linea de comandos, leido sin tocar la red ni el disco: que hay que hacer, con que
// direccion, en que idioma. Puro: src/cli.js es quien lo lleva a cabo.

import { parsearSitio, esSitioLocal } from './puente.js'
import { falla } from './errores.js'

// Los comandos de "desktop" en ingles y como se llaman en el comando de escritorio (src/escritorio.js).
const DESKTOP = Object.freeze({ list: 'listar', inject: 'inyectar', read: 'leer', screenshot: 'captura', close: 'cerrar' })
const OPCIONES_DESKTOP = Object.freeze({ '--port': '--puerto', '--title': '--titulo', '--file': '--archivo', '--login': '--ingreso', '--lang': '--idioma' })

const idiomaValido = (codigo) => (codigo === 'es' ? 'es' : 'en')

/**
 * El idioma que se pidio, aunque el resto del pedido no se entienda: sirve para decir el error en el
 * idioma de la persona. Mira --lang (o --idioma) y, si no esta, MARCADOR_LANG.
 */
export function idiomaPedido(argv, entorno = {}) {
  const i = argv.findIndex((parte) => parte === '--lang' || parte === '--idioma')
  return idiomaValido(i >= 0 ? argv[i + 1] : entorno.MARCADOR_LANG)
}

/** true si esa version de Node alcanza ("22.1.0", "v24.0.0"). */
export function versionDeNodeSirve(version, minimo = 22) {
  const mayor = Number.parseInt(String(version).replace(/^v/, ''), 10)
  return Number.isInteger(mayor) && mayor >= minimo
}

const DIRECCION_MAX = 2000

/** Lo que se pidio abrir, recortado para poder nombrarlo en un mensaje de error. */
export function direccionParaMostrar(texto) {
  const t = typeof texto === 'string' ? texto.replace(/\s+/g, ' ').trim() : ''
  return t.length > 120 ? t.slice(0, 120) + '...' : t
}

/**
 * La direccion completa de lo que se quiere marcar, o null si no es una pagina web. Sin esquema,
 * lo que corre en esta PC va por http y lo de afuera por https.
 */
export function direccionDe(texto) {
  const limpio = String(texto ?? '').trim()
  // Una direccion es corta y de un solo renglon: lo demas no se le pasa a un navegador ni se repite.
  if (!limpio || limpio.length > DIRECCION_MAX || /[\s\u0000-\u001f\u007f]/.test(limpio)) return null
  const conEsquema = /^[a-z][a-z0-9+.-]*:\/\//i.test(limpio)
  if (!conEsquema && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(limpio)) return null
  const host = conEsquema ? '' : limpio.split(/[/?#]/)[0]
  const completa = conEsquema ? limpio : `${esSitioLocal(host) ? 'http' : 'https'}://${limpio}`
  const sitio = parsearSitio(completa)
  if (!sitio) return null
  // "algo" suelto no es una direccion: hace falta un punto, o que sea de esta PC.
  if (!sitio.host.includes('.') && !esSitioLocal(sitio.host)) return null
  return completa
}

/** El valor de una opcion: lo que sigue, que no puede faltar ni ser otra opcion. */
function valorDe(argv, i) {
  const valor = argv[i + 1]
  if (valor === undefined || valor.startsWith('--')) throw falla('faltaValor', { clave: argv[i] })
  return valor
}

function leerDesktop(resto, entorno) {
  const [pedido, ...opciones] = resto
  let idioma = idiomaValido(entorno.MARCADOR_LANG)
  let dicho = entorno.MARCADOR_LANG === 'es'
  const salida = []
  for (let i = 0; i < opciones.length; i++) {
    const clave = Object.hasOwn(OPCIONES_DESKTOP, opciones[i]) ? OPCIONES_DESKTOP[opciones[i]] : opciones[i]
    if (clave === '--idioma') {
      idioma = idiomaValido(valorDe(opciones, i))
      dicho = true
      i++
      continue
    }
    salida.push(clave)
  }
  const comando = Object.hasOwn(DESKTOP, pedido) ? DESKTOP[pedido] : pedido
  if (!Object.values(DESKTOP).includes(comando)) {
    throw falla('comandoDesconocido', { comando: pedido, comandos: idioma === 'es' ? Object.values(DESKTOP) : Object.keys(DESKTOP) })
  }
  // El idioma viaja al comando de escritorio solo si alguien lo pidio: es el del marcador que se inyecta.
  return { tipo: 'desktop', argv: [comando, ...salida, ...(dicho ? ['--idioma', idioma] : [])], idioma }
}

function puertoDe(valor) {
  const puerto = Number(valor)
  if (!/^\d+$/.test(valor) || puerto < 1024 || puerto > 65535) throw falla('puertoMalo', { puerto: valor })
  return puerto
}

/** "marcador mcp": el servidor MCP. --port es el puerto del puente; --lang, el idioma de lo que contesta. */
function leerMcp(resto, entorno) {
  let idioma = idiomaValido(entorno.MARCADOR_LANG)
  let puerto = null
  for (let i = 0; i < resto.length; i++) {
    const parte = resto[i]
    if (parte === '--lang') idioma = idiomaValido(valorDe(resto, i++))
    else if (parte === '--port') puerto = puertoDe(valorDe(resto, i++))
    else throw falla('noEntiendo', { clave: parte })
  }
  return { tipo: 'mcp', puerto, idioma }
}

/** "marcador changes": lo marcado, para el agente. --wait espera a que la persona mande algo nuevo. */
function leerCambios(resto, entorno) {
  let idioma = idiomaValido(entorno.MARCADOR_LANG)
  let puerto = null
  let esperar = 0
  let json = false
  for (let i = 0; i < resto.length; i++) {
    const parte = resto[i]
    if (parte === '--json') json = true
    else if (parte === '--lang') idioma = idiomaValido(valorDe(resto, i++))
    else if (parte === '--port') puerto = puertoDe(valorDe(resto, i++))
    else if (parte === '--wait') {
      const valor = valorDe(resto, i++)
      esperar = Number(valor)
      if (!/^\d+$/.test(valor) || esperar < 1 || esperar > 50) throw falla('esperaMala', { valor })
    } else throw falla('noEntiendo', { clave: parte })
  }
  return { tipo: 'cambios', puerto, esperar, json, idioma }
}

/**
 * Que pide la linea de comandos. entorno son las variables de entorno (para MARCADOR_LANG).
 * Lanza un error con codigo si algo no se entiende.
 * @param {string[]} argv
 * @param {Record<string, string | undefined>} [entorno]
 * @returns {any}
 */
export function leerComando(argv, entorno = {}) {
  if (argv[0] === 'desktop') return leerDesktop(argv.slice(1), entorno)
  if (argv[0] === 'changes') return leerCambios(argv.slice(1), entorno)
  if (argv[0] === 'mcp') return leerMcp(argv.slice(1), entorno)
  let idioma = idiomaValido(entorno.MARCADOR_LANG)
  let puerto = null
  let abrirNavegador = true
  let puente = false
  let privado = false
  let navegador = ''
  let direccion = null
  let tipo = null
  for (let i = 0; i < argv.length; i++) {
    const parte = argv[i]
    if (parte === '--help' || parte === '-h' || (parte === 'help' && !direccion)) tipo = tipo || 'ayuda'
    else if (parte === '--version' || parte === '-v') tipo = tipo || 'version'
    else if (parte === '--no-open') abrirNavegador = false
    else if (parte === '--bridge') puente = true
    else if (parte === '--private') privado = true
    else if (parte === '--browser') navegador = valorDe(argv, i++)
    else if (parte === '--lang') idioma = idiomaValido(valorDe(argv, i++))
    else if (parte === '--port') {
      puerto = puertoDe(valorDe(argv, i++))
    } else if (parte.startsWith('-') || direccion) throw falla('noEntiendo', { clave: parte })
    else {
      direccion = direccionDe(parte)
      if (!direccion) throw falla('direccionMala', { direccion: direccionParaMostrar(parte) })
    }
  }
  if (tipo) return { tipo, idioma }
  if (!direccion) return { tipo: 'ayuda', idioma }
  // Sin abrir el navegador no hay pagina real que marcar: eso es siempre el puente.
  return { tipo: 'abrir', direccion, puerto, abrirNavegador, puente: puente || !abrirNavegador, privado, navegador, idioma }
}

/**
 * La direccion del puente que abre ese sitio. Un sitio de esta PC se abre con sus scripts, para poder
 * entrar. llave es la de esta sesion: sin ella el puente del comando no abre nada.
 */
export function urlParaAbrir(puerto, direccion, llave = '') {
  const sitio = parsearSitio(direccion)
  const local = Boolean(sitio && esSitioLocal(sitio.host))
  return `http://localhost:${puerto}/abrir?sitio=${encodeURIComponent(direccion)}${local ? '&scripts=si' : ''}${llave ? `&llave=${encodeURIComponent(llave)}` : ''}`
}

/**
 * El programa del sistema que abre una direccion en el navegador, con sus argumentos. Se lanza sin
 * consola de por medio: la direccion va como un argumento, nunca dentro de una linea de comandos.
 */
export function comandoParaAbrir(plataforma, url) {
  if (plataforma === 'win32') return { comando: 'rundll32', args: ['url.dll,FileProtocolHandler', url] }
  if (plataforma === 'darwin') return { comando: 'open', args: [url] }
  return { comando: 'xdg-open', args: [url] }
}
