# Landing page, depth L4: the sections

The whole page in grey, with the real words, at 1440 px and on a phone.
[`sections.html`](sections.html) draws it to scale; the pictures are sketches of what the script
will draw from the two vaults, and their words are the vaults' own.
`python3 docs/design-refresh/landing/04-sections/build.py` writes the page from one function per
section, reusing the first screen from `../03-first-screen/build.py`.

## Settled with no fork

- **The headings carry the loop.** Each starts with its verb: write, connect, map, remember, plan.
  There is no label above a heading and no section number.
- **281 words** on the whole page, headings included, against 964 today.
- **On a phone, a picture is a crop.** The script draws each picture twice: the desktop crop and a
  narrower one of the same page, so its text stays near 11 px. Nothing is shrunk to fit.
- **One quiet band.** The page is on one ground. *Yours* and the footer sit on the strip tone, which
  marks the turn from what a person does to what the thing is.
- **The download ends the page**: the three buttons again, the version, the terminal way in, and the
  app's window once more under them.
- **States said in words.** Inside the pictures the app follows its own rules: *Overdue by 2 days*
  is written, not coloured (decision 5.0).

## The words

| Section | Heading | Under it |
|---|---|---|
| First screen | Everything you learn and make, in one folder. | AnyDag is a free desktop app for notes, diagrams, quizzes, tables and tasks. They are plain files on your computer, with no account. |
| Write | Write notes that stay Markdown. | Headings, checklists, equations, pictures and PDFs, in a block editor. Every note is a .md file that any other editor can open. |
| Connect | Connect them, and see every link. | Link notes with [[double brackets]]. A link survives a rename, every file shows what links back to it, and the Graph draws the whole vault. |
| Map | Map it out in diagrams that lay themselves out. | Write what is in a diagram and AnyDag decides where everything goes. Fourteen types, from mind maps and timelines to ERDs, sequence diagrams and C4. |
| Remember | Remember it with quizzes made from your notes. | Turn a note into a quiz and practise it. Mistakes brings back the questions you got wrong until they stay. |
| Plan | Plan the week from the same files. | A task is a note with a status, so it holds the material it needs. Group tasks into projects, and see what is due on the calendar. |
| Yours | It is a folder, and it is yours. | Open it in another editor, back it up, put it in git. Nothing leaves your computer unless you ask. With the table of promises, and: If AnyDag ever stops being free, the code you already have still is. |
| Your agent | Your agent can write it too. | Everything the app can do, an agent can do through the MCP server. AnyDag runs on the Claude Code, OpenCode or Codex you already use, or an API key. Every AI feature can be turned off. |
| Download | Download AnyDag. | Version 0.9.0, AGPL-3.0 licensed. Prefer the terminal? anydag serve ~/Notes opens the same workspace in your browser. |

## The pictures

| Section | Picture | Vault |
|---|---|---|
| First screen | The app's window on the board *Map of learning*: a mind map, a note, a study plan | Study |
| Write | The note *How memory works* in its reading column, with Details open on what links to it | Study |
| Connect | The Graph of the whole vault | Study |
| Map | An `erd` fence's text, and the diagram it draws | Engineering |
| Remember | A question of *Memory basics*, answered, with its explanation | Study |
| Plan | Tasks as a board, and the week | Engineering |
| Yours | The folder's listing and the table of promises, as text | Study |
| Your agent | The MCP command and a request, and the sequence diagram that came back | Engineering |
| Download | The app's window again | Study |

## Decision 1: the form of a section

| | A. Each picture the width it needs | B. Alternating halves | C. A rail of verbs |
|---|---|---|---|
| How it reads | The claim leads at the top left; a wide picture sits under it, a narrow one beside it | A zigzag of equal blocks | An index on the left, the content on the right |
| Optimises for | Pictures that can be read: a note at 1200 px, the Graph across the screen, a quiz at 656 | Evenness, and the least to decide | The loop as a list a visitor can see whole |
| Costs | Each section is composed by hand | The template's rhythm; the widest picture is 640 px | A quarter of the width, a script, and nothing on a phone |
| Nearest | Things, Linear | Most product pages | A documentation page |

The recommendation is A. The pictures are the argument, and they are not the same shape. The
headings already carry the loop, so the rail's one gain is said twice.

## Decision 2: how wide the Graph is

- **A. Edge to edge** (recommended). The one place the page leaves its container: 620 px tall and
  the full width of the screen. The widest picture, as L2.0 asks, and the page's one large moment.
- **B. In the container.** 1200 px wide in a frame like every other picture. Calmer and simpler to
  draw; it is then the same width as the note above it.

## The size of the page in form A

About 8.1 screens at 1440 px, with the first screen's picture shown whole (today: 8.6), and about
7 screens on a phone (today: 12).

Depth L2 estimated 7.3 screens. The drawn page is longer because the first screen's window is shown
whole, the Graph is 620 px tall, and the download repeats the window. It is still shorter than
today's, with 281 words where today's has 964, and every screen of it shows the product.

## What depth L5 asks next

Colour, type, the pictures and motion: the page in Paper and Paper Dark with the roles agreed at
depth 7, whether the Graph is a still or moves, and what the script has to draw.
