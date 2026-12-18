// Graba la demo del README. Abre demo/index.html en un navegador sin ventana con el marcador puesto,
// hace siempre los mismos tres cambios con el mouse y el teclado de verdad, y saca un cuadro despues
// de cada paso (no graba en tiempo real: por eso sale igual todas las veces). Con los cuadros arma
// demo/marcador-demo.gif con ffmpeg. Si lo marcado no es lo que el guion espera, corta sin armar nada.
//
// Uso: node scripts/grabar-demo.mjs [--cuadros <carpeta>] [--sin-gif]
// Necesita Chrome, Edge o Brave, y ffmpeg en el PATH para el GIF.
//
// Para sacar las tomas de un video (mas lentas, mas nitidas y sin los carteles, que los pone el video):
//   node scripts/grabar-demo.mjs --cuadros <carpeta> --sin-gif --sin-carteles --lento 5 --escala 2
// --lento N multiplica los pasos de cada movimiento y lo que dura cada pausa; --escala N saca los
// cuadros a N veces el tamano. En la carpeta queda marcas.json con el cuadro donde empieza cada parte.

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { abrirNavegador } from '../src/net/navegador.js'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = path.join(RAIZ, 'demo')
const PUERTO = 5179
const ANCHO = 1000
const ALTO = 625
// 12,5 cuadros por segundo: 8 centesimas por cuadro, que es lo que un GIF puede decir exacto.
const CUADROS_POR_SEGUNDO = 12.5

const ESPERADO = [
  '1. Move the "Home" card before the "Starter" card.',
  '2. Change the text of the "Submit" button from "Submit" to "Start my plan".',
  '3. Note on the "Fresh beans at your door" heading: "make this bigger".',
]

const args = process.argv.slice(2)
const sinGif = args.includes('--sin-gif')
const sinCarteles = args.includes('--sin-carteles')
const numero = (opcion, porDefecto) => (args.includes(opcion) ? Math.max(1, Number(args[args.indexOf(opcion) + 1]) || porDefecto) : porDefecto)
const LENTO = numero('--lento', 1)
const ESCALA = numero('--escala', 1)
const carpetaPedida = args.includes('--cuadros') ? args[args.indexOf('--cuadros') + 1] : ''
const carpeta = carpetaPedida ? path.resolve(carpetaPedida) : mkdtempSync(path.join(tmpdir(), 'marcador-demo-'))
mkdirSync(carpeta, { recursive: true })

const pausa = (ms) => new Promise((listo) => { setTimeout(listo, ms) })

