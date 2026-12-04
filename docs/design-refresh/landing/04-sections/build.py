#!/usr/bin/env python3
"""Writes sections.html: the whole landing page in grey, at 1440 and 390 px, with the real words.

Run from anywhere: python3 docs/design-refresh/landing/04-sections/build.py
It reuses the first screen and the frame from ../03-first-screen/build.py. A section is a function
that takes the page's width and returns (what it draws, its height), so the page is one list.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("first", HERE.parent / "03-first-screen" / "build.py")
F = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(F)
U, box, text, frame = F.U, F.box, F.text, F.frame

# ---- the words -----------------------------------------------------------------------------

WORDS = {
    "write": ("Write notes that stay Markdown.",
              "Headings, checklists, equations, pictures and PDFs, in a block editor. Every note is a .md file that any other editor can open."),
    "connect": ("Connect them, and see every link.",
                "Link notes with [[double brackets]]. A link survives a rename, every file shows what links back to it, and the Graph draws the whole vault."),
    "map": ("Map it out in diagrams that lay themselves out.",
            "Write what is in a diagram and AnyDag decides where everything goes. Fourteen types, from mind maps and timelines to ERDs, sequence diagrams and C4."),
    "remember": ("Remember it with quizzes made from your notes.",
                 "Turn a note into a quiz and practise it. Mistakes brings back the questions you got wrong until they stay."),
    "plan": ("Plan the week from the same files.",
             "A task is a note with a status, so it holds the material it needs. Group tasks into projects, and see what is due on the calendar."),
    "yours": ("It is a folder, and it is yours.",
              "Open it in another editor, back it up, put it in git. Nothing leaves your computer unless you ask."),
    "agent": ("Your agent can write it too.",
              "Everything the app can do, an agent can do through the MCP server. AnyDag runs on the Claude Code, OpenCode or Codex you already use, or an API key. Every AI feature can be turned off."),
    "download": ("Download AnyDag.",
                 "Version 0.9.0, MIT licensed. Prefer the terminal? anydag serve ~/Notes opens the same workspace in your browser."),
}
PROMISE = [("Licence", "MIT"), ("Account", "None"), ("Cloud", "None"), ("Paywall", "None planned"), ("Files", "Markdown, in your folder")]
TREE = ["Learning/", "  How memory works.md", "  Map of learning.board.md", "  Memory basics.quiz.md", "Reading list.table.md",
        "Projects/", "  Exam prep.md", "Tasks/", "  Review the quiz.md"]
ERD_TEXT = """```erd
entity workspace { id uuid pk; slug text }
entity app_user  { id uuid pk; workspace_id fk; email text }
entity document  { id uuid pk; workspace_id fk; name text }
entity candidate { id uuid pk; document_id fk; status text }

workspace ||--o{ app_user
workspace ||--o{ document
document  ||--o{ candidate
```"""
AGENT_TEXT = """claude mcp add anydag -- anydag mcp --vault ~/Notes

