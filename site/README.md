# anydag.com

The landing page for AnyDag. It is plain HTML, CSS and JavaScript — no build step, no framework and
no dependencies. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 4173 --directory site
# then open http://localhost:4173/
```

Opening `index.html` directly works for a quick look, but the bundled fonts need a server: a browser
blocks font files loaded from a `file://` page.

## What is here

| Path | What it is |
|---|---|
| `index.html` | The page: the first screen, then *Write*, *Connect*, *Map*, *Remember*, *Plan*, *Yours*, *Your agent* and *Download*, and the footer. |
| `styles.css` | The layout, Inter and Fira Code, and the colours, which only the block `npm run site:colours` writes may hold (see *Colours*). |
| `main.js` | The theme switch, the download buttons for the visitor's system, and the Graph's one play. |
| `detect.js` | Which system the visitor is on, from what the browser says. `test/site-downloads.test.ts` runs it. |
| `assets/fonts/` | Inter and Fira Code, latin subset, with their OFL licences. |
| `assets/pictures/` | Every picture of the app on the page, drawn by `npm run site:pictures`; see *The pictures*. |
| `assets/og.png` | The 1200 × 630 social card. |

## The page

It is the design agreed under *The landing page* in `docs/design-refresh/DECISIONS.md` (L1.1 to
L5.3), drawn in `docs/design-refresh/landing/` (`03-first-screen/first-screen.html`,
`04-sections/sections.html`, `05-colour/colour.html`).

- **The words are fixed**: the 281 of `docs/design-refresh/landing/04-sections/SECTIONS.md`, and the
  one line under *Yours*. `test/site-page.test.ts` holds each heading and its sentence to that table
  and the count to 300 or fewer, buttons, links and the text inside pictures aside. Change the words
  there and here together. No label sits above a heading.
- **The first screen** is the headline, the sentence, the buttons and the small print, with the app's
  window beginning above the fold at 1280 × 800.
- **Each picture is the width it needs and never smaller than drawn.** A picture is shown at the
  size the script drew it (its files are at a device scale of 2), and a column narrower than that
  crops it from the right instead of shrinking it, so the app's text stays the app's size. Below
  760 px every picture is its phone crop (`<picture>` with a `<source media>`). A narrow picture
  sits beside its claim from 1200 px up and under it below that.
- **The Graph runs edge to edge**, 620 px tall (420 on a phone), on the field `#235EDF` in both
  themes. With scripting on and no reduced motion, `main.js` plays `graph-settling.webm` once when
  the Graph is 40 % in view, then removes it and the still is back for good; the still is hidden
  until then, so the Graph does not settle twice. Never on the phone crop, and never in a loop. With
  scripting off or reduced motion the page shows the still and asks for no video.
- **Two themes, Paper and Paper Dark.** An inline script in `<head>`, before the stylesheet, sets
  `data-theme` from the visitor's stored choice, else the system's, so the first paint is right. With
  scripting off the stylesheet's `prefers-color-scheme` rule does the same. The header's switch is
  hidden until the script shows it. Every picture is in the page's theme, except the window under the
  download, which is the other one. A pair of pictures is two `<picture>`s, one shown per theme
  (`.on-light`, `.on-dark`); the hidden one is lazy and never loads.
- **Nothing moves on scroll**, no picture is a link, and the page asks no other host for anything.

## Colours

The page's colours are the themes' own (L5.0). `scripts/site-colours.mjs` reads the roles the page
uses (`paper`, `paper100`, `card`, `ink`, `slate`, `outline`, `accent`, `shadow`) from
`themes/paper/theme.json` and `themes/paper-dark/theme.json` and writes them into the block between
`BEGIN site-colours` and `END site-colours` in `styles.css`, and the two `theme-color` tags of
`index.html`:

```bash
npm run site:colours          # write them
npm run check:site-colours    # what `npm run checks` runs
```

