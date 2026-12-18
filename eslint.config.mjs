// Lint de errores reales, no de estilo. Copiar a la raiz del proyecto como eslint.config.mjs.
// Dependencias de desarrollo (versiones fijas): npm i -D --save-exact eslint @eslint/js globals
//
// Que atrapa: variables que no existen (un typo en un nombre), variables sin usar (codigo que quedo
// huerfano), comparaciones que nunca dan lo que se espera, codigo inalcanzable, `catch` vacios,
// duplicados en objetos y `switch`. Lo que NO mira: formato, comillas, punto y coma. De eso no depende
// que algo se rompa, y discutirlo es perder tiempo.
import js from '@eslint/js';
import globals from 'globals';

// Globales del proyecto que no vienen de Node ni del navegador (una libreria cargada con <script>, por ejemplo).
// Cada una es una dependencia oculta: el archivo que la usa solo anda si otro script se cargo antes. Anotarlas aca
// las deja a la vista; si pueden ser un import, mejor.
const globalesDelProyecto = { /* L: 'readonly' */ };

const reglas = {
  'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-var': 'error',
  'no-throw-literal': 'error',
  'no-self-compare': 'error',
  'no-template-curly-in-string': 'error',
  'no-promise-executor-return': 'error',
  'no-unmodified-loop-condition': 'error',
  'no-unreachable-loop': 'error',
  'no-constructor-return': 'error',
  'array-callback-return': 'error',
  // sacar caracteres de control de un texto es justamente para lo que se escriben esas expresiones
  'no-control-regex': 'off',
};

export default [
  { ignores: ['node_modules/**', 'interno/**', '.deploy/**', '.wrangler/**', 'dist/**', 'build/**', 'coverage/**', '.claude/**', '**/*.min.js', 'public/vendor/**', 'public/assets/vendor/**'] },
  js.configs.recommended,
  {
    // servidor, scripts y tests: Node + las APIs que Cloudflare da en las Functions (Request, Response, fetch, crypto...)
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { ecmaVersion: 2025, sourceType: 'module', globals: { ...globals.node, ...globals.serviceworker } },
    rules: reglas,
  },
  {
    // codigo que corre en el navegador: el cliente del marcador y el nucleo que comparte con Node
    files: ['marcador/**/*.{js,mjs}', 'src/core/**/*.js'],
    languageOptions: { globals: { ...globals.browser, ...globalesDelProyecto } },
  },
  {
    // archivos CommonJS (si los hay)
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
  },
];
