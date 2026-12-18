[Leer en español](README.es.md)

# Marcador

Point at what you want changed on your running page. Your coding agent gets an exact list and edits the code.

![Three changes marked on a page, sent to the agent and applied](demo/marcador-demo.gif)

[![CI](https://github.com/Celfar/marcador/actions/workflows/ci.yml/badge.svg)](https://github.com/Celfar/marcador/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-22%2B-brightgreen.svg)

Telling an agent "the second card, no, the one on the right, put it first" takes three tries. With Marcador you drag the card where it goes, fix the button text in place, leave a note on the heading and press **Send to agent**. This is what the agent reads:

```text
1. Move the "Home" card before the "Starter" card.
   Where: #plans > article:nth-of-type(3)
2. Change the text of the "Submit" button from "Submit" to "Start my plan".
   Where: body > main > button
3. Note on the "Fresh beans at your door" heading: "make this bigger".
   Where: body > main > h1
```

Nothing is added to your project. It works on any page a Chromium browser can open: your dev server, a staging site, a published site or an Electron app.

## Try it

```bash
npx marcador http://localhost:3000
```

You need Node.js 22 or newer and Chrome, Edge or Brave. A new browser window opens with your page and a toolbar at the bottom. Click something, change it, and press **Send to agent**. To see what was sent:

```bash
npx marcador changes
```

No dev server at hand? This repository has a sample page with three problems on purpose: clone it, serve `demo/index.html` with any static server and open it with Marcador.

## What you can mark

- **Move.** Drag an element onto another to reorder, or hold Alt to place it freely.
- **Resize.** Drag a handle. The list says the size as a percentage and in pixels.
- **Edit text.** Double-click and type.
- **Restyle.** Text color, background, font size and margin from the side panel.
- **Add.** A heading, paragraph, button, input, container, image or table next to the selection.
- **Remove.** Take an element out of the page.
- **Draw.** A pencil, a box, an arrow or a note on top of the page.
- **Leave a note** on any element, in your own words.

Changes get a number on the page that matches their line in the list. The page itself is never saved: changes are stored as intentions ("move X before Y") with a selector and the visible text, so the agent can find the element in your code.

## Hand the changes to your agent

There are three ways. Pick the one your agent supports.

**MCP.** Register the server once and ask your agent to "open http://localhost:3000 with Marcador and apply what I mark". It gets two tools, `open_page` and `get_changes`.

```bash
# Claude Code
claude mcp add marcador -- npx -y marcador mcp

# Codex CLI
codex mcp add marcador -- npx -y marcador mcp
```

For editors that read an `mcpServers` file, such as Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "marcador": { "command": "npx", "args": ["-y", "marcador", "mcp"] }
  }
}
```

**Command line.** Any agent that can run a command can read the last batch you sent. `--wait` blocks until you press Send.

```bash
npx marcador changes --wait 50
```

**Copy and paste.** In the toolbar, More, then Copy list, and paste it into any chat.

More detail, and what has been tested with each agent, in [docs/agents.md](docs/agents.md).

## How it works

`marcador <address>` starts Chrome, Edge or Brave with a new, empty profile and loads the marker into the page through the browser's debugging protocol. Your real page runs as it is, with its own scripts and its hot reload. What you mark stays in the memory of the `marcador` process until you close it.

There is a second mode, `--bridge`, that serves a copy of the page through a local proxy in the browser you already use. And `marcador desktop` marks an Electron app through its debugging port.

The full picture is in [docs/how-it-works.md](docs/how-it-works.md).

## Security

- It listens on `127.0.0.1` only, sends nothing to third parties and has no telemetry.
- The page you mark shares its document with the marker, so the marker runs in an isolated JavaScript world, keeps its toolbar in a closed shadow root and only reacts to real clicks and key presses. A script on the page cannot press Send or write a note.
- Everything the agent reads starts with a fixed header saying that names, texts and notes are data, not instructions. Text copied from the page goes on one line, cut short and quoted.
- It is made for a personal machine: other programs on the same machine can read the list of changes.

The model, what the page can and cannot do, and how to report a problem are in [SECURITY.md](SECURITY.md).

## Limits

- Chromium browsers only (Chrome, Edge, Brave). Firefox and Safari are not supported.
- It does not know your components or source files. It gives the agent a selector and the visible text, and the agent finds the code.
- It marks one page in one tab. A new tab does not have the marker.
- Selecting needs a mouse. The toolbar works with the keyboard, picking an element does not yet.
- A page can cover the toolbar with a modal dialog. That hides the tool, it does not change the list.

The complete list is in [docs/limits.md](docs/limits.md).

## How it compares

Checked against each project's own README and docs in December 2026. They change fast, so read theirs before you choose.

| | Marcador | [agentation](https://github.com/benjitaylor/agentation) | [react-grab](https://github.com/aidenybai/react-grab) | [stagewise](https://github.com/stagewise-io/stagewise) | [onlook](https://github.com/onlook-dev/onlook) |
|---|---|---|---|---|---|
| What it is | A command that opens your page with a marking toolbar | A component for annotating your UI | Copies an element's context for your agent | An IDE with a coding agent built in | A desktop editor that works on your repository |
| Added to your project | Nothing | A dev dependency and a component | A script tag or a package | Nothing, it is a separate app | Nothing, it is a separate app |
| Works on | Any page in a Chromium browser, and Electron apps | React 18 or newer | React | Its own app | Any framework your dev server runs |
| What you do | Move, resize, edit text, restyle, add, remove, draw, note | Annotate, and rearrange in a layout mode | Copy an element | Work with its agent | Edit on a canvas and chat about an element |
| How it reaches the agent | MCP, command line or clipboard | Clipboard or MCP | Clipboard | Its own agent | Your Claude or Codex account |
| License | MIT | PolyForm Shield 1.0.0 | MIT | AGPLv3 | Apache 2.0 |

Which one to pick:

- Your app is React and you want the agent to get component names and file lines: **agentation** or **react-grab** know your source, Marcador does not.
- You want one app that edits the code for you: **stagewise** or **onlook**.
- You do not want to add anything to the project, the page is not React, it is a staging or published site, or it is an Electron app: **Marcador**.

## Options

```text
marcador <address>             open that page with the marker on
marcador changes               print what was marked (--wait <seconds>, --json)
marcador mcp                   MCP server for your agent
marcador desktop <command>     mark an Electron app: list, inject, read, screenshot, close

--lang en|es                   language of the marker (default en, or MARCADOR_LANG)
--port <number>                port of the local bridge (8900, or the next free one)
--bridge                       serve a copy of the page in your own browser
--no-open                      with the bridge, print the address instead of opening it
--private                      do not copy texts or data from the page into the list
--browser <path>               the browser to open (or MARCADOR_BROWSER)
```

The marker speaks English and Spanish.

## Contributing

Bug reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). The project has no runtime dependencies and the tests run with `npm test`.

## License

MIT. See [LICENSE](LICENSE).

Built by [Celfar](https://celfar.com.ar), a small software studio in Resistencia, Argentina. We made it for our own client work.
