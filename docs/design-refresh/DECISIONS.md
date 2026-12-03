# Design refresh: the decisions log

Issue [#652](https://github.com/mouhcineToumi/anydag/issues/652). One entry per depth, written when
the maintainer has agreed and committed before the next depth starts. Each entry says what was
decided, why, and what was rejected. Nothing below a line marked **Open** is decided.

| Depth | Subject | State |
|---|---|---|
| 1 | Brief and audit | **Agreed** 3 December 2026 |
| 2 | Information architecture | **Open**: presented 3 December 2026 |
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

**Agreed 3 December 2026.** Presented as [`PRODUCT.md`](../../PRODUCT.md),
[`01-audit/AUDIT.md`](01-audit/AUDIT.md), [`01-audit/audit.html`](01-audit/audit.html) and
fifty-eight pictures in [`01-audit/screens/`](01-audit/screens/).

### 1.1 Neither audience leads

**Decided.** The learner (students, self-learners, researchers, writers: the README's audience) and
the builder working with an AI agent carry equal weight.

**Why.** Both are real users of the same vault, and the product's claim is that one workspace serves
the whole loop.

**Rejected.** *The learner leads* (recommended by the audit, for the tie-breaker it gives) and *the
builder leads* (which would also have changed the public positioning).

**What it costs, and the working rule.** There is no tie-breaker by audience, so one is needed by
construction. This rule is the refresh lead's reading of the decision, to be corrected if it is
wrong: *a structure that serves one audience by taking something from the other is not accepted, and
what only one of them uses must cost the other nothing to ignore.* In practice: nothing either
audience depends on loses its place without a replacement that is as near, and a feature one
audience never touches may be put away by that person without leaving a hole.

### 1.2 The skeleton is restructured, not tidied and not rebuilt as panes

**Decided.** Keep the sidebar, the tabs and the page, and redefine the regions: one right-side
region with rules for who gives way, one header contract for every page, places told apart from
files, and one way to find and run anything. The result must leave room for split screen later.

**Why.** The audit's findings are about regions that were added one feature at a time. Fixing names
and alignment leaves the regions as they are; a workspace of panes is more than the findings ask for.

**Rejected.** *Tidy in place*: cheapest, but leaves F1, F3 and F5 standing. *Rethink as panes*
(Obsidian's and VS Code's model): the most flexible and the largest build, the most for a person to
manage, and the furthest from Notion, Things and Craft.

### 1.3 The nine findings are the problem list

**Decided.** F1 to F9 in [`01-audit/AUDIT.md`](01-audit/AUDIT.md) stand as written. Depths 2 and 3
must answer each of them:

| | Finding | Answered at |
|---|---|---|
| F1 | The right edge has five tenants and no landlord | depth 3 |
| F2 | Every page builds its own header | depths 3 and 4 |
| F3 | The sidebar lists three kinds of thing as one kind | depth 2 |
| F4 | Two tab strips look alike and mean different things | depth 3 |
| F5 | Commands live in seven places, with no one way to reach them | depth 2 |
| F6 | Home is a dialog-shaped card, not a place | depths 2 and 4 |
| F7 | The shell has one breakpoint | depth 3 |
| F8 | Settings mixes four owners behind one door | depths 2 and 4 |
| F9 | What is quiet is not always what matters least | depth 5 |

**Rejected.** Nothing was struck or added.

### 1.4 Mockups are drawn for the desktop and the laptop, with the phone as a check

**Decided.** From depth 3 on, every screen is drawn at 1440 px and at 1024 px. The shell and three
key screens (board, note, Tasks) are also drawn at 390 px, to prove the structure survives.

**Why.** AnyDag is a desktop app and its phone version is not built. The narrow case that hurts
today is the laptop and the half-screen window (F7), not the phone.

**Rejected.** *All three in full*: a finished phone design alongside the desktop one, for about half
again as much work at each depth.

### Left open for depth 2

Whether the product's centre is the files or the day: what a person opens AnyDag to.

## Depth 2: information architecture

**Open.** Presented 3 December 2026 as [`02-ia/IA.md`](02-ia/IA.md) and
[`02-ia/ia.html`](02-ia/ia.html). Nothing below is decided.

Proposed as holding in every direction: four kinds of thing (places, files, tools, housekeeping);
the rule that the window's things sit on the shell's edges and a file's inside the page's frame; and
five ways to move with one job each.

Asked, with the recommendation first:

1. **The centre**: Home and files; the folder; the day.
2. **Finding and running**: one field with a deep end; one field; two doors.
3. **Who owns a setting**: one door with documents out; a door for each owner; as now.
4. **The Assistant**: a tool beside the page; a place; both, as now.
