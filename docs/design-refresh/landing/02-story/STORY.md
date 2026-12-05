# Landing page, depth L2: the story

What the page says, in what order, and what each section shows. Grey throughout; the words are
drafts, and the first screen's sentence and picture are depth L3. [`story.html`](story.html) draws
the three stories as strips to scale; `python3 docs/design-refresh/landing/02-story/build.py` writes
it from one list of sections per story, with [`story.css`](story.css) beside it.

## Carried in

From depth L1: two readers on one page, each shown by a vault like theirs; every picture drawn by a
script from vaults kept in the repository; the page restructured; the README after the page.

From the maintainer on 4 December 2026: **the page shows a complex Graph**, because people like it.

What that asks of the vaults. The audit's capture vault has 29 files and 3 links, and its Graph is a
ring of loose dots. The Graph draws `[[wikilinks]]` and `dag:` references only
(`docs/architecture/graph.md`), so the repository's own docs, with 590 ordinary Markdown links and
21 wikilinks, would not fill it either. One of the two vaults has to hold several hundred linked
notes. The study vault is the natural one: a year of courses, books and concepts links densely by
itself.

## Settled with no fork

- **One action, placed twice.** Download sits under the headline, a button for each system, and once
  more at the foot beside a last picture. The header carries the wordmark, Download, GitHub and the
  theme.
- **A claim beside its picture.** No grid of cards and no gallery. Each section says one thing and
  shows it.
- **A picture that can be read.** A crop of the page, not the whole window. On a desktop the app's
  13 px text is drawn no smaller than 11 px.
- **The Graph is the widest picture.** It has a section of its own in every story, across the full
  container, from the large vault.
- **Each claim once.** MIT, no account, no cloud and plain files are one section, built on the
  table of promises. About 450 words on the whole page, against 964 today.
- **The button fetches the file** for the system the page detects. With scripting off it opens the
  release page, as now.
- **Nothing the project does not have:** no number, quote or logo is invented.

## Decision 1: the story

| | Today | A. The loop | B. The folder | C. Two vaults |
|---|---|---|---|---|
| Organised by | Kinds of content: cards, pictures, lists | What a person does: write, connect, map, remember, plan | What a file is: each kind of file beside what it becomes | Who is reading: one vault, then the other |
| Length at 1440 | 8.6 screens | about 7.3 | about 7.7 | about 7.9 |
| Pictures of the app | 7, six of them thumbnails | 9 | 8, and six files' text | 12 |
| Proves best | | One app does the whole loop | The files are the product | Someone like me uses it |
| Costs | | Ownership waits until the sixth section | Raw Markdown five times: to a learner it reads as a developer's tool | Two pages glued together; the loop told twice; the most pictures |
| Nearest | | Things, and Obsidian's claim beside a picture | A developer tool's page, code beside its result | Notion's uses for each team |

**A. The loop** (recommended). First screen; *Write* (a note); *Connect* (the Graph); *Map* (a few
lines of a board's text beside the diagram they draw); *Remember* (a quiz); *Plan* (tasks and the
week); *Yours* (the folder and the table of promises); *Your agent* (the MCP command and what it
drew); *Download*.

**B. The folder.** First screen as a folder beside the app; then a note, a board, a quiz, a table
and a task, each as the file's text beside the page; the whole folder as the Graph; two writers;
ownership and the download.

**C. Two vaults.** First screen; a study vault in five pictures; an engineering vault in five; both
as a Graph; ownership; the download.

The recommendation is A. The product's claim is the loop, and A is the only story that shows it as
five moments a visitor can name. It keeps B's best device where it is the point, in *Map*. B asks
the learner to read source five times, which takes something from one reader to serve the other
(the working rule of decision 1.1). C is what decision L1.1 warned against.

## Decision 2: how the two vaults share the page

This applies to A and B. In C the vaults are apart by construction.

- **A. Each section takes the vault that shows it best** (recommended). One page with nothing
  hidden; it works with scripting off, and every visitor sees both kinds of work. A learner meets
  an ERD in *Map*, and a builder a quiz on memory.
- **B. One switch flips every picture.** The page looks like the visitor's own work from top to
  bottom. Twice the pictures, half of them unseen; a control to explain, and a default to choose for
  a reader the page cannot know.
- **C. Both vaults in every section.** Fair to both readers section by section. Two pictures at half
  the size, which brings back the thumbnails of finding 2.

## What depth L3 asks next

The first screen: the sentence that says what AnyDag is, and which picture leads. A board, a note
and the Graph are the candidates.
