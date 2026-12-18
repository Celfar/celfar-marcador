// El servidor MCP del marcador por la entrada y la salida estandar: "marcador mcp". Lee un mensaje
// por linea, lo atiende el nucleo (src/core/mcp.js) y escribe la respuesta. Las dos herramientas
// abren una pagina para marcar y entregan lo marcado. Por la salida estandar solo salen mensajes
// del protocolo: todo lo demas va a la salida de errores.

import readline from 'node:readline'
import { crearMcp, HERRAMIENTAS } from './core/mcp.js'
import { direccionDe, direccionParaMostrar } from './core/cli.js'
import { crearCuaderno, paraElAgente } from './core/cuaderno.js'
import { falla, mensajeDe } from './core/errores.js'
import { idiomaDe } from './core/idioma/index.js'
import { abrirMarcado } from './net/marcado.js'

const ESPERA_MAXIMA_SEGUNDOS = 50
const pausa = (ms) => new Promise((listo) => { setTimeout(listo, ms) })

/**
 * Atiende el protocolo hasta que se cierra la entrada. Devuelve una promesa que se cumple cuando
 * termino y cerro lo que habia abierto.
 * @param {{ raiz: string, version: string, idioma?: string, puerto?: number | null, sinPantalla?: boolean, entrada?: NodeJS.ReadableStream, salida?: NodeJS.WritableStream, registro?: (texto: string) => void }} opciones
 */
export function servirMcp({ raiz, version, idioma: codigo = 'en', puerto = null, sinPantalla = false, entrada = process.stdin, salida = process.stdout, registro = (texto) => process.stderr.write(texto + '\n') }) {
  const idioma = idiomaDe(codigo)
  const t = idioma.mcp
  const cuaderno = crearCuaderno({ alEnviar: (tanda) => registro(idioma.cli.mandados(tanda.cambios)) })
  let marcado = null
  // El cliente cerro la entrada: lo que este esperando deja de esperar.
  let cerrada = false
  // La ultima tanda que ya se le entrego al agente: esperar es esperar una mas nueva que esa.
  let entregada = 0

  // Las paginas se abren de a una: dos pedidos juntos no dejan dos navegadores, ni uno sin dueno.
  let turno = Promise.resolve()
  function abrirEnTurno(argumentos) {
    const resultado = turno.then(() => abrir(argumentos))
    turno = resultado.then(() => {}, () => {})
    return resultado
  }

  async function abrir(argumentos) {
    const direccion = typeof argumentos.url === 'string' ? direccionDe(argumentos.url) : null
    if (!direccion) throw falla('direccionMala', { direccion: direccionParaMostrar(argumentos.url) })
    for (const nombre of ['private', 'bridge']) {
      if (argumentos[nombre] !== undefined && typeof argumentos[nombre] !== 'boolean') throw falla('argumentoMalo', { nombre })
    }
    // Una pagina por vez: se cierra la anterior y lo marcado en ella se olvida.
    if (marcado) await marcado.cerrar()
    marcado = null
    cuaderno.vaciar()
    marcado = await abrirMarcado({
      raiz,
      direccion,
      cuaderno,
      idioma: idioma.codigo,
      privado: argumentos.private === true,
      puente: argumentos.bridge === true,
      puerto,
      sinPantalla,
      decir: (clave, ...datos) => registro(typeof idioma.cli[clave] === 'function' ? idioma.cli[clave](...datos) : String(idioma.cli[clave])),
    })
    return marcado.modo === 'navegador' ? t.abierto(direccion) : t.abiertoEnPuente(direccion, marcado.url)
  }

  async function cambios(argumentos) {
    const espera = argumentos.wait_seconds ?? 0
    if (!Number.isInteger(espera) || espera < 0 || espera > ESPERA_MAXIMA_SEGUNDOS) throw falla('argumentoMalo', { nombre: 'wait_seconds' })
    if (!marcado) throw falla('nadaAbierto')
    const limite = Date.now() + espera * 1000
    const hayNueva = () => (cuaderno.leer().tanda?.numero ?? 0) > entregada
    // cerrada la cambia el cierre de la entrada, mientras esta funcion espera.
    const seguirEsperando = () => !hayNueva() && !cerrada && Date.now() < limite
    while (seguirEsperando()) await pausa(200)
    const llegoNueva = hayNueva()
    const lectura = cuaderno.leer()
    if (lectura.tanda) entregada = lectura.tanda.numero
    const texto = paraElAgente(lectura, idioma)
    // Si se espero y no llego nada nuevo, se dice: lo que sigue ya se habia entregado.
    return espera > 0 && !llegoNueva && lectura.tanda ? `${t.nadaNuevo(espera)}\n\n${texto}` : texto
  }

  const mcp = crearMcp({
    nombre: 'marcador',
    titulo: 'Marcador',
    version,
    instrucciones: t.instrucciones,
    textoDeError: (error) => mensajeDe(error, idioma),
    herramientas: [
      { ...HERRAMIENTAS.abrir, ejecutar: abrirEnTurno },
      { ...HERRAMIENTAS.cambios, ejecutar: cambios },
    ],
  })

  return new Promise((listo) => {
    const lineas = readline.createInterface({ input: entrada, crlfDelay: Infinity })
    let enCurso = 0
    const terminar = async () => {
      if (!cerrada || enCurso > 0) return
      if (marcado) await marcado.cerrar().catch(() => {})
      listo(undefined)
    }
    lineas.on('line', (linea) => {
      if (!linea.trim()) return
      enCurso++
      // Cada pedido se atiende por su cuenta: uno que espera cambios no frena a los demas.
      mcp.atender(linea).then((respuesta) => {
        if (respuesta !== null) salida.write(respuesta + '\n')
      }).finally(() => {
        enCurso--
        terminar()
      })
    })
    // Cuando el cliente cierra la entrada, se cierra lo abierto y el proceso termina solo.
    lineas.on('close', () => {
      cerrada = true
      terminar()
    })
  })
}
