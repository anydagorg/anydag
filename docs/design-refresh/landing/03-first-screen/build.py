#!/usr/bin/env python3
"""Writes first-screen.html: the landing page's first screen, drawn to scale in grey.

Run from anywhere: python3 docs/design-refresh/landing/03-first-screen/build.py
A frame is a viewport (1440 x 900, 1280 x 800, 390 x 844). Everything inside it is placed in the
page's own pixels and scaled with the frame, so the frame's bottom edge is the fold.
"""
import math
import random
from pathlib import Path

HERE = Path(__file__).parent

HEAD = "Everything you learn and make, in one folder."
SENTENCE = "AnyDag is a free desktop app for notes, diagrams, quizzes, tables and tasks. They are plain files on your computer, with no account."
FINE = "Free and open source. Linux, Windows and macOS."


def U(n):
    return f"calc({n} * var(--u))"


def box(x, y, w, h, cls="", body="", extra=""):
    return (f'<div class="a {cls}" style="left:{U(x)};top:{U(y)};width:{U(w)};height:{U(h)};{extra}">{body}</div>')


def text(x, y, w, size, body, cls="", lh=1.3, extra=""):
    return (f'<div class="a t {cls}" style="left:{U(x)};top:{U(y)};width:{U(w)};font-size:{U(size)};'
            f'line-height:{lh};{extra}">{body}</div>')


# ---- pictures, as SVG in the app's own pixels ------------------------------------------------

