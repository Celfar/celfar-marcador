[Leer en español](README.es.md)

# Celfar Marcador

A local tool to mark screen changes on a web page by dragging with the mouse, without touching code. It does not edit the site: it records a list of instructions ("move card X before card Y", "width 49% to 38%", "hide button Z") that a developer, or an AI coding assistant such as Claude, then applies to the real project.

We built it for our own work at Celfar: the person who knows what the page should look like marks it, and the change list goes to whoever writes the code. The interface text is in Spanish.

## How it works

1. A small Node server (the "bridge") runs on `127.0.0.1:8900`.
2. You open `http://127.0.0.1:8900/abrir?sitio=<address>`. The bridge serves a copy of that page with its Content Security Policy and its scripts removed, and the marker loaded on top. The real site is never modified.
3. Click to select, drag to move, pull a corner to resize, double click to edit a text. A side panel hides elements, changes color, background, font and spacing, adds one of seven new pieces, draws (pencil, box, arrow) and saves a note.
4. Every change is stored as an intention with a stable reference to the element (id or data attribute, DOM path and visible text) and a readable name such as "button Send" or "third card of the Projects section".
5. The list comes out as JSON and Markdown: `window.__marcador.exportar()` from a browser automation tool, or the "Guardar" button, which downloads `cambios.json` and `cambios.md`.

If a page comes out empty because it is built with JavaScript, the start page has a checkbox to keep the site's scripts running.

## Requirements

Node.js 22 or newer. No dependencies, so there is no `npm install` step.

## Run it

```bash
npm start      # bridge on http://127.0.0.1:8900
npm test       # 117 tests, no browser needed
```

On Windows, `arrancar.cmd` starts the bridge and opens the start page.

### Desktop apps (Electron)

`src/escritorio.js` injects the same marker into a desktop app that was started with `--remote-debugging-port`, through the Chrome DevTools Protocol:

```bash
node src/escritorio.js listar   --puerto 9333
node src/escritorio.js inyectar --puerto 9333 --titulo "App title"
node src/escritorio.js leer     --puerto 9333
node src/escritorio.js captura  --puerto 9333 --archivo screen.png
```

`npm run empaquetar` builds `dist/marcador-inyectable.js`, the single-file version that gets injected.

## Configuration

Everything is in `src/config.js` (host, port, allowed host names, cookie names, request body limit, timeout). There are no accounts, tokens or secrets, so there is no `.env`.

## How it is built

| Folder | Role |
|---|---|
| `src/core/` | Pure logic, tested with `node --test` and a minimal fake DOM: parse addresses and rewrite HTML and CSS for the copy (`puente.js`), element references and readable names (`referencias.js`), the change log with undo and its JSON and Markdown output (`registro.js`), drawings (`dibujo.js`), the seven pieces (`piezas.js`), DevTools Protocol messages (`cdp.js`). |
| `src/net/` | Delivery: the HTTP bridge (`servidor.js`) and the DevTools WebSocket connection (`cdp-ws.js`). |
| `marcador/` | The browser client: toolbar, panel, selection box, drag and resize. It imports the same `src/core/` modules the server tests. |
| `scripts/empaquetar.mjs` | Joins the client and its core into one injectable file. |

Decisions we can explain:

- **Local only.** The bridge listens on `127.0.0.1` and checks the `Host` header against an allow list, so a page on the internet cannot reach it through DNS rebinding. The desktop client only talks to this same machine.
- **The copy is for marking, not for testing.** Removing the site's CSP and scripts lets the marker run on any page and keeps the site's own code from fighting the drag and drop.
- **Intentions, not pixels.** A change is saved as "move X before Y" with three ways to find the element again, because the code that applies it has to survive a different screen width.
- **Login only for local sites.** Forwarding of form posts and cookies is limited to sites running on the same machine; a cross-site or originless POST gets a 403 and the bridge's own cookies never reach the site.

## License

MIT. See [LICENSE](LICENSE).

## Contact

Built by Celfar, Resistencia, Argentina. https://celfar.com.ar
