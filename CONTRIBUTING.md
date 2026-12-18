# Contributing

Thanks for taking the time. Marcador is small on purpose, so a few rules keep it that way.

## Run it

You need Node.js 22 or newer and Chrome, Edge or Brave.

```
npm install          # only the tools for lint and types; the marker itself has no dependencies
npm test             # all tests (one of them opens a real headless browser)
npm run verificar    # the gate: syntax, lint, types, tests and the single-file build
node src/cli.js http://localhost:3000
```

`npm run verificar` has to pass before a pull request is merged. CI runs it on Linux, macOS and Windows.

## Rules

- **No runtime dependencies.** If a change needs a package to run, open an issue first.
- **Logic lives in `src/core/` and has tests.** Core modules do not touch the network, the disk or the DOM, so they are tested with `node --test` alone. `src/net/`, `src/cli.js`, `src/mcp.js` and `marcador/marcador.js` only wire things together.
- **Every text a person reads is in `src/core/idioma/`**, in English (`en.js`) and Spanish (`es.js`). A test fails if a key is missing in one of them.
- **Errors carry a code.** `throw falla('code', data)` and add the text for that code in both language files.
- **A bug fix comes with the test that fails without it.**
- **Nothing leaves the machine.** No telemetry, no calls to third parties.

The code and its comments are in Spanish: the project started as an internal tool in Argentina. Issues, pull requests and commit messages in English are welcome.

`ARQUITECTURA.md` says where each thing goes and `FRAGILIDAD.md` lists what breaks easily and why. Both are worth reading before touching the bridge, the browser mode or the MCP server.

## Reporting a bug

Use the bug template. The most useful details are the operating system, the Node version, the browser, the mode (browser window or `--bridge`) and the framework or dev server of the page you were marking.

Security problems do not go in a public issue: see `SECURITY.md`.
