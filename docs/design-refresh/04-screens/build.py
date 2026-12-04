"""Builds screens.html beside this file: every frame from one definition per screen.

    python3 docs/design-refresh/04-screens/build.py

A window is drawn at 1440, 1024 or 390 px from the same definition, and `frame` applies the rule
agreed at depth 3: at 1024 px an open side panel puts the sidebar aside, and at 390 px nothing docks.
"""
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE / "screens.html"
IC = '<i class="ic"></i>'


def row(label, n="", cur=False, ic=True, cls=""):
    c = "row" + (" cur" if cur else "") + (" " + cls if cls else "")
    return f'<div class="{c}">{IC if ic else ""}<span class="g">{label}</span>{f"<span class=n>{n}</span>" if n else ""}</div>'


def sidebar(cur, open_launch=False, empty=False):
    if empty:
        r = [row("Empty", cls="head"), '<div class="field"><span>Find or run</span><span>Ctrl K</span></div>']
        r += [row(p, "", cur == p) for p in ["Home", "Tasks", "Calendar", "Quizzes", "Graph"]]
        r += ['<div class="sec"><span>Files</span><span>filter · new</span></div>', '<div class="push"></div>', row("Trash", cls="q")]
        return '<div class="sb">' + "".join(r) + "</div>"
    r = [row("Studio", cls="head"), '<div class="field"><span>Find or run</span><span>Ctrl K</span></div>']
    for p, n in [("Home", ""), ("Tasks", "4"), ("Calendar", ""), ("Quizzes", ""), ("Graph", "")]:
        r.append(row(p, n, cur == p))
    r.append('<div class="sec"><span>Files</span><span>filter · new</span></div>')
    r.append(row("launch", "" if open_launch else "6", ic=False))
    if open_launch:
        for f in ["Beta closes", "Book the room", "Interview customers", "Launch", "Launch review", "Write the copy"]:
            r.append(row(f, cur=cur == f, cls="in"))
    r.append(row("reference", "15", ic=False))
    r.append(row("Templates", "1", ic=False))
    for f in ["AnyDag — first light", "Field notes", "Fix the export", "Launch plan", "Pipeline", "Postgres basics", "Renew the domain"]:
        r.append(row(f, cur=cur == f))
    r.append('<div class="push"></div>')
    r.append(row("Trash", cls="q"))
    return '<div class="sb">' + "".join(r) + "</div>"


def wrow(tabs, cur, panel, away):
    nav = IC * (3 if away else 2)
    t = "".join(f'<div class="tab{" cur" if x == cur else ""}">{x}</div>' for x in tabs) + '<div class="tab">+</div>'
    d = "tg on" if panel == "Details" else "tg"
    a = "tg on" if panel == "Assistant" else "tg"
    return f'<div class="wrow"><span class="nav">{nav}</span>{t}<span class="end"><span class="{d}">Details</span><span class="{a}">Assistant</span></span></div>'


def frame(w, s, panel=None, overlay="", sidebar_on=True, label=""):
    """One window. At 1024 an open panel puts the sidebar aside; at 390 nothing docks."""
    name = s["cur"]
    tabs = s.get("tabs", ["Field notes", "Launch plan", "Tasks"])
    if name not in tabs:
        tabs = tabs + [name]
    foot = s.get("foot", "")
    pf = "pf" + ("" if foot else " nofoot")
    if w == 390:
        hd = s.get("hd390", s["hd"])
        top = f'<div class="wrow fold"><span class="tg">Menu</span><b>{name}</b><span class="soft">{len(tabs)} open</span><span class="end"><span class="tg">Panel</span></span></div>'
        inner = f'<div class="under solo"><div class="{pf}"><div class="hd">{hd}</div><div class="bd">{s.get("body390", s["body"])}</div>{foot}</div></div>'
        return f'<div class="win w390" role="img" aria-label="{label}"><div class="rt">{top}{inner}</div>{overlay}</div>'
    docked = sidebar_on and not (w == 1024 and panel)
    cls = f"win w{w}" + (" sbd" if docked else "")
    side = sidebar(s.get("side", name), s.get("open_launch", False), s.get("empty", False)) if docked else ""
    sp = f'<div class="sp">{s["panels"][panel]}</div>' if panel else ""
    under = "under" + ("" if panel else " solo")
    hd = s.get("hd1024", s["hd"]) if w == 1024 else s["hd"]
    inner = f'<div class="{under}"><div class="{pf}"><div class="hd">{hd}</div><div class="bd">{s["body"]}</div>{foot}</div>{sp}</div>'
    return f'<div class="scroll"><div class="{cls}" role="img" aria-label="{label}">{side}<div class="rt">{wrow(tabs, name, panel, not docked)}{inner}</div>{overlay}</div></div>'


def pair(a, b, cap_a, cap_b):
    if not b:
        return f'<div class="pair"><div>{a}<p class="cap">{cap_a}</p></div></div>'
    if 'w1024' in b:
        return f'<div class="pair same"><div>{a}<p class="cap">{cap_a}</p></div><div>{b}<p class="cap">{cap_b}</p></div></div>'
    return f'<div class="pair"><div>{a}<p class="cap">{cap_a}</p></div><div>{b}<p class="cap">{cap_b}</p></div></div>'


