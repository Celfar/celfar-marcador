// Arma dist/marcador-inyectable.js: el cliente del marcador y su nucleo en UN solo archivo, sin
// imports ni exports y con los estilos adentro. Sirve para inyectarlo en un programa de escritorio
// desde afuera (src/escritorio.js). Sin dependencias: junta los modulos en orden y les saca la sintaxis
// de modulo. Las mismas fuentes que sirve el puente, nada se duplica.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const IMPORT = /^import\s+(?:[\w$*\s{},]+?\s+from\s+)?['"]([^'"]+)['"]\s*;?[ \t]*\n?/gm
const DECLARACION = /^(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm

/** El puente sirve src/core/ bajo /_marcador/core/, asi que desde marcador/ un './core/x.js' es src/core/x.js. */
function resolverImport(desde, ruta, raiz) {
  if (path.dirname(desde) === path.join(raiz, 'marcador') && ruta.startsWith('./core/')) {
    return path.join(raiz, 'src', ruta.slice(2))
  }
  return path.resolve(path.dirname(desde), ruta)
}

/** Lee un modulo y devuelve sus dependencias (rutas absolutas) y su codigo sin sintaxis de modulo. */
function leerModulo(archivo, raiz) {
  const original = readFileSync(archivo, 'utf8')
  const dependencias = []
  const sinImports = original.replace(IMPORT, (_, ruta) => {
    dependencias.push(resolverImport(archivo, ruta, raiz))
    return ''
  })
  const codigo = sinImports.replace(/^export\s+(?=(?:async\s+)?(?:const|let|var|function|class)\b)/gm, '')
  if (/^\s*(?:import|export)\b/m.test(codigo)) {
    throw new Error(`${path.basename(archivo)}: queda un import o export que el empaquetado no sabe sacar`)
  }
  return { archivo, dependencias, codigo }
}

/** Ordena los modulos con las dependencias primero. */
function ordenar(entrada, raiz) {
  const hechos = new Map()
  const lista = []
  const enCurso = new Set()
  function visitar(archivo) {
    if (hechos.has(archivo)) return
    if (enCurso.has(archivo)) throw new Error(`ciclo de imports en ${path.basename(archivo)}`)
    enCurso.add(archivo)
    const modulo = leerModulo(archivo, raiz)
    for (const dep of modulo.dependencias) visitar(dep)
    enCurso.delete(archivo)
    hechos.set(archivo, modulo)
    lista.push(modulo)
  }
  visitar(entrada)
  return lista
}

/** En un solo ambito, dos modulos con el mismo nombre de nivel superior se pisarian sin avisar. */
function revisarNombres(modulos) {
  const dueno = new Map()
  for (const m of modulos) {
    for (const [, nombre] of m.codigo.matchAll(DECLARACION)) {
      const otro = dueno.get(nombre)
      if (otro && otro !== m.archivo) {
        throw new Error(`"${nombre}" esta declarado en ${path.basename(otro)} y en ${path.basename(m.archivo)}`)
      }
      dueno.set(nombre, m.archivo)
    }
  }
}

/** Devuelve el texto del archivo inyectable. raiz es la carpeta del proyecto. */
export function empaquetar(raiz) {
  const modulos = ordenar(path.join(raiz, 'marcador', 'marcador.js'), raiz)
  revisarNombres(modulos)
  const css = readFileSync(path.join(raiz, 'marcador', 'marcador.css'), 'utf8')
  const cuerpo = modulos.map((m) => `// ---- ${path.relative(raiz, m.archivo).replaceAll('\\', '/')}\n${m.codigo.trim()}\n`).join('\n')
  return [
    '// Generado por scripts/empaquetar.mjs. No se edita a mano.',
    '(() => {',
    "'use strict'",
    // Un elemento de la pagina con id="__marcador" no es el marcador: solo cuenta lo que se dejo en la ventana.
    "if (Object.prototype.hasOwnProperty.call(window, '__marcador') && window.__marcador) return",
    `window.__marcadorCss = ${JSON.stringify(css)}`,
    // Si algo falla a mitad de camino no queda un marcador a medias: se puede volver a inyectar.
    'try {',
    cuerpo,
    '} catch (error) {',
    '  delete window.__marcador',
    '  throw error',
    '}',
    '})()',
    '',
  ].join('\n')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const destino = path.join(raiz, 'dist', 'marcador-inyectable.js')
  mkdirSync(path.dirname(destino), { recursive: true })
  const texto = empaquetar(raiz)
  writeFileSync(destino, texto)
  console.log(`dist/marcador-inyectable.js: ${(texto.length / 1024).toFixed(1)} KB`)
}
