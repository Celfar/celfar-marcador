# Limits

What Marcador does not do, or does not do well yet. If one of these blocks you, open an issue: it helps decide what comes next.

## Browsers and systems

- Browser mode needs a Chromium browser: Chrome, Edge or Brave. Firefox and Safari are not supported.
- The tests are set up to run on Windows, macOS and Linux. Day-to-day use so far has been on Windows, so expect rough edges on the other two and report them.
- It marks one tab. A tab you open from the page does not have the marker.
- In a single-page app, moving to another route does not update the address written in the list.

## Selecting

- A click selects the innermost element under the pointer. To select a container (a card, a section) click its edge or its padding, or select something inside and press **Select parent** or the Up arrow.
- Picking an element needs a mouse. The toolbar and the panel work with the keyboard.
- An element you removed cannot be selected again. Use **Undo** to bring it back.

## The list

- It does not know your components or your source files. The agent gets a selector and the visible text and has to find the code.
- **Undo** removes the last change only. You cannot delete one change from the middle of the list.
- After **Send to agent** the sent changes stay painted on the page but cannot be undone from the marker.
- A removed element has no number on the page: there is nowhere to put it.
- Text copied from the page is cut short (40 to 120 characters depending on where it goes).

## The page

- A page can cover the toolbar with a modal dialog, or change its own content while you look at it. That hides the tool or changes what you see. It does not write to the list.
- In bridge mode, a public site is shown with its scripts off. Anything it builds with JavaScript may be missing.
- In bridge mode with a local site, the page shares the JavaScript world with the marker and could change what is sent. Use bridge mode only with your own sites.

## Security

- Marcador is made for a personal machine. Any program on the machine that can reach localhost can read the list of changes, and in browser mode can attach to the debugging port of the browser Marcador started.
- If you close the terminal window or kill the process instead of pressing Ctrl+C or closing the browser window, the browser stays open and its temporary profile is not deleted.

See [SECURITY.md](../SECURITY.md) for the security model.
