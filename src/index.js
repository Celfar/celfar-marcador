// Punto de entrada: lee la config, crea el servidor y lo pone a escuchar. Nada mas.

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONFIG } from './config.js'
import { crearServidor } from './net/servidor.js'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const servidor = crearServidor({
  config: CONFIG,
  raiz,
  log: (...partes) => console.log(new Date().toISOString(), ...partes),
})

servidor.listen(CONFIG.puerto, CONFIG.host, () => {
  console.log(`Celfar Marcador en http://${CONFIG.hostControl}/`)
  console.log(`Para abrir un sitio: http://${CONFIG.hostControl}/abrir?sitio=https://celfar.com.ar`)
})
