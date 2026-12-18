// Unica configuracion del puente. Nada de estos valores va suelto en otro archivo.

export const CONFIG = Object.freeze({
  // En que idioma hablan el puente y el marcador: ingles, o castellano con MARCADOR_LANG=es.
  idioma: process.env.MARCADOR_LANG === 'es' ? 'es' : 'en',
  // true cuando la pagina se marca en su propia ventana: el puente solo entrega lo marcado.
  soloLeer: false,
  // Solo la propia PC. Nunca 0.0.0.0.
  host: '127.0.0.1',
  puerto: 8900,
  // El puente atiende con dos nombres, y el navegador los trata como dos origenes distintos:
  // - el de control: el inicio, /abrir y los sitios que corren en esta PC (modo con ingreso);
  // - el de contenido: las copias de sitios de afuera, que asi no pueden tocar lo de control.
  // Cualquier otro nombre se rechaza (defensa contra DNS rebinding).
  hostControl: 'localhost:8900',
  hostContenido: '127.0.0.1:8900',
  // Prefijo bajo el que se sirve la copia de cada sitio: /s/<esquema>/<host>/<ruta>
  prefijoSitio: '/s',
  // Prefijo de los archivos propios del marcador (cliente y nucleo compartido).
  prefijoMarcador: '/_marcador',
  // Modo con ingreso, solo para sitios que corren en la PC. En false el puente vuelve a ser solo para mirar.
  modoIngreso: true,
  // Tope del cuerpo de un pedido que se le reenvia a un sitio de la PC.
  cuerpoMaxBytes: 10 * 1024 * 1024,
  // Tope de una pagina o de una hoja de estilo que el puente lee entera para reescribirla.
  textoMaxBytes: 15 * 1024 * 1024,
  // Tope de lo que el marcador le manda al comando en un aviso (la lista de cambios de una pagina).
  avisoMaxBytes: 3 * 1024 * 1024,
  // Cuanto puede esperar, como mucho, quien pide los cambios con ?esperar=.
  esperaMaxSegundos: 50,
  // Cuanto se espera al sitio antes de avisar que no responde.
  timeoutMs: 15000,
  // Tipos de archivo que el puente sirve de su propia carpeta.
  tiposMime: {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
  },
})
