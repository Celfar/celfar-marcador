#!/usr/bin/env node
/**
 * Compuerta de calidad. Se copia a <app>/scripts/verificar.mjs. Corre con `npm run verificar`, sola antes
 * de cada deploy ("predeploy": "npm run verificar") y en el CI. Solo Node (>= 22.13 para node:sqlite).
 * Sale 1 si un paso FALLA; los AVISOS no frenan pero quedan a la vista.
 *
 *   node scripts/verificar.mjs                      todo
 *   node scripts/verificar.mjs --solo=migraciones   pasos separados por coma
 *   node scripts/verificar.mjs --completo           suma `npm audit` (necesita red; para CI)
 *   node scripts/verificar.mjs --raiz=../otra-app   otra carpeta (lo usa checar_calidad.py)
 *
 * Pasos: sintaxis, lint, tipos, tests, build, migraciones, entorno, datos (JSON-LD), higiene.
 * Configuracion opcional en package.json:
 *   "calidad": {
 *     "excluir": ["public/vendor"],     // codigo de terceros que no se mira
 *     "sinLint": "motivo",              // exencion explicita; sin motivo, no tener lint FALLA
 *     "sinTipos": "motivo",             // idem para tipos
 *     "minTests": 20,                   // piso de tests (por defecto 1)
 *     "build": "preparar",              // script que arma lo que se publica
 *     "envExtras": ["NOMBRE"],          // variables que existen pero no se declaran
 *     "migraciones": { "baseSql": "schema.sql", "legadoHasta": 7 }  // hasta la 7 no exige rollback
 *   }
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
const opcion = (nombre) => {
  const a = args.find((x) => x.startsWith(`--${nombre}=`));
  return a ? a.slice(nombre.length + 3) : null;
};
const RAIZ = resolve(opcion('raiz') ?? process.cwd());
const SOLO = opcion('solo') ? opcion('solo').split(',').map((s) => s.trim()) : null;
const COMPLETO = args.includes('--completo');
const ES_WIN = process.platform === 'win32';

const IGNORADAS = new Set(['node_modules', '.git', '.wrangler', '.deploy', 'dist', 'build', 'coverage',
  '.claude', '.impeccable', '.next', '__pycache__']);

// ------------------------------------------------------------------ utilidades
function leerJson(ruta) {
  try { return JSON.parse(readFileSync(ruta, 'utf8')); } catch { return null; }
}
const pkg = leerJson(join(RAIZ, 'package.json'));
const cfg = pkg?.calidad ?? {};
const excluir = (cfg.excluir ?? []).map((p) => p.split('/').join(sep));

function listar(dir, extensiones, acumulado = []) {
  let entradas;
  try { entradas = readdirSync(dir, { withFileTypes: true }); } catch { return acumulado; }
  for (const e of entradas) {
    if (IGNORADAS.has(e.name)) continue;
    const ruta = join(dir, e.name);
    const rel = relative(RAIZ, ruta);
    if (excluir.some((x) => rel === x || rel.startsWith(x + sep))) continue;
    if (e.isDirectory()) listar(ruta, extensiones, acumulado);
    else if (extensiones.some((x) => e.name.endsWith(x))) acumulado.push(ruta);
  }
  return acumulado;
}
const rel = (r) => relative(RAIZ, r).split(sep).join('/');

function correr(cmd, argumentos, extra = {}) {
  // Herramienta de desarrollo que no se publica: todos los comandos son fijos (npx, npm y git) y salen de este archivo,
  // nunca de datos de afuera.
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
  const r = spawnSync(cmd, argumentos, {
    cwd: RAIZ, encoding: 'utf8', shell: ES_WIN && cmd !== process.execPath,
    maxBuffer: 64 * 1024 * 1024, ...extra,
  });
  return { codigo: r.status ?? 1, salida: `${r.stdout ?? ''}${r.stderr ?? ''}`, error: r.error };
}
const ultimas = (texto, n = 12) => texto.trim().split(/\r?\n/).slice(-n);

// De la salida de node:test, cada test que fallo con las lineas de su error. Sin esto, con cientos
// de tests el final de la salida solo trae el conteo y no se sabe cual fue.
const testsQueFallaron = (texto, porTest = 14, tope = 70) => {
  const lineas = texto.split(/\r?\n/);
  const fuera = [];
  for (let i = 0; i < lineas.length && fuera.length < tope; i++) {
    if (!/^\s*(?:not ok \d+|✖)/.test(lineas[i])) continue;
    fuera.push(...lineas.slice(i, i + porTest), '...');
  }
  return fuera.slice(0, tope);
};

const ok = (detalle = []) => ({ estado: 'ok', detalle });
const falla = (detalle) => ({ estado: 'falla', detalle: [].concat(detalle) });
const aviso = (detalle) => ({ estado: 'aviso', detalle: [].concat(detalle) });
const salteado = (motivo) => ({ estado: 'salteado', detalle: [motivo] });

// Saca los comentarios y deja los textos vacios ('...' pasa a ''), para que un ; o un WHERE dentro de un
// texto no enganen a las reglas (en ruta-del-cafe un ; dentro de una nota partia el UPDATE: falso "sin WHERE").
function sinComentariosSql(sql) {
  let salida = '';
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i], d = sql[i + 1];
    if (c === '-' && d === '-') { while (i < sql.length && sql[i] !== '\n') i++; salida += '\n'; continue; }
    if (c === '/' && d === '*') { const fin = sql.indexOf('*/', i + 2); i = fin < 0 ? sql.length : fin + 1; salida += ' '; continue; }
    if (c === "'" || c === '"') {
      i++;
      while (i < sql.length) {
        if (sql[i] === c && sql[i + 1] === c) { i += 2; continue; }
        if (sql[i] === c) break;
        i++;
      }
      salida += c + c;
      continue;
    }
    salida += c;
  }
  return salida;
}

