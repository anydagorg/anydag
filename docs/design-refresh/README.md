# The design refresh

A structure-first redesign of AnyDag's chrome and shell, agreed one depth at a time
([#652](https://github.com/anydagorg/anydag/issues/652)). Colourless first: every mockup through
depth 6 is greyscale. Nothing here changes the app; implementation is the follow-up issues.

| Where | What |
|---|---|
| [`DECISIONS.md`](DECISIONS.md) | what was agreed at each depth, why, and what was rejected |
| [`../../PRODUCT.md`](../../PRODUCT.md) | who the app is for, their jobs, what it is and is not |
| [`01-audit/`](01-audit/) | depth 1: every surface as it ships, and what the skeleton gets wrong |
| [`02-ia/`](02-ia/) | depth 2: the kinds of thing, what is the window's and what a file's, and the directions for the centre, finding, settings and the Assistant |
| [`03-shell/`](03-shell/) | depth 3: the regions, the right side, the rows above the page, a document's pages, and what gives way as the window narrows |
| [`03-shell/no-page-header/`](03-shell/no-page-header/) | decision 3.5 (#1150): each page before and after the bar under the tabs went, at 1280px, and the corner, the Graph's menu and a phone after |
| [`04-screens/`](04-screens/) | depth 4: the key screens inside the skeleton at 1440, 1024 and 390 px, and the forks for Home, a file's properties, Settings and the empty vault |
| [`05-components/`](05-components/) | depth 5: the components at their real size, a row's states, empty and failed pages, Settings as a dialog, and the forks for density, type, the property line and loading |
| [`06-motion/`](06-motion/) | depth 6: what moves and for how long (three stages that play), the chord for find and run, the leader key's reach, Escape, F6 and the shared keys |
| [`07-colour/`](07-colour/) | depth 7: the agreed structure in Paper, Paper Dark and Neutral, how much the accent does, the map from grey to role, and the two open colour questions from `DESIGN.md` |
| [`08-mono/`](08-mono/) | depth 8, added after the seven: a monochrome theme in a light and a dark scheme, its values measured, how it joins the themes and what its accent is |
| [`09-sidebar/`](09-sidebar/) | the sidebar sectioned (#995): as it ships at 272 by 800 px, and three directions for named sections, the tools at the top, less height and an icon on every row |
| [`SPLIT.md`](SPLIT.md) | the split into implementation issues (#663 to #684): eighteen agreed after depth 5, four more after depths 6 and 7 |
| [`landing/01-audit/`](landing/01-audit/) | the landing page, depth L1: `site/` as it ships, measured, with eight findings and the four decisions its redesign needs first (#259) |
| [`landing/02-story/`](landing/02-story/) | the landing page, depth L2: what is settled, three stories drawn as strips to scale, and how the two vaults share the page |
| [`landing/03-first-screen/`](landing/03-first-screen/) | the landing page, depth L3: the first screen drawn to scale at 1440, 1280 and 390 px, with the picture that leads, the sentence and the arrangement |
| [`landing/04-sections/`](landing/04-sections/) | the landing page, depth L4: the whole page in grey with the real words at 1440 and 390 px, the form of a section, and how wide the Graph is |
| [`landing/05-colour/`](landing/05-colour/) | the landing page, depth L5: the page in Paper and Paper Dark, the ground under the Graph, whether it moves, and the headline's face |
| [`landing/SPLIT.md`](landing/SPLIT.md) | the landing page's split into issues: what changed in #259 and the four filed beside it (#705 to #707, #709) |
| [`tasks/01-brief/`](tasks/01-brief/) | the task module, depth T1: nine findings on tasks as they ship, what stays, and the two decisions a redesign from scratch needs first |
| [`tasks/02-task/`](tasks/02-task/) | the task module, depth T2: a task in the folder and in the app, what it is called, its states, what it remembers and how tasks know each other |
| [`tasks/03-time/`](tasks/03-time/) | the task module, depth T3: the day inside the week, what happens when a week ends, what a project is, and how a note, a task and an event convert |
| [`tasks/04-places/`](tasks/04-places/) | the task module, depth T4: the module's places, where they sit, how a task opens, how a view is kept, and list or board |
| [`tasks/05-screens/`](tasks/05-screens/) | the task module, depth T5: This week, a task beside the list, All tasks as a list and a board, a project, Inbox and Projects, in grey at window scale |
| [`tasks/06-interaction/`](tasks/06-interaction/) | the task module, depth T6: the keys, what is dragged where, making a task from anywhere, handing one to an agent, planning the week |
| [`tasks/07-colour/`](tasks/07-colour/) | the task module, depth T7: the task screens on the four themes, a row's states in colour, what has a hue, a project's colour |
| [`tasks/SPLIT.md`](tasks/SPLIT.md) | the task module cut into nineteen implementation issues in three waves, and the comments on six issues already filed |
| [`calendar/01-brief/`](calendar/01-brief/) | the calendar, depth C1: ten findings on the calendar as it ships, what stays, and the two decisions a redesign from scratch needs first |
| [`calendar/02-model/`](calendar/02-model/) | the calendar, depth C2: what a day holds, an event's file, and four decisions: repeats, reminders, notes, keeping an outside event |
| [`calendar/03-layouts/`](calendar/03-layouts/) | the calendar, depth C3: Day, Week and Month, and three decisions: the week as lists, where the hours are, what a month shows |
| [`calendar/04-screens/`](calendar/04-screens/) | the calendar, depth C4: a week as a list and in hours, a day, a month, an event, at window scale in grey, and three decisions: the days past, which hours are drawn, what is coming |
| [`calendar/05-interaction/`](calendar/05-interaction/) | the calendar, depth C5: the keys, the drags, and two decisions: opening a thing from the calendar, making an event |
| [`calendar/06-colour/`](calendar/06-colour/) | the calendar, depth C6: the grey screens on the four themes, and one decision: what has a hue |
| [`calendar/SPLIT.md`](calendar/SPLIT.md) | the calendar cut into fourteen implementation issues in three waves (#735 to #748), and the comments on six issues already filed |

Each later depth adds a numbered folder with its wireframes as HTML, opened in a browser as they are.
Depth 5's page is written the same way by `python3 docs/design-refresh/05-components/build.py`. Depth 4's page is written by `python3 docs/design-refresh/04-screens/build.py` from one definition per
screen, so a frame is changed there and not in the HTML.

## Taking the pictures again

```bash
npm run dev                                         # in another terminal
npx playwright install chromium                     # once
node docs/design-refresh/01-audit/capture.js        # every surface, or name the ones to retake
```

It makes a vault of its own in a temp folder and closes it again; the dev vault is read, never
written. It leaves PNGs in `01-audit/screens/`; the committed pictures are WebP
(`magick x.png -quality 82 x.webp`).

## The skills used, and what each gave

- **Impeccable** (`pbakaus/impeccable`): `init` gave `PRODUCT.md` its shape and the rule that it
  holds product truth only, no visual decisions. `shape`, `audit` and its Operate-mode notes set the
  audit's lens: familiar patterns earn their place in a tool, modals are a last resort, every
  component has all its states, responsive behaviour is structural.
- **Hallmark** (`nutlope/hallmark`): installed and read. It designs new pages and themes, so it is
  held for the landing page and depth 7. Its floor agrees with `DESIGN.md` on one point used here:
  no labels in capitals.
- **TypeUI** (`bergside/typeui`): its design skills are served by a hosted MCP server behind a
  sign-in, which this work did not have. What was read is its open `fundamentals` skill, and one
  rule was taken from it: the design system decides concrete values, fundamentals decide structure,
  and accessibility overrides both.
