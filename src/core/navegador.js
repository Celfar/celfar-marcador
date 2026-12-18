// Modo navegador: el comando abre Chrome, Edge o Brave con un perfil temporal y mete el marcador en
// la pagina real por el puerto de depuracion (lo mismo que se hace con un programa Electron).
// Aca esta lo que se puede decidir sin tocar la PC: donde buscar el navegador, con que argumentos
// se lanza, que se evalua en cada pagina y como se guardan los cambios que la pagina va avisando.

// El marcador corre en un mundo aislado con este nombre: los scripts de la pagina no lo ven ni lo tocan.
export const MUNDO = 'marcador'
// La funcion por la que el marcador le avisa sus cambios al comando. Existe solo en ese mundo.
export const AVISO = '__marcadorAvisar'
// Tope de lo que se acepta en un aviso: la lista de cambios de una pagina no pasa de esto.
const AVISO_MAX = 2 * 1024 * 1024

const WINDOWS = [
  ['PROGRAMFILES', 'Google/Chrome/Application/chrome.exe'],
  ['PROGRAMFILES(X86)', 'Google/Chrome/Application/chrome.exe'],
  ['LOCALAPPDATA', 'Google/Chrome/Application/chrome.exe'],
  ['PROGRAMFILES(X86)', 'Microsoft/Edge/Application/msedge.exe'],
  ['PROGRAMFILES', 'Microsoft/Edge/Application/msedge.exe'],
  ['PROGRAMFILES', 'BraveSoftware/Brave-Browser/Application/brave.exe'],
  ['PROGRAMFILES(X86)', 'BraveSoftware/Brave-Browser/Application/brave.exe'],
  ['LOCALAPPDATA', 'BraveSoftware/Brave-Browser/Application/brave.exe'],
]
const MAC = [
  'Google Chrome.app/Contents/MacOS/Google Chrome',
  'Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'Brave Browser.app/Contents/MacOS/Brave Browser',
  'Chromium.app/Contents/MacOS/Chromium',
]
const LINUX = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable', 'brave-browser']

/** El valor de una variable de entorno sin importar mayusculas (en Windows vienen de cualquier forma). */
function variable(entorno, nombre) {
  const clave = Object.keys(entorno).find((k) => k.toUpperCase() === nombre)
  return clave ? String(entorno[clave] || '') : ''
}

/**
 * Donde puede estar un navegador que sirva, en orden de preferencia. Si se eligio uno a mano
 * (--browser o MARCADOR_BROWSER), solo ese. Las rutas no se comprueban aca: eso lo hace quien lanza.
 * @param {string} plataforma process.platform
 * @param {Record<string, string | undefined>} entorno process.env
 * @param {string} [elegido]
 * @returns {string[]}
 */
export function candidatosDeNavegador(plataforma, entorno, elegido = '') {
  const aMano = String(elegido || variable(entorno, 'MARCADOR_BROWSER')).trim()
  if (aMano) return [aMano]
  if (plataforma === 'win32') {
    return WINDOWS.map(([base, resto]) => [variable(entorno, base), resto]).filter(([base]) => base).map(([base, resto]) => `${base.replace(/[\\/]+$/, '')}/${resto}`.replaceAll('/', '\\'))
  }
  if (plataforma === 'darwin') {
    const casa = variable(entorno, 'HOME')
    return [...MAC.map((r) => `/Applications/${r}`), ...(casa ? MAC.map((r) => `${casa}/Applications/${r}`) : [])]
  }
  const carpetas = variable(entorno, 'PATH').split(':').filter(Boolean)
  return LINUX.flatMap((nombre) => carpetas.map((c) => `${c.replace(/\/+$/, '')}/${nombre}`))
}

/**
 * Los argumentos con los que se lanza el navegador. Puerto 0: lo elige el navegador y lo deja escrito
 * en su carpeta de perfil, asi nunca choca con otro programa. El perfil es una carpeta nueva y vacia.
 */
export function argumentosDeNavegador(perfil, { sinVentana = false } = {}) {
  return [
    '--remote-debugging-port=0',
    `--user-data-dir=${perfil}`,
    '--no-first-run',
    '--no-default-browser-check',
    ...(sinVentana ? ['--headless=new', '--window-size=1280,900'] : []),
    'about:blank',
  ]
}

/** El puerto que eligio el navegador, leido de su archivo DevToolsActivePort. null si todavia no esta. */
export function leerPuertoActivo(texto) {
  const primera = String(texto ?? '').split(/\r?\n/)[0].trim()
  if (!/^\d{1,5}$/.test(primera)) return null
  const puerto = Number(primera)
  return puerto >= 1 && puerto <= 65535 ? puerto : null
}

/**
 * Lo que se evalua en cada documento nuevo, dentro del mundo aislado: espera a que la pagina tenga
 * cuerpo, deja la configuracion, engancha el aviso de cambios y recien ahi corre el marcador.
 * Solo en la pagina: en sus marcos no hace nada.
 */
export function expresionParaCadaPagina(config, codigo) {
  return `(() => {
  if (window.top !== window) return
  const arrancar = () => {
    if (window.__marcador) return
    window.__marcadorConfig = ${JSON.stringify(config)}
    window.__marcadorAlCambiar = (estado) => {
      if (typeof window[${JSON.stringify(AVISO)}] !== 'function') return false
      window[${JSON.stringify(AVISO)}](JSON.stringify(estado))
      return true
    }
${codigo}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar, { once: true })
  else arrancar()
})()`
}

const texto = (valor, tope) => (typeof valor === 'string' && valor.length <= tope ? valor : null)

/**
 * Lo que aviso el marcador, ya revisado: { cambios, md, json, pagina, sitio }. null si no tiene la
 * forma esperada o es mas grande de lo que puede ser una lista de cambios.
 */
export function leerAviso(carga) {
  if (typeof carga !== 'string' || carga.length > AVISO_MAX) return null
  let dato
  try {
    dato = JSON.parse(carga)
  } catch {
    return null
  }
  if (!dato || typeof dato !== 'object' || Array.isArray(dato)) return null
  const md = texto(dato.md, AVISO_MAX)
  const json = texto(dato.json, AVISO_MAX)
  if (!Number.isInteger(dato.cambios) || dato.cambios < 0 || md === null || json === null) return null
  return { cambios: dato.cambios, md, json, pagina: texto(dato.pagina, 2000) ?? '', sitio: texto(dato.sitio, 2000) ?? '' }
}

/**
 * El cuaderno del comando: guarda lo ultimo que aviso la pagina abierta y, cuando la pagina se
 * recarga o se va a otra, lo que tenia marcado la anterior. Asi una recarga no pierde la lista.
 */
export function crearCuaderno() {
  let actual = null
  let anteriores = []

  /** La pagina abierta aviso como quedo su lista (ya pasada por leerAviso). */
  function anotar(estado) {
    actual = estado
  }

  /** Empezo un documento nuevo: lo marcado en el anterior queda guardado. */
  function paginaNueva() {
    if (actual && actual.cambios > 0) anteriores.push(actual)
    actual = null
  }

  /** Todo lo marcado hasta ahora, de la pagina mas vieja a la abierta. */
  function leer() {
    const paginas = [...anteriores, ...(actual && actual.cambios > 0 ? [actual] : [])]
    return { cambios: paginas.reduce((suma, p) => suma + p.cambios, 0), md: paginas.map((p) => p.md.trim()).join('\n\n'), paginas }
  }

  /** Olvida todo (cuando lo marcado ya se entrego). */
  function vaciar() {
    actual = null
    anteriores = []
  }

  return { anotar, paginaNueva, leer, vaciar }
}
