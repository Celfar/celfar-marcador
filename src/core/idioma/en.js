// Ingles: los nombres de los elementos, las frases del registro y los textos de las piezas.
// Puro. Cada clave de aca existe tambien en es.js (lo exige test/idioma.test.js).

const ORDINALES_EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']

function medidaEn(m) {
  if (!m) return '?'
  if (m.pct != null && m.px != null) return `${m.pct}% (${m.px} px)`
  if (m.px != null) return `${m.px} px`
  if (m.pct != null) return `${m.pct}%`
  return String(m)
}

const ladoEn = (relacion) => (relacion === 'despues' ? 'after' : 'before')
const piezaCitada = (etiqueta, texto) => `${etiqueta}${texto ? ` "${texto}"` : ''}`

/** @type {import('./es.js').Idioma} */
export const EN = Object.freeze({
  codigo: 'en',

  tipos: Object.freeze({
    boton: 'button',
    enlace: 'link',
    titulo: 'heading',
    subtitulo: 'subheading',
    parrafo: 'paragraph',
    imagen: 'image',
    icono: 'icon',
    video: 'video',
    seccion: 'section',
    tarjeta: 'card',
    menu: 'menu',
    cabecera: 'header',
    pie: 'footer',
    'contenido principal': 'main content',
    'columna lateral': 'sidebar',
    lista: 'list',
    item: 'item',
    formulario: 'form',
    campo: 'field',
    etiqueta: 'label',
    tabla: 'table',
    fila: 'row',
    celda: 'cell',
    cita: 'quote',
    figura: 'figure',
    ventana: 'dialog',
    bloque: 'block',
  }),

  // Sin genero: el segundo parametro se ignora.
  ordinal(n, _genero = 'm') {
    if (n < 1 || n > ORDINALES_EN.length) return `number ${n}`
    return ORDINALES_EN[n - 1]
  },

  nombre: Object.freeze({
    // El texto va antes del tipo ("Send button"); lo que se cita va despues ('paragraph "..."').
    conTexto: (tipo, texto, comillas) => (comillas ? `${tipo} "${texto}"` : `${texto} ${tipo}`),
    contenedor: (tipo, titulo) => `${titulo} ${tipo}`,
    conId: (tipo, id) => `${id} ${tipo}`,
    posicion: (ordinal, tipo) => `${ordinal} ${tipo}`,
    de: (base, nombre) => `${base} of the ${nombre}`,
    deLaPagina: (base) => `${base} of the page`,
    celda: (columna, fila) => `cell ${columna} of row ${fila} of the table`,
  }),

  frases: Object.freeze({
    elemento: 'element',
    pieza: 'piece',
    laPagina: 'the page',
    moverASeccion: (n, seccion, relacion, objetivo) => (objetivo ? `Move ${n} to ${seccion}, ${ladoEn(relacion)} ${objetivo}` : `Move ${n} to ${seccion}, at the end`),
    mover: (n, relacion, objetivo) => (objetivo ? `Move ${n} ${ladoEn(relacion)} ${objetivo}` : `Move ${n} to the end`),
    ancho: (n, antes, despues) => `${n ? `Width of ${n}` : 'width'}: ${medidaEn(antes)} to ${medidaEn(despues)}`,
    alto: (n, antes, despues) => `${n ? `Height of ${n}` : 'height'}: ${medidaEn(antes)} to ${medidaEn(despues)}`,
    tamanoIgual: (n) => `Size of ${n} unchanged`,
    aLoAncho: (px, derecha) => `${px} px to the ${derecha ? 'right' : 'left'}`,
    aLoAlto: (px, abajo) => `${px} px ${abajo ? 'down' : 'up'}`,
    desplazar: (n, partes) => `Shift ${n} ${partes.join(' and ')} from its place, keeping the order`,
    desplazarNada: (n) => `Shift ${n}: back to its place`,
    agregarDentro: (etiqueta, texto, objetivo) => `Add ${piezaCitada(etiqueta, texto)} inside ${objetivo}, at the end`,
    agregar: (etiqueta, texto, antes, objetivo) => `Add ${piezaCitada(etiqueta, texto)} ${antes ? 'before' : 'after'} ${objetivo}`,
    textoNuevo: (n, despues) => `Text of ${n}: change to ${despues}`,
    texto: (n, antes, despues) => `Text of ${n}: ${antes} to ${despues}`,
    esconder: (n) => `Hide ${n}`,
    mostrar: (n) => `Show ${n}`,
    color: (n, antes, despues) => `Text color of ${n}: ${antes} to ${despues}`,
    fondo: (n, antes, despues) => `Background color of ${n}: ${antes} to ${despues}`,
    letra: (n, antes, despues) => `Font size of ${n}: ${antes} px to ${despues} px`,
    espacio: (n, antes, despues) => `Spacing around ${n}: ${antes} px to ${despues} px`,
    nota: (n, nota) => `Note on ${n}: ${nota}`,
    otro: (accion, n, antes, despues) => `Change ${accion} on ${n}: ${antes} to ${despues}`,
  }),

  dibujo: Object.freeze({
    zonas: Object.freeze([
      Object.freeze(['top left', 'top', 'top right']),
      Object.freeze(['left', 'center', 'right']),
      Object.freeze(['bottom left', 'bottom', 'bottom right']),
    ]),
    otroLugar: 'another place on the page',
    conNota: (nota) => `, with the note ${nota}`,
    flecha: (n, hasta, conNota) => `Arrow from ${n} to ${hasta}${conNota}`,
    cajaEntera: (n, conNota) => `Box around ${n}${conNota}`,
    cajaParte: (n, lugar, conNota) => `Box over part of ${n} (${lugar})${conNota}`,
    lapiz: (n, lugar, conNota) => `Freehand stroke over ${n} (${lugar})${conNota}`,
    nota: (nota, n, lugar) => `Note ${nota} on ${n} (${lugar})`,
    otro: (n) => `Drawing over ${n}`,
  }),

  md: Object.freeze({
    titulo: (sitio) => `# Changes marked on ${sitio}`,
    laPagina: 'the page',
    pagina: (p) => `Page: ${p}`,
    fecha: (f) => `Date: ${f}`,
    ventana: (ancho) => `Viewport: ${ancho} px wide`,
    sinCambios: 'No changes marked.',
    donde: (d) => `Where: ${d}`,
  }),

  piezas: Object.freeze({
    titulo: Object.freeze({ etiqueta: 'heading', texto: 'New heading' }),
    texto: Object.freeze({ etiqueta: 'text', texto: 'New text' }),
    boton: Object.freeze({ etiqueta: 'button', texto: 'New button' }),
    campo: Object.freeze({ etiqueta: 'field', texto: 'New field' }),
    caja: Object.freeze({ etiqueta: 'box', texto: 'New box' }),
    imagen: Object.freeze({ etiqueta: 'placeholder image', alt: 'Placeholder image' }),
    tabla: Object.freeze({ etiqueta: 'table', columna: 'Column', dato: 'Data' }),
  }),

  // El JSON sale con claves en ingles. valores traduce solo los campos de lista cerrada: lo que
  // escribio la persona (una nota, un texto) no se toca aunque coincida con una de estas palabras.
  json: Object.freeze({
    claves: Object.freeze({
      herramienta: 'tool',
      sitio: 'site',
      pagina: 'page',
      fecha: 'date',
      ventana: 'viewport',
      ancho: 'width',
      alto: 'height',
      cambios: 'changes',
      elemento: 'element',
      referencia: 'reference',
      ruta: 'path',
      texto: 'text',
      nombre: 'name',
      valor: 'value',
      accion: 'action',
      antes: 'before',
      despues: 'after',
      hora: 'time',
      descripcion: 'description',
      indice: 'index',
      relacion: 'relation',
      objetivo: 'target',
      seccion: 'section',
      pieza: 'piece',
      etiqueta: 'label',
      forma: 'shape',
      lugar: 'place',
      desde: 'from',
      hasta: 'to',
      cubre: 'covers',
      nota: 'note',
      puntos: 'points',
    }),
    valores: Object.freeze({
      accion: Object.freeze({ mover: 'move', desplazar: 'shift', tamano: 'resize', agregar: 'add', dibujo: 'drawing', texto: 'text', esconder: 'hide', color: 'color', fondo: 'background', letra: 'font-size', espacio: 'spacing', nota: 'note' }),
      relacion: Object.freeze({ antes: 'before', despues: 'after', dentro: 'inside' }),
      forma: Object.freeze({ lapiz: 'pencil', caja: 'box', flecha: 'arrow', nota: 'note' }),
      pieza: Object.freeze({ titulo: 'heading', texto: 'text', boton: 'button', campo: 'field', caja: 'box', imagen: 'image', tabla: 'table' }),
    }),
  }),
})