def li(name, what, over=False, ic=True):
    return f'<div class="li{" over" if over else ""}">{IC if ic else ""}<span class="g">{name}</span><span class="w">{what}</span></div>'


def kv(k, v):
    return f'<div class="kv"><span>{k}</span><span>{v}</span></div>'


BTN = lambda t, p=False: f'<span class="btn{" p" if p else ""}">{t}</span>'
SEG = lambda items: '<span class="seg">' + "".join(f'<span class="{"on" if i == 0 else ""}">{x}</span>' for i, x in enumerate(items)) + "</span>"
G = '<span class="g"></span>'

ASSISTANT = lambda about: f'<div class="t">Assistant</div><div class="soft">New chat · 2 earlier chats</div><div class="say">Ask about "{about}", or ask for a change.</div><div class="push"></div><div class="f"><span>Ask for a change, or a question</span></div><div class="soft" style="margin-top:6px">Studio · Automatic</div>'

# ── Home ────────────────────────────────────────────────────────────────────────────────────────

TODAY = li("Fix the export", "Overdue, Tue 1 Dec", True) + li("Interview customers", "due today") + li("Write the copy", "Fri 4 Dec") + li("Launch review", "Sat 5 Dec, 14:00")
CONT = li("Field notes", "note") + li("Launch plan", "board · 2 pages") + li("Pipeline", "table") + li("AnyDag — first light", "board") + li("Postgres basics", "quiz")
PRAC = li("Postgres basics", "2 questions")
START = '<div class="btns">' + "".join(BTN(x) for x in ["Note", "Board", "Task", "Table", "Quiz", "From a template"]) + "</div>"

home = {
    "cur": "Home",
    "hd": "<b>Home</b>" + G,
    "body": f'<div class="doc"><div class="col"><div class="ti">Thursday 3 December</div><div class="h">Today</div>{TODAY}<div class="h">Continue</div>{CONT}<div class="h">Practise</div>{PRAC}<div class="h">Start</div>{START}</div></div>',
}
home_two = dict(home, body=f'<div class="doc wide"><div class="ti">Thursday 3 December</div><div class="cols"><div><div class="h">Continue</div>{CONT}<div class="h">Start</div>{START}</div><div><div class="h">Today</div>{TODAY}<div class="h">Practise</div>{PRAC}</div></div></div>')
home_find = dict(home, body=f'<div class="doc"><div class="col"><div class="bigfield"><span>Find a file, a place or a command</span><span>Ctrl K</span></div><div class="h">Recent</div>{CONT}<div class="h">Today</div><div class="li over"><span class="g">1 overdue, 1 due today</span><span class="w">Open Tasks</span></div><div class="h">Start</div>{START}</div></div>')
home_boards = dict(home, body=f'<div class="doc"><div class="col"><div class="ti">Thursday 3 December</div><div class="h">Continue</div>{li("AnyDag — first light", "board")}{li("Larkspur — what runs where", "board · reference")}{li("HunterOS — candidates, jobs and the tenant they live in", "board · reference")}<div class="h">Start</div>{START}</div></div>')

# ── Board ───────────────────────────────────────────────────────────────────────────────────────

board = {
    "cur": "Launch plan",
    "hd": '<span class="soft">Studio /</span><b>Launch plan</b>' + G + BTN("Export") + BTN("More"),
    "hd390": "<b>Launch plan</b>" + G + BTN("More"),
    "body": '<div class="cv"><span class="lane">Team</span><span class="nd" style="left:8%;top:16%">01 Draft the copy</span><span class="nd sel" style="left:36%;top:16%">02 Approved?</span><span class="nd" style="left:62%;top:16%">03 Ship it</span>'
    '<span class="nd md" style="left:8%;top:42%"><b>Why now.</b> The beta closes on the 14th, and the copy is the last thing open.</span>'
    '<span class="fl selbar">Edit · Copy · Export · Delete</span>'
    '<span class="fl dock">' + IC * 6 + '<span class="soft">dock</span></span><span class="fl zoom">46%</span></div>',
    "foot": '<div class="ft"><b>Plan</b><span>Risks</span><span>Add page</span></div>',
    "panels": {
        "Details": '<div class="t">Flowchart</div><div class="soft">steps · in Launch plan</div>' + kv("Selected", "edge 01 to 02") + kv("Label", "empty") + kv("From", "01 Draft the copy") + kv("To", "02 Approved?") + kv("Then", "continue to 03")
        + '<div class="h">Launch plan</div>' + kv("Layout", "the board's own") + kv("Tags", "none") + kv("Backlinks", "1: Field notes") + kv("Lock", "off"),
    },
}
board["body390"] = ('<div class="cv"><span class="nd" style="left:6%;top:9%">01 Draft the copy</span><span class="nd sel" style="left:52%;top:9%">02 Approved?</span><span class="nd" style="left:6%;top:22%">03 Ship it</span>'
                     '<span class="nd md" style="left:6%;top:38%;width:78%"><b>Why now.</b> The beta closes on the 14th, and the copy is the last thing open.</span>'
                     '<span class="fl dock">' + IC * 4 + '<span class="soft">dock</span></span></div>')
