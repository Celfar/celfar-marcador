// Modo navegador: el comando abre Chrome, Edge o Brave con un perfil temporal y mete el marcador en
// la pagina real por el puerto de depuracion (lo mismo que se hace con un programa Electron).
// Aca esta lo que se puede decidir sin tocar la PC: donde buscar el navegador, con que argumentos
// se lanza y que se evalua en cada pagina. Lo que la pagina avisa se guarda en core/cuaderno.js.

// El marcador corre en un mundo aislado con este nombre: los scripts de la pagina no lo ven ni lo tocan.
export const MUNDO = 'marcador'
// La funcion por la que el marcador le avisa sus cambios al comando. Existe solo en ese mundo.
export const AVISO = '__marcadorAvisar'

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
    if (Object.prototype.hasOwnProperty.call(window, '__marcador') && window.__marcador) return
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
