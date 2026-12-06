// Unica configuracion del puente. Nada de estos valores va suelto en otro archivo.

export const CONFIG = Object.freeze({
  // Solo la propia PC. Nunca 0.0.0.0.
  host: '127.0.0.1',
  puerto: 8900,
  // Nombres de host con los que el navegador puede pedirle al puente (defensa contra DNS rebinding).
  hostsPermitidos: ['127.0.0.1:8900', 'localhost:8900'],
  // Prefijo bajo el que se sirve la copia de cada sitio: /s/<esquema>/<host>/<ruta>
  prefijoSitio: '/s',
  // Prefijo de los archivos propios del marcador (cliente y nucleo compartido).
  prefijoMarcador: '/_marcador',
  // Cookie que mantiene encendidos los scripts del sitio (por defecto se apagan).
  cookieScripts: 'marcador_scripts',
  // Cookie que recuerda que sitio de la PC esta abierto (para reenviarle las rutas de la raiz).
  cookieSitio: 'marcador_sitio',
  // Modo con ingreso, solo para sitios que corren en la PC. En false el puente vuelve a ser solo para mirar.
  modoIngreso: true,
  // Tope del cuerpo de un pedido que se le reenvia a un sitio de la PC.
  cuerpoMaxBytes: 10 * 1024 * 1024,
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
