# Views, sections, dimensions (3D model)

All of it is `model.json`: write it there, the open page shows it at once, and what the user makes in the page is read there.

## What a view holds

`views[]` (saved, listed in the page's Views tab: `id`, `name`) and `show` (a view, or an `id` of `views`) take the same keys.
A camera is `cam` with `target`; without them the camera stays and only the rest is set.

| Key | |
|---|---|
| `cam`, `target` | `[x, y, z]` mm; `ortho: true` with `height` (mm across) for a plan or an elevation |
| `section` | one cut, or a list of up to 6 |
| `hide`, `select` | part or element ids (`"frame/Glass~2"`) |
| `isolate` | only these show; with `ghostOthers: true` the rest stays, faint |
| `ghost` | these show faintly, and clicks go through them |
| `layersOff` | layers (`tag`) that are off |
| `explode` | 0 to 1 |
| `display` | `"shaded"`, `"wire"`, `"xray"` |
| `dims` | false: no dimensions in this view |

A missing key leaves that as it is on screen; `[]` or null clears it.

## Cuts

- `{"axis": "z", "at": 1200}` keeps what is below 1200 (a plan); `"flip": true` keeps what is above. `x` and `y` alike.
- `{"normal": [1, 1, 0], "at": 800}`: a plane at any angle, 800 mm from the origin along its normal.
- `{"box": [[0, 0, 0], [3000, 500, 1500]]}` keeps what is inside the box: a corner or a joint cut free.
- Solids show filled where they are cut. `at` and corners may be expressions of `params`.

A detail for a facade: `{"id": "sill", "name": "Sill", "cam": [600, -900, 400], "target": [0, 0, 0], "section": [{"axis": "x", "at": 300}], "isolate": ["frame", "glass"], "ghostOthers": true}`

## Dimensions

`dims[]` stay in the model and follow `params` when their points are expressions:

- length `{"from": [x, y, z], "to": [x, y, z], "offset": 150}`, or a part's own size `{"part": "<id>", "axis": "x"}`
- angle `{"angle": [[…], [the corner], […]]}` · area `{"area": [[…], […], …]}` (an outline in order)
- `"text"` replaces the number: only for words, never for a size that does not match the model.

`"lengths": {"unit": "mm" | "cm" | "m" | "in" | "ft", "digits": 0 to 4}` is how the page writes lengths and areas;
the numbers in `model.json` stay mm and degrees.

## What the user has on screen

`on_screen` gives also: `view` (the open view), `section`, `isolated` with `othersFaint`, `faint`, `hidden`, and the last
`measured` (mm), `measuredAngle` (degrees), `measuredArea` (mm²); `measuredApproximate`: taken on a round shape's flat facets. A measurement is the user's own until they keep it as a dimension.
