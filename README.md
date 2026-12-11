[Leer en español](README.es.md)

# Celfar Marcador

A local tool to mark screen changes on a web page or a desktop app by dragging with the mouse, without touching code. It does not edit the site: it records a list of instructions ("move card X before card Y", "width 49% to 38%", "hide button Z") that the developer, or an AI coding assistant such as Claude, then applies in the real project.

We built it for our own work at Celfar: the person who knows what the page should look like marks it, and the change list goes to whoever writes the code. The interface text is in Spanish.

## How it works

1. A small Node server (the "bridge") runs on this machine, port 8900.
2. You open `http://localhost:8900/abrir?sitio=<address>`. The bridge serves a copy of that page with the marker loaded on top. The real site is never modified.
3. Click to select, drag to move (onto another element to reorder, onto empty space to place it freely), pull a corner to resize, double click to edit a text. A side panel hides elements, changes color, background, font size and spacing, adds one of seven new pieces, draws (pencil, box, arrow, note) and stores a note.
4. Every change is stored as an intention with a stable reference to the element (id, DOM path and visible text) and a readable name such as "button Send" or "third card of the Projects section".
5. The list comes out as JSON and Markdown: `window.__marcador.exportar()` from a browser automation tool, or the "Bajar copia" button, which downloads `cambios.json` and `cambios.md`.

It covers three cases:

| What you mark | How | Scripts of the page |
|---|---|---|
| A published site | The copy is served on `127.0.0.1:8900` | Off (a checkbox on the start page turns them on) |
| A site running on this machine, with login | Served on `localhost:8900`, forms and cookies are forwarded | On |
| An Electron desktop app | Injected through its debugging port | The app's own |

## Requirements

Node.js 22 or newer. No dependencies, so there is no `npm install` step.

## Run it

```bash
npm start      # bridge on http://localhost:8900
npm test       # 175 tests, no browser needed
```

On Windows, `arrancar.cmd` starts the bridge and opens the start page.

### Desktop apps (Electron)

`src/escritorio.js` injects the same marker into a desktop app that was started with `--remote-debugging-port`, through the Chrome DevTools Protocol:

```bash
node src/escritorio.js listar   --puerto 9333
node src/escritorio.js inyectar --puerto 9333 --titulo "App title"
node src/escritorio.js leer     --puerto 9333
node src/escritorio.js captura  --puerto 9333 --archivo screen.png
node src/escritorio.js cerrar   --puerto 9333
```

`npm run empaquetar` builds `dist/marcador-inyectable.js`, the single-file version that gets injected.

While an app runs with the debugging port open, any program on that machine can drive it. Open it that way only with test data, and close it when you finish.

## Configuration

Everything is in `src/config.js` (host, port, the two allowed host names, size limits, timeout). There are no accounts, tokens or secrets, so there is no `.env`.

## How it is built

| Folder | Role |
|---|---|
| `src/core/` | Pure logic, tested with `node --test` and a minimal fake DOM: parse addresses, rewrite HTML and CSS for the copy and decide which headers pass (`puente.js`), element references and readable names (`referencias.js`), the change log with undo and its JSON and Markdown output (`registro.js`), drawings (`dibujo.js`), the seven pieces (`piezas.js`), debugging protocol messages (`cdp.js`), text limits (`texto.js`). |
| `src/net/` | Delivery: the HTTP bridge (`servidor.js`) and the DevTools WebSocket connection (`cdp-ws.js`). |
| `marcador/` | The browser client: toolbar, panel, selection box, drag and resize. It imports the same `src/core/` modules the server tests. |
| `scripts/empaquetar.mjs` | Joins the client and its core into one injectable file. |

Decisions we can explain:

- **Local only.** The bridge listens on `127.0.0.1` and accepts two exact `Host` values, so a page on the internet cannot reach it through DNS rebinding. The desktop client only talks to this same machine.
- **Two origins.** The start page, `/abrir` and local sites with login live on `localhost:8900`; copies of outside sites live on `127.0.0.1:8900`. The browser treats them as different origins, so a copied page cannot read or drive the control side.
- **Only what you opened.** What is open lives in the server's memory, not in a cookie a page could write. The bridge serves that one site, follows redirects only to public addresses, and requests for anything else get a 403. The control origin rejects requests that come from another page (`Sec-Fetch-Site`).
- **Scripts are turned off by the browser.** With scripts off, the copy carries a Content Security Policy that only lets the marker's own folder run. Stripping `<script>` tags is a first layer, not the barrier.
- **Intentions, not pixels.** A change is saved as "move X before Y" with three ways to find the element again, because the code that applies it has to survive a different screen width.
- **No personal data from screens with login.** On those screens only interface text is copied (buttons, labels, column headers, menus). Everything else is named by type and position ("cell 1 of row 2 of the table"), and no `data-` attribute or previous text is stored. A screenshot still shows what is on the screen.

## Limits

- The copy of a published site is for marking how it looks. With its scripts off, anything built with JavaScript may be missing.
- One site is open at a time. Opening another one closes the previous copy.
- Element ids are kept in the exported path. If a system puts personal data in an id, it will show up there.
- Tested on Chromium-based browsers and on Electron apps.

## License

MIT. See [LICENSE](LICENSE).

## Contact

Built by Celfar, Resistencia, Argentina. https://celfar.com.ar
