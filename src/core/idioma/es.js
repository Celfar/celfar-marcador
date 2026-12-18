// Castellano: los nombres de los elementos, las frases del registro y los textos de las piezas.
// Puro. Cada clave de aca existe tambien en en.js (lo exige test/idioma.test.js).

const ORDINALES_ES = ['primer', 'segund', 'tercer', 'cuart', 'quint', 'sext', 'septim', 'octav', 'noven', 'decim']
const FEMENINOS = new Set(['seccion', 'tarjeta', 'cabecera', 'columna', 'lista', 'tabla', 'fila', 'celda', 'cita', 'figura', 'ventana', 'imagen', 'etiqueta', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'septima', 'octava', 'novena', 'decima'])

/** "de la tabla", "del formulario Activar", "del septimo bloque": la preposicion con su articulo. */
function deArticulo(nombre) {
  const primera = nombre.split(' ')[0]
  return (FEMENINOS.has(primera) ? 'de la ' : 'del ') + nombre
}

function medidaEs(m) {
  if (!m) return '?'
  if (m.pct != null && m.px != null) return `${m.pct} % (${m.px} px)`
  if (m.px != null) return `${m.px} px`
  if (m.pct != null) return `${m.pct} %`
  return String(m)
}

const ladoEs = (relacion) => (relacion === 'despues' ? 'despues' : 'antes')

/**
 * Lo que tiene que traer un idioma. tipos: como se llama cada tipo de elemento. nombre: como se arma
 * el nombre legible. frases: las lineas del registro. dibujo, md y piezas: sus textos. json: la tabla
 * para traducir las claves de la salida (null si salen como en el codigo).
 * @typedef {object} Idioma
 * @property {string} codigo
 * @property {Readonly<Record<string, string>>} tipos
 * @property {(n: number, genero?: string) => string} ordinal
 * @property {Readonly<Record<string, (...partes: any[]) => string>>} nombre
 * @property {Readonly<Record<string, any>>} frases
 * @property {Readonly<Record<string, any>>} dibujo
 * @property {Readonly<Record<string, any>>} md
 * @property {Readonly<Record<string, Readonly<Record<string, string>>>>} piezas
 * @property {null | { claves: Readonly<Record<string, string>>, valores: Readonly<Record<string, Readonly<Record<string, string>>>> }} json
 */

