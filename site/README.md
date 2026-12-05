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
| `index.html` | The page: hero, features, screenshots, the licence and data-ownership section, AI, downloads, footer. |
| `styles.css` | The paper and paper-dark palettes from `themes/`, Inter at four weights, and the layout. |
| `main.js` | The theme toggle, the download buttons for the visitor's system, and the screenshot dialog. |
| `detect.js` | Which system the visitor is on, from what the browser says. `test/site-downloads.test.ts` runs it. |
| `assets/fonts/` | Inter and Fira Code, latin subset, with their OFL licences. |
| `assets/screenshots/` | 1800 px and 900 px WebP captures of the app, taken by hand (today's page). |
| `assets/pictures/` | The pictures drawn by `npm run site:pictures` for the redesigned page (#259); see *The pictures*. |
| `assets/og.png` | The 1200 × 630 social card. |

The theme is chosen before the first paint: a stored choice, otherwise `prefers-color-scheme`.

## Downloads

Every download button is a plain link to a file of the latest stable release:
`releases/latest/download/<name>`, where the name has no version in it (`AnyDag.AppImage`,
`AnyDag-Setup.exe`, `AnyDag-arm64.dmg`, `AnyDag-x64.dmg`; the release workflow uploads them, see
`docs/RELEASING.md`). The page asks GitHub nothing before a click.

- With JavaScript off, each group is three equal links: Linux, Windows, macOS.
- The script puts the visitor's system first (*Download for Linux*) and makes the other two smaller,
  and highlights the matching card.
- macOS is Apple Silicon unless the browser says the Mac is Intel, which only Chromium does.
- A phone or a tablet, and any window of 480 px or less, gets *Download for your computer*, which
  goes to the downloads section. In that section the three stay as they are.

## Screenshots

The screenshots were taken from the app with a temporary study vault (`My notebook`) at 1600 × 1000
and a 1.5 device scale factor, then converted to WebP:

```bash
magick shot.png -resize 1800x -quality 84 assets/screenshots/name-1800.webp
magick shot.png -resize 900x -quality 82 assets/screenshots/name-900.webp
```

They show the note *How memory works*, the *Map of learning* board, the *Memory basics* quiz in
practice, the *Reading list* table, the Tasks board, and the week of 9 November 2026. Recapture them
when the app's chrome or theme changes; keep the alt text describing what the page shows.

Clicking a gallery screenshot opens it in a native `<dialog>` over the page. Escape, the X button or
a click outside closes it and puts focus back on the screenshot; the page does not navigate. The
link is still a link, so with JavaScript off it opens the image on its own.

## The pictures

The redesigned page (#259) shows pictures drawn by a script, not taken by hand (decision L1.2 under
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