/** Sirve la carpeta demo/ (solo sus dos paginas) en esta PC. */
function servirDemo() {
  const paginas = { '/': 'index.html', '/after.html': 'after.html' }
  const servidor = http.createServer((req, res) => {
    const archivo = paginas[(req.url || '/').split('?')[0]]
    if (!archivo) {
      res.writeHead(404)
      return res.end()
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(readFileSync(path.join(DEMO, archivo)))
  })
  return new Promise((listo, fallo) => {
    servidor.once('error', fallo)
    servidor.listen(PUERTO, '127.0.0.1', () => listo(servidor))
  })
}

// Lo que se agrega a la pagina solo para grabar: el puntero (una captura no lo trae), el cartel de
// cada paso y la pantalla del agente. Nada de esto recibe clics.
const AYUDAS = `(() => {
  if (document.getElementById('demo-puntero')) return
  const estilo = document.createElement('style')
  estilo.textContent = '* { caret-color: transparent !important; }' +
    '#demo-puntero { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; width: 22px; height: 26px; }' +
    '#demo-cartel { position: fixed; left: 36px; bottom: 68px; z-index: 2147483647; pointer-events: none; background: #15161a; color: #fff; font: 600 15px/1.2 system-ui, sans-serif; padding: 9px 14px; border-radius: 8px; border-left: 5px solid #ffd23f; box-shadow: 0 4px 14px rgba(0,0,0,.25); }' +
    '#demo-agente { position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; background: #0f1115; color: #d7dae0; font: 16px/1.8 ui-monospace, Consolas, monospace; padding: 70px 56px 0; white-space: pre-wrap; }' +
    '#demo-agente b { color: #ffd23f; font-weight: 600; } #demo-agente i { color: #7ee787; font-style: normal; } #demo-agente u { color: #8b949e; text-decoration: none; }'
  document.head.append(estilo)
  document.documentElement.spellcheck = false
  const puntero = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  puntero.id = 'demo-puntero'
  puntero.setAttribute('viewBox', '0 0 22 26')
  puntero.innerHTML = '<path d="M2 1.5v19l5-4.6 3.3 7.6 3.2-1.4-3.3-7.5H17z" fill="#15161a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>'
  document.documentElement.append(puntero)
  const cartel = document.createElement('div')
  cartel.id = 'demo-cartel'
  cartel.hidden = true
  document.documentElement.append(cartel)
  window.demoPuntero = (x, y) => { puntero.style.transform = 'translate(' + (x - 2) + 'px,' + (y - 1) + 'px)' }
  window.demoCartel = (texto) => { cartel.hidden = !texto; cartel.textContent = texto }
  window.demoAgente = (html) => {
    let caja = document.getElementById('demo-agente')
    if (html === null) return caja && caja.remove()
    if (!caja) { caja = document.createElement('div'); caja.id = 'demo-agente'; document.documentElement.append(caja) }
    caja.innerHTML = html
  }
})()`

// La fecha y la hora que muestra el marcador, fijas: asi la grabacion no cambia segun cuando se corre.
const RELOJ_FIJO = `(() => {
  const Real = Date
  const FIJA = new Real(2027, 0, 19, 10, 0, 0).getTime()
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(FIJA) }
    static now() { return FIJA }
  }
  const estilo = document.createElement('style')
  estilo.textContent = '* { caret-color: transparent !important; }'
  window.__marcador.interfaz.append(estilo)
  // El corrector del navegador subraya cuando quiere: en la grabacion no va.
  for (const campo of window.__marcador.interfaz.querySelectorAll('textarea, input')) campo.spellcheck = false
})()`

const servidor = await servirDemo()
const url = `http://localhost:${PUERTO}/`
const navegador = await abrirNavegador({ url, raiz: RAIZ, idioma: 'en', sinVentana: true, pruebas: true })
const { sesion, evaluar, cuaderno } = navegador
let cuadros = 0
/** @type {Record<string, number>} */
const marcas = {}

try {
  await sesion.pedir('Emulation.setDeviceMetricsOverride', { width: ANCHO, height: ALTO, deviceScaleFactor: ESCALA, mobile: false })

  const enLaPagina = async (expresion) => (await sesion.pedir('Runtime.evaluate', { expression: expresion, returnByValue: true })).result.value

  /** Espera a que la pagina tenga el marcador con su interfaz, y le deja las ayudas de la grabacion. */
  async function preparar() {
    for (let i = 0; i < 80; i++) {
      if (await evaluar('Boolean(window.__marcador && window.__marcador.interfaz && window.__marcador.interfaz.querySelector("#mk-barra"))').catch(() => false)) break
      await pausa(150)
      if (i === 79) throw new Error('el marcador no aparecio en la pagina')
    }
    await evaluar(RELOJ_FIJO)
    await enLaPagina(AYUDAS)
  }

  /** La pantalla como esta ahora, cuando ya quedo quieta. */
  async function capturar() {
    // Antes de la captura se espera a que la pagina termine de dibujar lo ultimo que paso (dos
    // vueltas de dibujo): si no, el resaltado de pasar el mouse a veces entra en el cuadro y a veces no.
    await pausa(60)
    await sesion.pedir('Runtime.evaluate', { expression: 'new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(() => listo(1))))', awaitPromise: true })
    await pausa(60)
    // Con captureBeyondViewport el navegador dibuja la pantalla entera de nuevo para la captura: sin
    // eso, un borde redondeado redibujado a medias cambiaba algun pixel de una corrida a otra.
    const una = async () => (await sesion.pedir('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: ANCHO, height: ALTO, scale: 1 } })).data
    // Y se captura hasta que dos capturas seguidas den lo mismo: la pantalla ya quedo quieta.
    let data = await una()
    for (let intento = 0; intento < 5; intento++) {
      const otra = await una()
      if (otra === data) break
      data = otra
    }
    return Buffer.from(data, 'base64')
  }
  const guardar = (imagen, veces) => {
    for (let i = 0; i < veces; i++) writeFileSync(path.join(carpeta, `c-${String(++cuadros).padStart(4, '0')}.png`), imagen)
  }
  /** Una pausa: la pantalla de ahora, durante `veces` cuadros (con --lento, mas). */
  const cuadro = async (veces = 1) => guardar(await capturar(), veces * LENTO)
  /** Un paso de un movimiento: un solo cuadro (con --lento el movimiento tiene mas pasos, no cuadros repetidos). */
  const paso = async () => guardar(await capturar(), 1)

  /** Anota en que cuadro empieza una parte, para quien arma un video con estos cuadros. */
  const marcar = (nombre) => { marcas[nombre] = cuadros + 1 }

  const puntero = { x: 520, y: 330 }
  /** Lleva el puntero hasta un punto, de a pasos, con un cuadro en cada uno. */
  async function ir(x, y, pasos = 9, apretado = false) {
    pasos *= LENTO
    const desde = { ...puntero }
    for (let i = 1; i <= pasos; i++) {
      const t = i / pasos
      const suave = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      puntero.x = Math.round(desde.x + (x - desde.x) * suave)
      puntero.y = Math.round(desde.y + (y - desde.y) * suave)
      await sesion.pedir('Input.dispatchMouseEvent', { type: 'mouseMoved', x: puntero.x, y: puntero.y, ...(apretado ? { button: 'left', buttons: 1 } : {}) })
      await enLaPagina(`window.demoPuntero(${puntero.x}, ${puntero.y})`)
      await paso()
    }
  }
  const boton = (tipo, veces = 1) => sesion.pedir('Input.dispatchMouseEvent', { type: tipo, x: puntero.x, y: puntero.y, button: 'left', clickCount: veces })
  async function clic(veces = 1) {
    for (let c = 1; c <= veces; c++) {
      await boton('mousePressed', c)
      await boton('mouseReleased', c)
    }
    await pausa(150)
  }
  async function escribir(texto, cada = 2) {
    for (let i = 0; i < texto.length; i++) {
      await sesion.pedir('Input.insertText', { text: texto[i] })
      if ((i + 1) % cada === 0 || i === texto.length - 1) await cuadro()
    }
  }
  async function tecla(key, vk) {
    await sesion.pedir('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: vk })
    await sesion.pedir('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: vk })
    await pausa(120)
  }
  const cartel = (texto) => enLaPagina(`window.demoCartel(${JSON.stringify(sinCarteles ? '' : texto)})`)
  /** El rectangulo de algo de la pagina. */
  const rectDe = (selector) => enLaPagina(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left, y: r.top, ancho: r.width, alto: r.height } })()`)
  /** El centro de algo de la interfaz del marcador (vive en su raiz cerrada). */
  const centroDeLaInterfaz = (expresion) => evaluar(`(() => { const r = (${expresion}).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })()`)
  const botonDeLaBarra = (texto) => `[...window.__marcador.interfaz.querySelectorAll('#mk-barra button')].find((b) => b.textContent.trim() === ${JSON.stringify(texto)})`

  await preparar()
  await enLaPagina(`window.demoPuntero(${puntero.x}, ${puntero.y})`)

  // 1. Marcar: arrastrar el plan mas elegido al primer lugar.
  marcar('mover')
  await cartel('1 · Mark changes right on your page')
  await cuadro(9)
  // La tarjeta se elige entera tocando su borde: mas adentro se elige el texto que tiene.
  const home = await rectDe('.plan.popular')
  await ir(home.x + 9, home.y + home.alto * 0.45, 10)
  await clic()
  await cuadro(3)
  const starter = await rectDe('.plan')
  await boton('mousePressed')
  await ir(starter.x + 12, starter.y + starter.alto * 0.45, 14, true)
  await cuadro(2)
  await boton('mouseReleased')
  await pausa(200)
  await cuadro(6)

  // 2. Cambiar el texto del boton.
  marcar('texto')
  const cta = await rectDe('.cta')
  await ir(cta.x + cta.ancho / 2, cta.y + cta.alto / 2, 8)
  await clic(2)
  await cuadro(3)
  await escribir('Start my plan')
  await tecla('Enter', 13)
  await cuadro(5)

  // 3. Dejarle una nota al titulo.
  marcar('nota')
  const titulo = await rectDe('h1')
  await ir(titulo.x + 120, titulo.y + titulo.alto / 2, 7)
  await clic()
  await cuadro(3)
  const nota = await centroDeLaInterfaz(`window.__marcador.interfaz.querySelector('#mk-panel textarea')`)
  await ir(nota.x - 60, nota.y, 9)
  await clic()
  await cuadro(2)
  await escribir('make this bigger')
  await cuadro(4)

  // 4. Mandar.
  marcar('mandar')
  await cartel('2 · Send them to your coding agent')
  const mandar = await centroDeLaInterfaz(botonDeLaBarra('Send to agent'))
  await ir(mandar.x, mandar.y, 9)
  await cuadro(2)
  await clic()
  for (let i = 0; i < 40 && cuaderno.leer().tanda === null; i++) await pausa(100)
  const tanda = cuaderno.leer().tanda
  if (!tanda) throw new Error('la tanda no llego al cuaderno')
  const frases = tanda.md.split('\n').filter((l) => /^\d+\. /.test(l))
  // Lo que recibio el agente, tal cual: es el ejemplo que muestra el README.
  writeFileSync(path.join(carpeta, 'lista.md'), tanda.md.trim() + '\n')
  if (JSON.stringify(frases) !== JSON.stringify(ESPERADO)) {
    throw new Error(`lo marcado no es lo que espera el guion:\n${frases.join('\n')}`)
  }
  await cuadro(11)

  // 5. El agente lee la lista (las frases son las que mando el marcador, tal cual) y cambia el codigo.
  marcar('agente')
  await cartel('')
  const linea = (html) => html.replace(/"([^"]*)"/g, '<b>"$1"</b>')
  const pantalla = ['<u>$</u> marcador changes', '']
  await enLaPagina(`window.demoPuntero(-40, -40)`)
  await enLaPagina(`window.demoAgente(${JSON.stringify(pantalla.join('\n'))})`)
  await cuadro(5)
  for (const frase of frases) {
    pantalla.push(linea(frase))
    await enLaPagina(`window.demoAgente(${JSON.stringify(pantalla.join('\n'))})`)
    await cuadro(5)
  }
  pantalla.push('', '<i>Agent:</i> edited demo/index.html, 3 changes applied.')
  await enLaPagina(`window.demoAgente(${JSON.stringify(pantalla.join('\n'))})`)
  await cuadro(14)

  // 6. El resultado: la misma pagina, con el codigo ya cambiado.
  marcar('resultado')
  await sesion.pedir('Page.navigate', { url: url + 'after.html' })
  await pausa(600)
  await preparar()
  await enLaPagina(`window.demoPuntero(-40, -40)`)
  await cartel('3 · The agent edits the code. Done.')
  await cuadro(26)
} finally {
  await navegador.cerrar()
  await new Promise((listo) => { servidor.closeAllConnections(); servidor.close(() => listo(undefined)) })
}

const segundos = cuadros / CUADROS_POR_SEGUNDO
console.log(`${cuadros} cuadros (${segundos.toFixed(1)} s a ${CUADROS_POR_SEGUNDO} por segundo) en ${carpeta}`)
writeFileSync(path.join(carpeta, 'marcas.json'), JSON.stringify({ cuadros, ancho: ANCHO * ESCALA, alto: ALTO * ESCALA, marcas }, null, 2) + '\n')

if (!sinGif) {
  const gif = path.join(DEMO, 'marcador-demo.gif')
  const filtro = 'split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle'
  const ffmpeg = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(CUADROS_POR_SEGUNDO), '-i', path.join(carpeta, 'c-%04d.png'), '-vf', filtro, '-loop', '0', gif], { stdio: 'inherit' })
  if (ffmpeg.status !== 0) throw new Error('ffmpeg no pudo armar el GIF (tiene que estar en el PATH)')
  const huella = createHash('sha256').update(readFileSync(gif)).digest('hex')
  console.log(`${path.relative(RAIZ, gif)}: ${(statSync(gif).size / 1024 / 1024).toFixed(2)} MB, ${segundos.toFixed(1)} s, sha256 ${huella.slice(0, 16)}`)
  if (!carpetaPedida) rmSync(carpeta, { recursive: true, force: true })
}