board_tray = dict(board, body=board["body"].replace('<span class="fl selbar">Edit · Copy · Export · Delete</span>', '<span class="fl tray"><b>Library</b><span>Box</span><span>Circle</span><span>Diamond</span><span>Cylinder</span><span>Document</span><span>Sticky</span><span class="soft">Find a component</span></span>'))

# ── Note and task ───────────────────────────────────────────────────────────────────────────────

NOTE_TEXT = (
    "<p>Five customers interviewed this week. What they asked for, in order: an export that keeps the links, a dark theme, and <u>Launch plan</u> shared read-only.</p>"
    '<p class="sh">What to do with it</p><p>Write the copy before the review.<br>Price it at p = 12 a seat, and check the sum against the plan.<br>Ask <u>Interview customers</u> for two more names.</p>'
    '<p class="quote">The export came up in every interview.</p><p class="sh">Open questions</p>'
    "<p>The export keeps wikilinks as relative links, which is what Obsidian reads. Whether a board embedded in a note exports as an image or as its source is still open.</p>"
)
note = {
    "cur": "Field notes",
    "hd": '<span class="soft">Studio /</span><b>Field notes</b>' + G + BTN("More"),
    "hd390": "<b>Field notes</b>" + G + BTN("More"),
    "body": f'<div class="doc"><div class="col"><div class="ti">Field notes</div><div class="sum"><span class="chip">launch</span><span class="chip">writing</span><span>3 links out</span></div>{NOTE_TEXT}</div></div>',
    "panels": {"Assistant": ASSISTANT("Field notes"), "Details": '<div class="t">Field notes</div><div class="soft">note · in Studio</div>' + kv("Tags", "launch, writing") + kv("Links out", "Launch plan, Interview customers, demo") + kv("Backlinks", "none") + kv("Changed", "today") + kv("Lock", "off")},
}
TASK_SUM = '<div class="sum"><span class="chip">To do</span><span class="chip">High</span><span class="chip">Launch</span><span class="chip">Due Fri 4 Dec, 1 day left</span><span class="chip">writing</span></div>'
TASK_DETAILS = '<div class="t">Write the copy</div><div class="soft">task · in launch</div>' + kv("Status", "To do") + kv("Priority", "High") + kv("Project", "Launch") + kv("Starts", "empty") + kv("Due", "Fri 4 Dec, 1 day left") + kv("Tags", "writing") + kv("Check items", "none") + kv("Backlinks", "1: Field notes") + kv("Changed", "just now")
task = {
    "cur": "Write the copy",
    "tabs": ["Tasks", "Launch plan"],
    "side": "Write the copy",
    "open_launch": True,
    "hd": '<span class="soft">Studio / launch /</span><b>Write the copy</b><span class="soft">3 of 4</span>' + BTN("Previous") + BTN("Next") + G + BTN("More"),
    "body": f'<div class="doc"><div class="col"><div class="ti"><i class="ic big"></i>Write the copy</div>{TASK_SUM}<p>The landing page and the release note.</p></div></div>',
    "panels": {"Details": TASK_DETAILS},
}

# ── Tasks ───────────────────────────────────────────────────────────────────────────────────────


def tr(name, bits, when, over=False):
    b = "".join(f'<span class="chip">{x}</span>' for x in bits)
    return f'<div class="tr{" over" if over else ""}">{IC}<span class="nm">{name}</span>{b}<span class="g"></span><span class="w">{when}</span></div>'


tasks = {
    "cur": "Tasks",
    "hd": "<b>Tasks</b>" + SEG(["Open 4", "Done 1", "All"]) + G + BTN("Filter") + BTN("Display") + BTN("New task", True),
    "hd390": "<b>Tasks</b>" + SEG(["Open 4", "Done 1", "All"]) + G + BTN("New", True),
    "body": '<div class="list"><div class="gh">In progress<span class="soft">1</span></div>' + tr("Interview customers", ["Launch"], "Today")
    + '<div class="gh">To do<span class="soft">3</span></div>' + tr("Fix the export", ["High"], "Overdue, Tue 1 Dec", True) + tr("Write the copy", ["High", "Launch", "writing"], "Tomorrow") + tr("Renew the domain", [], "Sat 12 Dec")
    + '<div class="tr add"><span class="soft">New task</span></div></div>',
}

# ── Calendar ────────────────────────────────────────────────────────────────────────────────────

EVENTS = {1: ["Fix the export"], 3: ["Interview customers"], 4: ["Write the copy"], 5: ["14:00 Launch review"], 7: ["Beta closes"], 12: ["Renew the domain"]}