/** @type {Idioma} */
export const ES = Object.freeze({
  codigo: 'es',

  // El nombre de cada tipo es el mismo identificador que usa el codigo.
  tipos: Object.freeze({
    boton: 'boton',
    enlace: 'enlace',
    titulo: 'titulo',
    subtitulo: 'subtitulo',
    parrafo: 'parrafo',
    imagen: 'imagen',
    icono: 'icono',
    video: 'video',
    seccion: 'seccion',
    tarjeta: 'tarjeta',
    menu: 'menu',
    cabecera: 'cabecera',
    pie: 'pie',
    'contenido principal': 'contenido principal',
    'columna lateral': 'columna lateral',
    lista: 'lista',
    item: 'item',
    formulario: 'formulario',
    campo: 'campo',
    etiqueta: 'etiqueta',
    tabla: 'tabla',
    fila: 'fila',
    celda: 'celda',
    cita: 'cita',
    figura: 'figura',
    ventana: 'ventana',
    bloque: 'bloque',
  }),

  ordinal(n, genero = 'm') {
    if (n < 1 || n > ORDINALES_ES.length) return `numero ${n}`
    // Va siempre antes del nombre, y ahi primero y tercero pierden la o: "primer bloque", "tercer parrafo".
    if (genero !== 'f' && (n === 1 || n === 3)) return ORDINALES_ES[n - 1]
    return ORDINALES_ES[n - 1] + (genero === 'f' ? 'a' : 'o')
  },

  nombre: Object.freeze({
    conTexto: (tipo, texto, comillas) => (comillas ? `${tipo} "${texto}"` : `${tipo} ${texto}`),
    contenedor: (tipo, titulo) => `${tipo} ${titulo}`,
    conId: (tipo, id) => `${tipo} ${id}`,
    posicion: (ordinal, tipo) => `${ordinal} ${tipo}`,
    de: (base, nombre) => `${base} ${deArticulo(nombre)}`,
    deLaPagina: (base) => `${base} de la pagina`,
    celda: (columna, fila) => `celda ${columna} de la fila ${fila} de la tabla`,
  }),

  frases: Object.freeze({
    elemento: 'elemento',
    pieza: 'pieza',
    laPagina: 'la pagina',
    moverASeccion: (n, seccion, relacion, objetivo) => (objetivo ? `Mover ${n} a ${seccion}, ${ladoEs(relacion)} de ${objetivo}` : `Mover ${n} a ${seccion}, al final`),
    mover: (n, relacion, objetivo) => (objetivo ? `Mover ${n} ${ladoEs(relacion)} de ${objetivo}` : `Mover ${n} al final`),
    ancho: (n, antes, despues) => `${n ? `Ancho de ${n}` : 'ancho'}: ${medidaEs(antes)} a ${medidaEs(despues)}`,
    alto: (n, antes, despues) => `${n ? `Alto de ${n}` : 'alto'}: ${medidaEs(antes)} a ${medidaEs(despues)}`,
    tamanoIgual: (n) => `Tamano de ${n} sin cambio`,
    aLoAncho: (px, derecha) => `${px} px a la ${derecha ? 'derecha' : 'izquierda'}`,
    aLoAlto: (px, abajo) => `${px} px ${abajo ? 'abajo' : 'arriba'}`,
    desplazar: (n, partes) => `Correr ${n} ${partes.join(' y ')} desde su lugar, sin cambiar el orden`,
    desplazarNada: (n) => `Correr ${n}: vuelve a su lugar`,
    agregarDentro: (etiqueta, texto, objetivo) => `Agregar ${etiqueta}${texto ? ' ' + texto : ''} dentro de ${objetivo}, al final`,
    agregar: (etiqueta, texto, antes, objetivo) => `Agregar ${etiqueta}${texto ? ' ' + texto : ''} ${antes ? 'antes' : 'despues'} de ${objetivo}`,
    textoNuevo: (n, despues) => `Texto de ${n}: cambiar a ${despues}`,
    texto: (n, antes, despues) => `Texto de ${n}: ${antes} a ${despues}`,
    esconder: (n) => `Esconder ${n}`,
    mostrar: (n) => `Mostrar ${n}`,
    color: (n, antes, despues) => `Color de texto de ${n}: ${antes} a ${despues}`,
    fondo: (n, antes, despues) => `Color de fondo de ${n}: ${antes} a ${despues}`,
    letra: (n, antes, despues) => `Tamano de letra de ${n}: ${antes} px a ${despues} px`,
    espacio: (n, antes, despues) => `Espacio alrededor de ${n}: ${antes} px a ${despues} px`,
    nota: (n, nota) => `Nota sobre ${n}: ${nota}`,
    otro: (accion, n, antes, despues) => `Cambio ${accion} en ${n}: ${antes} a ${despues}`,
  }),

  dibujo: Object.freeze({
    zonas: Object.freeze([
      Object.freeze(['arriba a la izquierda', 'arriba', 'arriba a la derecha']),
      Object.freeze(['a la izquierda', 'en el centro', 'a la derecha']),
      Object.freeze(['abajo a la izquierda', 'abajo', 'abajo a la derecha']),
    ]),
    otroLugar: 'otro lugar de la pagina',
    conNota: (nota) => `, con la nota ${nota}`,
    flecha: (n, hasta, conNota) => `Flecha de ${n} a ${hasta}${conNota}`,
    cajaEntera: (n, conNota) => `Caja alrededor de ${n}${conNota}`,
    cajaParte: (n, lugar, conNota) => `Caja sobre una parte de ${n} (${lugar})${conNota}`,
    lapiz: (n, lugar, conNota) => `Trazo a mano sobre ${n} (${lugar})${conNota}`,
    nota: (nota, n, lugar) => `Nota ${nota} sobre ${n} (${lugar})`,
    otro: (n) => `Dibujo sobre ${n}`,
  }),

  md: Object.freeze({
    titulo: (sitio) => `# Cambios marcados en ${sitio}`,
    laPagina: 'la pagina',
    pagina: (p) => `Pagina: ${p}`,
    fecha: (f) => `Fecha: ${f}`,
    ventana: (ancho) => `Ventana: ${ancho} px de ancho`,
    sinCambios: 'Sin cambios marcados.',
    donde: (d) => `Donde: ${d}`,
  }),

  // Como se llama cada pieza en el panel y el texto con el que arranca ("nuevo", para que se note).
  piezas: Object.freeze({
    titulo: Object.freeze({ etiqueta: 'titulo', texto: 'Titulo nuevo' }),
    texto: Object.freeze({ etiqueta: 'texto', texto: 'Texto nuevo' }),
    boton: Object.freeze({ etiqueta: 'boton', texto: 'Boton nuevo' }),
    campo: Object.freeze({ etiqueta: 'campo', texto: 'Campo nuevo' }),
    caja: Object.freeze({ etiqueta: 'caja', texto: 'Caja nueva' }),
    imagen: Object.freeze({ etiqueta: 'imagen de relleno', alt: 'Imagen de relleno' }),
    tabla: Object.freeze({ etiqueta: 'tabla', columna: 'Columna', dato: 'Dato' }),
  }),

  // El JSON en castellano sale con las claves del codigo: no hay nada que traducir.
  json: null,
})
