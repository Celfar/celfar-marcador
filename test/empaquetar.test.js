import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { empaquetar } from '../scripts/empaquetar.mjs'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Un objeto que acepta cualquier uso (llamarlo, leerle o asignarle lo que sea) sin lanzar. */
function comodin(nombre = 'comodin') {
  const propios = new Map()
  const base = function () {}
  const proxy = new Proxy(base, {
    get(_, clave) {
      if (clave === Symbol.toPrimitive) return () => ''
      if (clave === Symbol.iterator) return function* () {}
      if (clave === 'then') return undefined
      if (clave === 'length') return 0
      if (propios.has(clave)) return propios.get(clave)
      return comodin(`${nombre}.${String(clave)}`)
    },
    set(_, clave, valor) {
      propios.set(clave, valor)
      return true
    },
    deleteProperty(_, clave) {
      // borrado queda como no definido (y no como otro comodin, que siempre es verdadero)
      propios.set(clave, undefined)
      return true
    },
    apply() {
      return comodin(`${nombre}()`)
    },
    construct() {
      return comodin(`new ${nombre}`)
    },
  })
  return proxy
}

function entornoDe(config) {
  const ventana = comodin('window')
  ventana.innerWidth = 1000
  ventana.innerHeight = 700
  // Lo que el cliente pregunta con "o" tiene que estar definido: un comodin siempre es verdadero.
  ventana.__marcadorConfig = config
  ventana.__marcador = undefined
  ventana.__marcadorCss = undefined
  const documento = comodin('document')
  documento.querySelector = () => null
  documento.adoptedStyleSheets = []
  const hojas = []
  class Hoja {
    replaceSync(texto) {
      this.texto = texto
      hojas.push(this)
    }
  }
  const contexto = {
    window: ventana,
    document: documento,
    location: { origin: 'file://', pathname: '/x/index.html', search: '' },
    CSSStyleSheet: Hoja,
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    requestAnimationFrame: () => 0,
    getComputedStyle: () => comodin('estilo'),
    Node: { ELEMENT_NODE: 1 },
    Date,
    JSON,
    Math,
    Map,
    Set,
    WeakMap,
    String,
    Number,
    Array,
    Object,
    RegExp,
  }
  return { contexto: vm.createContext(contexto), ventana, hojas }
}

test('el archivo inyectable no tiene import ni export', () => {
  const texto = empaquetar(raiz)
  assert.equal(/^\s*import\s/m.test(texto), false)
  assert.equal(/^\s*export\s/m.test(texto), false)
})

test('junta el cliente y todo el nucleo, en orden y sin repetir', () => {
  const texto = empaquetar(raiz)
  for (const archivo of ['referencias.js', 'registro.js', 'piezas.js', 'dibujo.js', 'texto.js', 'marcador.js']) {
    assert.equal(texto.split(`// ---- `).filter((p) => p.startsWith(`src/core/${archivo}`) || p.startsWith(`marcador/${archivo}`)).length, 1, archivo)
  }
  assert.ok(texto.indexOf('src/core/texto.js') < texto.indexOf('src/core/dibujo.js'), 'texto.js va antes de dibujo.js')
  assert.ok(texto.indexOf('src/core/dibujo.js') < texto.indexOf('marcador/marcador.js'), 'el cliente va al final')
})

test('se evalua entero y deja window.__marcador definido', () => {
  const { contexto, ventana, hojas } = entornoDe({ sitio: 'file:///programa', pagina: 'file:///programa/index.html', scripts: true, ingreso: true })
  vm.runInContext(empaquetar(raiz), contexto)
  assert.equal(typeof ventana.__marcador, 'object')
  assert.equal(typeof ventana.__marcador.exportar, 'function')
  assert.equal(hojas.length, 1, 'los estilos se aplican con una hoja construida')
  assert.match(hojas[0].texto, /#mk-dibujo/)
})

test('lee su configuracion de window.__marcadorConfig', () => {
  const { contexto, ventana } = entornoDe({ sitio: 'file:///programa', pagina: 'file:///programa/index.html', scripts: true, ingreso: true })
  vm.runInContext(empaquetar(raiz), contexto)
  const salida = ventana.__marcador.exportar()
  assert.equal(salida.pagina, 'file:///programa/index.html')
  assert.equal(salida.sitio, 'file:///programa')
})

test('inyectado dos veces no se monta dos veces', () => {
  const { contexto, ventana, hojas } = entornoDe({ sitio: 'file:///programa', pagina: 'p', scripts: true, ingreso: false })
  const texto = empaquetar(raiz)
  vm.runInContext(texto, contexto)
  const primero = ventana.__marcador
  vm.runInContext(texto, contexto)
  assert.equal(ventana.__marcador, primero)
  assert.equal(hojas.length, 1)
})

test('si falla a mitad de camino no deja el marcador a medias: se puede volver a inyectar', () => {
  const { contexto, ventana } = entornoDe({ sitio: 'file:///programa', pagina: 'p', scripts: true, ingreso: true })
  // una pagina que todavia no tiene cuerpo: montar la barra lanza
  contexto.document.body = null
  assert.throws(() => vm.runInContext(empaquetar(raiz), contexto))
  assert.equal(ventana.__marcador, undefined)
})