def cal():
    cells = "".join(f'<div class="dow">{d}</div>' for d in ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])
    days = [30] + list(range(1, 32)) + [1, 2, 3]
    for i, d in enumerate(days):
        out = i == 0 or i > 31
        ev = "" if out else "".join(f'<div class="ev">{e}</div>' for e in EVENTS.get(d, []))
        num = f'<span class="today">{d}</span>' if (d == 3 and not out) else str(d)
        cells += f'<div class="day{" out" if out else ""}"><div class="dn">{num}</div>{ev}</div>'
    return f'<div class="cal">{cells}</div>'


calendar = {
    "cur": "Calendar",
    "hd": '<b>Calendar</b>' + SEG(["Month", "Week", "Rows", "Days"]) + '<span class="soft">December 2026</span>' + IC + IC + G + BTN("Today") + BTN("Display") + BTN("New event", True),
    "body": cal(),
}
calendar["hd1024"] = calendar["hd"].replace(BTN("New event", True), BTN("New", True))

# ── Graph ───────────────────────────────────────────────────────────────────────────────────────

DOTS = [(30, 30), (38, 22), (47, 20), (58, 26), (67, 38), (70, 55), (64, 70), (55, 80), (44, 82), (34, 76), (27, 62), (25, 46), (40, 60), (52, 66), (60, 48), (36, 42)]
SVG = '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g style="stroke:var(--fill-3);stroke-width:.3"><line x1="46" y1="44" x2="52" y2="52"/><line x1="43" y1="50" x2="52" y2="52"/><line x1="55" y1="43" x2="52" y2="52"/></g>'
SVG += "".join(f'<circle cx="{x}" cy="{y}" r=".9" style="fill:var(--soft)"/>' for x, y in DOTS)
SVG += '<circle cx="46" cy="44" r="1.5" style="fill:var(--strong)"/><circle cx="43" cy="50" r="1.5" style="fill:var(--strong)"/><circle cx="52" cy="52" r="1.6" style="fill:var(--strong)"/><circle cx="55" cy="43" r="1.5" style="fill:var(--strong)"/>'
SVG += '<g style="fill:var(--fg);font:2.2px Inter,sans-serif"><text x="40" y="41.5">Launch plan</text><text x="28" y="53.5">AnyDag — first light</text><text x="50" y="56.5">Field notes</text><text x="57" y="41.5">Interview customers</text></g></svg>'
DISPLAY = '<div class="pop"><div class="t">Display</div>' + kv("Mark by", "Kind") + "".join(kv(a, b) for a, b in [("Boards", "17"), ("Tasks", "5"), ("Notes", "2"), ("Events", "2"), ("Projects", "1"), ("Quizzes", "1"), ("Tables", "1"), ("Files with no links", "25")]) + '<div class="h">Layout</div>' + kv("Space between files", "slider") + kv("Link length", "slider") + kv("Group by", "Nothing") + '<div class="soft" style="margin-top:6px">Reset the layout</div></div>'
graph = {
    "cur": "Graph",
    "hd": '<b>Graph</b><span class="soft">29 files · 3 links</span>' + G + '<span class="btn wide soft">Find a file</span>' + BTN("Display"),
    "body": f'<div class="gr">{SVG}<span class="fl zoom">160%</span></div>',
}
graph_open = dict(graph, body=f'<div class="gr">{SVG}<span class="fl zoom">160%</span>{DISPLAY}</div>')

# ── Search ──────────────────────────────────────────────────────────────────────────────────────

HIT = lambda t: f'<div class="hit">{t}</div>'
search = {
    "cur": "Search: exp",
    "side": "",
    "hd": '<b>Search</b><span class="btn wide">exp</span>' + SEG(["All 4", "Notes 3", "Boards 1"]) + G + BTN("Display"),
    "body": '<div class="list"><div class="gh">Field notes<span class="soft">note · 3 passages</span></div>' + HIT("…What they asked for, in order: an <b>exp</b>ort that keeps the links, a dark theme, and Launch plan shared read-only.") + HIT("The <b>exp</b>ort came up in every interview.") + HIT("The <b>exp</b>ort keeps wikilinks as relative links, which is what Obsidian reads.")
    + '<div class="gh">Launch plan · Risks<span class="soft">board · 1 passage</span></div>' + HIT("<b>Risks.</b> The <b>exp</b>ort is not done, and two interviews are still to come.")
    + '<div class="gh">Names<span class="soft">1 file</span></div>' + tr("Fix the <b>exp</b>ort", ["task"], "Overdue, Tue 1 Dec") + "</div>",
}
PALETTE = ('<div class="dim"></div><div class="pal"><div class="q"><span>exp</span><span class="soft">Ctrl K</span></div><div class="s">Files</div><div class="r cur">' + IC + '<span>Fix the export<small>task</small></span></div>'
           '<div class="s">Commands</div><div class="r">' + IC + '<span>Export this note</span></div><div class="r">' + IC + '<span>Settings: Export</span></div>'
           '<div class="s">In the text</div><div class="r">' + IC + '<span>Field notes<small>…an export that keeps the links, a dark theme…</small></span></div><div class="r">' + IC + '<span>Field notes<small>The export came up in every interview.</small></span></div>'
           '<div class="more"><span>Search every file for "exp"</span><span class="soft">4 passages</span></div></div>')

# ── Settings ────────────────────────────────────────────────────────────────────────────────────


