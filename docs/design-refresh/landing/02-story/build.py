#!/usr/bin/env python3
"""Writes story.html: the landing page's three stories as strips drawn to scale.

Run from anywhere: python3 docs/design-refresh/landing/02-story/build.py
A strip stands for a 1440 px page; SCREEN px of strip is one 900 px screen.
Each section is (name, claim, note, screens, [figures]); a figure is a small grey drawing.
"""
import math
import random
from pathlib import Path

HERE = Path(__file__).parent
SCREEN = 260


# ---- small grey drawings -------------------------------------------------------------------

def svg(w, h, body, cls=""):
    return (f'<svg class="fig {cls}" viewBox="0 0 {w} {h}" preserveAspectRatio="xMidYMid meet" '
            f'role="img" aria-hidden="true">{body}</svg>')


def graph(w=280, h=150, n=240, seed=7):
    """A vault of a few hundred linked notes: clusters, hubs, and a few links between clusters."""
    r = random.Random(seed)
    k = max(5, n // 26)
    centres = [(r.uniform(.14, .86) * w, r.uniform(.16, .84) * h) for _ in range(k)]
    pts, home = [], []
    for i in range(n):
        c = r.randrange(k)
        a, d = r.uniform(0, math.tau), abs(r.gauss(0, 1)) * min(w, h) * .11
        pts.append((centres[c][0] + math.cos(a) * d * 1.5, centres[c][1] + math.sin(a) * d))
        home.append(c)
    hubs = {c: next(i for i in range(n) if home[i] == c) for c in set(home)}
    edges, deg = [], [0] * n
    for i in range(n):
        targets = [hubs[home[i]]] if r.random() < .7 else []
        near = sorted((j for j in range(n) if j != i and home[j] == home[i]),
                      key=lambda j: (pts[j][0] - pts[i][0]) ** 2 + (pts[j][1] - pts[i][1]) ** 2)[:3]
        targets += r.sample(near, min(len(near), r.choice((1, 1, 2))))
        if r.random() < .07:
            targets.append(hubs[r.randrange(k)] if r.randrange(k) in hubs else i)
        for j in targets:
            if j != i:
                edges.append((i, j)); deg[i] += 1; deg[j] += 1
    out = ['<g class="e">']
    out += [f'<path d="M{pts[a][0]:.1f} {pts[a][1]:.1f}L{pts[b][0]:.1f} {pts[b][1]:.1f}"/>' for a, b in edges]
    out.append('</g>')
    for i, (x, y) in enumerate(pts):
        rad = .9 + math.sqrt(deg[i]) * .42
        out.append(f'<circle class="{"n hub" if deg[i] > 9 else "n"}" cx="{x:.1f}" cy="{y:.1f}" r="{rad:.2f}"/>')
    return svg(w, h, "".join(out), "wide")


def lines(x, y, w, rows, gap=8, widths=(1, .86, .94, .7)):
    return "".join(f'<rect class="k2" x="{x}" y="{y + i * gap}" width="{w * widths[i % len(widths)]:.0f}" height="3" rx="1.5"/>'
                   for i in range(rows))


def note(w=130, h=110):
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="4"/>'
    b += f'<rect class="ks" x="12" y="12" width="{w * .5:.0f}" height="6" rx="2"/>' + lines(12, 27, w - 24, 3)
    b += f'<rect class="k3" x="{w * .3:.0f}" y="55" width="{w * .4:.0f}" height="7" rx="2"/>' + lines(12, 70, w - 24, 2)
    for i in range(2):
        b += f'<rect class="bx" x="12" y="{89 + i * 9}" width="5" height="5" rx="1"/><rect class="k2" x="21" y="{90 + i * 9}" width="{w * .5:.0f}" height="3" rx="1.5"/>'
    return svg(w, h, b)


def erd(w=130, h=110):
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="4"/>'
    boxes = [(10, 12), (w - 54, 10), (14, 64), (w - 50, 62)]
    b += f'<path class="ed" d="M54 26H{w - 54}M32 46V64M{w - 30} 44V62M58 80H{w - 50}"/>'
    for x, y in boxes:
        b += f'<rect class="bx" x="{x}" y="{y}" width="44" height="34" rx="3"/><rect class="k3" x="{x}" y="{y}" width="44" height="9" rx="3"/>'
        b += "".join(f'<rect class="k2" x="{x + 5}" y="{y + 14 + i * 6}" width="{26 + (i % 2) * 8}" height="2.5" rx="1"/>' for i in range(3))
    return svg(w, h, b)


def mindmap(w=130, h=110):
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="4"/>'
    cy = h / 2
    for i, y in enumerate((18, 42, 68, 92)):
        b += f'<path class="ed" d="M30 {cy}C48 {cy} 44 {y} 60 {y}"/><rect class="bx" x="60" y="{y - 5}" width="26" height="10" rx="5"/>'
        for d in (-6, 6):
            b += f'<path class="ed" d="M86 {y}C94 {y} 92 {y + d} 100 {y + d}"/><rect class="k2" x="100" y="{y + d - 2}" width="{18 + i * 2}" height="4" rx="2"/>'
    b += f'<rect class="ks" x="8" y="{cy - 6}" width="24" height="12" rx="6"/>'
    return svg(w, h, b)


def seq(w=130, h=110):
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="4"/>'
    xs = [22, 52, 82, 110]
    for x in xs:
        b += f'<rect class="k3" x="{x - 11}" y="10" width="22" height="9" rx="2"/><path class="ed dash" d="M{x} 19V{h - 10}"/>'
    for i, (a, c) in enumerate(((0, 1), (1, 2), (2, 3), (3, 2), (2, 0))):
        y = 30 + i * 14
        b += f'<path class="ar" d="M{xs[a]} {y}H{xs[c]}"/><circle class="ks" cx="{xs[c]}" cy="{y}" r="1.8"/>'
    return svg(w, h, b)


def quiz(w=130, h=110):
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="4"/><rect class="ks" x="12" y="12" width="{w * .62:.0f}" height="6" rx="2"/>'
    for i in range(4):
        y = 26 + i * 14
        cls = "bx on" if i == 1 else "bx"
        b += f'<rect class="{cls}" x="12" y="{y}" width="{w - 24}" height="10" rx="3"/><rect class="k2" x="18" y="{y + 3.5}" width="{40 + i * 9}" height="3" rx="1.5"/>'
        if i == 1:
            b += f'<path class="ar" d="M{w - 24} {y + 5}l2.5 2.5 4.5-5"/>'
    b += f'<rect class="k1" x="12" y="86" width="{w - 24}" height="14" rx="3"/><rect class="k3" x="18" y="91.5" width="{w * .5:.0f}" height="3" rx="1.5"/>'
    return svg(w, h, b)


def kanban(w=130, h=110):
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="4"/>'
    cw = (w - 32) / 3
    for c, cards in enumerate((3, 2, 2)):
        x = 10 + c * (cw + 6)
        b += f'<rect class="k1" x="{x:.0f}" y="10" width="{cw:.0f}" height="{h - 20}" rx="3"/><rect class="k3" x="{x + 4:.0f}" y="15" width="{cw * .5:.0f}" height="3" rx="1.5"/>'
        for i in range(cards):
            b += f'<rect class="bx" x="{x + 3:.0f}" y="{24 + i * 20}" width="{cw - 6:.0f}" height="16" rx="2"/><rect class="k2" x="{x + 6:.0f}" y="{29 + i * 20}" width="{cw * .55:.0f}" height="2.5" rx="1"/>'
    return svg(w, h, b)


def week(w=130, h=110):
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="4"/>'
    cw = (w - 20) / 7
    for d in range(1, 7):
        b += f'<path class="ed" d="M{10 + d * cw:.1f} 10V{h - 10}"/>'
    b += f'<path class="ed" d="M10 22H{w - 10}"/>'
    for d, y, hh in ((0, 30, 16), (1, 46, 12), (2, 28, 22), (3, 60, 14), (4, 36, 12), (4, 70, 18), (6, 50, 10)):
        b += f'<rect class="k3" x="{11 + d * cw:.1f}" y="{y}" width="{cw - 2:.1f}" height="{hh}" rx="2"/>'
    return svg(w, h, b)


def table(w=130, h=110):
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="4"/><rect class="k1" x="10" y="10" width="{w - 20}" height="12"/>'
    for i in range(1, 7):
        b += f'<path class="ed" d="M10 {22 + i * 12}H{w - 10}"/>'
    for i in range(6):
        y = 27 + i * 12
        b += f'<rect class="k2" x="14" y="{y}" width="{34 + (i % 3) * 6}" height="3" rx="1.5"/><rect class="k3" x="{w * .52:.0f}" y="{y - 1.5}" width="18" height="6" rx="3"/><rect class="k2" x="{w * .76:.0f}" y="{y}" width="16" height="3" rx="1.5"/>'
    return svg(w, h, b)


def app(inner=mindmap, w=280, h=150):
    """The app's window, cropped: a sidebar strip, the two rows agreed at depth 3, and a page."""
    b = f'<rect class="pg" x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="6"/><path class="k1" d="M1 6a5 5 0 0 1 5-5h46v{h - 2}H6a5 5 0 0 1-5-5z"/>'
    b += lines(8, 14, 34, 9, gap=11, widths=(.8, 1, .7, .9)) + f'<path class="ed" d="M52 1V{h - 1}M52 14H{w - 1}M52 28H{w - 1}"/>'
    b += f'<rect class="k3" x="60" y="5.5" width="34" height="4" rx="2"/><rect class="k2" x="100" y="5.5" width="28" height="4" rx="2"/><rect class="ks" x="60" y="19" width="44" height="4" rx="2"/><rect class="ks" x="{w - 40}" y="17.5" width="30" height="7" rx="3.5"/>'
    return b


def window(kind="mindmap"):
    w, h = 280, 150
    b = app(w=w, h=h)
    if kind == "mindmap":
        cy = 88
        for i, y in enumerate((46, 74, 102, 130)):
            b += f'<path class="ed" d="M118 {cy}C140 {cy} 136 {y} 156 {y}"/><rect class="bx" x="156" y="{y - 6}" width="34" height="12" rx="6"/>'
            for d in (-7, 7):
                b += f'<path class="ed" d="M190 {y}C200 {y} 198 {y + d} 208 {y + d}"/><rect class="k2" x="208" y="{y + d - 2.5}" width="{26 + i * 3}" height="5" rx="2.5"/>'
        b += f'<rect class="ks" x="84" y="{cy - 8}" width="36" height="16" rx="8"/>'
    return svg(w, h, b, "wide")


def html_block(cls, body):
    return f'<div class="fig {cls}">{body}</div>'


def tree():
    rows = ["Learning/", "&nbsp; How memory works.md", "&nbsp; Map of learning.board.md", "&nbsp; Memory basics.quiz.md",
            "Reading list.table.md", "Tasks/", "&nbsp; Review the quiz.md"]
    return html_block("mono", "<br>".join(rows))


def source(kind):
    text = {
        "note": "# How memory works\n\nSee [[Map of learning]].\n\n## The forgetting curve\n$R = e^{-t/S}$\n\n- [x] Turn these notes into a quiz",
        "erd": "```erd\nentity workspace { id uuid pk; slug text }\nentity app_user { id uuid pk;\n  workspace_id fk; email text }\nworkspace ||--o{ app_user\n```",
        "quiz": "## What does spacing do? {#q3c9d2}\n\n- [ ] Shortens reviews\n- [x] Flattens the curve\n\n> Each review makes it stronger.",
        "table": "| Title | Status | Pages |\n|---|---|---|\n| Make It Stick | Reading | 313 |\n| Peak | To read | 336 |",
        "task": "---\nstatus: doing\nproject: Exam prep\ndue: 2026-11-12\n---\n# Review the quiz",
        "agent": "claude mcp add anydag -- \\\n  anydag mcp --vault ~/Notes\n\n> draw the schema as an erd",
    }[kind]
    esc = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return html_block("mono pre", esc)


def promise():
    rows = [("Licence", "MIT"), ("Account", "None"), ("Cloud", "None"), ("Paywall", "None planned"), ("Files", "Markdown, in your folder")]
    return html_block("tbl", "".join(f"<div><span>{a}</span><b>{b}</b></div>" for a, b in rows))


def buttons():
    return html_block("btns", '<span class="b on">Download for Linux</span><span class="b">Windows</span><span class="b">macOS</span>')


def tag(text):
    return f'<span class="v">{text}</span>'


# ---- the three stories ---------------------------------------------------------------------

S, E = tag("Study vault"), tag("Engineering vault")

A = ("A. The loop", "rec", [
    ("First screen", "What it is, in one sentence. Download, a button for each system. The app.", "The words and the picture are depth L3.", 1.0, [buttons(), window()]),
    ("Write", "Notes in plain Markdown.", f"Headings, checklists, equations, pictures. {S}", 0.8, [note()]),
    ("Connect", "Every link, drawn.", f"The Graph of several hundred notes, the widest picture on the page. {S}", 1.1, [graph()]),
    ("Map", "Diagrams that lay themselves out.", f"A few lines of text beside the diagram they draw. Fourteen types. {E}", 0.9, [source("erd"), erd()]),
    ("Remember", "Turn a note into a quiz.", f"Mistakes brings back what you missed. {S}", 0.7, [quiz()]),
    ("Plan", "Tasks, projects and the week.", f"A task is a note with a status. {E}", 0.8, [kanban(), week()]),
    ("Yours", "It is a folder.", "MIT, no account, no cloud, said once.", 0.7, [tree(), promise()]),
    ("Your agent", "Anything that writes a file can use it.", f"Your own Claude Code, OpenCode or Codex, or none. {E}", 0.6, [source("agent"), seq()]),
    ("Download", "The download again, beside one last picture.", "", 0.5, [buttons()]),
])

B = ("B. The folder", "", [
    ("First screen", "A folder of Markdown, opened as a workspace.", "The folder on the left, what the app draws of it on the right.", 1.0, [tree(), window()]),
    ("A note", "How memory works.md is a note.", f"The file's text beside the page. {S}", 0.8, [source("note"), note()]),
    ("A board", "Schema.board.md is a diagram.", f"{E}", 0.9, [source("erd"), erd()]),
    ("A quiz", "Memory basics.quiz.md is a quiz.", f"{S}", 0.7, [source("quiz"), quiz()]),
    ("A table", "Reading list.table.md is a table.", f"{S}", 0.7, [source("table"), table()]),
    ("A task", "A note with a status is a task.", f"{S}", 0.8, [source("task"), kanban()]),
    ("The whole folder", "The whole folder at once.", f"The Graph of several hundred notes. {S}", 1.1, [graph(seed=11)]),
    ("Two writers", "You and your agent write the same files.", f"{E}", 0.6, [source("agent"), seq()]),
    ("Yours, and download", "MIT, no account, no cloud. Download.", "", 0.9, [promise(), buttons()]),
])

C = ("C. Two vaults", "", [
    ("First screen", "What it is, in one sentence. Download. The app.", "", 1.0, [buttons(), window()]),
    ("A study vault", "A year of study, in one folder.", f"A note, a mind map, a quiz, a reading list, the week. {S}", 2.2, [note(), mindmap(), quiz(), table(), week()]),
    ("An engineering vault", "A service, written down.", f"A decision note, the schema, a sequence, the sprint, an agent. {E}", 2.2, [note(), erd(), seq(), kanban(), source("agent")]),
    ("Both, as a graph", "Every link, drawn.", "The Graph of several hundred notes.", 1.1, [graph(seed=23)]),
    ("Yours", "It is a folder.", "MIT, no account, no cloud.", 0.7, [tree(), promise()]),
    ("Download", "The download again.", "", 0.5, [buttons()]),
])


def strip(story):
    name, cls, sections = story
    total = sum(s[3] for s in sections) + 0.2
    out = [f'<div class="story {cls}"><h3>{name}{" <span class=tag>Recommended</span>" if cls else ""}</h3>'
           f'<p class="cap">{len(sections)} sections, about {total:.1f} screens</p><div class="strip">']
    for label, claim, sub, screens, figs in sections:
        many = " many" if len(figs) > 2 else ""
        if label == "First screen":
            many = " stack" if "btns" in figs[0] else " pair"
        out.append(f'<section style="height:{screens * SCREEN:.0f}px"><span class="lab">{label}</span>'
                   f'<b>{claim}</b>{f"<span class=sub>{sub}</span>" if sub else ""}'
                   f'<div class="figs{many}">{"".join(figs)}</div></section>')
    out.append('<section class="foot" style="height:{0.2 * SCREEN:.0f}px"><span class="lab">Footer</span></section></div></div>')
    return "".join(out)


def vaults(kind):
    """Decision 2: how the two vaults share the page. Five sections, S or E per picture."""
    rows = [("Write", "S"), ("Connect", "S"), ("Map", "E"), ("Remember", "S"), ("Plan", "E")]
    out = ['<div class="mini">']
    if kind == "switch":
        out.append('<div class="seg"><span class="on">Study</span><span>Engineering</span></div>')
    for name, v in rows:
        if kind == "best":
            pics = f'<span class="p {v}">{"Study" if v == "S" else "Engineering"}</span>'
        elif kind == "switch":
            pics = '<span class="p S">Study</span><span class="p ghost">Engineering</span>'
        else:
            pics = '<span class="p S">Study</span><span class="p E">Engineering</span>'
        out.append(f'<div class="row"><span>{name}</span><div>{pics}</div></div>')
    out.append('</div>')
    return "".join(out)


CSS = (HERE / "story.css").read_text()

PAGE = f"""<title>Landing Page Story</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <h1>The story the landing page tells</h1>
  <p class="lede">Depth L2 of the landing page: what is settled, three stories drawn to scale, and two decisions. Grey throughout; the words are drafts and the first screen is depth L3.</p>

  <h2>Carried in</h2>
  <div class="grid two">
    <div class="box"><h3>From depth L1</h3><ul>
      <li>Two readers on one page: the learner and the builder, each shown by a vault like theirs.</li>
      <li>Every picture of the app is drawn by a script from vaults kept in the repository.</li>
      <li>The page is restructured; the facts, the identity and the no-build page stay.</li>
      <li>The README follows the page.</li></ul></div>
    <div class="box"><h3>From the maintainer, 4 December</h3><p><b>The page shows a complex Graph.</b> People like it.</p>
      <p>What that asks of the vaults: today's capture vault has 29 files and 3 links, and its Graph is a ring of loose dots. The Graph draws <code>[[wikilinks]]</code> and <code>dag:</code> references only, so the repository's own docs (590 ordinary links, 21 wikilinks) would not fill it either. One vault has to hold several hundred linked notes.</p></div>
  </div>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    <div class="box"><h3>One action, placed twice</h3><p>Download sits under the headline, a button for each system, and once more at the foot beside a last picture. The header carries the wordmark, Download, GitHub and the theme.</p></div>
    <div class="box"><h3>A claim beside its picture</h3><p>No grid of cards and no gallery. Each section says one thing and shows it.</p></div>
    <div class="box"><h3>A picture that can be read</h3><p>A crop of the page, not the whole window. On a desktop the app's 13 px text is drawn no smaller than 11 px.</p></div>
    <div class="box"><h3>The Graph is the widest picture</h3><p>It has a section of its own in every story, across the full container, from the large vault.</p></div>
    <div class="box"><h3>Each claim once</h3><p>MIT, no account, no cloud and plain files are one section, built on the table of promises. About 450 words on the whole page, against 964 today.</p></div>
    <div class="box"><h3>The button fetches the file</h3><p>For the system the page detects. With scripting off it opens the release page, as now. No number, quote or logo the project does not have.</p></div>
  </div>

  <h2>Decision 1: the story</h2>
  <p>Three ways to order the same material. Each strip is the page at 1440 px wide, drawn to scale: {SCREEN} px of strip is one screen. A small label says which vault a picture comes from.</p>
  <div class="stories">{strip(A)}{strip(B)}{strip(C)}</div>

  <div class="scroll"><table>
    <tr><th></th><th>Today</th><th>A. The loop</th><th>B. The folder</th><th>C. Two vaults</th></tr>
    <tr><td><b>Organised by</b></td><td>Kinds of content: cards, pictures, lists</td><td>What a person does: write, connect, map, remember, plan</td><td>What a file is: each kind of file beside what it becomes</td><td>Who is reading: one vault, then the other</td></tr>
    <tr><td><b>Length</b></td><td>8.6 screens</td><td>about 7.3</td><td>about 7.7</td><td>about 7.9</td></tr>
    <tr><td><b>Pictures of the app</b></td><td>7, six of them thumbnails</td><td>9</td><td>8, and six files' text</td><td>12</td></tr>
    <tr><td><b>Proves best</b></td><td></td><td>One app does the whole loop</td><td>The files are the product</td><td>Someone like me uses it</td></tr>
    <tr><td><b>Costs</b></td><td></td><td>Ownership waits until the sixth section</td><td>Raw Markdown five times: to a learner it reads as a developer's tool</td><td>Two pages glued together; the loop is told twice; the most pictures</td></tr>
    <tr><td><b>Nearest</b></td><td></td><td>Things, and Obsidian's claim beside a picture</td><td>A developer tool's page, code beside its result</td><td>Notion's uses for each team</td></tr>
  </table></div>
  <p><b>The recommendation is A.</b> The product's claim is the loop, and A is the only story that shows it as five moments a visitor can name. It keeps B's best device where it is the point: in <i>Map</i>, a few lines of text sit beside the diagram they draw. B asks the learner to read source five times, which takes something from one reader to serve the other. C is what decision L1.1 warned against.</p>

  <h2>Decision 2: how the two vaults share the page</h2>
  <p>This applies to A and B. In C the vaults are apart by construction.</p>
  <div class="dir">
    <div class="box rec"><h3>A. Each section takes the vault that shows it best <span class="tag">Recommended</span></h3>{vaults("best")}
      <dl><dt>Optimises for</dt><dd>One page with nothing hidden. It works with scripting off, and every visitor sees both kinds of work.</dd>
      <dt>Costs</dt><dd>A learner meets an ERD in <i>Map</i>, and a builder a quiz on memory.</dd></dl></div>
    <div class="box"><h3>B. One switch flips every picture</h3>{vaults("switch")}
      <dl><dt>Optimises for</dt><dd>A page that looks like the visitor's own work from top to bottom.</dd>
      <dt>Costs</dt><dd>Twice the pictures, half of them unseen. A control to explain, and a default to choose for a reader the page cannot know.</dd></dl></div>
    <div class="box"><h3>C. Both vaults in every section</h3>{vaults("both")}
      <dl><dt>Optimises for</dt><dd>Fairness to the two readers, section by section.</dd>
      <dt>Costs</dt><dd>Two pictures at half the size, which brings back the thumbnails of finding 2.</dd></dl></div>
  </div>

  <h2>What depth L3 asks next</h2>
  <p>The first screen: the sentence that says what AnyDag is, and which picture leads. A board, a note and the Graph are the candidates.</p>
</div>
"""

(HERE / "story.html").write_text(PAGE)
print("wrote", HERE / "story.html", len(PAGE) // 1024, "KB")
