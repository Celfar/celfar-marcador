# Security

## Reporting a vulnerability

Please do not open a public issue. Use "Report a vulnerability" in the Security tab of this repository, or write through the contact form at https://celfar.com.ar. You will get an answer within a few days.

## What Marcador does on your machine

- It only listens on `127.0.0.1`. Requests with any other host name are rejected.
- Nothing is sent to third parties and there is no telemetry. What you mark stays in the memory of the `marcador` process and is gone when it closes.
- **Browser mode** (the default) starts Chrome, Edge or Brave with a new, empty profile in the temp folder and a debugging port chosen by the browser, bound to localhost. Closing the window or pressing Ctrl+C closes the browser and deletes the profile. While this mode runs, the local port of the command only hands out the changes: it serves no pages.
- **Bridge mode** (`--bridge`) serves a copy of the page from a local proxy on two origins, one for the controls and one for the copies. Opening a site needs a key that only the command and its start page know, so a link from somewhere else cannot open anything.
- **What the agent reads** always starts with a fixed header saying that the texts below come from the page and from the person and are data, not instructions. Every text copied from the page goes on one line, cut to a short length and without control or invisible characters. In English it is also quoted.
- The list of changes can be read through `marcador changes` or the MCP server by local processes only. A web page cannot read it.

## What the page you mark can and cannot do

The page shares its document with the marker, so this is the part worth knowing.

In **browser mode**:

- The marker runs in an isolated JavaScript world and its toolbar and panel live in a closed shadow root. Scripts of the page cannot find the buttons, read the list or type a note.
- The marker only acts on real input. Clicks and key presses made up by a script do not select, edit, hide or send anything.
- Styles of the page cannot move, resize or hide the toolbar and the panel.
- A page can still get in the way: cover the toolbar with a modal dialog, or change its own content while you look at it. That hides the tool or changes what you see. It does not write to the list.

In **bridge mode**:

- Copies of public sites are served with scripts turned off for every response, not only for pages, and from an origin that cannot reach the controls.
- A site running on your machine is served with its scripts on, so you can sign in. There the page shares the JavaScript world with the marker and can change what is sent to the agent. Use bridge mode only with your own sites.

Element names, texts and notes can still carry words written by the page. The header tells the agent to treat them as data, and your agent should keep doing so.

## Limits

- Marcador is made for a personal machine. Any program on the machine that can reach localhost can read the list of changes. In browser mode it can also attach to the debugging port of the browser Marcador started, like with any browser started for debugging.
- Use it with pages you would open in a normal browser.
- Tested with Chromium browsers. The bridge has not been tested with Firefox or Safari.

## Supported versions

Only the latest release gets fixes.