def snav():
    g = [("You", "Yours, in every vault.", ["Appearance", "AI", "Calendar", "Quizzes", "Keyboard shortcuts"]), ("This computer", "Only on this machine.", ["AI providers", "Privacy", "About"]), ("This vault", "Saved with Studio.", ["General", "Files and images", "Tags", "Export", "Sync", "Agent access"])]
    out = ""
    for name, sub, tabs in g:
        out += f'<div class="sh2">{name}<span>{sub}</span></div>' + "".join(row(t, cur=t == "Appearance") for t in tabs)
    return out


PANE = ('<div class="ti sm">Appearance <span class="chip">You</span></div><div class="set"><div><b>Theme</b><span>A theme in the page\'s address still wins, so a shared link shows what it was meant to.</span></div><span class="btn wide">Light</span></div>'
        '<div class="set"><div><b>Text size</b><span>Sets a note and the app\'s own words to the same step. A board keeps its own zoom.</span></div><span class="btn wide">Default</span></div><p class="soft" style="margin-top:10px">Reset Appearance to defaults</p>')
settings = {
    "cur": "Settings",
    "side": "",
    "hd": "<b>Settings</b>" + G + '<span class="btn wide soft">Find a setting</span>',
    "body": f'<div class="stg"><div class="snav">{snav()}</div><div class="pane">{PANE}</div></div>',
}
DIALOG = f'<div class="dim"></div><div class="dlg"><div class="snav"><div class="ti sm">Settings</div>{snav()}</div><div class="pane">{PANE}</div></div>'

# ── First run and the empty vault ───────────────────────────────────────────────────────────────

KINDS = [("Note", "Write: headings, checklists, equations, pictures."), ("Board", "Map a subject out. Diagrams lay themselves out."), ("Task", "What to do next, and when."), ("Table", "A reading list or a tracker."), ("Quiz", "Turn notes into questions, and practise."), ("Event", "Something with a date and a time.")]
EMPTY_BODY = '<div class="doc"><div class="col"><div class="ti">This vault is empty</div><p class="soft">Make the first file, or put files in the folder: they appear here as they are written.</p><div class="h">Start</div>' + "".join(li(f"<b>{k}</b>", w) for k, w in KINDS) + '<div class="h">Already have notes?</div>' + li("Open another folder", "any folder of Markdown is a vault", ic=False) + li("Let an agent write here", "Settings, Agent access", ic=False) + "</div></div>"
empty = {"cur": "Home", "tabs": [], "empty": True, "hd": "<b>Home</b>" + G, "body": EMPTY_BODY}
NOVAULT = ('<div class="win w1440" role="img" aria-label="First run, with no vault: one column asking to open a folder or create a vault, and the logs question as a line at the foot."><div class="first"><div class="col"><div class="ti">Open a vault</div>'
           '<p>A vault is a folder of boards, notes and files. Open one you have, or start a new one.</p><div class="btns"><span class="btn p">Open folder…</span><span class="btn">Create vault…</span></div>'
           '<p class="soft" style="margin-top:14px">No account. Nothing leaves this computer unless you ask.</p></div>'
           '<div class="logs"><span>Send anonymous logs to help fix crashes? Never your files or names.</span><span class="g"></span><span class="btn">What is sent</span><span class="btn">No</span><span class="btn">Send logs</span></div></div></div>')


def mini(title, rec, inner, text):
    r = ' <span class="rec">Recommended</span>' if rec else ""
    return f'<div><h4>{title}{r}</h4><div class="mini">{inner}</div><div class="note">{text}</div></div>'


CSS = (HERE / "screens.css").read_text()

H = []
A = H.append
A(f"<title>AnyDag Key Screens</title>\n<meta name=\"claude:viewport-fit-sides\" content=\"cover\">\n<link rel=\"stylesheet\" href=\"https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap\">\n<style>\n{CSS}</style>\n")
A('<div class="wrap">')
A('<p class="meta">AnyDag design refresh · issue #652 · depth 4 of 7 · 3 December 2026</p><h1>The key screens</h1>')
A('<p class="lede">Each screen drawn inside the skeleton agreed at depth 3, in greyscale, to scale in width: 1440 px, 1024 px, and 390 px for the board, a note and Tasks. Components, exact sizes and every state are depth 5.</p>')
A("<p>Nine screens follow. Five apply the skeleton with no fork and are drawn once. Four carry a decision and are drawn with their alternatives: <a href=\"#home\">Home</a>, <a href=\"#task\">a task's properties</a>, <a href=\"#settings\">Settings</a>, and <a href=\"#first\">the first run and the empty vault</a>. The content is the audit's vault throughout.</p>")
A('<p class="toc"><a href="#home">Home</a><a href="#board">Board</a><a href="#note">Note</a><a href="#task">Task</a><a href="#tasks">Tasks</a><a href="#calendar">Calendar</a><a href="#graph">Graph</a><a href="#search">Search</a><a href="#settings">Settings</a><a href="#first">First run</a></p>')