// ------------------------------------------------------------------ pasos
// Revisar de a un archivo con `node --check` cuesta ~0,4 s por archivo en Windows (177 archivos = 83 s,
// inaceptable en un predeploy). Un solo proceso hijo parsea todos con el motor de Node, sin ejecutar nada.
const REVISOR_SINTAXIS = String.raw`
import vm from 'node:vm';
import fs from 'node:fs';
const { files, tipoModulo } = JSON.parse(fs.readFileSync(0, 'utf8'));
const fallas = [];
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/^#!.*/, '//');
  const esModulo = f.endsWith('.mjs') || (f.endsWith('.js') && tipoModulo);
  const comoModulo = () => { new vm.SourceTextModule(src, { identifier: f }); };
  const comoScript = () => { new vm.Script('(function(exports,require,module,__filename,__dirname){' + src + '\n})', { filename: f }); };
  try { if (esModulo) comoModulo(); else comoScript(); }
  catch (e) {
    let error = e;
    if (!esModulo && /import|export|Unexpected/.test(e.message)) { try { comoModulo(); continue; } catch (e2) { error = e2; } }
    fallas.push(f + ': ' + error.name + ': ' + error.message);
  }
}
process.stdout.write(JSON.stringify(fallas));
`;

function pasoSintaxis() {
  const archivos = listar(RAIZ, ['.js', '.mjs', '.cjs']);
  if (!archivos.length) return salteado('no hay archivos JavaScript');
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', REVISOR_SINTAXIS], {
    cwd: RAIZ, encoding: 'utf8', input: JSON.stringify({ files: archivos, tipoModulo: pkg?.type === 'module' }), maxBuffer: 64 * 1024 * 1024,
  });
  let fallas;
  try { fallas = JSON.parse(r.stdout); } catch { return falla([`el revisor de sintaxis no respondio: ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`]); }
  fallas = fallas.map((l) => l.split(RAIZ + sep).join('').split(sep).join('/'));
  return fallas.length ? falla(fallas) : ok([`${archivos.length} archivos sin errores de sintaxis`]);
}

