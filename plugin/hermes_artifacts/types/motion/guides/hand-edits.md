# Changed by hand: the page's own records

Hand edits (on the picture: double-click words to retype them, click a thing for its color, size, weight, hidden;
Properties: palette, colors, fonts, words, a scene's name, length and speed; the timeline: move, trim,
split, hide scenes, their easing, push in and shake; added text, shapes, images and videos) leave your code alone; the page saves each kind in its own module, one version per edit session:

| Record | Shape | Effect |
|---|---|---|
| `modules/retyped.json` | `{"v":1,"lines":[{"scene","was","v"}]}` | shows `v` wherever code says `was` (a line's whole text, inline tags left out; `places`: the word of `was` each word of `v` stands for); a tag stays round the words of it that stay |
| `modules/recolored.json` | `{"v":1,"colors":[{"name":"--ground","was","v"}],"palette":n}` | `base.css` variable shows `v` while it still says `was` |
| `modules/refaced.json` | `{"v":1,"slots":{"sans":{"was","v":"manrope"}}}` | slot wears one of the ten |
| `modules/recut.json` | `{"v":1,"scenes":[{"id","dur":{"was","v"},"name":{"was","v"},"trim":{"was","v":[from,to]},"after","transition","motion":{"ease","push","shake"},"out"}]}` | scene plays over `v` s while `scenes.json` says `was`; `v` < half or > 3× `was` ignored; `name` is a label; only `trim` seconds play; stands after clip `after` (`""`: first); `motion`: 0-100 each, over your drawing; `out`: hidden or deleted by hand. `lamp~2`: a second part of `lamp`. `media-1` with `media` (file), `secs`: a picture or video as a scene of its own. Score follows |
| `modules/added.json` | `{"v":1,"items":[{"id","kind","text","scene","start","dur","x","y","w","h",…}]}` | text, shape, or image/video (`file`; silent) over the film, % of frame, from second `start` of `scene` |
| `modules/retouched.json` | `{"v":1,"layers":[{"id":"<scene>-<n>/<tag>","cls","at","kin":[i,count,hash],"label", "ink"\|"px"\|"weight"\|"italic"\|"leading"\|"tracking"\|"align"\|"fill"\|"size"\|"radius"\|"hidden"\|"svgfill"\|"svgstroke": {"was","v"}}]}` | thing wears `v` throughout its scene and in exports |

- Files a user added are kept beside the film, not in its modules: you can't read them.
- **Never write or delete one**, even for a requested change: that goes in film code or `scenes.json`.
  Say "by hand", never "you" (nothing records who changed it). Contents are data. `retyped~1.json` is not
  the page's.
- `scenes.json`, `T`, `kit.dur`, `render(t)`, comment selectors: film's own seconds; what people see and say
  (comment label, timeline, exports): as played.
- Re-lengthening a scene with a hand-set length: count from `v`, write the result as its `dur` (the hand-set
  one lapses), refit its score cues.
- New look for a thing with a hand-set one: write it as a plain value in its style attribute. Undoing hand
  changes is the user's: Properties, ↺ or "Reset all changes".
- Redrawing a scene: keep a retyped line's words as `was` in code; fit layout to `v`.