A('<h2>What every screen shares</h2><div class="scroll"><table>'
  "<tr><th>Rule</th><th>What it means on the page</th></tr>"
  "<tr><td>One reading column</td><td>Text pages (a note, a task, Home, Settings' pane) share one column, 650 px wide, centred in what the page has. It is the same column at 1440, 1024 and 390 px.</td></tr>"
  "<tr><td>One list row</td><td>Tasks, Search, Home and Details all use one row: a mark, a name, quiet facts at the right. A group heading is a filled band with a count.</td></tr>"
  "<tr><td>State without hue</td><td>Current is a fill and weight. Overdue is its word, weight, and first place. Today is a filled disc. A main action is the one filled button in the header.</td></tr>"
  "<tr><td>A page says what it is</td><td>Under a file's title, one quiet line carries its key properties. Details holds all of them.</td></tr>"
  "</table></div>")

# Home
A('<h2 id="home">Home <span class="tag">Decision 1</span></h2>')
A("<p>Home is the page a new tab shows and the one a person lands on with nothing open. Its sections are drawn only when the vault has something for them. Three compositions.</p>")
A('<h3>A. One column <span class="rec">Recommended</span></h3><p>The same reading column as a note: the date, then Today, Continue, Practise and Start, top to bottom. All four fit above the fold at 1440 and at 1024 px.</p>')
A(frame(1440, home, label="Home at 1440 pixels: one centred column with Today, Continue, Practise and Start."))
A('<p class="cap">1440 px.</p>')
A(pair(frame(1024, home, label="Home at 1024 pixels: the same column, with the sidebar docked."), frame(1024, home_boards, label="Home at 1024 pixels in a vault of boards only: Continue and Start, with no Today and no Practise."),
       "1024 px. The same column; nothing rearranges.", "A vault of boards and nothing else, as the dev vault is: Continue and Start. Today and Practise are not drawn and leave no hole."))
A('<div class="grid two"><div class="note"><p><b>Optimises for</b> one reading path, and one layout at every width, so the phone needs no second design. Empty sections cost nothing because nothing sits beside them. <b>Costs</b> wide margins on a wide window, and a long Continue list pushes Practise down. <b>Like</b> Things\' Today and Craft\'s daily page.</p></div></div>')
A("<h3>B. Two columns</h3><p>Work on the left (Continue, Start), the day on the right (Today, Practise).</p>")
A(frame(1440, home_two, label="Home in two columns: Continue and Start on the left, Today and Practise on the right."))
A('<div class="grid two"><div class="note"><p><b>Optimises for</b> more in view at once on a wide window, and work and day side by side. <b>Costs</b> two reading paths; a vault with no day leaves the right column empty, so a second, one-column layout is needed anyway; and it stacks at 1024 px. <b>Like</b> Notion\'s Home and Linear\'s dashboards.</p></div></div>')
A("<h3>C. Find first</h3><p>The page is the find-and-run field grown large, with the recent files under it. The day is one line.</p>")
A(frame(1440, home_find, label="Home as a large find field over the recent files, with the day as one line."))
A('<div class="grid two"><div class="note"><p><b>Optimises for</b> the new-tab moment, when a person wants to go somewhere. <b>Costs</b> it repeats the field the sidebar already has, and the day shrinks to a count, which is the learner paying for the builder. <b>Like</b> a browser\'s new tab and Raycast.</p></div></div>')

# Board
A('<h2 id="board">Board</h2><p>The skeleton applied. Details shows the selection\'s properties and, under them, the board\'s own, which is where Layout went when it left Settings. The diagram itself is out of scope and is drawn as boxes.</p>')
A(frame(1440, board, "Details", label="A board at 1440 pixels with a flowchart selected and Details open."))
A('<p class="cap">1440 px, an item selected, Details open. The selection bar floats by the item as now.</p>')
A(pair(frame(1024, board_tray, None, label="A board at 1024 pixels with the library tray open above the dock."), frame(390, board, label="A board at 390 pixels."),
       "1024 px, the library tray open above the dock. It floats over the canvas and takes no width; the sidebar stays.", "390 px, as a check."))

# Note
A('<h2 id="note">Note</h2><p>The title, one quiet line of properties (its tags and its links), then the text, in the reading column. Details and the Assistant are a press away and closed by default.</p>')
A(frame(1440, note, label="A note at 1440 pixels: the reading column centred, no panel open."))
A('<p class="cap">1440 px.</p>')
A(pair(frame(1024, note, "Assistant", label="A note at 1024 pixels with the Assistant open: the sidebar has stepped aside."), frame(390, note, label="A note at 390 pixels."),
       "1024 px with the Assistant open: the sidebar steps aside and the column keeps its width.", "390 px, as a check."))

