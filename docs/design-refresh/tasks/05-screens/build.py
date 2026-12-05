#!/usr/bin/env python3
"""The task module, depth T5 (#652): the screens in grey. Writes screens.html beside itself.

Run with no arguments. The window, its rows and its furniture are depth 4's (../../04-screens/build.py and its
screens.css, drawn at 0.72 of their pixels); screens.css here adds what tasks need: the seven state marks, a
row's slots, the split, the task's sections, the board and a project's page. Greyscale only.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("screens4", HERE.parent.parent / "04-screens" / "build.py")
S = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(S)
CSS = S.CSS + (HERE / "screens.css").read_text()
G, BTN, SEG, kv = S.G, S.BTN, S.SEG, S.kv
REC = ' <span class="rec">Recommended</span>'


# ── The shell, with Tasks opened in the sidebar (T4.1) ─────────────────────────────────────────

def sidebar(cur):
    r = [S.row("Studio", cls="head"), '<div class="field"><span>Find or run</span><span>Ctrl K</span></div>', S.row("Home"), S.row("Tasks")]
    for p, n in [("Inbox", "2"), ("This week", "4"), ("All tasks", ""), ("Projects", ""), ("Launch", "3 of 8"), ("Overdue", "1")]:
        r.append(S.row(p, n, cur == p, cls="in"))
    r += [S.row(p) for p in ["Calendar", "Quizzes", "Graph"]]
    r.append('<div class="sec"><span>Files</span><span>filter · new</span></div>')
    r += [S.row(f, n, ic=False) for f, n in [("Meetings", "4"), ("reference", "15"), ("Tasks", "37"), ("Templates", "1")]]
    r += [S.row(f) for f in ["AnyDag — first light", "Field notes", "Launch plan", "Pipeline", "Postgres basics"]]
    return '<div class="sb">' + "".join(r) + '<div class="push"></div>' + S.row("Trash", cls="q") + "</div>"


def frame(w, cur, hd, body, label, tab=None, panel=""):
    tab = tab or cur
    tabs = ["Field notes", "Launch plan", tab]
    if w == 390:
        top = f'<div class="wrow fold"><span class="tg">Menu</span><b>{tab}</b><span class="soft">3 open</span><span class="end"><span class="tg">Panel</span></span></div>'
        return (f'<div class="win w390" role="img" aria-label="{label}"><div class="rt">{top}<div class="under solo">'
                f'<div class="pf nofoot"><div class="hd">{hd}</div><div class="bd">{body}</div></div></div></div></div>')
    sp = f'<div class="sp">{panel}</div>' if panel else ""
    return (f'<div class="scroll"><div class="win w{w} sbd" role="img" aria-label="{label}">{sidebar(cur)}<div class="rt">'
            f'{S.wrow(tabs, tab, "Details" if panel else None, False)}<div class="under{"" if panel else " solo"}">'
            f'<div class="pf nofoot"><div class="hd">{hd}</div><div class="bd">{body}</div></div>{sp}</div></div></div></div>')


# ── Rows ───────────────────────────────────────────────────────────────────────────────────────

def st(state):
    return f'<span class="st {state}"></span>'


def tr(state, num, name, pj="", pr="", dt="", need=False, sub="", cls="", slots=True):
    out = f'<div class="tr {cls}">{st(state)}<span class="num">{num}</span><span class="nm">{name}</span>'
    out += f'<span class="sub">{sub}</span>' if sub else ""
    out += G
    if slots:
        out += f'<span class="sl pj">{pj}</span><span class="sl pr">{pr}</span><span class="sl dt{" need" if need else ""}">{dt}</span>'
    return out + "</div>"


def gh(name, n, fold=False):
    return f'<div class="gh{" fold" if fold else ""}">{name}<span class="soft">{n}</span></div>'


PULL = '<div class="tr pull">Pull from Todo<span class="g"></span><span class="sl dt">6 waiting</span></div>'
WEEK_HD = ('<b>This week</b><span class="soft">30 Nov to 6 Dec</span><span class="bar"><i style="width:55.5%"></i></span><span class="soft">5 of 9 done</span>'
           + G + BTN("Display") + BTN("New task", True))


def week(slots=True, sel=""):
    def t(*a, **k):
        return tr(*a, slots=slots, cls=("sel " if a[1] == sel else "") + k.pop("cls", ""), **k)
    return ('<div class="list">' + gh("Today", 2) + t("ip", "#31", "Interview customers", "Launch", "High", "", sub="1 of 2") + t("td", "#33", "Write the copy", "Launch", "High")
            + gh("Left this week", 2) + t("td", "#29", "Fix the export", "", "", "Overdue, Tue 1 Dec", need=True) + t("td", "#35", "Reply to beta feedback", "Site")
            + (PULL if slots else '<div class="tr pull">Pull from Todo</div>')
            + gh("Done this week", 5) + t("dn", "#24", "Book the room", "Launch", "", "Thu", cls="fin") + t("dn", "#22", "Set up the status page", "Site", "", "Wed", cls="fin")
            + t("dn", "#26", "Pay the hosting invoice", "", "", "Tue", cls="fin") + t("dn", "#21", "Choose the date", "Launch", "", "Mon", cls="fin")
            + t("dn", "#25", "Answer the beta sign-ups", "Site", "", "Mon", cls="fin") + "</div>")


# ── A task ─────────────────────────────────────────────────────────────────────────────────────

def sub(state, num, name, note=""):
    return f'<div class="tr incol">{st(state)}<span class="num">{num}</span><span class="nm">{name}</span>{G}{f"<span class=need>{note}</span>" if note else ""}</div>'


def lg(day, text, say=False):
    return f'<div class="lg{" own" if say else ""}"><span>{day}</span>{text}</div>'


TASK_LOG = (lg("30 Nov", "Made, in Inbox") + lg("30 Nov", "Inbox to Todo") + lg("2 Dec", "Todo to In progress")
            + lg("3 Dec", "Two calls done. Both stopped at the CSV step.", True))
TASK_TOP = ('<div class="ti">Interview customers<span class="tn">#31</span></div>'
            f'<div class="pl">{st("ip")}In progress · High · Launch · Beta closes · Today · research</div>'
            '<p>Five calls about the export, to hear where people get stuck.</p>'
            '<div class="chk"><i class="cb on"></i>Pick five customers</div><div class="chk"><i class="cb"></i>Write the questions</div>')
TASK_SUBS = '<div class="h">Sub-tasks <span>1 of 2</span></div>' + sub("dn", "#37", "Book the calls") + sub("td", "#38", "Write up what was heard", "Blocked by #37")
TASK = f'<div class="doc"><div class="col">{TASK_TOP}{TASK_SUBS}<div class="h">Log</div>{TASK_LOG}<div class="addl">Add a line</div></div></div>'

# ── All tasks, as a list and as a board ────────────────────────────────────────────────────────

ALL_HD = '<b>All tasks</b><span class="soft">37</span>' + G + BTN("Filter") + BTN("Display") + BTN("New task", True)
ALL = ('<div class="list">' + gh("In review", 1) + tr("rv", "#28", "Draft the pricing page", "Launch", "", "Waiting for you", need=True)
       + gh("In progress", 1) + tr("ip", "#31", "Interview customers", "Launch", "High", "", sub="1 of 2")
       + gh("Todo", 9) + tr("td", "#29", "Fix the export", "", "", "Overdue, Tue 1 Dec", need=True) + tr("td", "#33", "Write the copy", "Launch", "High")
       + tr("td", "#35", "Reply to beta feedback", "Site") + tr("td", "#27", "Renew the domain", "", "", "Due Sat 12 Dec") + tr("td", "#30", "Send the release note", "Launch")
       + tr("td", "#32", "Update the screenshots", "Site", "Low") + tr("td", "#41", "Write the changelog", "Launch") + tr("td", "#42", "Check the licences", "", "Medium")
       + tr("td", "#43", "Tidy the note templates")
       + gh("Backlog", 9) + tr("bk", "#34", "Record the demo", "Launch") + tr("bk", "#36", "Price the team plan", "Site")
       + tr("bk", "#44", "Try the sync on a second computer") + tr("bk", "#45", "Write the import guide", "Site") + "</div>")


def card(num, name, facts="", need=""):
    return (f'<div class="kd"><span class="num">{num}</span>{name}'
            f'{f"<span class=kf>{facts}</span>" if facts else ""}{f"<span class=kf><b>{need}</b></span>" if need else ""}</div>')


def kcol(state, name, n, *cards, more=0):
    tail = f'<div class="km">{more} more</div>' if more else ""
    return f'<div class="kc"><div class="kh">{st(state)}<b>{name}</b><span class="soft">{n}</span></div>{"".join(cards)}{tail}</div>'


def kfold(state, name, n):
    return f'<div class="kc fold"><div class="kh">{st(state)}<span class="soft">{n}</span></div><span class="kv2">{name}</span></div>'


BOARD = ('<div class="kb">' + kfold("in", "Inbox", 2)
         + kcol("bk", "Backlog", 9, card("#34", "Record the demo", "Launch"), card("#36", "Price the team plan", "Site"), card("#44", "Try the sync on a second computer"),
                card("#45", "Write the import guide", "Site"), more=5)
         + kcol("td", "Todo", 9, card("#29", "Fix the export", need="Overdue, Tue 1 Dec"), card("#33", "Write the copy", "Launch · High"), card("#35", "Reply to beta feedback", "Site"),
                card("#27", "Renew the domain", "Due Sat 12 Dec"), card("#30", "Send the release note", "Launch"), more=4)
         + kcol("ip", "In progress", 1, card("#31", "Interview customers", "Launch · High · 1 of 2"))
         + kcol("rv", "In review", 1, card("#28", "Draft the pricing page", "Launch", "Waiting for you"))
         + kcol("dn", "Done", 12, card("#24", "Book the room", "Launch"), card("#22", "Set up the status page", "Site"), card("#26", "Pay the hosting invoice"), more=9)
         + kfold("cx", "Cancelled", 3) + "</div>")

# ── A project ──────────────────────────────────────────────────────────────────────────────────

def ms(name, date, n):
    return f'<div class="h ms"><b>{name}</b><span>{date}</span>{G}<span>{n}</span></div>'


def prow(state, num, name, pr="", dt="", need=False, fin=False):
    return (f'<div class="tr incol{" fin" if fin else ""}">{st(state)}<span class="num">{num}</span><span class="nm">{name}</span>{G}'
            f'<span class="sl pr">{pr}</span><span class="sl dt{" need" if need else ""}">{dt}</span></div>')


PROJECT_TOP = ('<div class="ti">Launch</div>'
               f'<div class="pl">{st("ip")}Active · Target Fri 18 Dec · 3 of 8 done<span class="bar"><i style="width:37.5%"></i></span></div>'
               '<p>The spring release: the export fixed, the copy written, five customers heard.</p>')
PROJECT_TASKS = (ms("Beta closes", "Wed 9 Dec", "2 of 3") + prow("ip", "#31", "Interview customers", "High") + prow("dn", "#24", "Book the room", fin=True)
                 + prow("dn", "#21", "Choose the date", fin=True)
                 + ms("Launch review", "Thu 17 Dec", "1 of 5") + prow("rv", "#28", "Draft the pricing page", "", "Waiting for you", True) + prow("td", "#33", "Write the copy", "High")
                 + prow("td", "#30", "Send the release note") + prow("bk", "#34", "Record the demo") + prow("dn", "#19", "Write the brief", fin=True))
PROJECT = f'<div class="doc"><div class="col">{PROJECT_TOP}{PROJECT_TASKS}<div class="tr incol pull">New task in Launch</div></div></div>'
PROJECT_HD = '<b>Launch</b><span class="soft">project</span>' + G + BTN("Display") + BTN("New task", True) + BTN("More")

# ── Inbox and Projects ─────────────────────────────────────────────────────────────────────────

INBOX = ('<div class="hd"><b>Inbox</b><span class="soft">2</span>' + G + BTN("New task", True) + "</div>"
         + '<div class="tr sel">' + st("in") + '<span class="num">#39</span><span class="nm">Ask Sara about the venue</span>' + G
         + BTN("This week") + BTN("Todo") + BTN("Backlog") + BTN("Cancel") + "</div>"
         + '<div class="tr">' + st("in") + '<span class="num">#40</span><span class="nm">Try the export on a large vault</span>' + G + '<span class="sl dt">Made today</span></div>')


def pj(state, name, word, target, pct, n):
    return (f'<div class="tr">{st(state)}<span class="nm">{name}</span>{G}<span class="sl pr">{word}</span><span class="sl dt">{target}</span>'
            f'<span class="bar"><i style="width:{pct}%"></i></span><span class="sl cnt">{n}</span></div>')


PROJECTS = ('<div class="hd"><b>Projects</b><span class="soft">4</span>' + G + BTN("New project", True) + "</div>"
            + pj("ip", "Launch", "Active", "Fri 18 Dec", 37.5, "3 of 8") + pj("ip", "Site", "Active", "", 25, "1 of 4")
            + pj("td", "Onboarding", "Planned", "Jan", 0, "0 of 3") + pj("bk", "Pricing", "Paused", "", 50, "2 of 4"))


def mini(title, rec, inner, text, flat=False):
    return f'<div><h4>{title}{REC if rec else ""}</h4><div class="mini{" flat" if flat else ""}">{inner}</div><div class="note">{text}</div></div>'


# ── Decision 1: what a row carries ─────────────────────────────────────────────────────────────

ROWS = [("ip", "#31", "Interview customers", "Launch", "High", ""), ("td", "#29", "Fix the export", "", "", "Overdue, Tue 1 Dec"), ("td", "#27", "Renew the domain", "", "", "Due Sat 12 Dec")]
R_SLOTS = "".join(tr(s, n, t, p, r, d, need="Overdue" in d) for s, n, t, p, r, d in ROWS)
R_WORDS = "".join(f'<div class="tr">{st(s)}<span class="num">{n}</span><span class="nm">{t}</span>{G}'
                  f'<span class="sl{" need" if "Overdue" in d else ""}">{" · ".join(x for x in (p, r, d) if x)}</span></div>' for s, n, t, p, r, d in ROWS)
R_TWO = "".join(f'<div class="tr two">{st(s)}<div><span class="nm">{t}</span><span class="sl{" need" if "Overdue" in d else ""}">{" · ".join(x for x in (n, p, r, d) if x)}</span></div></div>'
                for s, n, t, p, r, d in ROWS)

# ── Decision 2: the task's sections ────────────────────────────────────────────────────────────

SHORT = ('<div class="ti sm">Interview customers</div><div class="pl">' + st("ip") + 'In progress · High · Launch</div>'
         '<p>Five calls about the export, to hear where people get stuck.</p>')
SHORT_LOG = lg("2 Dec", "Todo to In progress") + lg("3 Dec", "Two calls done.", True)
T_COLUMN = f'<div class="mb">{SHORT}<div class="h">Sub-tasks <span>1 of 2</span></div>{sub("td", "#38", "Write up what was heard")}<div class="h">Log</div>{SHORT_LOG}</div>'
T_SWITCH = f'<div class="hd">{SEG(["Task", "Log 4"])}</div><div class="mb">{SHORT}<div class="h">Sub-tasks <span>1 of 2</span></div>{sub("td", "#38", "Write up what was heard")}</div>'
T_PANEL = (f'<div class="mb two"><div>{SHORT}<div class="h">Sub-tasks <span>1 of 2</span></div>{sub("td", "#38", "Write up what was heard")}</div>'
           f'<div class="sp"><div class="t">Details</div>{kv("State", "In progress")}{kv("Priority", "High")}<div class="h">Log</div>{SHORT_LOG}</div></div>')

# ── Decision 3: a project's page ───────────────────────────────────────────────────────────────

P_SHORT = '<div class="ti sm">Launch</div><div class="pl">' + st("ip") + 'Active · Target Fri 18 Dec · 3 of 8 done</div>'
P_GOAL = '<p>The spring release: the export fixed, the copy written, five customers heard.</p>'
P_ROWS = ms("Beta closes", "Wed 9 Dec", "2 of 3") + sub("ip", "#31", "Interview customers")
P_ONE = f'<div class="mb">{P_SHORT}{P_GOAL}{P_ROWS}</div>'
P_TABS = f'<div class="hd"><b>Launch</b>{SEG(["Overview", "Tasks 8"])}</div><div class="mb">{P_SHORT}{P_GOAL}<p class="soft">Milestones: Beta closes, Launch review</p></div>'
P_LIST = (f'<div class="mb two"><div style="padding:0">{gh("Todo", 2)}{tr("td", "#33", "Write the copy", slots=False)}{gh("Backlog", 1)}{tr("bk", "#34", "Record the demo", slots=False)}</div>'
          f'<div class="sp"><div class="t">Launch</div>{kv("State", "Active")}{kv("Target", "Fri 18 Dec")}<div class="h">Goal</div><div>The spring release: the export fixed.</div></div></div>')

# ── Decision 4: how the week says how it is going ──────────────────────────────────────────────

DAYS = [("Mon", "2 done", ""), ("Tue", "1 done", ""), ("Wed", "1 done", ""), ("Thu", "1 done", ""), ("Fri", "2 today", "now"), ("Sat", "", ""), ("Sun", "", "")]
W_ROWS = gh("Today", 2) + tr("ip", "#31", "Interview customers", slots=False) + tr("td", "#33", "Write the copy", slots=False)
W_COUNT = f'<div class="hd"><b>This week</b><span class="bar"><i style="width:55.5%"></i></span><span class="soft">5 of 9 done</span></div>{W_ROWS}'
W_DAYS = ('<div class="hd"><b>This week</b></div><div class="days">'
          + "".join(f'<div class="dy {c}"><b>{d}</b><span>{n}</span></div>' for d, n, c in DAYS) + f"</div>{W_ROWS}")
W_PLAIN = f'<div class="hd"><b>This week</b><span class="soft">30 Nov to 6 Dec</span></div>{W_ROWS}'

H = []
A = H.append
A(f'<title>AnyDag Tasks Screens</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n'
  f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">\n<style>\n{CSS}</style>\n')
A('<div class="wrap">')
A('<p class="meta">AnyDag design refresh · issue #652 · the task module, depth T5 · 4 December 2026</p><h1>The task screens, in grey</h1>')
A('<p class="lede">The agreed model and places, drawn inside the agreed shell at 0.72 of their pixels, with no hue. Friday 4 December, in the development vault. Keys, drag and capture are the next depth.</p>')

A('<h2>What the earlier depths already settle</h2>')
A('<div class="scroll"><table><tr><th>Rule</th><th>On these screens</th></tr>'
  '<tr><td>One list row (4.0, 5.1)</td><td>36 px: the state mark, the number, the title, then quiet facts at the right. A group is a filled band with a count. Heavy means current or needs you, so <i>Overdue</i> and <i>Waiting for you</i> are heavy and nothing else is.</td></tr>'
  '<tr><td>The property line (4.2, 5.3)</td><td>A task and a project carry one line of quiet words under the title, the state mark in front. Each word is a control. Details holds every property.</td></tr>'
  '<tr><td>One header (3.2)</td><td>Where you are, then Display, the main action, More. A place has no title inside the page.</td></tr>'
  '<tr><td>Seven states, seven marks (T2.2)</td><td>Dotted for Inbox, dashed for Backlog, open for Todo, half for In progress, three quarters for In review, full for Done, struck for Cancelled. Shape only.</td></tr>'
  '<tr><td>Finished is quiet</td><td>A done row keeps its place in the week and loses its weight. Done and Cancelled fold to a heading in All tasks.</td></tr></table></div>')

A('<h2>1. This week</h2><p>Where the module opens. The plan, then what is finished, so the week shows what it was worth.</p>')
A(S.pair(frame(1440, "This week", WEEK_HD, week(), "This week at 1440: Today with two tasks, Left this week with two, then five done."),
         frame(390, "This week", '<b>This week</b><span class="soft">5 of 9</span>' + G + BTN("New", True), week(), "This week at 390: the same bands, a row keeping its mark, number, title and date."),
         "1440 px. Today is what was picked this morning. <i>Pull from Todo</i> is the last row of what is left. A done row says the day it was finished.",
         "390 px. The row keeps the date slot and drops project and priority."))

A('<h2>2. A task, beside the list</h2><p>T4.2: the page splits. The list keeps the mark, the number and the title; the task is read at the reading column.</p>')
A(S.pair(frame(1440, "This week", WEEK_HD, f'<div class="split">{week(False, "#31")}{TASK}</div>', "A task open beside the week: the list narrowed at the left, the task with its property line, check items, sub-tasks and log."),
         frame(390, "This week", '<span class="soft">This week</span><span class="soft">/</span><b>#31</b>' + G + '<span class="soft">1 of 4</span>', TASK, "The task as its own page at 390.", tab="#31"),
         "1440 px. The property line is the agreed one: mark, then words. Sub-tasks are rows; the log is the last section, with a field to add a line.",
         "390 px, and any page under about 900 px: the task is a page, with its place in the list in the header."))

A('<h2>3. All tasks</h2><p>The tracker. What needs you is first: work that came back, then work under way, then what is next.</p>')
A(S.pair(frame(1440, "All tasks", ALL_HD, ALL, "All tasks at 1440, grouped by state: In review, In progress, Todo, Backlog."), "",
         "1440 px. Three slots at the right keep their place: project, priority, date. Overdue is first in its band. Backlog runs on below the picture, then Done and Cancelled, each folded to its heading.", ""))

A('<h2>4. The same tasks, as a board</h2><p>T4.4: Display offers List or Board. A column is a state; an empty or finished-long-ago column folds to its mark and count.</p>')
A(S.pair(frame(1440, "All tasks", ALL_HD, BOARD, "All tasks as a board: Inbox folded, Backlog, Todo, In progress, In review, Done, and Cancelled folded."), "",
         "1440 px. A card is the number, the title and one line of facts. A long column ends with how many more it holds.", ""))

A('<h2>5. A project</h2><p>T3.3: a goal, a state, a target date, milestones. Its page is the reading column: what it is for, then its tasks under their milestones.</p>')
A(S.pair(frame(1440, "Launch", PROJECT_HD, PROJECT, "The Launch project: its property line with progress, its goal, then two milestones with their tasks."), "",
         "1440 px. The text above the milestones is the project's file. The rows below it are drawn by the app from the tasks that name the project.", ""))

A('<h2>6. Inbox and Projects</h2>')
A('<div class="grid two">')
A(mini("Inbox", False, INBOX, "A captured task waits for one decision. The row under the pointer or the keys offers the four answers; each is one key at depth T6."))
A(mini("Projects", False, PROJECTS, "A row is a project: its state, its target date and how far along it is."))
A("</div>")

A('<h2>Decision 1: what a row carries at the right</h2><p>Depth 4 agreed quiet facts at the right. How they are set is open.</p><div class="grid one">')
A(mini("A. Slots that keep their place", True, R_SLOTS, "<p>Project, priority and date each have a fixed slot, filled or empty, so the eye runs down a column.</p><p class='soft'>GitHub Projects' table and Linear's list. Empty slots leave gaps in a sparse list.</p>", True))
A(mini("B. A run of words", False, R_WORDS, "<p>The facts a task has, as one phrase, set flush right. As depth 4 drew it.</p><p class='soft'>The tightest. Dates do not line up, so finding what is due means reading every row.</p>", True))
A(mini("C. Two lines", False, R_TWO, "<p>The title, and under it the number and the facts.</p><p class='soft'>GitHub Issues' list. Long titles get the whole width. A row is 52 px, so a third fewer tasks are in view, and it breaks the one row size of 5.1.</p>", True))
A("</div>")

A('<h2>Decision 2: where the sub-tasks and the log sit in a task</h2><div class="grid three">')
A(mini("A. One column, in the file's order", True, T_COLUMN, "<p>The description, the sub-tasks, then the log, as the file has them.</p><p class='soft'>GitHub's issue page. One scroll and nothing hidden. A long log makes a long page.</p>"))
A(mini("B. The log behind a switch", False, T_SWITCH, "<p>The header switches between the task and its log.</p><p class='soft'>A short page. What an agent did is one click away, and the count has to say something happened.</p>"))
A(mini("C. The log in Details", False, T_PANEL, "<p>The log is a section of the Details panel.</p><p class='soft'>The page is the description only. The log shows only while Details is open, and never beside the Assistant (3.1).</p>"))
A("</div>")

A('<h2>Decision 3: a project\'s page</h2><div class="grid three">')
A(mini("A. One page", True, P_ONE, "<p>The goal, then the tasks under their milestones, in one reading column. As drawn in 5.</p><p class='soft'>A project of forty tasks is a long page; Display can fold finished milestones.</p>"))
A(mini("B. Overview and Tasks", False, P_TABS, "<p>Two views in the header: the goal and milestones, and the tasks as a full list or board.</p><p class='soft'>Linear's project. The list gets the whole width. The goal and the work are never seen together.</p>"))
A(mini("C. The list, with the goal in Details", False, P_LIST, "<p>A project is a filtered list; its goal, state and target are in the side panel.</p><p class='soft'>The least to build. A project has no page of its own, so nothing says what it is for unless the panel is open.</p>"))
A("</div>")

A('<h2>Decision 4: how the week says how it is going</h2><div class="grid three">')
A(mini("A. A count and a bar", True, W_COUNT, "<p>The header says <i>5 of 9 done</i> beside a bar. As drawn in 1.</p><p class='soft'>Quiet, one line, no new control.</p>"))
A(mini("B. The seven days", False, W_DAYS, "<p>A strip of the week's days under the header: what was finished on each, today filled. A task dropped on a day is picked for it.</p><p class='soft'>Shows the shape of the week and plans ahead. 36 px more before the first row, and a second way to pick a day.</p>"))
A(mini("C. Nothing", False, W_PLAIN, "<p>The dates, and the bands say the rest.</p><p class='soft'>The least. How much of the promise is kept is a sum to do by eye.</p>"))
A("</div>")

A('<div class="ask"><h3 style="margin-top:0">What is asked</h3><ol>'
  '<li><b>What a row carries at the right.</b> Slots that keep their place; a run of words; or two lines. Recommended: <b>slots</b>.</li>'
  '<li><b>Where the sub-tasks and the log sit.</b> One column in the file\'s order; the log behind a switch; or the log in Details. Recommended: <b>one column</b>.</li>'
  '<li><b>A project\'s page.</b> One page; Overview and Tasks; or the list with the goal in Details. Recommended: <b>one page</b>.</li>'
  '<li><b>How the week says how it is going.</b> A count and a bar; the seven days; or nothing. Recommended: <b>a count and a bar</b>.</li></ol></div>')
A("</div>")

(HERE / "screens.html").write_text("\n".join(H))
print("wrote", HERE / "screens.html", sum(len(x) for x in H) // 1024, "KB")
