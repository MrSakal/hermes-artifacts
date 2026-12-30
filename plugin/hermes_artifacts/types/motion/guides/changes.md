# Changing a film that exists

Read first: `ha_read id=<id> path=modules/scenes.json`, then modules you'll change. If the film has any
of those hand-edit records, read `ha_guide type=motion
topic=hand-edits` before changing it. Change only what was asked via `ha_publish id=<id>` (small:
`edits`; else `base=true files={…}`): scene module; `scenes.json` for order, names, seconds, `desc`; `base.css`/`shared.js` for
film-wide things. Keep ids stable. Scene added/dropped/retimed: refit `score.js` (`topic=score`; no `T.` of a
dropped id). Color changes go in `base.css`'s variables (and `background`). Add to `base.css`/`shared.js`;
rename nothing scenes on show use. Never make video or audio files yourself; a still only when
asked. Export questions (formats, sizes, fps): `topic=export`.

**"Continue the animation. Scenes left: …"** or **"Finalize the animation."** (page buttons on a rough
cut), or a rough scene to write: `ha_guide type=motion topic=rough` first.

**Comments** arrive as `On 0:12 “at 12.40 s · The pour”: …`; `ha_comments` anchors: `selector`
`@t=12.40` (moment) or `@t=2.10-5.40` (stretch), then `@scene=lamp:3.20` (scene id, or a part cut by hand `lamp~2` : seconds in the scene; stretch
`lamp:1.00-walk:2.00`; it wins over `@t` once scenes moved), then `@xy=42.29%,40.74%` (point, % of frame:
42.29% of 1920 = 812 px), then `@item=item-3:…` (on that text, shape or picture of `added.json`, which it follows), in **film's own seconds**; `label` = time as played. Map to the scene's beat and
the element before answering. Reply with `ha_comments action=reply`, then resolve.

**View context:** with the film open, user messages carry `time`, `filmTime`, `scene` (`id`, `name`, `n`,
`local` seconds), `playing`, `range` (marked stretch), `stage`, `failing`/`missing` scene ids, `selected`
(picked on the picture).
