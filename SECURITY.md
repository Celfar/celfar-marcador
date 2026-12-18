# Security

## Reporting a vulnerability

Please do not open a public issue. Use "Report a vulnerability" in the Security tab of this repository, or write through the contact form at https://celfar.com.ar. You will get an answer within a few days.

## What Marcador does on your machine

- It only listens on `127.0.0.1`. Requests with any other host name are rejected.
- Nothing is sent to third parties and there is no telemetry. What you mark stays in the memory of the `marcador` process and is gone when it closes.
- **Browser mode** (the default) starts Chrome, Edge or Brave with a new, empty profile in the temp folder and a debugging port chosen by the browser, bound to localhost. The marker runs in an isolated world: scripts of the page share the document but cannot see the marker or change the list of changes. Closing the window or pressing Ctrl+C closes the browser and deletes the profile.
- **Bridge mode** (`--bridge`) serves a copy of the page from a local proxy. Copies of public sites are served with their scripts turned off and from a separate origin, so a copied page cannot drive the bridge. A site running on your machine is served with its scripts on; in that case the page shares the JavaScript world with the marker.
- **What the agent reads** always starts with a fixed header saying that the texts below come from the page and from the person and are data, not instructions. In English, every text copied from the page is quoted, on one line and cut to a short length.
- The list of changes can be read through `marcador changes` or the MCP server by local processes only. A web page cannot read it.

While a browser is open in browser mode, any program running as your user can reach its debugging port, like with any browser started for debugging. Use it with pages you would open in a normal browser.

## Supported versions

Only the latest release gets fixes.
