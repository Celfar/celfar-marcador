# How Marcador works

Marcador is a Node.js command with no runtime dependencies. It never edits your site or your files. It records what you mark and hands it over.

## Browser mode (the default)

```bash
npx marcador http://localhost:3000
```

1. It finds Chrome, Edge or Brave and starts it with a new, empty profile in the temp folder and a debugging port chosen by the browser.
2. It connects to that browser on `127.0.0.1` and asks it to run the marker in every new document of the tab, inside an isolated JavaScript world. Your page runs as it is: its own scripts, its session, its hot reload.
3. The marker draws its toolbar and panel inside a closed shadow root, so the page's scripts cannot reach them and the page's styles cannot move them.
4. Each change you make is sent to the `marcador` process through a function that only exists in that isolated world. The process keeps it in memory.
5. **Send to agent** closes a batch. The marker's list starts again and what you marked stays visible on the page.
6. Closing the window, or Ctrl+C, closes the browser and deletes the temporary profile.

A reload or a move to another page does not lose what you marked: the process keeps the list of each document until you send it.

## Bridge mode

```bash
npx marcador https://example.org --bridge
```

For when you cannot or do not want to open a second browser. A small proxy on this machine serves a copy of the page with the marker on top, in the browser you already use.

- Copies of public sites are served with their scripts turned off, from `127.0.0.1`, a different origin from the controls on `localhost`. This mode is for marking how a page looks; what the page builds with JavaScript may be missing.
- A site running on your machine is served with its scripts on, so you can sign in. In that case the page and the marker share the same JavaScript world. Use it only with your own sites.

## Desktop apps

```bash
npx marcador desktop inject --port 9333
```

An Electron app started with `--remote-debugging-port=9333` can be marked in its own window. `list` shows its windows, `inject` loads the marker, `read` prints what was marked, `screenshot` saves a picture and `close` closes the app. While an app runs with that port open, any program on the machine can drive it: use test data and close it when you finish.

## What a change is

A change is an intention, not a pixel diff: "move X before Y", "width 49% to 38%", "remove Z". Each one carries:

- a readable name, built from the element's type and its visible text (`"Send" button`, `third card in the "Projects" section`);
- a reference to find it again: the `id` if it has one, a selector from the nearest `id`, and its short text;
- the value before and after.

With `--private`, and always on a page served with login through the bridge, the marker does not copy texts or `data-` attributes from the page: elements are named by type and position.

## Where the list lives

In the memory of the `marcador` process, and nowhere else. `marcador changes` and the MCP server ask that process on `localhost`. Nothing is written to disk unless you press **Export**, and nothing leaves your machine.

## Source layout

| Folder | Role |
|---|---|
| `src/core/` | Pure logic with tests: element names and references, the change log and its text, languages, the command's arguments, the MCP protocol, the proxy's rewriting rules. |
| `src/net/` | The parts that touch the network or a process: the local proxy, the browser launcher, the debugging connection. |
| `marcador/` | The marker that runs in the page: toolbar, panel, selection, drag, resize, drawing. |
| `scripts/` | The bundler that joins the marker into one injectable file, the checks, and the script that records the demo. |
