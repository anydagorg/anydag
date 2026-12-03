# Design refresh: the decisions log

Issue [#652](https://github.com/mouhcineToumi/anydag/issues/652). One entry per depth, written when
the maintainer has agreed and committed before the next depth starts. Each entry says what was
decided, why, and what was rejected. Nothing below a line marked **Open** is decided.

| Depth | Subject | State |
|---|---|---|
| 1 | Brief and audit | **Open**: presented 3 December 2026 |
| 2 | Information architecture | not started |
| 3 | The shell skeleton | not started |
| 4 | Key screens in greyscale | not started |
| 5 | Components, density and type | not started |
| 6 | Motion and interaction detail | not started |
| 7 | Colour, onto the three themes | not started |

## Standing rules

These come from the issue and the maintainer's brief, and hold at every depth.

- **Structure before colour.** Through depth 6 every mockup is strictly greyscale. Hierarchy comes
  from layout, space, size and weight. Selected and current are shown with weight, a grey fill, an
  outline or position, never hue. A design that only works with colour does not work yet.
- **Three themes ship as now** (Paper, Paper Dark, Neutral). Colour is depth 7 and maps onto the
  existing `--dag-*` roles in `DESIGN.md`.
- **The diagram surface is out of scope.** This is the chrome and the shell.
- **No app code changes** until the depths are agreed. Implementation is split into issues after
  depth 5.
- **Real content.** Mockups use the dev vault's content, never placeholder text.

## Depth 1: brief and audit

**Open.** Presented 3 December 2026: [`PRODUCT.md`](../../PRODUCT.md) (draft),
[`01-audit/AUDIT.md`](01-audit/AUDIT.md), [`01-audit/audit.html`](01-audit/audit.html) and
fifty-eight pictures in [`01-audit/screens/`](01-audit/screens/).

Asked of the maintainer, with the recommendation first:

1. **Who leads when the two audiences pull apart**: the learner (recommended), the builder working
   with an agent, or both weighted equally.
2. **How far the skeleton may move**: restructure the regions (recommended), tidy them in place, or
   rethink the window as panes.
3. **Which findings carry forward**: all nine (F1 to F9), or strike any that are not problems.
4. **Which windows the mockups are drawn for**: desktop and laptop in full with the phone as a check
   (recommended), or all three in full.
