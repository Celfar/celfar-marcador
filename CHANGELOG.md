# Changelog

## 1.0.1

- On macOS and Linux the temporary browser profile could be left behind in the temp folder after closing. Marcador now waits until it stays deleted.

## 1.0.0

First public release.

- `marcador <address>` opens a page in Chrome, Edge or Brave with a marking toolbar on top. Nothing is added to your project.
- Mark by hand: move, resize, edit text, restyle, add, remove, draw and leave notes. Each change gets a number on the page that matches its line in the list.
- **Send to agent** closes a batch. The agent reads it through the MCP server (`marcador mcp`), through `marcador changes`, or from the clipboard.
- Bridge mode (`--bridge`) serves a copy of the page in the browser you already use.
- `marcador desktop` marks an Electron app through its debugging port.
- English and Spanish (`--lang es`).
- Local only: listens on `127.0.0.1`, no telemetry, no runtime dependencies.