> draw the login flow as a sequence diagram"""


def words_in_page():
    n = len(F.HEAD.split()) + len(F.SENTENCE.split()) + len(F.FINE.split())
    return n + sum(len(a.split()) + len(b.split()) for a, b in WORDS.values())


# ---- pictures: SVG in the app's own pixels, cropped by the box that holds them -------------

def svg(w, h, body, align="xMinYMin"):
    return f'<svg viewBox="0 0 {w} {h}" preserveAspectRatio="{align} slice" aria-hidden="true">{body}</svg>'


def t(x, y, s, size=13, cls="", anchor="start"):
    return f'<text class="st {cls}" x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}">{s}</text>'


def note_svg(w=1200, h=440):
    x = 190
    b = t(x, 58, "How memory works", 28, "b") + t(x, 84, "Learning · 3 backlinks · edited today", 12.5, "q")
    b += t(x, 132, "The forgetting curve", 19, "b")
    b += t(x, 160, "Without review, what we remember fades fast. Ebbinghaus modelled retention as") + t(x + 300, 198, "R = e<tspan dy='-6' font-size='11'>−t/S</tspan>", 17, "", "middle")
    b += t(x, 236, "where t is the time since you learned something and S is how strong the memory is.")
    b += t(x, 286, "To try this week", 19, "b")
    for i, (line, done) in enumerate([("Turn these notes into a quiz: Memory basics", True), ("Review the quiz on Thursday and again on Sunday", False), ("Explain the forgetting curve to someone in two minutes", False)]):
        y = 318 + i * 28
        b += f'<rect class="{"ks" if done else "bx"}" x="{x}" y="{y - 12}" width="14" height="14" rx="3"/>' + t(x + 24, y, line)
    b += f'<path class="ed" d="M880 0V{h}"/>' + t(904, 40, "Details", 13, "b") + t(904, 76, "Linked from", 11.5, "q b")
    for i, name in enumerate(["Map of learning", "Memory basics", "Exam prep"]):
        b += f'<rect class="k1" x="896" y="{88 + i * 36}" width="288" height="30" rx="6"/>' + t(908, 108 + i * 36, name)
    b += t(904, 220, "Tags", 11.5, "q b") + t(904, 246, "memory, course")
    return svg(w, h, b)


def erd_svg(w=696, h=400):
    ents = [("workspace", 40, 40, ["id  uuid  pk", "slug  text"]), ("app_user", 420, 30, ["id  uuid  pk", "workspace_id  fk", "email  text"]),
            ("document", 60, 230, ["id  uuid  pk", "workspace_id  fk", "name  text"]), ("candidate", 430, 240, ["id  uuid  pk", "document_id  fk", "status  text"])]
    b = '<path class="ed" d="M240 86H420M140 128V230M260 296H430"/>'
    for name, x, y, rows in ents:
        hh = 36 + len(rows) * 26
        b += f'<rect class="bx" x="{x}" y="{y}" width="200" height="{hh}" rx="8"/><path class="k1" d="M{x + 1} {y + 9}a8 8 0 0 1 8-8h182a8 8 0 0 1 8 8v24H{x + 1}z"/>' + t(x + 14, y + 23, name, 13, "b")
        b += "".join(t(x + 14, y + 55 + i * 26, r, 12.5, "q" if i else "") for i, r in enumerate(rows))
    return svg(w, h, b)


def quiz_svg(w=656, h=420):
    b = t(32, 44, "Memory basics", 13, "b") + t(w - 32, 44, "Question 2 of 8", 12.5, "q", "end") + f'<rect class="k1" x="32" y="58" width="{w - 64}" height="4" rx="2"/><rect class="ks" x="32" y="58" width="{(w - 64) * .25:.0f}" height="4" rx="2"/>'
    b += t(32, 104, "Which practice makes a memory last longest?", 20, "b")
    for i, opt in enumerate(["Re-reading the chapter", "Spaced repetition", "Highlighting every sentence", "Studying one topic for hours"]):
        y = 128 + i * 52
        b += f'<rect class="bx{" on" if i == 1 else ""}" x="32" y="{y}" width="{w - 64}" height="42" rx="8"/>' + t(52, y + 26, opt, 14, "b" if i == 1 else "")
        if i == 1:
            b += f'<path class="ar" d="M{w - 68} {y + 21}l5 5 9-10"/>'
    b += f'<rect class="k1" x="32" y="344" width="{w - 64}" height="52" rx="8"/>' + t(52, 367, "Right. Each review flattens the forgetting curve,", 13) + t(52, 385, "so the next one can wait longer.", 13)
    return svg(w, h, b)


def kanban_svg(w=720, h=400):
    cols = [("To do", ["Add the invoice export|Due Friday", "Write ADR 7: queue or cron|No date"]),
            ("In progress", ["Migrate the sessions table|Overdue by 2 days", "Review the login flow|Due today"]),
            ("Done", ["Rotate the API keys|Done Monday", "Set up staging|Done last week"])]
    b, cw = "", (w - 64) / 3
    for c, (name, cards) in enumerate(cols):
        x = 20 + c * (cw + 12)
        b += f'<rect class="k1" x="{x:.0f}" y="20" width="{cw:.0f}" height="{h - 40}" rx="10"/>' + t(x + 14, 46, name, 13, "b") + t(x + cw - 14, 46, str(len(cards)), 12.5, "q", "end")
        for i, card in enumerate(cards):
            title, due = card.split("|")
            y = 62 + i * 82
            b += f'<rect class="bx" x="{x + 8:.0f}" y="{y}" width="{cw - 16:.0f}" height="72" rx="8"/>' + t(x + 20, y + 28, title, 13) + t(x + 20, y + 52, due, 12, "b" if "Overdue" in due else "q")
    return svg(w, h, b)


def week_svg(w=456, h=400):
    days, cw = ["Mon 9", "Tue 10", "Wed 11", "Thu 12", "Fri 13"], (456 - 24) / 5
    b = t(20, 36, "9 to 13 November", 13, "b") + f'<path class="ed" d="M12 76H{w - 12}"/>'
    for d, name in enumerate(days):
        x = 12 + d * cw
        b += t(x + 8, 66, name, 11.5, "q") + (f'<path class="ed" d="M{x:.0f} 50V{h - 16}"/>' if d else "")
        b += f'<rect class="k1" x="{x + 4:.0f}" y="88" width="{cw - 8:.0f}" height="22" rx="4"/>' + t(x + 10, 103, "Standup", 11)
    for d, y, hh, name in [(2, 150, 70, "Deploy"), (3, 230, 56, "Sprint review"), (0, 190, 44, "Planning"), (4, 130, 40, "Invoice export")]:
        x = 12 + d * cw
        b += f'<rect class="{"ks" if name == "Invoice export" else "k3"}" x="{x + 4:.0f}" y="{y}" width="{cw - 8:.0f}" height="{hh}" rx="4"/>' + t(x + 10, y + 18, name.split()[0], 11, "inv" if name == "Invoice export" else "b")
    return svg(w, h, b)


def seq_svg(w=656, h=280):
    xs, names = [70, 240, 410, 580], ["Browser", "API", "Auth", "Database"]
    b = ""
    for x, name in zip(xs, names):
        b += f'<rect class="bx" x="{x - 54}" y="16" width="108" height="32" rx="8"/>' + t(x, 37, name, 13, "b", "middle") + f'<path class="ed dash" d="M{x} 48V{h - 12}"/>'
    for i, (a, c, label) in enumerate([(0, 1, "POST /login"), (1, 2, "verify the password"), (2, 3, "read the user"), (2, 1, "a session token"), (1, 0, "set the cookie")]):
        y = 84 + i * 40
        b += f'<path class="ar" d="M{xs[a]} {y}H{xs[c]}"/><circle class="ks" cx="{xs[c]}" cy="{y}" r="3.5"/>' + t((xs[a] + xs[c]) / 2, y - 8, label, 12, "", "middle")
    return svg(w, h, b)


def mono(lines):
    esc = lines.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return f'<pre class="src">{esc}</pre>'


def promise_html(size=15):
    rows = "".join(f'<div><span>{a}</span><b>{b}</b></div>' for a, b in PROMISE)
    return f'<div class="prom" style="font-size:{U(size)}">{rows}</div>'


# ---- sections at 1440 ------------------------------------------------------------------------

PAD, W = 120, 1200


def claim(key, y, x=PAD, w=760, size=44, pw=600):
    head, para = WORDS[key]
    lines = 1 if len(head) * size * .5 < w else 2
    py = y + lines * size * 1.1 + 18
    return text(x, y, w, size, head, "b tight", lh=1.1) + text(x, py, pw, 18, para, "q", lh=1.55), py


def pic(x, y, w, h, body, cls="win"):
    return box(x, y, w, h, f"{cls} page", body)


def s_write(_):
    c, py = claim("write", 96)
    return c + pic(PAD, py + 110, W, 440, note_svg()), py + 110 + 440


def s_connect(bleed=True):
    def run(_):
        c, py = claim("connect", 96)
        g = F.graph_svg(1440, 620, 1100, 31, scale=2.6)
        body = box(0, py + 110, 1440, 620, "field page", g) if bleed else pic(PAD, py + 110, W, 560, F.graph_svg(1200, 560, 800, 31, scale=2.4))
        return c + body, py + 110 + (620 if bleed else 560)
    return run


def s_map(_):
    c, py = claim("map", 96, w=1100)
    y = py + 110
    return c + box(PAD, y, 508, 400, "win code", mono(ERD_TEXT)) + pic(PAD + 532, y, 668, 400, erd_svg()), y + 400


def s_remember(_):
    c, _py = claim("remember", 150, w=480, size=40, pw=460)
    return c + pic(PAD + 544, 96, 656, 420, quiz_svg()), 96 + 420


def s_plan(_):
    c, py = claim("plan", 96)
    y = py + 110
    return c + pic(PAD, y, 720, 400, kanban_svg()) + pic(PAD + 744, y, 456, 400, week_svg()), y + 400


def s_yours(_):
    c, py = claim("yours", 110, w=480, size=40, pw=440)
    c += text(PAD, py + 130, 440, 15, "If AnyDag ever stops being free, the code you already have still is.", "q", lh=1.5)
    tree = mono("\n".join(TREE))
    return (box(0, 0, 1440, 560, "band") + c + box(PAD + 544, 96, 300, 368, "win code", tree)
            + box(PAD + 868, 96, 332, 368, "win", promise_html())), 464


def s_agent(_):
    c, _py = claim("agent", 130, w=480, size=40, pw=460)
    return c + box(PAD + 544, 96, 656, 124, "win code", mono(AGENT_TEXT)) + pic(PAD + 544, 236, 656, 280, seq_svg()), 516


def s_download(_):
    head, para = WORDS["download"]
    out = text(PAD, 96, W, 44, head, "b tight", lh=1.1, extra="text-align:center")
    out += F.buttons(720 - 226, 170) + text(720 - 330, 236, 660, 16, para, "q", lh=1.5, extra="text-align:center")
    out += text(720 - 330, 296, 660, 15, "<u>Install guide</u> &nbsp; <u>All releases</u> &nbsp; <u>Build from source</u>", "", extra="text-align:center")
    return out + F.window(PAD, 370, W, 520, "board"), 370 + 300


def footer(y):
    out = box(0, y, 1440, 200, "band")
    out += text(PAD, y + 48, 420, 15, "<b>AnyDag</b>. MIT licensed. This page has no analytics and no cookies.", "q", lh=1.5)
    for i, (head, links) in enumerate([("Learn", ["Getting started", "The guide", "Diagram language", "AI and agents"]), ("Project", ["GitHub", "Licence", "Contributing", "Security"])]):
        x = PAD + 760 + i * 220
        out += text(x, y + 44, 200, 14, head, "b") + text(x, y + 72, 200, 14, "<br>".join(links), "q", lh=1.75)
    return out


def page(sections, first=True):
    body, y = (F.stacked(1440, 900, "board") + box(0, 900, 1440, 0, "fold") + text(1440 - 220, 874, 200, 12, "the fold at 900 px", "q", extra="text-align:right"), 1228) if first else ("", 0)
    for fn in sections:
        inner, h = fn(1440)
        body += box(0, y, 1440, h + 96, "", inner)
        y += h + 96
    return body + footer(y), y + 200


def full(bleed=True):
    return page([s_write, s_connect(bleed), s_map, s_remember, s_plan, s_yours, s_agent, s_download])


# ---- the other two forms, shown on two sections ---------------------------------------------

def halves():
    c1, _ = claim("write", 190, w=500, size=40, pw=480)
    c2, _ = claim("connect", 190 + 640, x=PAD + 700, w=500, size=40, pw=480)
    body = c1 + pic(PAD + 560, 96, 640, 448, note_svg(), "win") + pic(PAD, 736, 640, 448, F.graph_svg(640, 448, 420, 31, scale=2), "win") + c2
    return body, 1280


def rail():
    verbs = ["Write", "Connect", "Map", "Remember", "Plan", "Yours", "Your agent"]
    body = "".join(text(PAD, 104 + i * 40, 200, 17, v, "b" if i == 0 else "q") for i, v in enumerate(verbs)) + box(PAD - 16, 96, 3, 36, "rule")
    c1, py = claim("write", 96, x=PAD + 320, w=880, size=40, pw=600)
    c2, py2 = claim("connect", 760, x=PAD + 320, w=880, size=40, pw=600)
    body += c1 + pic(PAD + 320, py + 100, 880, 400, note_svg()) + c2 + pic(PAD + 320, py2 + 100, 880, 400, F.graph_svg(880, 400, 560, 31, scale=2.2))
    return body, 1380


# ---- the phone -------------------------------------------------------------------------------

def phone_page():
    w, pad = 390, 16
    body, y = F.phone(), 844 + 140
    crops = {"write": (note_svg(), 1000, -146, 330), "connect": (F.graph_svg(390, 420, 300, 31, scale=1.5), 390, 0, 420), "map": (erd_svg(), 620, -20, 330),
             "remember": (quiz_svg(), 470, -12, 300), "plan": (kanban_svg(), 640, -10, 330), "agent": (seq_svg(), 480, -8, 205)}
    for key in ["write", "connect", "map", "remember", "plan", "yours", "agent"]:
        head, para = WORDS[key]
        hl = 2 if len(head) > 24 else 1
        body += text(pad, y, w - 32, 28, head, "b tight", lh=1.15) + text(pad, y + hl * 33 + 12, w - 32, 16, para, "q", lh=1.5)
        y += hl * 33 + 12 + (len(para) // 44 + 1) * 24 + 20
        if key == "map":
            body += box(pad, y, w - 32, 300, "win code", mono(ERD_TEXT)); y += 312
        if key == "agent":
            body += box(pad, y, w - 32, 140, "win code", mono(AGENT_TEXT)); y += 152
        if key == "yours":
            body += box(pad, y, w - 32, 290, "win", promise_html(14)); y += 290
        else:
            s, sw, ox, hh = crops[key]
            edge = key == "connect"
            body += box(0 if edge else pad, y, w if edge else w - 32, hh, "field page" if edge else "win page",
                        box(ox, 0, sw, hh, "", s))
            y += hh
        y += 72
    head, para = WORDS["download"]
    body += text(pad, y, w - 32, 28, head, "b tight") + F.buttons(pad, y + 52, phone=True, w=w - 32) + text(pad, y + 116, w - 32, 15, para, "q", lh=1.5)
    y += 116 + 100
    body += box(0, y, w, 220, "band") + text(pad, y + 32, w - 32, 14, "<b>AnyDag</b>. MIT licensed. This page has no analytics and no cookies.", "q", lh=1.5)
    body += text(pad, y + 96, 160, 14, "Getting started<br>The guide<br>Diagram language", "q", lh=1.75) + text(pad + 180, y + 96, 160, 14, "GitHub<br>Licence<br>Security", "q", lh=1.75)
    return body, y + 220


CSS = (HERE.parent / "03-first-screen" / "first-screen.css").read_text() + (HERE / "sections.css").read_text()
A, AH = full(True)
A2, A2H = page([s_connect(False)], first=False)
A3, A3H = page([s_connect(True)], first=False)
B, BH = halves()
C, CH = rail()
P, PH = phone_page()

PAGE = f"""<title>Landing Page Sections</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <h1>The landing page, section by section</h1>
  <p class="lede">Depth L4: the whole page in grey, with the real words, at 1440 px and on a phone. The pictures are sketches of what the script will draw from the two vaults; their words are the vaults' own.</p>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    <div class="box"><h3>The headings carry the loop</h3><p>Each heading starts with its verb: write, connect, map, remember, plan. There is no label above a heading and no section number.</p></div>
    <div class="box"><h3>{words_in_page()} words</h3><p>The whole page, headings included, against 964 today. Every sentence states something the product does.</p></div>
    <div class="box"><h3>On a phone, a picture is a crop</h3><p>The script draws each picture twice: the desktop crop and a narrower one of the same page, so its text stays near 11 px. Nothing is shrunk to fit.</p></div>
    <div class="box"><h3>One quiet band</h3><p>The page is on one ground. <i>Yours</i> and the footer sit on the strip tone, which marks the turn from what a person does to what the thing is.</p></div>
    <div class="box"><h3>The download ends the page</h3><p>The three buttons again, the version, the terminal way in, and the app's window once more under them.</p></div>
    <div class="box"><h3>States said in words</h3><p>Inside the pictures the app follows its own rules: <i>Overdue by 2 days</i> is written, not coloured (decision 5.0).</p></div>
  </div>

  <h2>Decision 1: the form of a section</h2>
  <p>Three ways to place a claim and its picture. A is drawn as the whole page below; B and C are drawn on <i>Write</i> and <i>Connect</i>.</p>
  <div class="grid two">
    {frame(1440, BH, B, "<b>B. Alternating halves</b><br>Words on one side, a picture on the other, swapping. Familiar and even. Every picture is 640 px wide, so the Graph is no wider than a note.")}
    {frame(1440, CH, C, "<b>C. A rail of verbs</b><br>The loop stays in a rail on the left and marks where you are. The pictures get 880 px. On a phone the rail is gone, and it needs a script to follow the scroll.")}
  </div>
  <div class="scroll"><table>
    <tr><th></th><th>A. Each picture the width it needs</th><th>B. Alternating halves</th><th>C. A rail of verbs</th></tr>
    <tr><td><b>How it reads</b></td><td>The claim leads at the top left; a wide picture sits under it, a narrow one beside it</td><td>A zigzag of equal blocks</td><td>An index on the left, the content on the right</td></tr>
    <tr><td><b>Optimises for</b></td><td>Pictures that can be read: a note at 1200 px, the Graph across the screen, a quiz at 656</td><td>Evenness, and the least to decide</td><td>The loop as a list a visitor can see whole</td></tr>
    <tr><td><b>Costs</b></td><td>Each section is composed by hand</td><td>The template's rhythm; the widest picture is 640 px</td><td>A quarter of the width, a script, and nothing on a phone</td></tr>
    <tr><td><b>Nearest</b></td><td>Things, Linear</td><td>Most product pages</td><td>A documentation page</td></tr>
  </table></div>
  <p><b>The recommendation is A.</b> The pictures are the argument, and they are not the same shape: a note is a wide page, a quiz is narrow, the Graph wants the whole screen. A lets each be read at the app's real size. The headings already carry the loop, so the rail's one gain is said twice.</p>

  <h2>Decision 2: how wide the Graph is</h2>
  <div class="grid two">
    {frame(1440, A3H - 200, A3, "<b>A. Edge to edge</b> <span class=tag>Recommended</span><br>The one place the page leaves its container: 620 px tall and the full width of the screen. The widest picture, as L2.0 asks, and the page's one large moment.")}
    {frame(1440, A2H - 200, A2, "<b>B. In the container</b><br>1200 px wide in a frame like every other picture. Calmer and simpler to draw; it is then the same width as the note above it.")}
  </div>

  <h2>The whole page, in form A</h2>
  <div class="whole">
    {frame(1440, AH, A, f"1440 px wide, {AH / 900:.1f} screens. Today's page is 8.6.")}
    {frame(390, PH, P, f"390 px wide, {PH / 844:.1f} screens. Today's is 12.")}
  </div>

  <h2>What depth L5 asks next</h2>
  <p>Colour, type, the pictures and motion: the page in Paper and Paper Dark with the roles agreed at depth 7, whether the Graph is a still or moves, and what the script has to draw.</p>
</div>
"""

(HERE / "sections.html").write_text(PAGE)
print("wrote", HERE / "sections.html", len(PAGE) // 1024, "KB;", words_in_page(), "words; desktop", AH, "phone", PH)
