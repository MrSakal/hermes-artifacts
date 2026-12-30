# Tables, names, pivot tables, charts and guards of a sheet

All of these are ops of `ha_live_edit`; `look` keys can also stand in a sheet's `look` in `sheet.json`.

## Tables and named ranges

- `{"op":"look","tables":{"Costs":{"range":"A1:D14","total":true}}}`: its first row is the header (with the filter), banded rows, a
  thin outline; `total`: its last row is the totals row, which you write (`=SUM(Costs.Total)`). It takes in rows written right under it
  (without `total`) and columns beside its header. `null` for a name turns it back into plain cells.
- `{"op":"look","names":{"Rate":"B2"}}`. Both are the whole workbook's: letters, digits, `_`; the ones you do not name stay.
- In formulas: `=SUM(Sales)`, `=SUM(Costs.Unit_price)` (the column under "Unit price", without header and totals), `Costs` (its data).
- `{"op":"rename_name","name":"Rate","to":"VatRate"}` rewrites the formulas too.

## Pivot tables

One formula on a sheet of its own (`add_sheet`, then `freeze` 2 rows); it follows its source by itself, so never copy its numbers.
`=PIVOT(Costs,"rows","Category","columns","Date","by","month","sum","Total")`. After the source (a table's name, or a range with its
header row), words in pairs:

- `"rows",F` one or more, `"columns",F` at most one (then one value); after a field `"by","day|month|quarter|year"`, `"order","desc"`,
  `"heading","text"`
- a value: `"sum|count|distinct|average|min|max|share",F` (`share`: % of the total); after it `"heading","text"`, `"sortby","desc"`
- `"filter",F,V` only rows whose F is V; again for each further V

It shows a header row, the total row, then the groups, right and down from its cell: keep that place empty (`#SPILL!` names no room).
Its results cannot be written over; change the formula. `values` in a read hold them. `#REF!`: no such field.

## Cells that draw

`=SPARKLINE(B2:F2)`, `=SPARKLINE(B2:F2,"bar")`. Format key `"progress": true`: a bar for a number from 0 to 1.
`"link": "https://…"` (or `mailto:`, `#Costs!B2`): the cell opens it.

## Charts

`type`, beside `bar|line|pie`: `hbar` (long names), `waterfall` (steps that add up), `funnel`, `heatmap` (many columns), `kpi` (tiles: one a
row; by dates or with several columns one a column, its last value and change), `progress` (shares 0-1, or value and target columns),
`sparklines` (one line a column), `timeline` (name, start, end date), `board` (name, a column of statuses). A chart that has no room for
all its data says so on the page: make it bigger (`w`, `h`) or choose fewer rows.

## Order, outline, guard

- `{"op":"move_rows","at":5,"n":2,"to":2}` / `move_cols` (`"at":"C","to":"A"`): `to` is where the first of them stands
  afterwards; formulas follow
- `"groups": {"rows":[{"at":"5:8","closed":true}],"cols":[{"at":"C:D"}]}` replaces all groups
- `"hidden_sheet": true`; `"format": {"num":"#,##0"}`: how cells without a format of their own look
- `"protect": true` or `["D2:D9"]`: a guard against edits by accident, yours too (`protected`). Only the user lifts it (cell or sheet
  menu > Unprotect): say what you wanted to change there. Protect only when asked to.
