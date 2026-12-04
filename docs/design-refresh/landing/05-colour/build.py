#!/usr/bin/env python3
"""Writes colour.html: the agreed landing page in Paper and Paper Dark.

Run from anywhere: python3 docs/design-refresh/landing/05-colour/build.py
It reuses the sections from ../04-sections/build.py and only adds the themes' roles (colour.css),
whose values are copied from themes/paper/theme.json and themes/paper-dark/theme.json, with Paper's
accent at the value agreed in decision 7.2.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("sections", HERE.parent / "04-sections" / "build.py")
S = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(S)
F, box = S.F, S.box


def themed(theme, w, h, body, cap):
    return F.frame(w, h, body, cap).replace('class="vp"', f'class="vp th-{theme}"', 1)


def connect(kind):
    """The Connect section on one of three grounds: the page's, the dark theme's, or the accent."""
    def run(width):
        inner, h = S.s_connect(True)(width)
        cls = {"page": "", "dark": "th-dark gband", "deep": "gband deep", "accent": "aband"}[kind]
        return box(0, 0, 1440, h + 96, cls, inner), h
    return run


def download(theme):
    """The download section, whose last picture is the app in the theme the visitor is not in."""
    other = "th-paper" if theme == "dark" else "th-dark"
    def run(width):
        inner, h = S.s_download(width)
        win = F.window(S.PAD, 370, S.W, 520, "board")
        assert win in inner
        return inner.replace(win, box(0, 0, 1440, 890, other, win)), h
    return run


def section(kind, theme="paper"):
    body, h = S.page([connect(kind)], first=False)
    return body, h - 200


def whole(theme):
    return S.page([S.s_write, connect("accent"), S.s_map, S.s_remember, S.s_plan, S.s_yours, S.s_agent, download(theme)])


def specimen(face, name, note, rec=False):
    return (f'<div class="box{" rec" if rec else ""}"><h3>{name}{" <span class=tag>Recommended</span>" if rec else ""}</h3>'
            f'<p class="spec" style="font-family:{face}">{F.HEAD}</p>'
            f'<p class="spec2" style="font-family:{face}">Connect them, and see every link.</p>'
            f'<p class="soft">{note}</p></div>')


ROLES = [
    ("The page's ground", "paper", "#FBF8F3", "#202226"),
    ("The quiet band: Yours, the footer", "paper100", "#F4F0E9", "#1A1C20"),
    ("A picture's frame, a button's face", "card, with an outline line", "#FFFFFF", "#2A2D33"),
    ("Headings and text", "ink", "#1E2430", "#E9E7E2"),
    ("The sentence under a heading, small print", "slate", "#5C6472", "#A8ADB8"),
    ("The download button, links, the focus ring", "accent", "#235EDF", "#6B9BFF"),
]


def roles():
    rows = "".join(f'<tr><td>{job}</td><td><code>{role}</code></td><td><span class="sw" style="background:{a}"></span>{a}</td>'
                   f'<td><span class="sw" style="background:{b}"></span>{b}</td></tr>' for job, role, a, b in ROLES)
    return f'<div class="scroll"><table><tr><th>On the page</th><th>Role</th><th>Paper</th><th>Paper Dark</th></tr>{rows}</table></div>'


CSS = ((HERE.parent / "03-first-screen" / "first-screen.css").read_text() + (HERE.parent / "04-sections" / "sections.css").read_text()
       + (HERE / "colour.css").read_text())
FIRST = F.stacked(1440, 900, "board")
GA, GAH = section("page")
GB, GBH = section("dark")
GC, GCH = section("accent")
WP, WPH = whole("paper")
WD, WDH = whole("dark")

PAGE = f"""<title>Landing Page Colour</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Bricolage+Grotesque:opsz,wght@12..96,700&family=Literata:opsz,wght@7..72,600&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <h1>The landing page in colour</h1>
  <p class="lede">Depth L5, the last: the agreed page in Paper and Paper Dark, with three things to choose. The pictures are still sketches; the script draws the real ones from the two vaults.</p>
  <p class="lede"><b>Agreed on 4 December 2026:</b> the Graph sits on an accent field (1 C), it settles once (2 A), and the headings are in Inter (3 A). The whole page at the foot is drawn that way.</p>

  <h2>The first screen, in both themes</h2>
  <div class="grid two">
    {themed("paper", 1440, 900, FIRST, "<b>Paper.</b> The only accent on the screen is the button that downloads.")}
    {themed("dark", 1440, 900, FIRST, "<b>Paper Dark.</b> The same roles. The visitor's system picks, and the header's switch overrides it.")}
  </div>

  <h2>Settled with no fork</h2>
  {roles()}
  <div class="grid three">
    <div class="box"><h3>The accent means act</h3><p>Decision 7.1 holds on the page: the download buttons, links and the focus ring. No coloured headline, label, icon tile or band. The colour a visitor sees is the app's own, inside the pictures.</p></div>
    <div class="box"><h3>The palette is read, not copied</h3><p>A small script writes the page's colour variables from <code>themes/paper</code> and <code>themes/paper-dark</code>, and a check holds them, so the page cannot drift from the app again (finding 8).</p></div>
    <div class="box"><h3>Inter and Fira Code, as shipped</h3><p>Headline 64 px, a section's heading 44 or 40, the sentence under it 18 to 20, small print 14. File text is in Fira Code. Both faces are already in <code>site/assets/fonts</code>.</p></div>
    <div class="box"><h3>Pictures in the visitor's theme</h3><p>Every picture exists in light and dark and follows the page. The last one, under the download, is the app in the other theme, which is how the page says there is more than one.</p></div>
    <div class="box"><h3>Almost nothing moves</h3><p>No reveal on scroll, no parallax. A button answers in 120 ms, as in the app. The theme switches at once. Pictures are not links, so the lightbox goes.</p></div>
    <div class="box"><h3>What the script draws</h3><p>Nine pictures, each in two themes and two crops: the board, the note, the Graph, the ERD, the quiz, the tasks, the week, the sequence diagram and the window again.</p></div>
  </div>

  <h2>Decision 1: the ground under the Graph</h2>
  <div class="grid two">
    {themed("paper", 1440, GBH, GB, "<b>A. The dark theme's ground, always</b> <span class=tag>Recommended</span><br>In Paper the Graph sits on a Paper Dark band, drawn by the app in that theme. A graph reads best as light on dark, and the band shows the second theme without a word.")}
    {themed("paper", 1440, GAH, GA, "<b>B. The page's ground</b><br>The Graph follows the visitor's theme like every other picture. Quiet and consistent; in Paper it is the palest picture on the page.")}
  </div>
  <div class="grid two">
    {themed("paper", 1440, GCH, GC, "<b>C. An accent field</b><br>The Graph in white on the accent. The loudest, and it spends the accent on a ground, against decision 7.1.")}
    <div class="box"><h3>What A costs</h3><p>One section in Paper does not follow the visitor's theme, and the claim above the Graph is set in the dark theme's ink. In Paper Dark the band is one step deeper (<code>paper200</code>), so the moment is kept there too.</p>
      <p>Obsidian's and Linear's pages show their pictures on dark, as recalled; neither was re-fetched for this depth.</p></div>
  </div>

  <h2>Decision 2: whether the Graph moves</h2>
  <div class="dir">
    <div class="box rec"><h3>A. It settles once <span class="tag">Recommended</span></h3><p>When the section comes into view the Graph plays a few seconds of itself coming to rest, recorded from the app by the script, then stops for good. With reduced motion, or scripting off, it is the still.</p>
      <p class="soft">It is what the app does: at rest, nothing runs. One short video in each theme to make and to carry.</p></div>
    <div class="box"><h3>B. A still</h3><p>One picture, like the others.</p><p class="soft">Nothing to load and nothing to go wrong. It gives up the one thing a graph has that a picture of one does not.</p></div>
    <div class="box"><h3>C. Live</h3><p>The app's own Graph on the page: drag it, hover a note and its neighbours light up.</p><p class="soft">The most persuasive. It puts a built piece of the app and a few hundred kilobytes of data into a page that has no build, and a WebGL scene onto phones.</p></div>
  </div>

  <h2>Decision 3: the headline's face</h2>
  <div class="dir">
    {specimen("Inter, sans-serif", "A. Inter, the app's face", "The page looks like the app it shows, and the brush-pen mark stays the only flourish. No new font to ship.", True)}
    {specimen("'Bricolage Grotesque', sans-serif", "B. A grotesque with more character", "Bricolage Grotesque for headings only. More voice; a second identity beside the app's, and a font file to add.")}
    {specimen("Literata, serif", "C. A reading serif", "Literata for headings only. Bookish, which suits the learner and not the builder, and it is the look a notes app is expected to have.")}
  </div>

  <h2>The whole page</h2>
  <div class="grid two">
    {themed("paper", 1440, WPH, WP, "<b>Paper</b>, as agreed: the Graph on the accent field.")}
    {themed("dark", 1440, WDH, WD, "<b>Paper Dark</b>. The field is the same blue in both themes, so its words stay white.")}
  </div>

  <h2>After this depth</h2>
  <p>The design is whole. Issue #259 is then rewritten to it, and split where the work divides, before any code is written.</p>
</div>
"""

(HERE / "colour.html").write_text(PAGE)
print("wrote", HERE / "colour.html", len(PAGE) // 1024, "KB")
