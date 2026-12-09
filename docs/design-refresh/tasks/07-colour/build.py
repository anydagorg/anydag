#!/usr/bin/env python3
"""The task module, depth T7 (#652): colour on the four themes, and the split. Writes colour.html beside itself.

Run with no arguments. The screens are depth T5's (../05-screens/build.py); the themes' values are copied from
themes/*/theme.json for Paper and Paper Dark (with the accent 7.2 agreed) and from ../../08-mono/build.py for
Neutral and Neutral Dark as depth 8 agreed them. A frame reads roles, never a hue.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


P = load("screens5", HERE.parent / "05-screens" / "build.py")
M = load("mono8", HERE.parent.parent / "08-mono" / "build.py")
G, BTN, tr, gh, mini = P.G, P.BTN, P.tr, P.gh, P.mini

PAPER = dict(paper="#FBF8F3", card="#FFFFFF", paper100="#F4F0E9", paper200="#EBE6DD", ink="#1E2430", slate="#5C6472", muted="#9AA1AC",
             outline="#DED8CE", outlineSoft="#EBE6DD", accent="#235EDF", accentSoft="#E7EEFE", dangerText="#B82D2D", success="#12B981")
PAPER_DARK = dict(paper="#202226", card="#2A2D33", paper100="#1A1C20", paper200="#15171A", ink="#E9E7E2", slate="#A8ADB8", muted="#71767F",
                  outline="#3D424B", outlineSoft="#2E323A", accent="#6B9BFF", accentSoft="#1E2A45", dangerText="#FCA5A5", success="#34D399")
KEEP = ("paper card paper100 paper200 ink slate muted outline outlineSoft accent accentSoft dangerText success").split()
THEMES = [("paper", "Paper", PAPER), ("dark", "Paper Dark", PAPER_DARK),
          ("neutral", "Neutral, as depth 8 agreed it", {k: M.LIGHT[k] for k in KEEP}), ("ndark", "Neutral Dark", {k: M.DARK[k] for k in KEEP})]
THEME_CSS = "".join(f".th-{cls} {{ {' '.join(f'--{k}: {v};' for k, v in t.items())} }}\n" for cls, _, t in THEMES)
CSS = P.CSS + THEME_CSS + (HERE / "colour.css").read_text()


def themed(cls, html):
    return f'<div class="th th-{cls}">{html.replace('need">Overdue', 'need over">Overdue')}</div>'


WEEK = P.frame(1440, "This week", P.WEEK_HD, P.week(), "This week, in colour.")
STRIP = (gh("A band a row is being dragged onto", 2).replace('class="gh"', 'class="gh drop"')
         + tr("td", "", "At rest", "Launch", "High") + tr("td", "", "Under the pointer", "Launch", "High", cls="hov")
         + tr("td", "", "The keys are on it", "Launch", "High", cls="foc") + tr("td", "", "Selected", "Launch", "High", cls="pick")
         + tr("ip", "", "Open beside the list", "Launch", "High", cls="sel")
         + tr("td", "", "Overdue", "", "", "Overdue, Tue 1 Dec", need=True) + tr("rv", "", "Came back from an agent", "Launch", "", "Waiting for you", need=True)
         + tr("dn", "", "Done", "Launch", "", "Thu", cls="fin"))

ROLES = [
    ("The page, a card on a board, a field", "<code>paper</code>; <code>card</code> for the card and the field"),
    ("A band, a board's column, the sidebar", "<code>paper100</code>"),
    ("The row open beside the list", "<code>paper200</code> and heavy: current is grey and weight (7.1)"),
    ("A row under the pointer", "<code>paper100</code>"),
    ("A selected row, a band or a column a task is dragged onto", "<code>accentSoft</code> with an <code>accent</code> outline, and the tick"),
    ("The row the keys are on", "the <code>accent</code> ring"),
    ("<i>New task</i>", "<code>accent</code> with <code>card</code> text: the one strong shape"),
    ("The seven state marks, the week's bar", "<code>slate</code>: shape and length only"),
    ("A title; a fact, a number, the app's lines in a log", "<code>ink</code>; <code>slate</code>"),
    ("<i>Overdue</i>", "<code>dangerText</code>, heavy, first in its band"),
    ("<i>Waiting for you</i>, <i>Blocked by</i>", "<code>ink</code>, heavy: it needs you, and nothing failed"),
    ("A finished row", "<code>slate</code> words, the mark filled"),
]

# Decision 1: what has a hue.
D1 = ('<div class="hd"><b>This week</b><span class="bar"><i style="width:55.5%"></i></span><span class="soft">5 of 9 done</span></div>'
      + tr("ip", "#31", "Interview customers", "Launch", "High") + tr("td", "#29", "Fix the export", "", "Urgent", "Overdue, Tue 1 Dec", need=True)
      + tr("rv", "#28", "Draft the pricing page", "Launch", "", "Waiting for you", need=True) + tr("dn", "#24", "Book the room", "Launch", "", "Thu", cls="fin"))
D1_C = D1.replace('<span class="sl pr">Urgent</span>', '<span class="sl pr urg">Urgent</span>')

# Decision 2: a project's colour.
D2 = (tr("ip", "#31", "Interview customers", "Launch", "High") + tr("td", "#35", "Reply to beta feedback", "Site")
      + tr("td", "#30", "Send the release note", "Launch"))
D2_DOT = D2.replace('<span class="sl pj">Launch</span>', '<span class="sl pj"><i class="dot indigo"></i>Launch</span>').replace(
    '<span class="sl pj">Site</span>', '<span class="sl pj"><i class="dot coral"></i>Site</span>')

ISSUES = [
    ("Wave 1: the model", [
        ("T-01", "The task's file", "<code>kind: task</code>, the vault's number, seven states, <code>who:</code>. The reader, the writer, the index, the routes and the MCP tools; <code>#31</code> links and opens. Today's page keeps working on the new lines.", "T1.0, T2.0 to T2.2", "L", ""),
        ("T-02", "The log", "The last section of the file. The app adds a line on a change of state, week, project or owner; a person and an agent add their own.", "T2.3", "M", "T-01"),
        ("T-03", "Sub-tasks and blocked by", "<code>parent:</code> and <code>blocked-by:</code>, the count on the parent, the word on the row.", "T2.4", "M", "T-01"),
        ("T-04", "A project is a kind", "<code>kind: project</code> with a state, a target date and milestones; a task joins by a line; a rename rewrites it.", "T3.3", "L", "T-01"),
        ("T-05", "The week and the day", "<code>week:</code> and <code>day:</code>; due is a deadline; carried over is worked out, not stored. The calendar draws a task on its day.", "T3.0 to T3.2", "M", "T-01"),
        ("T-06", "Kinds convert", "<i>Turn into</i> a note, a task, an event or a project in one step, removing only the kind. <code>kind: event</code>.", "T1.0, T3.0, T3.4", "M", "T-01, T-04"),
        ("T-07", "The conversion command", "A command a person runs that turns today's task and project files into the new ones, with a dry run. Never on opening a vault.", "T1.0, T3.3", "M", "T-01, T-04"),
    ]),
    ("Wave 2: the places", [
        ("T-08", "The row, the marks and All tasks", "Seven marks, three slots, what needs you first, Done and Cancelled folded.", "T5.0, T5.1", "L", "T-01, #664"),
        ("T-09", "Tasks in the sidebar", "The Tasks row opens: Inbox, This week, All tasks, Projects, and what is pinned.", "T4.1", "M", "T-08, #674"),
        ("T-10", "Inbox", "The place and its four answers. A task lands where it was made.", "T4.0, T5.0", "S", "T-08"),
        ("T-11", "This week", "Today, Left this week, Carried over, Done this week; the count and the bar; planning in place.", "T3.1, T3.2, T5.4, T6.3", "L", "T-05, T-08"),
        ("T-12", "A task beside the list, and its page", "The split; the title with its number; the property line; sub-tasks as rows; the log with its field.", "T4.2, T5.2", "L", "T-02, T-03, T-08, #679"),
        ("T-13", "Projects, and a project's page", "The list of projects; a project as one page with its tasks under their milestones.", "T4.0, T5.3", "L", "T-04, T-08, #679"),
    ]),
    ("Wave 3: working it", [
        ("T-14", "The keys and the drags", "<code>W</code>, <code>T</code>, <code>L</code>, Enter beside the list; every drag in the table, each with its key.", "T6.0", "M", "T-11, T-12"),
        ("T-15", "A task from anywhere", "<code>Ctrl/⌘ K</code>, a title, <code>Ctrl/⌘ Enter</code>.", "T6.1", "S", "T-10, #676"),
        ("T-16", "Kept views", "A place remembers its view; <i>Keep view</i> names one; kept in the vault, pinned under Tasks, listed by an agent.", "T4.3", "M", "T-09"),
        ("T-17", "The board", "Display's second layout: a column for each state, cards dragged between them, folded columns.", "T4.4, T5.0", "L", "T-08"),
        ("T-18", "Hand to the Assistant", "<i>Hand to</i> on a task; the Assistant works it in a chat tied to the task, writes to the log, and it comes back In review.", "T1.2, T6.2", "L", "T-02, T-12"),
        ("T-19", "Colour on the task screens", "The map from each task surface to its role, in <code>DESIGN.md</code>.", "T7.0 to T7.2", "S", "T-08, #683"),
    ]),
]
AMENDS = [
    ("#664", "One list row", "The row's slots and the seven marks are T-08. #664 builds the shared row and its states."),
    ("#668", "Every place on the page header", "Tasks' header has no <i>Open, Done, All</i> switch: its places are in the sidebar (T4.1)."),
    ("#670", "Details is the one home for properties", "A task's fields are the new model's: state, priority, project, milestone, week, day, due, who, tags."),
    ("#674", "The sidebar in four kinds", "One place has places inside it (T4.1 amends 2.1)."),
    ("#675", "Home", "Today is today's picks and events, then how many are left this week (T4.0)."),
    ("#679", "The reading column and the property line", "A task's line and a project's line are the ones T5 drew."),
]

H = []
A = H.append
A(f'<title>AnyDag Tasks Colour</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n'
  f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">\n<style>\n{CSS}</style>\n')
A('<div class="wrap">')
A('<p class="meta">AnyDag design refresh · issue #652 · the task module, depth T7 · 4 December 2026</p><h1>Tasks in colour, and the split</h1>')
A('<p class="lede">The last depth. The grey screens take the roles depth 7 agreed, on the four themes depth 8 leaves the app with. No hue is invented and no role is added. Then the work, cut into issues.</p>')

A('<h2>From grey to role</h2><p>Every grey on the task screens maps onto a role that exists, by the rules of 7.0 and 7.1.</p>')
A('<div class="scroll"><table><tr><th>On the task screens</th><th>Role</th></tr>' + "".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in ROLES) + "</table></div>")

A('<h2>This week, on the four themes</h2>')
for cls, name, _ in THEMES:
    A(f'<h3>{name}</h3>' + themed(cls, WEEK))
A('<p class="cap">The only hue on the page that is not the accent is the overdue date. In Neutral and Neutral Dark the accent is ink, so the page has one hue in all.</p>')

A('<h2>A row\'s states, on the four themes</h2><div class="grid half">')
for cls, name, _ in THEMES:
    A(f'<div><h4>{name}</h4>' + themed(cls, f'<div class="mini flat">{STRIP}</div>') + "</div>")
A("</div>")

A('<h2>Decision 1: what has a hue on a task screen</h2><p>Drawn in Paper.</p><div class="grid one">')
A(mini("A. Only what is overdue", True, themed("paper", D1).replace('<div class="th ', '<div class="th hueA '),
       "<p>The accent says what can be acted on, <code>dangerText</code> says overdue, and everything else is ink, slate and shape.</p><p class='soft'>Depth 7 as agreed, and the same page in Neutral. A finished week is no brighter than an unfinished one.</p>", True))
A(mini("B. And done is green", False, themed("paper", D1).replace('<div class="th ', '<div class="th hueB '),
       "<p>The done mark and the week's bar take <code>success</code>.</p><p class='soft'>A small reward where the work is. It amends 7.0, which keeps <code>success</code> for a toast and the sync line, and in Neutral the reward is a hue the theme does not otherwise have.</p>", True))
A(mini("C. States and priorities have hues", False, themed("paper", D1_C).replace('<div class="th ', '<div class="th hueC '),
       "<p>In progress, In review and Done each take a hue from the theme's ten; Urgent takes <code>dangerText</code>.</p><p class='soft'>Linear's marks. A state is found by colour before it is read. It is what 7.1 rejected for kinds and states: three more hues on every list, and they turn to greys in Neutral.</p>", True))
A("</div>")

A('<h2>Decision 2: a project\'s colour</h2><p>Today a project has one of the ten hues, worn by its folder. T3.3 made the project a file with no folder to wear it.</p><div class="grid one">')
A(mini("A. A project is its name", True, themed("paper", D2), "<p>No colour. A project is told by its word in the slot, in the sidebar and on its page.</p><p class='soft'>One thing fewer to choose. Today's project colours are dropped by the conversion.</p>", True))
A(mini("B. A project keeps a dot", False, themed("paper", D2_DOT), "<p>The project's hue is a dot before its name, wherever the name is: the slot, the sidebar, a card, its page.</p><p class='soft'>Two projects are told apart down a column without reading. A colour to pick for each project, and a dot beside every tag's dot.</p>", True))
A("</div>")

A('<h2>The split into issues</h2><p>Proposed, not filed. Each lands alone, carries the decisions it builds and an acceptance list, and extends <code>DESIGN.md</code> and the area\'s architecture file in the same pull request, as the first split agreed.</p>')
for wave, items in ISSUES:
    A(f'<h3>{wave}</h3><div class="scroll"><table><tr><th>#</th><th>Issue</th><th>Builds</th><th>Size</th><th>Needs</th></tr>'
      + "".join(f"<tr><td>{n}</td><td><b>{t}.</b> {d}</td><td>{b}</td><td>{s}</td><td>{need}</td></tr>" for n, t, d, b, s, need in items) + "</table></div>")
A('<h3>What it changes in issues already filed</h3><p>A comment on each, not a rewrite.</p><div class="scroll"><table><tr><th>#</th><th>Issue</th><th>The comment</th></tr>'
  + "".join(f"<tr><td>{n}</td><td>{t}</td><td>{c}</td></tr>" for n, t, c in AMENDS) + "</table></div>")

A('<div class="ask"><h3 style="margin-top:0">What is asked</h3><ol>'
  '<li><b>What has a hue on a task screen.</b> Only what is overdue; that and done in green; or states and priorities in hues. Recommended: <b>only what is overdue</b>.</li>'
  '<li><b>A project\'s colour.</b> A project is its name; or it keeps a dot. Recommended: <b>its name</b>.</li>'
  '<li><b>The issues.</b> File the nineteen and comment on the six, or change the cut first.</li></ol></div>')
A("</div>")

(HERE / "colour.html").write_text("\n".join(H))
print("wrote", HERE / "colour.html", sum(len(x) for x in H) // 1024, "KB")
