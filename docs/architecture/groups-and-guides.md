# Groups and smart guides

> `group=`, and alignment and spacing guides.

### Groups

A group is a `group=` attribute shared by its members, and nothing else — no wrapper in the file,
no node in the tree. `withGroups()` in `useEditor` widens any set of ids to every member of any
group they touch, and the three places a selection is made (a press, shift-press, the marquee)
go through it; everything after that — moving, deleting, copying, nudging — already acts on the
selection and needs no idea of groups. Two consequences worth knowing: a plain click on a member
of a selected group picks that member out, which is the same rule as for any multi-selection; and
`insert()` renames the groups in a batch, so a paste or a duplicate keeps its copies together and
apart from the originals. Claude can write `group=` by hand; any name works.

**A group resizes as one** from the eight handles on its dashed box, which appear only when
every member is selected: a member picked out of its group wears its own eight, and two sets around
one thing would say nothing about which acts on what. A side stretches the group along one axis, a
corner keeps its proportions and Shift frees the corner, as on one item (*What a handle does* in
[`editing-drag.md`](editing-drag.md)). Each member answers the way its own handles
would — a box scales, a drawing's shapes scale, a laid-out diagram only moves — and
`test/group-resize.test.ts` and `test/resize-rule.test.ts` hold the arithmetic.

A **diagram's** `group` is a different thing: a brace in the fence, with a hue, a sublabel, an optional
`dir=` and — in `usecase` and `c4` — the word `system` for the same statement. The properties view
writes all of it: Wrap in a group (a lane in `flow` and `activity`, a `system` in `usecase` and `c4`, where a box round cards is the system's boundary), Shape (`group` ↔ `system`) and Direction (`dir=TB|LR`,
only where ELK lays the container out — not in a `sketch`, a fixed fence or a lane layout). See
*Controls on the canvas* in `editing.md`.

### Smart guides

`src/edit/snap.ts` is the geometry: given the box being dragged and every other box on the page,
which position on each axis is close enough to take, and what to draw. Two families of candidate,
the nearest within eight screen pixels wins, a spacing candidate wins a tie:

- **Alignment** — the mover's left, centre or right meets another box's; top, middle, bottom on
  the other axis. Drawn as one line, widened to every box that shares it.
- **Spacing** — the mover sits exactly between two boxes it is in line with, or as far from one
  as that one is from its neighbour. Drawn as the two equal gaps, with ticks.

Three things worth knowing. **Guides outrank the grid**: an axis with a guide takes it and an axis
without falls back to `metric.grid`, so a centre between two cards can land off the grid, which is
what "centred" means. **A selection is one box** — `union()` of its parts — so a row of three
aligns by its outer edges and its own centre. And **the overlay is the layer's own `<svg>`**,
`inset: 0` with `overflow: visible` and non-scaling strokes, painted by the drag and cleared on
release: a zero-sized svg would have been tidier and Chrome paints nothing outside one, whatever
`overflow` says.

Gestures paint and commit once, the split `Viewport` uses for pan and zoom: a drag writes
`transform` on every selected item and nothing reaches React until release; the marquee is a
painted rectangle. `ctl` — the object `Item` calls — never changes identity, so a selection change
re-renders the two items whose outline changed and nothing else. The editor panel writes the file a
quarter of a second after the last keystroke and the diagram redraws beside it through the same
path Claude's writes take; there is no second copy of the item to keep in step.