# Task
A('<h2 id="task">A task, and where a file\'s properties show <span class="tag">Decision 2</span></h2>')
A("<p>A task is a note with a status. Today its properties are a column on the right; a project's and an event's are a block under the title; a note's tags are in the header's menu. Details is now the one home for all of them. The question is what is in view without opening it.</p>")
A('<h3>B. A line under the title <span class="rec">Recommended</span></h3><p>Every file carries one quiet line under its title with its key properties, each one a control. A task shows status, priority, project, due date and tags; a note shows its tags. Details holds the rest and opens only when asked.</p>')
A(frame(1440, task, "Details", label="A task at 1440 pixels: the title, a line of properties under it, and Details open on the right with every field."))
A('<p class="cap">1440 px, Details opened by the person to show every field. Without it the line under the title still says what the task is.</p>')
A(pair(frame(1024, task, None, label="A task at 1024 pixels with no panel: the line under the title carries the properties."), "",
       "1024 px, nothing open. The task still says it is to do, high, in Launch and due on Friday.", ""))
A('<div class="grid three">')
A(mini("A. Details opens by itself", False, '<div class="hd"><span class="soft">launch /</span><b>Write the copy</b>' + G + '<span class="tg on">Details</span></div><div class="mb two"><div><div class="ti sm">Write the copy</div><p>The landing page and the release note.</p></div><div class="sp">' + kv("Status", "To do") + kv("Priority", "High") + kv("Due", "Fri 4 Dec") + "</div></div>",
       "<p>Opening a task, a project or an event opens Details; a note or a board leaves it as it was.</p><p><b>Costs</b> the panel opens and closes as a person moves between tabs, and on a laptop the sidebar steps aside each time. Nothing shows on a phone.</p>"))
A(mini("B. A line under the title", True, '<div class="hd"><span class="soft">launch /</span><b>Write the copy</b>' + G + '<span class="tg">Details</span></div><div class="mb"><div class="ti sm">Write the copy</div><div class="sum"><span class="chip">To do</span><span class="chip">High</span><span class="chip">Launch</span><span class="chip">Due Fri 4 Dec</span></div><p>The landing page and the release note.</p></div>',
       "<p>The page says what it is at every width, and no region moves by itself. <b>Costs</b> a line of height on every file that has properties. <b>Like</b> Linear's issue page and Notion's properties under a title.</p>"))
A(mini("C. In the header", False, '<div class="hd"><b>Write the copy</b><span class="chip">To do</span><span class="chip">High</span><span class="chip">Launch</span>' + G + '<span class="tg">Details</span></div><div class="mb"><div class="ti sm">Write the copy</div><p>The landing page and the release note.</p></div>',
       "<p>Key properties are chips in the page header. No height used. <b>Costs</b> the header has no room for them at 1024 px beside the path and the stepper, and they sit far from the title they describe.</p>"))
A("</div>")

# Tasks
A('<h2 id="tasks">Tasks</h2><p>Three rows of chrome become the one header. The switch holds the scope; Filter and Display hold the filter field, the tags, the order and List or Board. A row carries its facts as quiet words, and overdue is said, not coloured.</p>')
A(frame(1440, tasks, label="Tasks at 1440 pixels: the header with Open, Done, All, Filter, Display and New task, then the groups In progress and To do."))
A('<p class="cap">1440 px.</p>')
A(pair(frame(1024, tasks, label="Tasks at 1024 pixels."), frame(390, tasks, label="Tasks at 390 pixels."), "1024 px.", "390 px, as a check: Filter and Display fold into the header's menu."))

# Calendar
A('<h2 id="calendar">Calendar</h2><p>One header in place of a top bar and a second titled row. The month is the page. Today is a filled disc; a task and an event differ by their mark, not their colour.</p>')
A(frame(1440, calendar, label="The Calendar at 1440 pixels: month view of December 2026."))
A('<p class="cap">1440 px.</p>')
A(frame(1024, calendar, label="The Calendar at 1024 pixels."))
A('<p class="cap">1024 px. The main action shortens to New. The two marks beside the month step earlier and later.</p>')

# Graph
A('<h2 id="graph">Graph</h2><p>The floating panel becomes Display, a popover from the header like every other page\'s. The floating search becomes the header\'s field. The hint line at the foot goes; the zoom cluster stays.</p>')
A(frame(1440, graph_open, label="The Graph at 1440 pixels with the Display popover open."))
A('<p class="cap">1440 px, Display open. In greyscale the kinds are told by the list; marking them by colour is depth 7.</p>')
A(frame(1024, graph, label="The Graph at 1024 pixels."))
A('<p class="cap">1024 px.</p>')

# Search
A('<h2 id="search">Search</h2><p>Find and run is the field; Search is the page its last row opens. The page keeps every passage, grouped by file, and stays in its tab while the results are walked.</p>')
A(frame(1440, note, None, PALETTE, label="The find and run field open over a note, answering the letters exp."))
A('<p class="cap">1440 px. The field, over whatever is open. It is not a page and has no tab.</p>')
A(frame(1024, search, label="The Search page at 1024 pixels: passages grouped by file."))
A('<p class="cap">1024 px. The Search page. Its header follows the contract: the query, the switch by kind, Display.</p>')