function pasoLint() {
  const tiene = ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs'].some((f) => existsSync(join(RAIZ, f)));
  if (!tiene) {
    return cfg.sinLint
      ? aviso([`sin lint, exento: ${cfg.sinLint}`])
      : falla(['no hay eslint.config.mjs. Copiar la plantilla de la skill calidad (assets/eslint.config.mjs) o declarar "calidad.sinLint" con el motivo']);
  }
  const r = correr('npx', ['--no-install', 'eslint', '.', '--max-warnings=0']);
  return r.codigo === 0 ? ok(['eslint sin errores ni avisos']) : falla(ultimas(r.salida, 25));
}

function pasoTipos() {
  const archivo = ['tsconfig.json', 'jsconfig.json'].find((f) => existsSync(join(RAIZ, f)));
  if (!archivo) {
    return cfg.sinTipos
      ? aviso([`sin chequeo de tipos, exento: ${cfg.sinTipos}`])
      : falla(['no hay jsconfig.json. Copiar la plantilla de la skill calidad (assets/jsconfig.json) o declarar "calidad.sinTipos" con el motivo']);
  }
  const r = correr('npx', ['--no-install', 'tsc', '-p', archivo, '--noEmit']);
  return r.codigo === 0 ? ok([`tsc -p ${archivo} sin errores`]) : falla(ultimas(r.salida, 25));
}

