# Page artifacts

Any web page: a report, a small tool, a prototype, a game, a visualization. A dashboard, slide deck or doc
request takes that type instead.

`index.html` is the entry: one complete HTML document. Its other files (CSS, JS, images, more `.html` pages)
are inlined when it opens and links between pages work; `fetch()` of its own files does not, so inline data.
Libraries load from absolute `https://` URLs (a CDN). The frame is sandboxed without an origin: `alert`,
`confirm`, `prompt`, `print`, popups, `localStorage`, IndexedDB, cookies and service workers fail. Forms:
`preventDefault`. File inputs and drops work.

## Look and light/dark

The page brings its own palette and fonts; Hermes passes it only the mode. With a design system (the user's
default or one they name: `ha_design_system_get`), colours, type, spacing and corners come from it; otherwise
make your own considered choice. Define the light palette as tokens on `:root`, the dark one under
`@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {…} }` and again under
`:root[data-theme="dark"]`, with `color-scheme: dark` there. Style elements only through your tokens and give
`body` an explicit background. A page that commits to one visual world may stay single-theme. Canvas or WebGL
drawing redraws in `hermes.on("theme", ({mode}) => …)`.

## window.hermes

Every call returns a Promise that rejects when no host answers or the viewer lacks it (the browser viewer has
no `ask`, `sample`, `files` or `hot`): wrap each in try/catch and render without it.

| Call | What it does |
|---|---|
| `storage.get(k)` `set(k, v)` `remove(k)` `list()` | Per-artifact JSON that persists; 256 KB in all. |
| `send(text, data, {deliver})` | A message in the chat box for the user to send; `deliver: "send"` sends it once they confirm. |
| `ask(text, data)` | Asks you once the user confirms; resolves `{text, data}` when you answer with `ha_reply`, rejects after 15 minutes. |
| `sample(prompt, {system, json, maxTokens})` | One question to the user's model, no tools or web: text, or parsed JSON with `json: true`. The first call asks the user, so make it in a click. Rejects with `e.code` `not_granted`, `rate_limited` (10 a minute) or `unavailable`. |
| `files.pick({accept, multiple})`, `files.add(files)` | The user's files (the dialog, in a click; or dropped `File`s), kept with the artifact: `[{name, size, type, url}]`. Images, pdf, csv, json, txt, md, mp3, wav, ogg, m4a, mp4, webm; 8 MB each, 100 in all. |
| `files.list()` `files.url(name)` `files.remove(name)` | `[{name, size, type}]`; a `blob:` URL; delete (in a click). |
| `download(name, content, type)` | Saves a file the page made. |
| `hot.snapshot(fn)` `hot.ready(fn)` `hot.data` | Keeps what the user typed across your next version: `fn` returns plain JSON (256 KB at most; never passwords, keys or card numbers). Register `snapshot` as the page loads; boot with `hermes.hot.ready(d => start(d \|\| {}))`. |
| `fullscreen(on)` | The artifact fills the window; Esc leaves. |
| `on("theme", fn)` | `{mode}` at every light/dark change. |

Copy as Markdown (the Export menu) reads the DOM. A list that draws only the rows in view adds the rest:
`addEventListener("hermes:export", e => e.detail.setRows("#list", rows))`, one `{column: text}` per row.

Comments pin to DOM elements by themselves. A canvas or WebGL page pins its drawn parts: while
`hermes.on("comment-mode", ({on}) => …)` is on, `hermes.hover((x, y) => box)` rings the part at the pointer
(`{x, y, w, h}` in the window, or null), and its click calls
`hermes.comment({selector: partId, label}, {el: canvas, box: () => box})`; `hermes.locate(sel => ({el: canvas,
box: () => box}))` finds a part again; call `hermes.moved()` after a pan or zoom.

## Workflow

1. Settle the content (data, sections, controls) before building.
2. Build the page, then publish.
3. `ha_check` once; fix what it reports (`edits`) and check again, two rounds at most.
4. Hand over in one sentence: what it is, and what was not verified.