def graph_svg(w, h, n, seed, scale=None):
    r = random.Random(seed)
    k = max(6, n // 30)
    centres = [(r.uniform(.12, .88) * w, r.uniform(.14, .86) * h) for _ in range(k)]
    pts, home = [], []
    for _ in range(n):
        c = r.randrange(k)
        a, d = r.uniform(0, math.tau), abs(r.gauss(0, 1)) * min(w, h) * .1
        pts.append((centres[c][0] + math.cos(a) * d * 1.5, centres[c][1] + math.sin(a) * d))
        home.append(c)
    hubs = {c: next(i for i in range(n) if home[i] == c) for c in set(home)}
    edges, deg = [], [0] * n
    for i in range(n):
        targets = [hubs[home[i]]] if r.random() < .7 else []
        near = sorted((j for j in range(n) if j != i and home[j] == home[i]),
                      key=lambda j: (pts[j][0] - pts[i][0]) ** 2 + (pts[j][1] - pts[i][1]) ** 2)[:3]
        targets += r.sample(near, min(len(near), r.choice((1, 1, 2))))
        if r.random() < .06:
            targets.append(hubs[r.choice(list(hubs))])
        for j in targets:
            if j != i:
                edges.append((i, j)); deg[i] += 1; deg[j] += 1
    s = scale or w / 300
    out = [f'<g class="e" style="stroke-width:{.4 * s:.2f}">']
    out += [f'<path d="M{pts[a][0]:.0f} {pts[a][1]:.0f}L{pts[b][0]:.0f} {pts[b][1]:.0f}"/>' for a, b in edges]
    out.append('</g>')
    for i, (x, y) in enumerate(pts):
        out.append(f'<circle class="{"n hub" if deg[i] > 9 else "n"} c{home[i] % 6}" cx="{x:.0f}" cy="{y:.0f}" r="{(1 + math.sqrt(deg[i]) * .45) * s:.1f}"/>')
    return f'<svg viewBox="0 0 {w} {h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{"".join(out)}</svg>'


def pill(x, y, w, h, label, cls="bx", size=13):
    return (f'<rect class="{cls}" x="{x}" y="{y}" width="{w}" height="{h}" rx="{h / 2}"/>'
            f'<text class="st{" inv" if cls == "ks" else ""}" x="{x + w / 2}" y="{y + h / 2 + size * .35}" font-size="{size}" text-anchor="middle">{label}</text>')


def board_svg():
    """The study vault's board: a mind map, a note and a study plan side by side. 968 x 680 app pixels."""
    w, h = 968, 680
    b = f'<text class="st b" x="32" y="44" font-size="18">How to learn anything</text><text class="st q" x="32" y="64" font-size="12">Mind map</text>'
    root = (60, 262)
    branches = [("Remember", 118, ["Spaced repetition", "Active recall", "Sleep"]),
                ("Understand", 213, ["Explain it simply", "Draw it", "Connect to what you know"]),
                ("Practise", 308, ["Interleaving", "Deliberate practice", "Get feedback"]),
                ("Keep going", 403, ["Small daily habit", "Track progress"])]
    for name, y, leaves in branches:
        b += f'<path class="ed" d="M{root[0] + 96} {root[1]}C{root[0] + 160} {root[1]} 150 {y} 214 {y}"/>'
        for i, leaf in enumerate(leaves):
            ly = y + (i - (len(leaves) - 1) / 2) * 30
            b += f'<path class="ed" d="M316 {y}C350 {y} 344 {ly} 378 {ly}"/>' + pill(378, ly - 13, 24 + len(leaf) * 7.2, 26, leaf, size=12)
        b += pill(214, y - 15, 102, 30, name)
    b += pill(root[0] - 8, root[1] - 20, 104, 40, "Learning", cls="ks")
    # the note card
    b += '<rect class="bx" x="620" y="96" width="316" height="196" rx="8"/><text class="st b" x="640" y="128" font-size="15">Why a map?</text>'
    for i, line in enumerate(["Writing the ideas as a tree forces me to", "decide what belongs under what. When", "something does not fit anywhere, I have", "not understood it yet."]):
        b += f'<text class="st" x="640" y="{156 + i * 21}" font-size="13">{line}</text>'
    b += '<text class="st q" x="640" y="262" font-size="12">Next: the quiz Memory basics</text>'
    # the study plan
    b += '<rect class="bx" x="620" y="330" width="316" height="290" rx="8"/><text class="st b" x="640" y="362" font-size="15">My study plan</text><text class="st q" x="640" y="381" font-size="12">Timeline</text><path class="ed" d="M640 398H916M778 398V600"/>'
    b += '<text class="st q" x="640" y="416" font-size="11.5">Foundations</text><text class="st q" x="790" y="416" font-size="11.5">Going deeper</text>'
    for x, y, ww, label in ((640, 430, 150, "Learning How to Learn"), (790, 430, 120, "Write the essay"), (672, 480, 150, "Intro to Psychology"), (760, 540, 150, "Cognitive Science")):
        b += f'<rect class="k1" x="{x}" y="{y}" width="{ww}" height="38" rx="6"/><text class="st" x="{x + 10}" y="{y + 24}" font-size="12">{label}</text>'
    return f'<svg viewBox="0 0 {w} {h}" preserveAspectRatio="xMinYMin slice" aria-hidden="true">{b}</svg>'


# ---- the app's window, in the skeleton agreed at depths 3 to 5 -----------------------------

def window(x, y, w, h, page="board"):
    sb = 232
    rows = [("Home", ""), ("Tasks", ""), ("Calendar", ""), ("Graph", "cur" if page == "graph" else ""), ("Quizzes", "")]
    files = [("Learning", "", 0), ("How memory works", "", 1), ("Map of learning", "cur" if page == "board" else "", 1), ("Memory basics", "", 1),
             ("Reading list", "", 0), ("Projects", "", 0), ("Tasks", "", 0)]
    side = text(16, 14, 180, 13, "My notebook", "b")
    yy = 52
    for name, cls in rows:
        side += box(8, yy, sb - 16, 30, f"row {cls}", f'<span style="font-size:{U(13)}">{name}</span>'); yy += 30
    yy += 14
    side += text(16, yy, 100, 11, "Files", "b q"); yy += 22
    for name, cls, depth in files:
        side += box(8, yy, sb - 16, 30, f"row {cls}", f'<span style="font-size:{U(13)};padding-left:{U(depth * 16)}">{name}</span>'); yy += 30
    title = "Graph" if page == "graph" else "Map of learning"
    tabs = box(sb, 0, w - sb, 40, "bar",
               box(12, 8, 150, 24, "tab cur", f'<span style="font-size:{U(12.5)}">{title}</span>')
               + box(168, 8, 150, 24, "tab", f'<span style="font-size:{U(12.5)}">How memory works</span>')
               + box(w - sb - 76, 8, 28, 24, "tab") + box(w - sb - 42, 8, 28, 24, "tab"))
    head = box(sb, 40, w - sb, 40, "bar2",
               text(20, 11, 300, 13, ("" if page == "graph" else '<span class="q">Learning / </span>') + f"<b>{title}</b>")
               + box(w - sb - 196, 8, 76, 24, "tab", f'<span style="font-size:{U(12.5)}">Display</span>')
               + box(w - sb - 112, 8, 60, 24, "tab", f'<span style="font-size:{U(12.5)}">Export</span>') + box(w - sb - 44, 8, 28, 24, "tab"))
    pic = graph_svg(968, 680, 460, 5) if page == "graph" else board_svg()
    body = box(sb, 80, w - sb, h - 80, "page", pic)
    return box(x, y, w, h, "win", box(0, 0, sb, h, "side", side) + tabs + head + body)


def header(w, pad, phone=False):
    out = box(pad, 18, 28, 28, "mark") + text(pad + 38, 20, 120, 19, "AnyDag", "b")
    if phone:
        return out + text(w - pad - 90, 22, 90, 15, "Download", "b", extra="text-align:right")
    return (out + text(w - pad - 260, 23, 90, 15, "Download", "b", extra="text-align:right")
            + text(w - pad - 150, 23, 70, 15, "GitHub", extra="text-align:right") + box(w - pad - 32, 16, 32, 32, "ring"))


def buttons(x, y, phone=False, w=358):
    if phone:
        return box(x, y, w, 48, "btn on", f'<span style="font-size:{U(16)}">Download for your computer</span>')
    return (box(x, y, 216, 48, "btn on", f'<span style="font-size:{U(16)}">Download for Linux</span>')
            + box(x + 228, y, 112, 48, "btn", f'<span style="font-size:{U(16)}">Windows</span>')
            + box(x + 352, y, 100, 48, "btn", f'<span style="font-size:{U(16)}">macOS</span>'))


def frame(w, h, body, cap):
    return (f'<figure class="fr"><div class="vp" style="--w:{w};--h:{h}"><div class="in">{body}</div></div>'
            f'<figcaption>{cap}</figcaption></figure>')


def stacked(w, h, page="board", head=HEAD):
    pad = (w - 1200) // 2
    cx = w / 2
    body = header(w, pad)
    body += text(cx - 480, 116, 960, 64, head.replace(", in", ",<br>in"), "b tight", lh=1.06, extra="text-align:center")
    body += text(cx - 330, 272, 660, 20, SENTENCE, "q", lh=1.5, extra="text-align:center")
    body += buttons(cx - 226, 352) + text(cx - 300, 416, 600, 14, FINE, "q", extra="text-align:center")
    body += window(pad, 468, 1200, 760, page)
    return body


def split(w, h):
    pad = (w - 1200) // 2
    body = header(w, pad)
    body += text(pad, 196, 500, 56, HEAD, "b tight", lh=1.08)
    body += text(pad, 400, 460, 19, SENTENCE, "q", lh=1.5)
    body += buttons(pad, 512) + text(pad, 578, 460, 14, FINE, "q")
    body += window(pad + 560, 116, 1200, 760, "board")
    return body


def bleed(w, h):
    pad = (w - 1200) // 2
    body = box(0, 0, w, h, "field", graph_svg(w, h, 640, 9)) + header(w, pad)
    body += box(pad, 236, 600, 404, "plate",
                text(40, 36, 520, 56, HEAD, "b tight", lh=1.08) + text(40, 228, 500, 19, SENTENCE, "q", lh=1.5)
                + buttons(40, 312) + text(40, 372, 500, 14, FINE, "q"))
    return body


def phone(w=390, h=844):
    pad = 16
    body = header(w, pad, phone=True)
    body += text(pad, 84, w - 32, 38, HEAD, "b tight", lh=1.1)
    body += text(pad, 224, w - 32, 17, SENTENCE, "q", lh=1.5)
    body += buttons(pad, 344, phone=True, w=w - 32) + text(pad, 404, w - 32, 13.5, FINE, "q")
    body += box(pad, 448, w - 32, 520, "win", box(0, 0, 823, 578, "page", board_svg(), extra="transform-origin:0 0;") , extra="")
    return body


def heads():
    rows = [("A. What it holds", "rec", HEAD, "Says what it is for and where it lives. Eight words. The sentence under it names the five kinds and the absence of an account."),
            ("B. What it is, by kind", "", "Notes, diagrams, quizzes and tasks. One app.", "The most literal. A list of nouns reads like a feature line, and ownership drops to the sentence."),
            ("C. Today's", "", "Your notes. Your files. Your AI.", "A stance, and a rhythm people remember. It does not say what the thing is, and it gives the AI a third of the headline.")]
    out = ['<div class="dir">']
    for name, cls, head, note in rows:
        out.append(f'<div class="box {cls}"><h3>{name}{" <span class=tag>Recommended</span>" if cls else ""}</h3>'
                   f'<p class="hl">{head}</p><p class="soft">{note}</p></div>')
    return "".join(out) + '</div>'


CSS = (HERE / "first-screen.css").read_text()

PAGE = f"""<title>Landing First Screen</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <h1>The first screen of the landing page</h1>
  <p class="lede">Depth L3: what a visitor sees before scrolling. Each frame is a real viewport drawn to scale, so its bottom edge is the fold. Grey throughout; the app inside is the skeleton agreed at depths 3 to 5.</p>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    <div class="box"><h3>Four things, in this order</h3><p>The sentence that says what it is; one sentence under it; the download, a button for each system; the picture. All four are on the first screen at 1280 × 800.</p></div>
    <div class="box"><h3>No label above the headline</h3><p>Today's line of tracked capitals goes. One plain line of small print under the buttons carries what it said.</p></div>
    <div class="box"><h3>On a phone, nothing is detected</h3><p>The app does not run there. The button says <i>Download for your computer</i> and opens the release page.</p></div>
  </div>

  <h2>Decision 1: the picture that leads</h2>
  {frame(1440, 900, stacked(1440, 900, "board"), "<b>A. The app, open on a board</b> <span class=tag>Recommended</span><br>1440 × 900. A mind map, a note and a study plan on one page, with the vault's files beside it. 432 px of the app show, against 95 today.")}
  <div class="grid two">
    {frame(1440, 900, stacked(1440, 900, "graph"), "<b>B. The app, open on the Graph</b><br>The same frame on the Graph of the large vault. It reads at any size and is the picture people share.")}
    {frame(1440, 900, bleed(1440, 900), "<b>C. The Graph alone, edge to edge</b><br>No app around it. The words sit on a plate over the picture.")}
  </div>
  <div class="scroll"><table>
    <tr><th></th><th>A. A board</th><th>B. The Graph, in the app</th><th>C. The Graph alone</th></tr>
    <tr><td><b>Says first</b></td><td>One page holds a diagram, a note and a plan</td><td>Your notes are linked</td><td>Your notes are linked</td></tr>
    <tr><td><b>Optimises for</b></td><td>The rarest thing the product does, and the claim of one workspace</td><td>The most striking picture, readable at any size</td><td>Being remembered</td></tr>
    <tr><td><b>Costs</b></td><td>The Graph waits for the second scroll</td><td>The diagrams wait; <i>Connect</i> needs another picture, so the Graph is no longer the widest one in its own section (L2.0)</td><td>The same, and it shows no app: a visitor cannot tell it is a workspace</td></tr>
    <tr><td><b>Nearest</b></td><td>Linear and Things: the working screen</td><td>Obsidian's graph, inside the app</td><td>A poster</td></tr>
  </table></div>
  <p><b>The recommendation is A.</b> The first picture has to say what the thing is, and a board is the one page that shows three kinds of content at once. The Graph says one fifth of the loop, and it is the picture Obsidian already owns. In A it arrives on the second scroll as the widest picture on the page, which is where a visitor who liked the first screen is looking next.</p>

  <h2>Decision 2: the sentence</h2>
  {heads()}
  <p class="cap">Under each: <i>{SENTENCE}</i></p>

  <h2>Decision 3: the arrangement</h2>
  <div class="grid two">
    {frame(1440, 900, stacked(1440, 900, "board"), "<b>A. Stacked</b> <span class=tag>Recommended</span><br>Words centred above; the app across the full container, cut by the fold. The whole width of the window shows, at the app's real size.")}
    {frame(1440, 900, split(1440, 900), "<b>B. Split</b><br>Words left, the app right and running off the edge. The app gets the screen's full height, and loses half its width.")}
  </div>

  <h2>The recommended screen at the other two sizes</h2>
  <div class="sizes">
    {frame(1280, 800, stacked(1280, 800, "board"), "1280 × 800, a laptop. The four things fit, and 332 px of the app show.")}
    {frame(390, 844, phone(), "390 × 844, a phone. The picture is the page alone, without the sidebar, so its text stays readable.")}
  </div>

  <h2>What depth L4 draws next</h2>
  <p>The eight sections under this screen, in grey, at desktop and phone width, with the real words.</p>
</div>
"""

(HERE / "first-screen.html").write_text(PAGE)
print("wrote", HERE / "first-screen.html", len(PAGE) // 1024, "KB")
