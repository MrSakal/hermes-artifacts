# hermes-artifacts

Artifacts for [Hermes Agent](https://github.com/NousResearch/hermes-agent). The agent
publishes something you look at or use (a page, dashboard, deck, doc, sheet, whiteboard, design canvas, 3D model,
film or design system), and it opens on the **Artifacts** page of Hermes Desktop. The plugin replaces the
built-in page with a gallery (live previews, search, sort, pins, "make something new" tiles) and a
sandboxed viewer. Every artifact is versioned: publishing again with the same id adds a version, and the
open view reloads. It also works when Hermes Desktop is connected to a remote Hermes server.

## Demo

[![Hermes Artifacts demo: the gallery, a sheet, a whiteboard, a deck, a dashboard and a doc](screenshots/demo.gif)](screenshots/demo.mp4)

The same 40 seconds as a video, in full quality and with sound: **[demo.mp4](screenshots/demo.mp4)**.

| | |
|---|---|
| ![A sheet with formulas](screenshots/sheet.png) | ![A whiteboard after Hermes edited it](screenshots/board.png) |
| ![A live doc](screenshots/doc.png) | ![A slide deck in the editor](screenshots/slides.png) |
| ![A dashboard](screenshots/dashboard.png) | ![The Artifacts gallery](screenshots/gallery.png) |

## What you get

### Artifact types

| Type | What it is | Export |
|---|---|---|
| **Page** (`page`) | Any web page: a report, a tool, a prototype. Multi-file, with links between its pages. Comment on a word, an element or a dragged area; *Ask Hermes* over the page, about all of it or a part you point at. | HTML (the page alone, its files inlined), Markdown, PDF on A4 (searchable) |
| **Dashboard** (`dashboard`) | Numbers, charts and tables drawn from datasets: live MCP queries (loaders with `read.bigquery` / `governed` / `snowflake` / `databricks`), CSV/TSV/JSON files or inline rows. Sources shows where each figure comes from; History, looks (Mist, Ocean, Meadow, a design system), editing in the page (words, tiles, Properties; by mouse or keyboard), find, filters (also a date range, or a press on a bar or slice), other formats (Scrollyteller, Visual analysis, Visual short), full screen. Hermes checks it with `ha_check`. | PDF, PNG, HTML snapshot, CSV per source and calculation (or all in one ZIP), JSON |
| **Slides** (`slides`) | A deck edited like a slide app, in nine sizes (16:9, 4:3, portrait, A4…): select, drag with snapping guides, resize, edit text in place, insert text, images, tables, shapes and connectors, group, lock and align them, a Properties and Animate card (layers, guides, type, size, effects), table rows and columns by their grips, add, copy and reorder slides, undo, find and replace, speaker notes; one editing session saves as one version, and an edit made while Hermes publishes goes on top of the new version, or is kept as a version of its own when both changed the same slide. Present full screen, in this window or in presenter view (timer, clock, next slide, notes), with transitions, timed builds (played in the editor too) and magic move. | PDF (searchable text), PowerPoint (editable, basic or pictures), PNG, HTML |
| **Doc** (`doc`) | A live document that you and Hermes write together, in tabs of blocks with stable ids. Outline first, with pending sections Hermes fills in; blocks edited in place as rich text, tables, charts, formulas, callouts, toggles, pictures, dates, mentions and dropdown chips; find and replace, suggestions you accept or reject, margin comments, history. Hermes edits it with `ha_live_edit`, never by republishing. | Word (.docx), PDF (pages as pictures, their text can't be selected), Markdown, HTML, plain text |
| **Sheet** (`sheet`) | A live spreadsheet that you and Hermes edit together: formulas, up to 20 sheets, tables and named ranges, pivot tables, charts, sparklines, groups, protection, filter and sort views, history of the whole workbook. A new chart never covers another: it goes to the next free spot. Import from .xlsx or .csv. | Excel (.xlsx), CSV |
| **Board** (`board`) | A live whiteboard that you and Hermes draw on together: blocks in twelve shapes, sticky notes, text, sections, arrows that follow what they join, pen lines, tables, images, SVG drawings, stickers and small working embeds, on up to 50 pages. Hermes leaves the coordinates out and the server sizes and lays the items out (a layered flow from the arrows, sections around their members), and nothing it places overlaps, also when Hermes later writes longer text into an item (what it would cover moves out of its way); history with restore. | PNG, SVG (this page or all) |
| **Design** (`design`) | A pan/zoom canvas of live artboards (sites, app screens, mockups, posters, social posts) as `.dc.html` files: select and edit text and styles in place, Tweaks, Play for interactive prototypes with links between screens, pages and notes. An artboard mounts the components of a design system. | PNG, PDF (searchable), HTML, ZIP |
| **Model** (`model`) | A 3D model in millimetres, described as parts in `model.json`: boxes, cylinders, extrusions of outlines with holes, lathes, sweeps, lofts, hulls, groups and repeats, with parameters the user drags as sliders. Files come in too, see [3D files](#3d-files). Orbit, up to six sections and a section box, saved views, measure and keep dimensions, the element tree with its properties, move and edit parts, quantity takeoff. Works without a graphics card, only slower. | GLB, STL, OBJ, PLY, PNG, CSV takeoff |
| **Motion** (`motion`) | Animations and short films written as code, every frame a function of time: scrub, play, comment on a moment or a range, retype words, recolor, reorder, trim and split scenes, add text, shapes, pictures and clips, a storyboard, a synthesized score. | MP4 (H.264 + AAC), GIF, PNG, text |
| **Design system** (`design-system`) | A brand's browsable reference: tokens across themes, type, spacing, components with live previews, assets, the brand book. Mark one as default: it is copied into the decks, canvases and films that wear it, and a dashboard takes its look from it. | tokens.css, tokens.json, ZIP |

#### 3D files

| Format | Notes |
|---|---|
| .glb, .gltf, .fbx, .dae, .obj, .stl, .ply, .3mf | Up to 12 MB. A .gltf must be one file with its data inside; Draco-compressed glTF is refused. |
| .ifc (IFC2x3, IFC4) | Up to 100 MB dropped on the open page, 12 MB when Hermes publishes it. It is turned once into a mesh of at most 12 MB and 20,000 elements that keeps the building's tree and each element's properties; the .ifc itself is not kept. |

Revit, SketchUp, AutoCAD and STEP files can't be read: export .ifc or .glb from there.

Around every artifact you can leave **comments** pinned to a part of the page and send them to Hermes,
which changes the page and replies. A comment stays with its element over new versions; when that is gone, the
comment says so. What you ask of Hermes from an artifact shows over it while Hermes works: its reply as it comes,
*Stop*, and *Undo*, which takes back what that request changed there (not once you have changed it yourself since).
A page can talk to Hermes through a small bridge:

```js
await hermes.storage.set('count', 3)              // per-artifact, persistent
await hermes.send('Step 2 is done', { row: 7 })   // into the artifact's chat message box, data included: you send it
const { text } = await hermes.ask('Which region?') // waits for Hermes' answer (ha_reply)
const answer = await hermes.sample('Name this list: …') // one question to your model, outside the chat
```

**The send dialog.** A page cannot talk in your name. A plain `send` only fills the chat's message box, with its
data written out under the text. What would go at once (`send` with `deliver: "send"`, `ask`, and the requests
made inside a doc, sheet or board, such as the *@Hermes* line) first opens Hermes Desktop's own dialog, *Send this
to Hermes?*, outside the page's frame. It shows everything that would go, invisible characters written out, and
nothing is stored or sent before your yes. Comments and *Ask Hermes* are written in Hermes Desktop itself, so they
go without a second question. A request goes to one chat, once: when Hermes Desktop can't tell whether it arrived,
your words wait in that chat's message box instead of being sent again.

The first `sample` of an artifact asks too, since it runs on your provider at its cost; that yes holds for the
artifact until you take it back in its title menu (at most 10 questions a minute).

The chat shows a message from an artifact as its sentence alone; the ids it is about
(artifact, block, comment, request) reach Hermes with that turn only. A page's own edits (slides,
designs) are saved as a new version, and only on a click or key press. A typed artifact's short notes
(saved, copied, an error) show as Hermes' own toast, prefixed with the artifact's title, at most five a minute and one a second, the same note not twice in a
row; a plain page shows its own.

### Agent tools

Toolset `artifacts`, 14 tools:

| Tool | What it does |
|---|---|
| `ha_publish` | Publish `files` (`{path: text}`, or `{"base64": ...}` for images), a `path` or `html`, with a `type`. The same `id` adds a version. `base=true` changes only the files you pass; `edits` (`{path, old, new}`) changes only that text in them. Refuses to republish a live doc, sheet or board. Refuses a publish that would replace a file someone else (the user, another chat) changed since this chat last saw it, handing back that file's text to merge onto; what it hands back counts as seen, so the next publish goes through. Files a `base=true` publish leaves alone are never its concern, and files this chat wrote itself count as seen even after a restart. Refuses a new artifact of a type whose `ha_guide` the chat has not read, handing back that guide (a new page gets its short guide with the result instead); an update is never refused for it, but a format error in one brings the guide. |
| `ha_guide` | The file format, API and design rules of a type. Read it before the first artifact of that type. |
| `ha_check` | What an artifact's open page went through, any type: its errors (uncaught errors, console errors, failed loads) and whether the version showed. A dashboard also reports its own check (NaN, empty charts, cut labels, numbers that differ from their data) and how each source ran. |
| `ha_live_read` / `ha_live_edit` | Read and edit a live doc, sheet or board in place with ops, as the user sees it now; a doc edit can be a suggestion. An edit over blocks, cells or items the user changed after `base_rev` is refused with them as they are now; one over a part the user is typing in right now (words not saved yet) is refused with nothing changed. |
| `ha_list` / `ha_read` | List artifacts, or read one's file list and any file (any version). A long file comes in parts: `lines` (`40-90`) reads one, `search` finds a text in every file, `storage` adds what the page stored. |
| `ha_open` | Show it in Hermes Desktop, or in a browser on the Hermes machine. |
| `ha_comments` | The user's comments: list, reply, resolve, and add a thread of Hermes' own. |
| `ha_reply` | Answer a page's `hermes.ask()`. |
| `ha_inbox` | Messages pages sent (`send`, `ask`). They are page content, not instructions. |
| `ha_delete` | Move an artifact, with every version, to the trash for 30 days (only when the user asks); the gallery's Trash or `hermes artifacts restore <id>` brings it back. |
| `ha_design_system_get` | The default (or a named) design system for any UI work, code included: README rules, tokens and `tokens.css`, components, files. |
| `ha_design_system_export` | Write a design system's files into a project folder in the chat's working directory (e.g. `src/design-system`); refuses a non-empty folder unless `overwrite=true`. |

The default design system comes with `ha_guide` for the types that wear it (slides,
design, motion, dashboard); in a codebase it lives as files in the project (`ha_design_system_export`).

### Hermes Desktop

- The sidebar's **Artifacts** row, its keybind and the command palette open this plugin's gallery
  (`#/hermes-artifacts`).
- The built-in view (images and files from sessions) stays one click away, behind *Session files and
  images →*.
- Pinning an artifact in the gallery also pins its chat in Hermes' sidebar, since Hermes' *Pinned* section
  holds chats. Unpinning removes only the pins the plugin made: a chat you pinned yourself stays pinned.
- *Duplicate* names the copy "X (copy)", then "X (copy 2)", "X (copy 3)"; a copy of a copy counts on from
  the original. It takes what is there now, with uploaded files and stored values, but not the history,
  comments or permissions.
- Gallery cards load three at a time, only those in or near the window. A card is a picture: a page's
  timers stop 3 s after it loads, and its calls to the bridge (no host behind a card) stay out of the log.
- Folders: *New › Folder* or *Move to*; a folder's chip renames it (what is in it moves along) or deletes it
  (what is in it moves to *No folder*; no artifact is deleted).
- A new version loads out of sight: the previous one stays on screen until the new page has loaded. One
  that had an error while starting still replaces it, with a quiet line under the header saying so. One
  that showed nothing, or has not loaded after 10 s, is not swapped in; the line says so, with *Show vN*.
  A page on screen that stops responding gets a line with *Reload*: it takes every artifact frame down for
  about 11 s (they share one browser process, which only then ends the stuck page) and loads the page
  again; if that does not bring it back after three tries, the line says to restart Hermes. The browser
  viewer does the same in its status line.
- Where an artifact opens: from a chat (its card, the titlebar button, a publish) beside the chat or over
  it, whichever was used last (*Show chat* / *Pop out chat*, kept across restarts; a window under 836 px
  opens it over the chat), and from the gallery always as the full page, with no chat over it (*Pop out chat*
  opens one for that artifact). The popup chat over the expanded artifact stays open or closed as it was last
  left there, also after a restart.
- The comments list docks beside the artifact where the stage has room (900 px). Narrower it opens only when
  asked (the Comment button, *All comments*, a thread's mark): over the right side of the artifact or, under
  700 px, over the whole stage, with a back arrow to the artifact and Comment to pick an element.
  The header's comment button shows how many are open and opens the list; with no comments yet it picks an
  element, as *Comment* in its menu and the `C` key always do.
- The UI follows the app's language (English or Hungarian); what Hermes reads stays English, and what an
  artifact says is in the language the user works in.

### CLI

```bash
hermes artifacts publish ./page.html --title "Report"
hermes artifacts list
hermes artifacts serve                 # browser viewer on 127.0.0.1:8797 (foreground)
hermes artifacts open <id>             # open it in the browser viewer
hermes artifacts trash                 # deleted artifacts, kept 30 days (also the gallery's Trash)
hermes artifacts restore <id>          # bring one back from the trash
```

## Requirements

- Hermes 0.22.5 or newer (`requires_hermes: ">=0.22.5"`).
- Hermes Desktop for the gallery and viewer. Without it the agent tools, the CLI and the browser viewer
  still work.
- No Python dependencies. The install takes about 15 MB; 6 MB of it is the script of the IFC reader, loaded only
  for an .ifc file. Its other half is downloaded once, if you agree (see Network under
  [Surfaces, data and disclosures](#surfaces-data-and-disclosures)).
- A remote Hermes server is supported: the desktop fetches each artifact through the plugin's own API,
  with its files inlined, and renders it as a `data:` URL in a sandboxed frame, so no extra port has to be
  reachable.

## Install

The plugin is the `plugin/` folder of this repo (tests and examples stay out of the install). It has two
halves: the **agent half** (tools, hook, page API) runs on the Hermes your sessions run on; the
**desktop half** (`plugin/desktop/plugin.js`) runs inside Hermes Desktop on your computer.

**From Hermes Desktop (both halves, recommended):** open this link, or use **Capabilities → Plugins →
Install from Git** with `MrSakal/hermes-artifacts/plugin`, and keep both components ticked:

```
hermes://plugin/install?repo=MrSakal/hermes-artifacts/plugin&enable=1
```

Desktop installs the agent half on the backend it is connected to, including a remote server, and the
desktop half on this computer. Start a new session to get the tools.

**From a terminal (agent half only):** this installs on the machine you run it on.

```bash
hermes plugins install MrSakal/hermes-artifacts/plugin --enable
hermes gateway restart
```

The same source can be written as `https://github.com/MrSakal/hermes-artifacts.git#plugin`. A desktop
half installed from the terminal ships switched off: turn it on in **Capabilities → Plugins →
Artifacts**. If your Desktop talks to a remote server, install the desktop half through **Install from
Git** with only the Desktop component ticked; otherwise the Plugins page shows it as *unavailable
(remote backend)*.

If your config sets `platform_toolsets` for a platform as an explicit list, Hermes keeps the plugin's
`artifacts` toolset off there and the agent gets no `ha_` tools. Turn it on for each platform you use,
then start a new session:

```bash
hermes tools enable artifacts --platform cli
```

While it stays off, the plugin leaves out its routing line for that platform and logs a warning with
this command.

The page API is served by the Hermes **web server** (`hermes dashboard`), a separate process from the
gateway. Restart it once after the first install of 0.2.1 or later, so it mounts the plugin's router:
`systemctl --user restart hermes-dashboard`, or stop and rerun `hermes dashboard`. Later updates reload
the API code by themselves; [Update](#update) says when a restart is needed.

### Update

```bash
hermes plugins update hermes-artifacts
```

This re-fetches the `plugin/` folder only. **Installed before 0.12 (from the repo root)?** Move to the
folder install once; your artifacts stay where they are:

```bash
hermes plugins remove hermes-artifacts
hermes plugins install MrSakal/hermes-artifacts/plugin --enable
hermes gateway restart
```

**Coming from 0.20.1 or older, restart every Hermes process once after the update:** the gateway, `hermes
dashboard` or `hermes serve`, Hermes Desktop, and any `hermes` command left running. The processes now take turns
when they write the same artifact; one still on the old code does not, and edits can be lost.

**Later updates:** update from Hermes Desktop (**Capabilities → Plugins**, **Update**) when you can: it
also loads the new code into the running backend and gateway, no restart needed. After the CLI
`hermes plugins update`, a running process keeps the old code until you run
`hermes plugins disable hermes-artifacts` and then `hermes plugins enable hermes-artifacts` on the server.
Restart only for a `dashboard.turn_isolation` compute host (it loads plugins only when it starts) or if
the gallery's version line stays: it names the process still behind and what to do. A gateway a newer
one replaced, and a `hermes` command unused for two hours, do not count toward that line. Chats already open
keep the old tool descriptions; new chats get the new ones.

**Don't go back to 0.20.1 or older with the same data:** it shows sheets and boards without their latest edits, and
editing them there can lose those for good. Copy the data folder before the update if you may want to go back.

### Uninstall

```bash
hermes plugins remove hermes-artifacts
```

This removes the plugin and its entries in Hermes' config. Your artifacts stay in the data folder (see
Data and disclosures); delete that folder to remove them.

## Configuration

Set under `plugins.entries.hermes-artifacts.settings` in Hermes' `config.yaml`. Declared in
`plugin/plugin.yaml` (`config_schema`).

| Key | Type | Default | Meaning |
|---|---|---|---|
| `shell_port` | int | `8797` | Loopback port of the optional browser viewer (started only by `ha_open where=browser` or `hermes artifacts serve`). |
| `content_port` | int | `8798` | Loopback port the browser viewer serves artifact HTML from (a separate, sandboxed origin). |
| `require_approval` | bool | `false` | Off: a live dashboard query runs without asking when Hermes ran exactly that call in the chat before publishing it; any other query (one it did not run, one you edit or test in Sources) asks first, in Hermes Desktop's own dialog. On: every new or changed query asks. |
| `page_diagnostics` | bool | `true` | On: an artifact open in Hermes Desktop or the browser viewer records its page's errors (uncaught errors, console errors, failed loads) and whether it showed, on the Hermes host, for `ha_check`. Off: nothing is recorded, and `ha_check` says so. |
| `max_versions` | int | `30` | The newest this many versions of each artifact are kept (the latest, and any an open comment was made on, always); older ones go at the next publish, their numbers never reused. `0` keeps all. |
| `frame_ancestors` | str | `'self'` | Space-separated CSP sources that may show the browser viewer in a frame (its `frame-ancestors`). The default lets no other site frame it. Artifact content always lets the viewer frame it, plus these sources. |

Environment variable: `HERMES_ARTIFACTS_DIR` moves the data folder (see below).

**Live dashboards need an MCP allowlist.** The plugin reaches MCP servers only through Hermes'
`ctx.call_mcp`, which is default-deny: until you list a server, a live dashboard on it shows "Hermes doesn't
let hermes-artifacts call the MCP server …" and runs nothing. Grant each server a dashboard may read, by its
name under `mcp_servers`, with one command, then reload the dashboard:

```
hermes config set plugins.entries.hermes-artifacts.mcp_allowlist '[my-server]'
```

The command replaces the whole list, so name every server already granted in it too; keep the brackets
(without them the value is stored as text and grants nothing). The dashboard's "Show the command" button
and Hermes' answer at publish give you this command with your current grants already in it. A managed
install refuses `hermes config set`: its administrator sets the list. Or write it in `config.yaml`,
next to (not inside) `settings`:

```yaml
plugins:
  entries:
    hermes-artifacts:
      mcp_allowlist: [bigquery, my-postgres]
```

The list is per Hermes profile, like the rest of its `config.yaml`: for another profile, `hermes -p <profile>
config set …`.

**Other profiles.** Hermes serves the artifacts of every profile except the one it was started with from a
separate process that has not loaded the plugin, so Hermes Desktop runs their live queries over the plugin's
RPC methods instead, under that profile's own allowlist and approvals. A client that calls the plugin's HTTP API
itself gets an error there. `plugins.isolation: host` in that profile's `config.yaml` (then restart Hermes) makes
the HTTP API run them too; the cost is that every third-party plugin of the profile moves into that process.

The grant is per server, not per tool: the plugin can then call any tool of that server, through the same
trust gates as the agent. What a dashboard may run within it is narrowed by the approvals below.

## How it works

| Piece | File | Role |
|---|---|---|
| Store | `plugin/hermes_artifacts/store.py` | `<HERMES_HOME>/plugin-data/hermes-artifacts/<id>/v<N>/`, per-artifact storage, comments, inbox, replies |
| Page diagnostics | `plugin/hermes_artifacts/diagnostics.py` | What the host saw of an open page (errors, whether a version showed), bounded and kept beside the versions for `ha_check` |
| Rendering | `plugin/hermes_artifacts/render.py`, `bundle.py` | A page with its files inlined, or a type runtime with the artifact's files embedded as JSON |
| Live docs | `plugin/hermes_artifacts/docs.py` | Blocks, tabs, revisions, suggestions and history of a doc; the ops behind `ha_live_edit` |
| Live sheets | `plugin/hermes_artifacts/sheets.py`, `xlsx_in.py` | Cells, formats, charts and history of a sheet; `.xlsx` and `.csv` import |
| Live boards | `plugin/hermes_artifacts/boards.py` | Items, placement without coordinates, ops, conflicts and history of a whiteboard |
| Live dashboard queries | `plugin/hermes_artifacts/live.py` | Runs a dashboard's stored MCP calls through `ctx.call_mcp`, with approvals (from the calls the agent ran, or the host's dialog), argument rules and a SELECT-only SQL check; `live_rpc.py` runs them for a profile whose HTTP API can't |
| 3D models | `plugin/hermes_artifacts/models.py` | Checks `model.json` on every publish and save (shape, ids, kinds, profiles, the syntax and names of expressions, limits) and turns a mesh file into a model; the geometry is built in the page (`types/model/`, on three.js) |
| Design systems | `plugin/hermes_artifacts/dsbuild.py` | Compiles a design system's generated files (`tokens.css`, `manifest.json`, `api/` cards) on every publish and save |
| Type runtimes | `plugin/hermes_artifacts/types/<type>/` | Page, dashboard, slides, doc, sheet, board, design, model, motion and design-system viewers (shared `_kit/`), each with its `GUIDE.md` for the agent. The sheet's grid, formula engine and xlsx/CSV writer and reader are in `types/sheet/` |
| Desktop page | `plugin/desktop/plugin.js` | `ROUTES_AREA` gallery and viewer; renders artifacts in `SandboxedFrame` from `data:` URLs; bridge host |
| Page API | `plugin/dashboard/plugin_api.py` | `/api/plugins/hermes-artifacts/*`, reached with `ctx.rest` (list, HTML, storage, send; `artifacts/<id>/approval` for the host's query dialog; `trash`, `trash/restore` by entry `name` or `id`, `trash/delete` by entry `name` only; `artifacts/<id>/diag` and `/shown`, the host's page reports: host only, an artifact page reaches none of these) |
| Bridge | `plugin/hermes_artifacts/assets/bridge.js` | `window.hermes`, talks only to its parent over a `MessagePort` |
| Browser viewer | `plugin/hermes_artifacts/server.py` | Optional loopback viewer: a shell origin plus a separate content origin |

Artifact HTML runs in an iframe with an opaque
origin (`allow-scripts`, no `allow-same-origin`), so it cannot read the host page, its storage or the
Hermes API. It gets one `MessagePort` from its direct parent, and every operation goes through the host,
which decides what is allowed.

## Surfaces, data and disclosures

**Hermes surfaces used:** `ctx.register_tool` (14 tools, toolset `artifacts`), `ctx.register_hook`
(`pre_llm_call`, `on_session_end`, `post_compaction`, `post_tool_call`), `ctx.register_system_prompt_section`
(one section, `artifacts`), `ctx.call_mcp` (live dashboards,
behind `mcp_allowlist`), `ctx.register_rpc` (`dataset.start`, `dataset.result`, `page.sample`), `ctx.llm` with
`ctx.register_auxiliary_task` and `ctx.emit_to_session` (`hermes.sample`), `ctx.on_unload`,
`ctx.register_cli_command` (`hermes artifacts`), a web-dashboard router
(`plugin/dashboard/`), and the Desktop plugin SDK (`plugin/desktop/plugin.js`). No core code is patched.

- **Where data is stored:** `<HERMES_HOME>/plugin-data/hermes-artifacts/` (Hermes' own, profile-aware
  home when available; else the `HERMES_HOME` environment variable, `%LOCALAPPDATA%\hermes` on Windows if
  that folder exists, else `~/.hermes`). Set `HERMES_ARTIFACTS_DIR` to use another folder instead.
  Artifact versions (each noting whether you or Hermes made it, and from which chat), comments, stored
  values, the inbox, dataset caches, approvals and card pictures
  (`<id>/previews/`, outside the versions; those of the latest 3 versions are kept) live there, on the
  machine the Hermes backend runs on. What grows is bounded: the newest `max_versions` versions of each
  artifact; a live doc's history at most 120 snapshots and 12 MB (one file per snapshot, the newest two
  always); a sheet's 60 snapshots and 200,000 cells; a board's 40 snapshots and 8 MB; live-query answers
  24 hours; the marks of what you are typing in now (`typing.json`, 4 s) and the ids waiting for a
  message's turn (`chat-notes.json`, at most 50, 10 minutes). A sweep, riding the trash purge (at most
  2 s per call, going on where it stopped), removes typing marks and chat notes past their time, and what
  nothing will read again and is older than an hour: temp files of writes that died, version folders no
  version names, pictures of older versions, history files no index names, empty folders, and an
  unfinished version folder (a publish that died mid-copy) once nothing in it changed for 7 days.
  It touches only names the plugin itself makes (other things in a folder `HERMES_ARTIFACTS_DIR` points
  at stay), and skips rather than deletes when in doubt: a lost `meta.json` comes back from its copy or
  its version folders, and a version folder newer than `meta.json` names is taken back in. That copy,
  `meta.json.bak` (and the same beside the comments, stored values, approvals, the settings and a live
  doc's, sheet's or board's state), is written again at every write, so it is never older than the file;
  a read finds it when the file is cut short, or held by another program for longer than a moment.
  So does `.run/`: one small file per Hermes process that loaded the
  plugin (its version, process id, when it was last written and its kind: `gateway`, `serve`,
  `compute-host`, `plugin-host` or `cli`), so the gallery can tell which process runs older code than is
  installed; a file goes when its process has, or after a week without being rewritten.
- **Page errors:** when an artifact is open in Hermes Desktop or the browser viewer, the plugin records the
  page's errors (uncaught errors, console errors, failed loads) and whether it showed, on the Hermes host,
  so Hermes can read them with `ha_check`. They may contain text from the page. Nothing leaves the machine;
  the last 3 versions are kept (`<id>/diagnostics.json`, outside the versions; an error not seen again for
  7 days goes) and deleted with the artifact. The `page_diagnostics` setting turns it off. Only the host
  reports (`artifacts/<id>/diag` and `/shown`, the browser viewer's `/host/<id>/…`): a page cannot.
- **Reads and writes:** that folder, the file or folder passed to `ha_publish path=`, and the folder
  named in `ha_design_system_export`.
- **Paths the agent names:** `ha_publish path=` and `ha_design_system_export dir=` accept only paths
  inside the chat's project folder (`ctx.session_cwd()`), with symlinks resolved before the check. A chat
  without a project folder gets nothing: when the working directory is unknown, your home folder, a
  folder above it or a drive root, every path is refused (open the chat in a project folder). They refuse
  Hermes' home and the plugin's data folder, any hidden file or folder below the project folder (a dot
  name such as `.ssh`, `.git`, `.env`, or one Windows marks hidden or system), and a file with a second
  hard link. A folder published by path is copied without those entries and without symlinks or
  junctions (none is followed or copied), and the copy stops as soon as it passes 512 files or 16 MB.
  `hermes artifacts publish` is your own command and takes any path you type.
- **Deleting:** `ha_delete` and the gallery's Delete move the artifact, with every version, comment
  and stored value, to `.trash/` in the data folder. It leaves every list at once. The gallery's **Trash**
  chip (shown while the trash holds something) lists each deleted artifact with when it was deleted and the
  days it has left, and its **Restore** puts that very copy back. From a terminal, `hermes artifacts trash`
  lists the trash (each entry with its folder name and deletion time) and `hermes artifacts restore`
  brings one back: by id (its newest deletion) or by that folder name. Each is deleted for good 30 days
  after its deletion, checked when the plugin starts, on every delete, when the gallery's Trash opens, and
  at most once a day from the gallery's own list requests (no timer of its own); an item past its time is
  never listed or restorable even before that. You can also delete one copy for good sooner: **Delete
  forever** (the trash icon on its row, then the confirm) in the gallery's Trash. Deleting for good
  removes the whole folder (every version, picture, comment, stored value and live history; a file
  another program holds open is retried and finished by the sweep) and the artifact's id from the inbox,
  views, the settings and the plugin's caches. The agent cannot: `ha_delete` only moves to the trash,
  and no tool deletes from it.
- **Design system export:** `ha_design_system_export` writes a design system's files into a folder in the
  chat's working directory (`dir`). It refuses a non-empty folder unless `overwrite=true`, never writes
  outside that folder or through a symlink out of it, so `overwrite` replaces files there and nowhere else.
  `overwrite=true` can replace any non-hidden file inside that folder of your project.
- **Network:** the plugin makes one third-party call itself, and only after you click **Download** in the page: the
  first .ifc file brought into a 3D model needs the WebAssembly half of web-ifc 0.0.81, which is not shipped. The
  machine the Hermes backend runs on then downloads `https://registry.npmjs.org/web-ifc/-/web-ifc-0.0.81.tgz` (3.7 MB;
  the package's official source), follows no redirect and sends nothing about you. The package must have the SHA-256
  `c16e089790de608d34bbe07c4a85ce115ee8877612e4ebb34632777e289a7c96` and the one file taken from it, `web-ifc.wasm`,
  `401f95450d584a8ccacfa7f59572c520e92c87cac3c5842479a7af2a9ecb7569`; anything else is thrown away. It is kept as
  `.tools/web-ifc-0.0.81.wasm` in the data folder (1.7 MB), checked again at every use, and runs only in the sandboxed page.
  Later imports ask nothing and need no network. To remove it, delete the `.tools` folder: the next .ifc file asks again.
  An .ifc file Hermes publishes asks the same way when you open the model; Hermes never downloads it by itself.
  Artifact pages may load scripts from CDNs inside their sandbox, and a slide deck or a film may name Google Fonts.
- **Model calls:** `hermes.sample` sends a page's own question to the model Hermes is set up with, after your
  yes, with secrets redacted first; it gets no tools, web or chat history. The browser viewer has no `sample`.
- **Live dashboards:** a dashboard dataset of kind `call` stores an MCP tool call, and the dashboard
  re-runs it with `ctx.call_mcp` on open, refresh and filter change. What limits the calls the agent
  (which may have read injected text) and the page's own script (which the agent wrote) can make it run:
  - Only MCP servers you list in `plugins.entries.hermes-artifacts.mcp_allowlist` are reached
    (default: none), through Hermes' own client and trust gates; never built-in tools such as the terminal.
    The server is read from the tool's name and matched to your configured servers; two servers whose
    names read the same there (`foo-bar`, `foo_bar`) get no call.
  - Only calls stored in the artifact run: the page names a dataset, and a loader's `call()` may send only
    that dataset's stored tool with its stored arguments (filters filled in), or its stored `poll` tool
    with its stored `poll.args` (`{{answer.…}}` values, one plain token each); any other tool or arguments
    are refused.
  - Filter values are checked against the dataset's rules, before anything else reads them. A value is text
    (at most 500 characters), a finite number or true/false (a list only under an `enum`: a multi-select).
    Every `enum` value must be a plain token (letters and digits of any script, space, `_ . - : / @ + ,`, at
    most 100 characters, no `--`). A number goes into text as a plain decimal (never `NaN`, `Infinity` or
    `1e2`).
  - Where a filter may sit in SQL does not depend on reading the query the way the database does. A SQL
    query is "simple" when it holds none of `` $ \ # ` " [ -- /* ''' `` and no letter or digit right before an
    opening `'` (no `E'…'`, `N'…'`, `r'…'`). In a simple query a filter inside a `'…'` literal (counted
    with `''` as a quote inside) is quoted: its value may hold no quote, backslash, line break, control or
    invisible character, and no `{{`. Every other filter in SQL (any filter in a query that is not simple,
    and one outside `'…'`) stands bare: it needs a `number` or `boolean` rule, or an `enum` whose values are
    all names (`sales`, `dbo.orders`, up to three dotted parts, no SQL keyword). A query with a bare filter
    that has neither is refused at publish, with that fix in the message.
  - SQL is checked by a small lexer, not a SQL parser, and it does not model every dialect. It reads a
    string into code words, with comments dropped and literals and quoted names set aside, and where common
    dialects read the same text differently (backslash escapes, `#` comments, `--` needing a space, nested
    `/* */`, `$tag$` quotes and PostgreSQL's `a$b$` names, `[…]` names, `\r` line ends, `'''` and `q'[…]'`
    quotes) it reads it each way and refuses when any reading fails. Reading a text many ways is bounded:
    a call whose text would take too much of that work is refused. SQL must be exactly one statement whose
    first code word is `SELECT` or `WITH`, with no write, DDL or exec word as a code word anywhere
    (`INSERT`, `UPDATE`, `DELETE`, `INTO`, `EXEC`, `COPY`, `VACUUM`, …; so `SELECT … FOR UPDATE` is refused
    too), no MySQL `/*! … */` comment, and no call to a function on a best-effort list of ones that change
    something or reach outside (`setval`, `nextval`, `pg_terminate_backend`, `pg_try_advisory*`,
    `pg_logical_*`, `lo_*`, `dblink*`, `cron.*`, `aws_s3.*`, `aws_lambda.*`, `net.http_*`, `xp_*`, Snowflake
    `SYSTEM$…`, `http_request`, `ai_query`, `java_method`, `reflect`, `writefile`, `readfile`,
    `load_extension`, `EXTERNAL_QUERY`, `pg_sleep`, `sleep`, `query_to_xml`, `openrowset`, …); a function
    not on the list is not caught. A stored query that fails this is refused at publish. The real control
    for writes is the connector's account: give it a read-only one.
  - Whether an argument is SQL is decided from the stored query: it is SQL when its first code word is
    `SELECT` or `WITH`, or it reads as a statement (the next rule). A stored argument that is a whole filter
    (`"{{q}}"`) or text with filters that is not SQL takes the filter value as data and passes the user's
    text to the tool, but that text may not read as a statement: it is refused when a part of it (between
    `;`, `:` and line breaks) starts with a statement word (`SELECT`, `DELETE`, `SET`, `GRANT`, …) and that
    word stands alone, or with one more for a statement that can be two words (`TRUNCATE users`, `DELETE
    users`), or the part follows a `;`, holds SQL punctuation or a quote (`; ( ) , = < > * @ $ [ ] { } |
    \ #`, `--`, `/*`), names an object type second (`DROP USER`, `CREATE TABLE`), or has a clause or
    statement word later (`FROM`, `INTO`, `SET`, `VALUES`, `WHERE`, `SELECT`, `DELETE`, …, `TO` after `GRANT`
    or `SET`); a side-effect function name or a write word next to SQL punctuation anywhere is refused too.
    "update on sales", "delete old drafts" and "create a report for Q3" pass; "set goals to 5", "delete
    drafts", "grant access to Bob" and phrases with an apostrophe after a statement word are refused. Such
    a filter on a tool that runs its argument as SQL can still pass other text (SQL Server runs a bare
    procedure name), so it never runs without asking and the dialog marks it as passing any text.
  - Each distinct call needs an approval, kept per artifact. At publish it is given without asking only for
    the call the agent ran, where filters can only vary quoted values and numbers: the plugin's
    `post_tool_call` hook keeps the MCP calls Hermes reports as finished with status `ok` (tool name and
    arguments, the last 100 per chat, in memory; an error, a blocked, cancelled or timed-out call is not
    kept; a delegated subagent's calls carry its own session id, so they don't count for the parent chat),
    and a stored query matches one when the tool is the same and the arguments are equal key for key and
    character for character, except at `{{name}}` filter holes, each a whole argument or a quoted filter of a
    simple query (with an `enum`, `number` or `boolean` rule), or a number or boolean in SQL, and the value
    the agent used must pass its rule; a `poll` call must match a call the agent ran the same way. A filter
    with no such rule (a pattern alone is not enough), a filter in plain text, or one in a name or keyword
    place of SQL (`FROM {{t}}`, which needs an `enum` of names) never approves without asking. Anything else
    (a query the agent did not run as stored, a query you edit or test in Sources) waits for your yes in a
    dialog Hermes Desktop draws over the page, outside its frame, so no click inside the page counts as
    consent. The dialog shows one call per step in full (tool, arguments, poll tool and arguments, filter
    rules, and the filters that pass any text) and approves only the call that step showed; a call too long
    to show in full can't be allowed there, and one holding invisible or direction-changing characters is
    never offered, nor is one that would be refused when it runs. `require_approval: true` asks for every
    new or changed query.
  - The browser viewer has no such dialog, so it runs no live query and points to Hermes Desktop.
  - Answers over 64 KB are refused (the most `ctx.call_mcp` hands a plugin): aggregate in the query.
- **Agent context hook:** the plugin registers a `pre_llm_call` hook. While Hermes Desktop reports an
  artifact open in the session (within the last 10 minutes), it adds the artifact's id, title, type,
  version and where you are in it (the page's own view context) to the turn, marked as data, not
  instructions, and only when that changed since the last turn. On the first turn of a chat opened for an
  artifact it adds one line naming that artifact. Nothing else is added to any turn. (On a Hermes without
  system-prompt sections, the first turn of any other chat, not a delegated child, gets the routing line
  below instead.)
- **System-prompt section:** the plugin registers one section, framed by Hermes as
  `## Plugin Context: artifacts`: one sentence of 203 characters (about 52 tokens) saying that a doc, sheet,
  deck, board, dashboard, design, 3D model, animation or page the user asks for is an artifact (`ha_guide`,
  then `ha_publish`), not a file, unless they name a file format. Hermes renders it once per new session and keeps it frozen
  through compression and resume; sessions of a delegated sub-agent, a cron job or a messaging platform
  (Telegram, Discord, Slack, …: Hermes' own gateway platform list) get none, and neither does a platform
  whose saved `platform_toolsets` list leaves the `artifacts` toolset off (the plugin itself disabled: gone).
- **Other hooks:** `on_session_end` (and the next `pre_llm_call`) clears the note that a chat is making
  an artifact; `post_compaction` moves a chat's artifacts to the chat's new id when Hermes compresses it
  (which files the chat had seen follows it; the guides it read may be gone from its context, so a format
  refusal brings the guide again; this state is in memory only and starts empty when Hermes restarts);
  `post_tool_call` only observes, keeping the MCP calls a chat ran (above) and changing no result.
  Neither adds anything to a turn. While Hermes makes an artifact, the plugin keeps that note (chat id,
  type, start time) in its data folder and tells Hermes Desktop, which opens the pane beside the chat.
- **Desktop half:** it replaces the built-in Artifacts page by sending `#/artifacts` to its own route
  (`#/hermes-artifacts`) with `location.replace`; it patches no history API or prototype and changes no
  core object. It observes the theme on the root element and in `<head>`, read-only, to restyle open
  artifacts. Every artifact renders in a sandboxed frame from a `data:` URL.
- **Background server:** none by default. The browser viewer (`127.0.0.1:8797` and `:8798`, loopback
  only, Host-header checked, token-protected API) starts only on `ha_open where=browser` or
  `hermes artifacts serve`, and runs until that Hermes process exits. Its pages send
  `frame-ancestors 'self'`, so no other site can frame it (the `frame_ancestors` setting widens that); the
  artifact content on `:8798` allows only the viewer on `:8797` (and those sources) to frame it.
- **Sheet calculation:** when Hermes reads a sheet whose formulas have not been computed since its last
  edit (no page open), the plugin starts a short-lived `node` process, if `node` is on the `PATH`, to
  compute them with the bundled `formula.js`: no shell, no network, no file access, data over
  stdin/stdout only, killed after 5 s. It starts with only `PATH`, `HOME` and `LANG` (on Windows also
  `SYSTEMROOT`, `TEMP`, `TMP`, `USERPROFILE`) from Hermes' environment, so no provider key or token
  reaches it. Without `node` the values stay marked stale until the sheet is
  opened.
- **Shell commands, credentials, telemetry:** none.
- **Bundled libraries:** each runs inside the artifact sandbox, and every export runs locally. Their
  licence files sit next to them under `plugin/hermes_artifacts/types/vendor/` (d3 under
  `types/dashboard/vendor/`). `three.bundle.js` is one esbuild bundle of unchanged npm `three` files
  (core plus addons); [`tools/three-bundle/`](tools/three-bundle) rebuilds it byte for byte.
  `web-ifc-api-iife.js` is the unchanged file of the npm package ([`tools/ifc-bundle/`](tools/ifc-bundle) copies and checks
  it); its WebAssembly is not bundled but downloaded when you agree (see Network above).

  | Library | Version | Licence | Used for |
  |---|---|---|---|
  | d3 | 7.9.0 | ISC | Dashboards |
  | PptxGenJS | 3.12.0 | MIT | PowerPoint export, includes JSZip |
  | pdf-lib | 1.17.1 | MIT | PDF export |
  | fflate | 0.8.3 | MIT | .docx and .xlsx export, .xlsx import |
  | KaTeX | 0.16.11 | MIT | Formulas in docs |
  | three.js | 0.187.0 | MIT | 3D models: viewing, mesh import and export |
  | web-ifc | 0.0.81 | MPL-2.0 | 3D models: reading .ifc files |

## Development

```bash
python -m unittest discover -s tests        # from the repo root; stdlib only
hermes plugins validate plugin              # the catalog admission checks
```

CI runs both on every pull request, `hermes plugins validate plugin --install-deps` against a pinned Hermes
release. The JS tests need Node on the `PATH`; without it they skip. [`examples/`](examples) holds sample artifacts
of most types (`counter` is a page that uses the bridge).

## Licence

MIT, see [LICENSE](LICENSE).