The check fails when the block or a tag differs from a theme, and on a colour typed anywhere else in
`styles.css` (a hex, an `rgb()`, `hsl()` and the like, or a colour's name): outside the block a colour
is a `var()` or a `color-mix()` of them. The one colour in the block that is no theme's is the
Graph's field (L5.1), `--field` and `--on-field`, read from `FIELD` in `scripts/site-pictures.mjs`,
which draws the Graph on it. Change a colour in the theme and run `npm run site:colours`; never edit
a theme to make the check pass.

The accent means act: the download buttons, links and the focus ring. A button's fill is `accent`
with `card` text, as the app's primary button.

## Checking it in a browser

```bash
npm run site:check
```

serves `site/` itself and opens it in Playwright's Chromium: the first screen at 1280 × 800, nothing
sideways and every picture its phone crop at 390 px, both themes with scripting on and off, the switch
overriding the system, the Graph's still with scripting off and with reduced motion, its recording
playing once and never again, and no request to another host. It is run by hand, since the fast tier
has no browser. Run it, and look at the page at 1440, 1280 × 800, 1024 and 390 px in both themes,
after changing anything here.

## Downloads

Every download button is a plain link to a file of the latest stable release:
`releases/latest/download/<name>`, where the name has no version in it (`AnyDag.AppImage`; the
release workflow uploads it, see `docs/RELEASING.md`). The page asks GitHub nothing before a click.
There are two groups of buttons, under the headline and in *Download*.

**Linux only for now (#1021).** A release holds no Windows or macOS installer, so each group is the
Linux button alone, the small print under the headline says *Windows and macOS are coming*, and so
does the line of links under *Download*. `test/site-downloads.test.ts` fails on a link to a file the
release does not make. When they ship again (*Linux only, for now* in `docs/RELEASING.md`), put back
in both groups, after Linux:

```html
<a class="button button--primary" data-system="windows" href="https://github.com/anydagorg/anydag/releases/latest/download/AnyDag-Setup.exe">
  <span><span class="downloads__verb">Download for </span>Windows</span>
</a>
<a class="button button--primary" data-system="mac" href="https://github.com/anydagorg/anydag/releases/latest/download/AnyDag-arm64.dmg">
  <span><span class="downloads__verb">Download for </span>macOS</span>
</a>
```

and *macOS on Intel* (`AnyDag-x64.dmg`) in place of the line under *Download*. Then:

- With JavaScript off, each group is three equal links: Linux, Windows, macOS.
- The script puts the visitor's system first (*Download for Linux*) and makes the others quiet:
  the system's name alone, on a card face. A system with no button of its own (Windows and macOS,
  for now) leaves the group as it is.
- macOS is Apple Silicon unless the browser says the Mac is Intel, which only Chromium does. The
  links under *Download* also name *macOS on Intel*, so every file can be had with scripting off.
- A phone or a tablet, and any window of 480 px or less, gets *Download for your computer*, which
  goes to the download section. In that section the buttons stay as they are.

## The pictures

The page shows pictures drawn by a script, not taken by hand (decision L1.2 under
*The landing page* in `docs/design-refresh/DECISIONS.md`), so they can be drawn again whenever the
app's chrome changes. Redraw them with one command, from the repository's root:

```bash
npm run site:pictures                        # every picture and the recording
npm run site:pictures -- --only note,graph   # some of them
```

It needs Docker. It runs in the pinned Playwright image the screenshot suite runs in
(`mcr.microsoft.com/playwright:v<version>-noble`, the version `package.json` pins), so the fonts and
the rasteriser are the same on every machine and a second run with nothing changed writes the same
bytes. In the image it builds the page and the server from the checkout, copies the two showcase
vaults (`docs/showcase/`) to a temporary folder, serves them with a home of its own, sets the page's
clock to Thursday 12 November 2026, 10:00 UTC (the day the vaults are written for), and writes into
`assets/pictures/`. It prints each file with its size and weight at the end. `--local` runs it on
this machine's browser instead, for a quick look; those pictures are not the ones to commit.

It is run by hand, its output is committed in a commit of its own, and nothing in CI runs it. Run it
again when the app's look or a showcase vault changes, and look at what it drew before committing.

**What it draws.** Nine pictures (L5.0), each in Paper and Paper Dark and in two crops: a desktop
crop, and a phone crop that is the same page in a narrower viewport, never a smaller copy, so the
text in a picture is the app's own size (L4.0). Every picture is at a device scale of 2.

| Picture | From | Desktop | Phone |
|---|---|---|---|
| `window` | the app's window on the board *Map of learning* (study) | 1200 × 760 | 358 × 700 |
| `window-again` | the same window, for under the download (L4.0) | 1200 × 520 | 358 × 520 |
| `note` | the note *How memory works* | 1200 × 440 | 358 × 330 |
| `graph` | the Graph of the study vault, on the accent field | 1920 × 620 | 390 × 420 |
| `erd` | the `erd` *Data model* of *Documents and sign-in* (engineering) | the item at 1:1 | 358 wide |
| `quiz` | *Memory basics*, question 2, answered, with its explanation | 720 × 520 | 358 × 640 |
| `tasks` | the engineering vault's tasks as a board, all seven columns | 1200 × 640 | 358 × 600 |
| `week` | the week of 9 to 15 November 2026; on a phone, Days at three (11 to 13 November), since seven columns at 358 px run their headings together | 900 × 640 | 358 × 560 |
| `sequence` | the `sequence` *Sign-in* of *Documents and sign-in* | the item at 1:1 | 358 wide |

Files are named `<picture>-<theme>-<crop>.webp` (`note-paper-dark-phone.webp`). The two diagrams
are drawn at their real size with a 32 px margin, so their desktop crop is as large as the diagram;
their phone crop is its left 358 px. On a phone the window's board is drawn at 71 % from the mind
map's root, since the whole board at a phone's width is a speck; the desktop window shows the board
as the app opens it.

**The Graph** is the one picture that is not a theme (L5.1): white marks on Paper's accent,
`#235EDF`, in both themes, the kinds not told apart and a hub told by its size. So it is one file per
crop, `graph-desktop.webp` and `graph-phone.webp`. The two colours belong to the script (`FIELD` in
`scripts/site-pictures.mjs`), not to a theme: it hands them to the page as
`?snapshot=1&field=235edf&marks=ffffff`, which the Graph page paints its files and links with and
reads only under `?snapshot=1` (`onField` in `src/ui/graph/look.ts`), and it adds a style that makes
the stage the field and hides the panel, the search, the zoom bar and the names.

**The recording**, `graph-settling.webm`, is the Graph coming to rest (L5.2): 1920 × 620, VP8 with no
sound track, a few seconds from the first frame to the one the page stops on. Its last frame is
`graph-desktop.webp`, drawn on its own at a device scale of 2 once the graph rests. The layout is
deterministic, so the still is the same on every run; the recording is real frames, and its timing
can differ by a frame from one run to the next. The page plays it once and stops on the still, which
is also what a visitor with reduced motion or no scripting sees.

## Deploy

Nothing in this repository publishes the page yet: it will be hosted on Google Cloud, and that is set
up outside this folder. Whatever the host, the contents of `site/` are the document root and there is
nothing to build.