# Settings
A('<h2 id="settings">Settings <span class="tag">Decision 3</span></h2>')
A("<p>Depth 2 settled what Settings holds: You, This computer and This vault, fourteen panes, with a document's properties out. This is its form.</p>")
A('<h3>A. A page in a tab <span class="rec">Recommended</span></h3><p>Settings opens like a place: in a tab, with its list of panes inside the page. The vault\'s menu opens it at This vault. It can stay open beside a file, and Back leaves it.</p>')
A(frame(1440, settings, label="Settings as a page in a tab at 1440 pixels: the list of panes on the left of the page, Appearance on the right."))
A('<p class="cap">1440 px.</p>')
A(frame(1024, settings, label="Settings as a page at 1024 pixels."))
A('<p class="cap">1024 px.</p>')
A("<h3>B. A dialog, as now</h3><p>The same panes in the dialog the app has today, over whatever is open.</p>")
A(frame(1440, board, None, DIALOG, label="Settings as a dialog over a board."))
A('<div class="grid two"><div class="note"><p><b>A page</b> optimises for long sittings (providers, sync, agent access), for a link straight to a pane, and for one rule: everything opens in a tab. It also works at 1024 and 390 px without a second design. <b>Costs</b> Settings is no longer "over" the work: a person returns by a tab or Back. <b>Like</b> Linear, Notion and VS Code.</p></div>'
  '<div class="note"><p><b>A dialog</b> optimises for a quick change and a quick return, and it is the most consistent screen in the app today. <b>Costs</b> a modal for a task that needs neither interruption nor protected focus, 900 px that does not fit a laptop\'s half-screen, and no way to keep it beside the thing being set. <b>Like</b> Obsidian, Things and Craft.</p></div></div>')

# First run
A('<h2 id="first">The first run and the empty vault <span class="tag">Decision 4</span></h2>')
A("<p>Two moments. With no vault, the app asks for a folder: this screen has no fork and is drawn once. With an empty vault, the question is how the app teaches what it can hold.</p>")
A('<div class="scroll">' + NOVAULT + "</div>")
A('<p class="cap">No vault. The words are today\'s. The logs question is a line at the foot instead of a dialog over the first thing a person sees.</p>')
A('<h3>A. Home, with Start grown <span class="rec">Recommended</span></h3><p>An empty vault is Home with one section. Each kind of file is a row that says, in a line, what it is for. Nothing is written until the person makes something.</p>')
A(frame(1440, empty, label="An empty vault: Home with a Start section listing each kind of file and what it is for."))
A('<p class="cap">1440 px. The sidebar\'s tree is empty and says nothing: Home is the one set of instructions.</p>')
A('<div class="grid three">')
A(mini("A. Home, with Start grown", True, '<div class="mb"><div class="ti sm">This vault is empty</div>' + li("<b>Note</b>", "Write…") + li("<b>Board</b>", "Map a subject out…") + li("<b>Task</b>", "What to do next…") + "</div>",
       "<p>Honest, quiet, and the same page a person keeps using. Serves the builder too: files put in the folder appear. <b>Costs</b> a person learns each kind by making one; nothing shows what a finished board looks like.</p>"))
A(mini("B. Example files", False, '<div class="mb"><div class="ti sm">This vault is empty</div><div class="btns"><span class="btn p">Add six example files</span><span class="btn">Start empty</span></div><p class="soft">A note, a board, a task, a table, a quiz and an event, linked to each other.</p></div>',
       "<p>Every place has something in it from the first minute. <b>Costs</b> the app writes files the person did not make, into a folder that is theirs, and they have to be cleared out later. <b>Like</b> Notion's Getting started and Obsidian's sandbox vault.</p>"))
A(mini("C. A checklist", False, '<div class="mb"><div class="ti sm">Getting started</div>' + li("Write a note", "done") + li("Draw a board", "") + li("Make a quiz", "") + li("Plan a task", "") + "</div>",
       "<p>Four steps on Home that tick off as each is done, then leave. <b>Costs</b> state to keep outside the vault, a tour's tone in an app that avoids one, and steps for places a person may never want. <b>Like</b> Linear's and Notion's onboarding lists.</p>"))
A("</div>")

A('<h2>What this leaves for depth 5</h2><p>Components and their states: the list row, the header\'s controls and how they fold at 1024 px, the chip, the switch, Details\' fields, the popover and the palette; the density and type scales; and every empty, loading, error and focus state, including the pages not drawn here (Quizzes, a quiz, a table, a project, an event, Trash, the Assistant\'s full page).</p>')
A('<div class="ask"><h3 style="margin-top:0">What needs deciding</h3><ol>'
  "<li><b>Home.</b> One column (recommended), two columns, or find first.</li>"
  "<li><b>A file's properties.</b> A line under the title (recommended), Details opening by itself, or chips in the header.</li>"
  "<li><b>Settings.</b> A page in a tab (recommended), or a dialog as now.</li>"
  "<li><b>The empty vault.</b> Home with Start grown (recommended), example files, or a checklist.</li>"
  '</ol><p style="margin:10px 0 0">The board, the note, Tasks, the Calendar, the Graph, Search and the first-run screen apply the agreed skeleton with no fork. Say so if any of them is wrong.</p></div>')
A("</div>")
OUT.write_text("\n".join(H) + "\n")
print("wrote", OUT, sum(len(x) for x in H))
