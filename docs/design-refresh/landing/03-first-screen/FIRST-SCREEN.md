# Landing page, depth L3: the first screen

What a visitor sees before scrolling. [`first-screen.html`](first-screen.html) draws it to scale:
each frame is a real viewport (1440 × 900, 1280 × 800, 390 × 844), so its bottom edge is the fold.
Grey throughout. The app inside the picture is the skeleton agreed at depths 3 to 5, with the study
vault's content. `python3 docs/design-refresh/landing/03-first-screen/build.py` writes the page,
with [`first-screen.css`](first-screen.css) beside it.

## Settled with no fork

- **Four things, in this order**: the sentence that says what it is; one sentence under it; the
  download, a button for each system; the picture. All four are on the first screen at 1280 × 800.
- **No label above the headline.** Today's line of tracked capitals goes. One plain line of small
  print under the buttons carries what it said: *Free and open source. Linux, Windows and macOS.*
- **On a phone, nothing is detected.** The app does not run there. The button says *Download for
  your computer* and opens the release page.

## Decision 1: the picture that leads

| | A. The app, open on a board | B. The app, open on the Graph | C. The Graph alone, edge to edge |
|---|---|---|---|
| Says first | One page holds a diagram, a note and a plan | Your notes are linked | Your notes are linked |
| Optimises for | The rarest thing the product does, and the claim of one workspace | The most striking picture, readable at any size | Being remembered |
| Costs | The Graph waits for the second scroll | The diagrams wait; *Connect* needs another picture, so the Graph is no longer the widest one in a section of its own (L2.0) | The same, and it shows no app: a visitor cannot tell it is a workspace |
| Nearest | Linear and Things: the working screen | Obsidian's graph, inside the app | A poster |

The recommendation is A. The first picture has to say what the thing is, and a board is the one page
that shows three kinds of content at once. The Graph says one fifth of the loop, and it is the
picture Obsidian already owns. In A it arrives on the second scroll as the widest picture on the
page.

With A, 432 px of the app show at 1440 × 900 and 332 px at 1280 × 800. Today 95 px show.

## Decision 2: the sentence

- **A. What it holds** (recommended): *Everything you learn and make, in one folder.* It says what
  the thing is for and where it lives, in eight words.
- **B. What it is, by kind**: *Notes, diagrams, quizzes and tasks. One app.* The most literal; a
  list of nouns reads like a feature line, and ownership drops to the sentence under it.
- **C. Today's**: *Your notes. Your files. Your AI.* A stance and a rhythm people remember; it does
  not say what the thing is, and it gives the AI a third of the headline.

Under each: *AnyDag is a free desktop app for notes, diagrams, quizzes, tables and tasks. They are
plain files on your computer, with no account.*

## Decision 3: the arrangement

- **A. Stacked** (recommended). Words centred above; the app across the full container, cut by the
  fold. The whole width of the window shows, at the app's real size.
- **B. Split.** Words left, the app right and running off the edge. The app gets the screen's full
  height and loses half its width.

## What depth L4 draws next

The eight sections under this screen, in grey, at desktop and phone width, with the real words.