function pasoTests() {
  if (!pkg?.scripts?.test) return falla(['package.json no tiene script "test"']);
  const problemas = [];
  const archivosTest = listar(RAIZ, ['.test.js', '.test.mjs', '.spec.js']);
  for (const f of archivosTest) {
    const txt = readFileSync(f, 'utf8');
    if (/\b(?:test|it|describe|suite)\.only\s*\(/.test(txt)) problemas.push(`${rel(f)} tiene .only: el resto de los tests no corre`);
  }
  if (problemas.length) return falla(problemas);
  const r = correr('npm', ['run', 'test', '--silent']);
  const n = (rx) => { const m = r.salida.match(rx); return m ? Number(m[1]) : null; };
  // El corredor escribe "ℹ tests N" en una terminal y "# tests N" (TAP) cuando no hay terminal, como en el CI.
  const total = n(/(?:ℹ|#) tests (\d+)/), fallaron = n(/(?:ℹ|#) fail (\d+)/), salteados = n(/(?:ℹ|#) skipped (\d+)/), pendientes = n(/(?:ℹ|#) todo (\d+)/);
  if (r.codigo !== 0) return falla([...testsQueFallaron(r.salida), ...ultimas(r.salida, 12)]);
  const minimo = cfg.minTests ?? 1;
  if (total !== null && total < minimo) return falla([`corrieron ${total} tests y el piso es ${minimo}`]);
  const notas = total !== null ? [`${total} tests, ${fallaron ?? 0} fallan`] : ['paso (sin conteo: el corredor no es node:test)'];
  const raros = [];
  if (salteados) raros.push(`${salteados} saltados`);
  if (pendientes) raros.push(`${pendientes} pendientes (todo)`);
  return raros.length ? aviso([...notas, ...raros]) : ok(notas);
}

function pasoBuild() {
  const nombre = cfg.build ?? ['preparar', 'deploy:preparar', 'build'].find((s) => pkg?.scripts?.[s]);
  if (!nombre || !pkg?.scripts?.[nombre]) return salteado('no hay script de build/preparar');
  const r = correr('npm', ['run', nombre, '--silent']);
  return r.codigo === 0 ? ok([`npm run ${nombre} termino bien`]) : falla(ultimas(r.salida, 20));
}

/** @type {[RegExp, string][]} */
const PELIGROSAS = [
  [/\bDROP\s+(TABLE|COLUMN)\b/i, 'DROP TABLE/COLUMN: borra datos'],
  [/\bALTER\s+TABLE\s+\S+\s+RENAME\b/i, 'RENAME: el codigo viejo deja de encontrar el nombre'],
  [/\bTRUNCATE\b/i, 'TRUNCATE: borra todo'],
  [/\bDELETE\s+FROM\s+\w+\s*;/i, 'DELETE sin WHERE'],
  [/\bUPDATE\s+\w+\s+SET\b(?:(?!\bWHERE\b)[^;])*;/i, 'UPDATE sin WHERE'],
  [/\bADD\s+COLUMN\b[^;,]*\bNOT\s+NULL\b(?![^;,]*\bDEFAULT\b)/i, 'ADD COLUMN NOT NULL sin DEFAULT: falla con filas existentes y rompe los INSERT del codigo viejo'],
];

function rollbackDe(sql) {
  const lineas = sql.split(/\r?\n/);
  const i = lineas.findIndex((l) => /^--\s*ROLLBACK\s*:/i.test(l));
  if (i < 0) return null;
  const cabecera = lineas[i].replace(/^--\s*ROLLBACK\s*:/i, '').trim();
  const cuerpo = [];
  for (const l of lineas.slice(i + 1)) {
    if (!/^--/.test(l)) break;
    cuerpo.push(l.replace(/^--\s?/, ''));
  }
  return { cabecera, sql: cuerpo.join('\n').trim() };
}

function fotoEsquema(db) {
  const tablas = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const foto = {};
  for (const { name } of tablas) {
    foto[`tabla ${name}`] = db.prepare(`PRAGMA table_info("${name}")`).all()
      .map((c) => `${c.name}:${c.type}:${c.notnull}:${c.dflt_value}:${c.pk}`).join('|');
  }
  for (const { type, name } of db.prepare("SELECT type, name FROM sqlite_master WHERE type IN ('index','trigger','view') AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
    foto[`${type} ${name}`] = 'existe';
  }
  return foto;
}
function diferencias(antes, despues) {
  const claves = new Set([...Object.keys(antes), ...Object.keys(despues)]);
  return [...claves].filter((k) => antes[k] !== despues[k]);
}

async function pasoMigraciones() {
  const carpeta = ['migrations', join('supabase', 'migrations')].map((c) => join(RAIZ, c)).find((c) => existsSync(c));
  if (!carpeta) return salteado('no hay carpeta de migraciones');
  const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.sql')).sort();
  if (!archivos.length) return salteado('la carpeta de migraciones esta vacia');
  const conf = cfg.migraciones ?? {};
  const legado = conf.legadoHasta ?? 0;
  const problemas = [], avisos = [];
  const numeros = new Map();
  const datos = [];

  for (const f of archivos) {
    const m = f.match(/^(\d{3,4})[-_][\w.-]+\.sql$/);
    if (!m) { problemas.push(`${f}: el nombre tiene que ser NNN-descripcion.sql o NNNN_descripcion.sql`); continue; }
    const numero = Number(m[1]);
    if (numeros.has(numero)) problemas.push(`${f}: el numero ${numero} ya lo usa ${numeros.get(numero)}`);
    numeros.set(numero, f);
    const sql = readFileSync(join(carpeta, f), 'utf8');
    datos.push({ f, numero, sql });
    const limpio = sinComentariosSql(sql);
    const exigeRollback = numero > legado;

    const destructiva = /^--\s*destructiva\s*:\s*\S.{8,}/im.test(sql);
    for (const [rx, porque] of PELIGROSAS) {
      if (rx.test(limpio)) {
        if (destructiva) avisos.push(`${f}: ${porque} (declarada con "-- destructiva:")`);
        else if (exigeRollback) problemas.push(`${f}: ${porque}. Si es a proposito, declararlo con "-- destructiva: <motivo>" y hacer respaldo antes`);
        else avisos.push(`${f}: ${porque} (migracion anterior a la regla)`);
      }
    }
    if (/\bCREATE\s+(UNIQUE\s+)?(TABLE|INDEX)\s+(?!IF\s+NOT\s+EXISTS)/i.test(limpio) && exigeRollback) {
      avisos.push(`${f}: CREATE sin IF NOT EXISTS, no se puede volver a correr`);
    }
    if (exigeRollback) {
      const rb = rollbackDe(sql);
      if (!rb) problemas.push(`${f}: falta "-- ROLLBACK:" con el SQL para deshacerla (en lineas comentadas) o "-- ROLLBACK: no reversible, <motivo>"`);
      else if (!rb.sql && !/no\s+reversible/i.test(rb.cabecera)) problemas.push(`${f}: "-- ROLLBACK:" esta vacio`);
      else if (!rb.sql && rb.cabecera.length < 25) problemas.push(`${f}: "no reversible" sin motivo ni respaldo`);
    }
  }

  // una migracion que ya se aplico no se edita: se crea otra
  if (existsSync(join(RAIZ, '.git'))) {
    const etiqueta = correr('git', ['tag', '--list', 'pre-deploy-*', '--sort=-creatordate']).salida.trim().split(/\r?\n/)[0];
    if (etiqueta) {
      const d = correr('git', ['diff', '--name-status', etiqueta, '--', rel(carpeta)]).salida;
      for (const l of d.split(/\r?\n/)) {
        const [estado, archivo] = l.split('\t');
        if (estado === 'M') problemas.push(`${archivo}: ya estaba en produccion (${etiqueta}) y se modifico. Se crea una migracion nueva en vez de editar`);
      }
    } else avisos.push('no hay tag pre-deploy-*: no se puede comprobar que no se editen migraciones ya aplicadas');
  }

  // probarlas de verdad en SQLite (D1 es SQLite): subir todas y bajar en orden inverso
  const esD1 = existsSync(join(RAIZ, 'wrangler.toml')) && /d1_databases/.test(readFileSync(join(RAIZ, 'wrangler.toml'), 'utf8'));
  if (esD1 && !problemas.length) {
    let DatabaseSync;
    try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* sin node:sqlite */ }
    if (!DatabaseSync) avisos.push('node:sqlite no esta disponible (hace falta Node >= 22.13): no se probaron las migraciones');
    else {
      const db = new DatabaseSync(':memory:');
      try {
        if (conf.baseSql) db.exec(readFileSync(join(RAIZ, conf.baseSql), 'utf8'));
        const fotos = [fotoEsquema(db)];
        for (const d of datos) {
          try { db.exec(d.sql); } catch (e) { problemas.push(`${d.f}: no se puede aplicar desde cero: ${e.message}. Si necesita un esquema base, declararlo en calidad.migraciones.baseSql`); break; }
          fotos.push(fotoEsquema(db));
        }
        if (!problemas.length) {
          for (let i = datos.length - 1; i >= 0; i--) {
            const d = datos[i];
            const rb = d.numero > legado ? rollbackDe(d.sql) : null;
            if (!rb?.sql) { if (d.numero > legado) break; else continue; }
            try { db.exec(rb.sql); } catch (e) { problemas.push(`${d.f}: el rollback no corre: ${e.message}`); break; }
            const dif = diferencias(fotos[i], fotoEsquema(db));
            if (dif.length) { problemas.push(`${d.f}: el rollback no deja el esquema como estaba antes (${dif.slice(0, 4).join(', ')})`); break; }
          }
        }
      } catch (e) { problemas.push(`no se pudieron probar las migraciones: ${e.message}`); }
      finally { db.close(); }
    }
  }
  const resumen = `${archivos.length} migraciones revisadas`;
  if (problemas.length) return falla([...problemas, ...avisos.map((a) => `(aviso) ${a}`)]);
  return avisos.length ? aviso([resumen, ...avisos]) : ok([resumen]);
}

// ---- entorno: variables que el codigo lee y nadie declaro
const VARIABLES_DEL_SISTEMA = new Set(['NODE_ENV', 'CI', 'PATH', 'HOME', 'USERPROFILE', 'TEMP', 'TMP', 'PWD', 'LANG', 'DEBUG', 'TZ',
  'ASSETS']);   // ASSETS: binding que Cloudflare Pages da solo
function pasoEntorno() {
  const codigo = listar(RAIZ, ['.js', '.mjs', '.cjs', '.ts'])
    .filter((f) => !/\.test\.|\.spec\./.test(f) && !/^(public|test|tests|docs)[\\/]/.test(relative(RAIZ, f)));
  const usadas = new Map();
  const peligrosas = new Set(), vacios = new Set();
  for (const f of codigo) {
    const txt = readFileSync(f, 'utf8');
    for (const m of txt.matchAll(/\b(?:env|process\.env|context\.env)\.([A-Z][A-Z0-9_]{2,})\b|\benv\[['"]([A-Z][A-Z0-9_]{2,})['"]\]/g)) {
      const nombre = m[1] ?? m[2];
      if (!usadas.has(nombre)) usadas.set(nombre, rel(f));
    }
    for (const m of txt.matchAll(/\b(?:env|process\.env)\.([A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASS|CLAVE)[A-Z0-9_]*)\s*(?:\|\||\?\?)\s*(['"`])(.?)/g)) {
      if (m[3] === m[2]) vacios.add(`${rel(f)}: ${m[1]}`);   // ?? '' y despues se valida: se avisa, no se frena
      else peligrosas.add(`${rel(f)}: ${m[1]} tiene un valor por defecto. Si falta el secreto el sistema tiene que negarse a andar, no seguir con uno inventado`);
    }
  }
  const fuentes = ['.env.example', '.dev.vars.example', 'wrangler.toml', 'README.md', 'ARQUITECTURA.md', 'RUNBOOK.md']
    .map((f) => join(RAIZ, f)).filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('\n');
  const extras = new Set(cfg.envExtras ?? []);
  const sinDeclarar = [...usadas].filter(([n]) => !VARIABLES_DEL_SISTEMA.has(n) && !extras.has(n) && !fuentes.includes(n))
    .map(([n, f]) => `${n} (se lee en ${f}) no esta declarada en .env.example, wrangler.toml ni la documentacion`);
  if (sinDeclarar.length || peligrosas.size) return falla([...sinDeclarar, ...peligrosas]);
  const revisar = [...vacios].map((c) => `${c} cae a '' si falta; comprobar que despues se niegue a andar con el valor vacio`);
  if (revisar.length) return aviso([`${usadas.size} variables declaradas`, ...revisar]);
  return usadas.size ? ok([`${usadas.size} variables de entorno, todas declaradas`]) : salteado('el codigo no lee variables de entorno');
}

// ---- datos estructurados: el JSON-LD que esta escrito en el HTML (adaptado del hook validate-schema.py de claude-seo).
// El que arma el servidor en un .js (fichas de producto) no se puede revisar aca: lo cubre un test del armado.
const SCRIPT_LD = /<script\b((?:"[^"]*"|'[^']*'|[^"'>])*)>([\s\S]*?)<\/script\s*>/gi;
const TIPO_LD = /(?:^|\s)type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json(?=\s|$))/i;
const RELLENO = [/\[(?:Business Name|City|Phone|Address|Your|INSERT|URL|Email|Nombre|Ciudad|Tel[eé]fono|Direcci[oó]n|Completar)/i,
  /\bREPLACE(?:_[A-Z]+)*\b/, /\bCOMPLETAR\b/, /lorem ipsum/i, /\bexample\.(?:com|org)\b/i, /\bX{4,}\b/];
const TIPOS_RETIRADOS = { HowTo: 'Google lo dejo de mostrar en 2023', SpecialAnnouncement: 'retirado en julio de 2025',
  CourseInfo: 'retirado en junio de 2025', EstimatedSalary: 'retirado en junio de 2025', LearningVideo: 'retirado en junio de 2025',
  ClaimReview: 'retirado en junio de 2025', VehicleListing: 'retirado en junio de 2025' };
const CONTEXTOS = new Set(['https://schema.org', 'http://schema.org', 'https://schema.org/', 'http://schema.org/']);
const esContexto = (v) => typeof v === 'string' ? CONTEXTOS.has(v)
  : Array.isArray(v) ? v.some(esContexto) : (v && typeof v === 'object' ? esContexto(v['@vocab']) : false);

function revisarNodoLd(nodo, donde, heredaContexto = false) {
  const problemas = [];
  if (!('@context' in nodo) && !heredaContexto) problemas.push(`${donde}: falta @context`);
  else if ('@context' in nodo && !esContexto(nodo['@context'])) problemas.push(`${donde}: @context tiene que ser https://schema.org`);
  const grafo = nodo['@graph'];
  if (!('@type' in nodo) && !Array.isArray(grafo)) problemas.push(`${donde}: falta @type`);
  const texto = JSON.stringify(Object.fromEntries(Object.entries(nodo).filter(([k]) => k !== '@graph')));
  for (const rx of RELLENO) { const m = texto.match(rx); if (m) problemas.push(`${donde}: tiene texto de relleno (${m[0]})`); }
  const tipo = nodo['@type'];
  for (const t of [].concat(tipo ?? [])) if (TIPOS_RETIRADOS[t]) problemas.push(`${donde}: @type ${t} ya no sirve (${TIPOS_RETIRADOS[t]})`);
  if ('@graph' in nodo) {
    if (!Array.isArray(grafo)) problemas.push(`${donde}: @graph tiene que ser una lista`);
    else grafo.forEach((n, i) => {
      if (!n || typeof n !== 'object' || Array.isArray(n)) problemas.push(`${donde}: el elemento ${i + 1} de @graph no es un objeto`);
      else problemas.push(...revisarNodoLd(n, `${donde} @graph[${i + 1}]`, heredaContexto || '@context' in nodo));
    });
  }
  return problemas;
}

function pasoDatosEstructurados() {
  const paginas = listar(RAIZ, ['.html', '.htm']);
  const problemas = [];
  let bloques = 0;
  for (const f of paginas) {
    const html = readFileSync(f, 'utf8');
    let n = 0;
    for (const [, atributos, cuerpo] of html.matchAll(SCRIPT_LD)) {
      if (!TIPO_LD.test(atributos)) continue;
      n++; bloques++;
      const donde = `${rel(f)} bloque ${n}`;
      const texto = cuerpo.trim();
      if (/^(?:\{\{|\$\{|<%|<\?)/.test(texto)) continue;   // plantilla que se completa al servir
      let datos;
      try { datos = JSON.parse(texto); } catch (e) { problemas.push(`${donde}: el JSON no se puede leer (${e.message})`); continue; }
      const nodos = Array.isArray(datos) ? datos : [datos];
      for (const nodo of nodos) {
        if (!nodo || typeof nodo !== 'object' || Array.isArray(nodo)) problemas.push(`${donde}: cada elemento tiene que ser un objeto`);
        else problemas.push(...revisarNodoLd(nodo, donde));
      }
    }
  }
  if (!bloques) return salteado('ninguna pagina tiene JSON-LD escrito en el HTML');
  return problemas.length ? falla(problemas) : ok([`${bloques} bloques de JSON-LD en ${paginas.length} paginas, sin problemas`]);
}

function pasoHigiene() {
  const problemas = [], avisos = [];
  if (pkg) {
    const hayDeps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length > 0;
    if (hayDeps && !existsSync(join(RAIZ, 'package-lock.json'))) problemas.push('hay dependencias y no hay package-lock.json commiteado');
    const sueltas = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).filter(([, v]) => /^[\^~*]|latest|^>/.test(v)).map(([k]) => k);
    if (sueltas.length) avisos.push(`versiones sin fijar: ${sueltas.join(', ')} (un npm install podria traer otra)`);
  }
  if (existsSync(join(RAIZ, '.git'))) {
    const gi = existsSync(join(RAIZ, '.gitignore')) ? readFileSync(join(RAIZ, '.gitignore'), 'utf8') : '';
    const exigidos = ['.env', 'node_modules'].concat(existsSync(join(RAIZ, 'wrangler.toml')) ? ['.dev.vars'] : []);
    for (const patron of exigidos) {
      if (!gi.split(/\r?\n/).some((l) => l.trim().replace(/^\//, '').replace(/\/$/, '').startsWith(patron))) problemas.push(`.gitignore no incluye ${patron}`);
    }
    const versionados = correr('git', ['ls-files', '.env', '.dev.vars']).salida.trim();
    if (versionados) problemas.push(`hay secretos commiteados: ${versionados.split(/\r?\n/).join(', ')}`);
  }
  if (COMPLETO && pkg) {
    const r = correr('npm', ['audit', '--audit-level=high']);
    if (r.codigo !== 0) {
      if (/ENOTFOUND|EAI_AGAIN|network|ECONNREFUSED/i.test(r.salida)) avisos.push('npm audit no pudo conectarse');
      else problemas.push(...ultimas(r.salida, 8).map((l) => `npm audit: ${l}`));
    }
  }
  if (problemas.length) return falla([...problemas, ...avisos.map((a) => `(aviso) ${a}`)]);
  return avisos.length ? aviso(avisos) : ok(['lockfile, .gitignore y secretos en orden']);
}

/** @type {[string, string, () => any][]} */
const PASOS = [
  ['sintaxis', 'Sintaxis de todo el JavaScript', pasoSintaxis],
  ['lint', 'Lint (errores reales, no estilo)', pasoLint],
  ['tipos', 'Chequeo de tipos', pasoTipos],
  ['tests', 'Tests', pasoTests],
  ['build', 'Build / preparar el deploy', pasoBuild],
  ['migraciones', 'Migraciones: seguras y con rollback', pasoMigraciones],
  ['entorno', 'Variables de entorno declaradas', pasoEntorno],
  ['datos', 'Datos estructurados (JSON-LD)', pasoDatosEstructurados],
  ['higiene', 'Higiene del repo', pasoHigiene],
];

// ------------------------------------------------------------------ main
const MARCA = { ok: 'ok     ', falla: 'FALLA  ', aviso: 'aviso  ', salteado: 'salteo ' };
let hayFalla = false;
const cuenta = { ok: 0, falla: 0, aviso: 0, salteado: 0 };
console.log(`VERIFICAR  ${RAIZ}\n`);
for (const [id, nombre, fn] of PASOS) {
  if (SOLO && !SOLO.includes(id)) continue;
  const t0 = Date.now();
  let r;
  try { r = await fn(); } catch (e) { r = falla([`el paso se rompio: ${e.message}`]); }
  cuenta[r.estado]++;
  if (r.estado === 'falla') hayFalla = true;
  console.log(`${MARCA[r.estado]}${nombre}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  for (const l of r.detalle) console.log(`          ${l}`);
}
console.log(`\n${cuenta.ok} ok, ${cuenta.aviso} avisos, ${cuenta.falla} fallas, ${cuenta.salteado} salteados.`);
if (hayFalla) console.log('\nNO se publica: arreglar las fallas y volver a correr `npm run verificar`.');
process.exit(hayFalla ? 1 : 0);
