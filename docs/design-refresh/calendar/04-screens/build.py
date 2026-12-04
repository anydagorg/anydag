#!/usr/bin/env python3
"""The calendar, depth C4 (#652): the screens in grey. Writes screens.html beside itself.

Run with no arguments. The window is depth 4's and the task marks and small frames are depth T5's
(../../tasks/05-screens/build.py, which brings ../../04-screens/build.py), drawn at 0.72 of their pixels;
screens.css here adds what the calendar needs: a day's column, the hours, the month and the days down a page.
Greyscale only.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("screens5", HERE.parent.parent / "tasks" / "05-screens" / "build.py")
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)
S = P.S
CSS = P.CSS + (HERE / "screens.css").read_text()
G, BTN, kv, st, mini, REC = P.G, P.BTN, P.kv, P.st, P.mini, P.REC

NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
NUMS = [30, 1, 2, 3, 4, 5, 6]
TODAY, NOW = 4, 11.6


def E(label, start, hours, name, fact="", out=False, ind=0, one=False):
    return {"label": label, "start": start, "hours": hours, "name": name, "fact": fact, "out": out, "ind": ind, "one": one}


# The week of 30 November 2026, as the vault holds it. The tasks are This week's, as depth T5 drew them.
EVENTS = [
    [E("14:00", 14, 0.5, "Call the accountant", "30 min")],
    [E("13:00", 13, 1, "1:1 with Omar", "Work, kept")],
    [E("09:30", 9.5, 1, "Design review", "1 h")],
    [E("19:30", 19.5, 1.5, "Dinner with Sam", "to 21:00")],
    [E("09:00", 9, 0.25, "Standup", "Work", out=True), E("10:00", 10, 0.75, "Customer call, Acme", "45 min", one=True),
     E("10:30", 10.5, 0.75, "Customer call, Globex", "45 min", ind=16, one=True), E("16:30", 16.5, 0.75, "Dentist", "12 Rue Tarik Ibn Ziad"),
     E("17:30", 17.5, 0.5, "Weekly review", "Every week")],
    [E("11:00", 11, 1.5, "Brunch with Leila", "Family", out=True)],
    [],
]
TASKS = [
    [("dn", "#21", "Choose the date", "Launch"), ("dn", "#25", "Answer the beta sign-ups", "Site")],
    [("dn", "#26", "Pay the hosting invoice", "")],
    [("dn", "#22", "Set up the status page", "Site")],
    [("dn", "#24", "Book the room", "Launch")],
    [("ip", "#31", "Interview customers", "Launch"), ("td", "#33", "Write the copy", "Launch")],
    [], [],
]
MARKS = {1: [("Due", "#29 Fix the export", "Overdue")]}
NOTES = {0: 2, 2: 1, 4: 3}
NO_DAY = [("td", "#29", "Fix the export", "Overdue, Tue 1 Dec"), ("td", "#35", "Reply to beta feedback", "")]
NEXT = [("", "4 tasks"), ("Wed 9", "Beta closes, Launch"), ("Wed 9 to Fri 11", "Offsite in Lisbon"), ("Sat 12", "Due #27 Renew the domain")]


def over(day, e):
    """Whether an event is already past, on Friday 4 December at 11:36."""
    return day < TODAY or (day == TODAY and e["start"] + e["hours"] <= NOW)


def seg(items, cur):
    return '<span class="seg">' + "".join(f'<span class="{"on" if x == cur else ""}">{x}</span>' for x in items) + "</span>"


def head(title, cur, count=True, layout=""):
    how = '<span class="bar"><i style="width:55.5%"></i></span><span class="soft">5 of 9 done</span>' if count else ""
    lay = f'<span class="soft">{layout}</span>' if layout else ""
    return f'<b>{title}</b>{S.IC}{S.IC}{BTN("Today")}{how}{G}{lay}{seg(["Day", "Week", "Month"], cur)}{BTN("Display")}{BTN("New event", True)}'


def frame(w, hd, body, label, tab="Calendar"):
    out = P.frame(w, "Calendar", hd, body, label, tab=tab)
    return out.replace(S.row("Calendar"), S.row("Calendar", cur=tab == "Calendar"))


# ── A day's rows, in a column ──────────────────────────────────────────────────────────────────

def c_ev(day, e, quiet=True):
    cls = (" out" if e["out"] else "") + (" past" if quiet and over(day, e) else "")
    return f'<div class="cr{cls}"><span class="tm">{e["label"]}</span> {e["name"]}</div>'


def c_tk(state, num, name, warn=""):
    w = f'<span class="w">{warn}</span>' if warn else ""
    return f'<div class="cr{" fin" if state == "dn" else ""}">{st(state)} <span class="num">{num}</span> {name}{w}</div>'


def c_mk(kind, name, warn=""):
    return f'<div class="cr mk"><b>{kind}</b> {name}{f"<span class=w>{warn}</span>" if warn else ""}</div>'


def notes(day):
    return f"{NOTES[day]} note{'' if NOTES[day] == 1 else 's'} made"


def rows(day, quiet=True):
    out = [c_mk(*m) for m in MARKS.get(day, [])] + [c_ev(day, e, quiet) for e in EVENTS[day]]
    if EVENTS[day] and TASKS[day]:
        out.append('<div class="sepr"></div>')
    out += [c_tk(s, n, t) for s, n, t, _ in TASKS[day]]
    if NOTES.get(day):
        out.append(f'<div class="cr nt">{notes(day)}</div>')
    return "".join(out) or '<div class="cr nt">Nothing yet</div>'


def dh(day, quiet=True):
    cls = " now" if day == TODAY else (" past" if quiet and day < TODAY else "")
    return f'<div class="dh{cls}">{NAMES[day]} <b>{NUMS[day]}</b></div>'


def col(day, quiet=True):
    cls = " now" if day == TODAY else ""
    return f'<div class="dc{cls}">{dh(day, quiet)}{rows(day, quiet)}</div>'


def lane(today=False, nxt=True):
    out = ""
    if today:
        out += '<div class="lh">Picked for today <span>2</span></div>' + "".join(c_tk(s, n, t) for s, n, t, _ in TASKS[TODAY]) + '<div class="cr nt">3 notes made</div>'
    out += '<div class="lh">This week, no day yet <span>2</span></div>' + "".join(c_tk(*t) for t in NO_DAY)
    out += '<div class="cr pull"><span>Pull from Todo</span><span>6 waiting</span></div>'
    if nxt:
        out += '<div class="push"></div><div class="nx"><div class="lh">Next week</div>' + "".join(
            f'<div class="cr">{f"<span class=tm>{d}</span>" if d else ""}{t}</div>' for d, t in NEXT) + "</div>"
    return f'<div class="ln">{out}</div>'


WEEK_LIST = f'<div class="cg">{lane()}<div class="wkl">' + "".join(col(d) for d in range(7)) + "</div></div>"


# ── The hours ──────────────────────────────────────────────────────────────────────────────────

def block(day, e, h0, px, facts=False):
    top, height = (e["start"] - h0) * px, max(e["hours"] * px - 1, 14)
    cls = (" out" if e["out"] else "") + (" past" if over(day, e) else "") + (" one" if height < 27 or e["one"] else "")
    left = f"left:{e['ind'] + 2}px;" if e["ind"] else ""
    fact = f'<span class="fc">{e["fact"]}</span>' if facts else ""
    return f'<div class="eb{cls}" style="top:{top:.0f}px;height:{height:.0f}px;{left}"><span class="tm">{e["label"]}</span>{e["name"]}{fact}</div>'


def strip_cell(day, tasks=True):
    out = [f'<span class="hc mk"><b>{k}</b> {n}</span>' for k, n, _ in MARKS.get(day, [])]
    if tasks:
        out += [f'<span class="hc{" fin" if s == "dn" else ""}">{st(s)}{t}</span>' for s, _, t, _ in TASKS[day]]
    return "<div>" + "".join(out) + "</div>"


def hours(days, h0=9, h1=21, px=38, strip=True, heads=True, tasks=True, now=True, shift=0, fold=None):
    """Days in hours: their headings, a strip of marks and tasks, then the events at their times."""
    n = len(days)
    gut = "".join(f'<span style="top:{(h - h0) * px - 6}px">{h:02d}:00</span>' for h in range(h0 + 1, h1))
    out = f'<div class="hrs" style="--n:{n};--px:{px}px">'
    if heads:
        out += '<div class="hh"><span></span>' + "".join(dh(d) for d in days) + "</div>"
    if strip:
        out += '<div class="hs"><span class="gt"></span>' + "".join(strip_cell(d, tasks) for d in days) + "</div>"
    if fold:
        out += '<div class="hf"><span class="gt">Earlier</span>' + "".join(f"<div>{fold[0].get(d, '')}</div>" for d in days) + "</div>"
    body = f'<div class="hb" style="height:{(h1 - h0) * px}px;margin-top:-{shift}px"><div class="gt">{gut}</div>'
    for d in days:
        line = f'<i class="nowl" style="top:{(NOW - h0) * px:.0f}px"></i>' if now and d == TODAY else ""
        body += "<div>" + "".join(block(d, e, h0, px, n == 1) for e in EVENTS[d] if h0 <= e["start"] < h1) + line + "</div>"
    out += f'<div class="vp">{body}</div></div>'
    if fold:
        out += '<div class="hf"><span class="gt">Later</span>' + "".join(f"<div>{fold[1].get(d, '')}</div>" for d in days) + "</div>"
    return out + "</div>"


WEEK_HOURS = f'<div class="cg">{lane()}{hours(range(7))}</div>'
DAY_HOURS = f'<div class="cg day">{lane(today=True)}{hours([TODAY], px=40, strip=False, heads=False)}</div>'


# ── Days down a page, and one day as a list ────────────────────────────────────────────────────

def b_ev(day, e):
    cls = (" out" if e["out"] else "") + (" past" if over(day, e) else "")
    return f'<div class="br{cls}"><span class="tm">{e["label"]}</span><span class="nm">{e["name"]}</span><span class="f">{e["fact"]}</span></div>'


def b_tk(state, num, name, fact=""):
    return (f'<div class="br{" fin" if state == "dn" else ""}">{st(state)}<span class="nm"><span class="num">{num}</span>{name}</span>'
            f'<span class="f">{fact}</span></div>')


def b_rows(day):
    out = [f'<div class="br mk"><b>{k}</b><span class="nm">{n}</span><span class="f w">{w}</span></div>' for k, n, w in MARKS.get(day, [])]
    out += [b_ev(day, e) for e in EVENTS[day]] + [b_tk(*t) for t in TASKS[day]]
    if NOTES.get(day):
        out.append(f'<div class="br nt"><span></span><span class="nm">{notes(day)}</span><span></span></div>')
    return "".join(out) or '<div class="br nt"><span></span><span class="nm">Nothing yet</span><span></span></div>'


def band(day):
    today = "<span>Today</span>" if day == TODAY else ""
    return f'<div class="band{" now" if day == TODAY else ""}"><div class="bh">{NAMES[day]} <b>{NUMS[day]}</b>{today}</div><div>{b_rows(day)}</div></div>'


BANDS = '<div class="bands">' + "".join(band(d) for d in (4, 5, 6)) + "</div>"
WEEK_1024 = f'<div class="cg">{lane()}{BANDS}</div>'
DAY_LIST = f'<div class="cg">{lane()}<div class="doc"><div class="col">{b_rows(TODAY)}</div></div></div>'

# ── The month ──────────────────────────────────────────────────────────────────────────────────

WEEKS = [("This week", '<span class="bar"><i style="width:55.5%"></i></span><span>5 of 9 done</span>'), ("7 to 13 Dec", "<span>4 tasks</span>"),
         ("14 to 20 Dec", "<span>2 tasks</span>"), ("21 to 27 Dec", "<span>No tasks yet</span>"), ("28 Dec to 3 Jan", "<span>No tasks yet</span>")]
MONTH_NUMS = [[30, 1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13], [14, 15, 16, 17, 18, 19, 20], [21, 22, 23, 24, 25, 26, 27], [28, 29, 30, 31, 1, 2, 3]]


def L(time, name, cls=""):
    return f'<span class="ml {cls}">{f"<span class=tm>{time}</span>" if time else ""}{name}</span>'


K = lambda name: L("", name, "mk")
REVIEW, STANDUP = L("17:30", "Weekly review"), L("09:00", "Standup", "out")
CELLS = {
    (0, 0): [L("14:00", "Call the accountant", "past")], (0, 1): [K("Due #29 Fix the export"), L("13:00", "1:1 with Omar", "past")],
    (0, 2): [L("09:30", "Design review", "past")], (0, 3): [L("19:30", "Dinner with Sam", "past")],
    (0, 4): [L("09:00", "Standup", "out past"), L("10:00", "Customer call, Acme", "past"), L("10:30", "Customer call, Globex", "past"), L("", "2 more", "more")],
    (0, 5): [L("11:00", "Brunch with Leila", "out")],
    (1, 2): [L("", "Offsite in Lisbon", "sp a"), K("Beta closes, Launch")], (1, 3): [L("", "&nbsp;", "sp b")], (1, 4): [L("", "&nbsp;", "sp c"), STANDUP, REVIEW],
    (1, 5): [K("Due #27 Renew the domain")], (2, 3): [K("Launch review, Launch")], (2, 4): [K("Target, Launch"), STANDUP, REVIEW],
    (4, 4): [REVIEW],
}


def month():
    out = '<div class="mon"><span class="mh"></span>' + "".join(f'<span class="mh">{n}</span>' for n in NAMES)
    for w, (title, how) in enumerate(WEEKS):
        out += f'<div class="wc"><b>{title}</b>{how}</div>'
        for d in range(7):
            cls = (" now" if (w, d) == (0, TODAY) else "") + (" off" if (w == 0 and d == 0) or (w == 4 and d > 3) else "")
            out += f'<div class="md{cls}"><i>{MONTH_NUMS[w][d]}</i>{"".join(CELLS.get((w, d), []))}</div>'
    return out + "</div>"


def phone_month():
    dots = {(0, 0): "e", (0, 1): "ke", (0, 2): "e", (0, 3): "e", (0, 4): "eee", (0, 5): "e", (1, 2): "ke", (1, 3): "e", (1, 4): "eee", (1, 5): "k", (2, 3): "k", (2, 4): "kee", (4, 4): "e"}
    out = '<div class="pm">' + "".join(f'<span class="wd">{n[0]}</span>' for n in NAMES)
    for w in range(5):
        for d in range(7):
            cls = (" now sel" if (w, d) == (0, TODAY) else "") + (" off" if (w == 0 and d == 0) or (w == 4 and d > 3) else "")
            marks = "".join(f'<b class="{c}"></b>' for c in dots.get((w, d), ""))
            out += f'<span class="c{cls}"><i>{MONTH_NUMS[w][d]}</i><u>{marks}</u></span>'
    out += '</div><div class="bands"><div class="band solo"><div class="bh"><b>Fri 4 Dec</b><span>Today</span></div><div>' + b_rows(TODAY) + "</div></div>"
    return out + '<div class="br wkline"><span></span><span class="nm">This week</span><span class="f">5 of 9 done, 2 with no day</span></div></div>'


# ── An event, and Display ──────────────────────────────────────────────────────────────────────

EVENT = ('<div class="mb"><div class="ti sm">Dentist</div><div class="pl">Fri 4 Dec, 16:30 to 17:15 · 12 Rue Tarik Ibn Ziad · Reminder 30 min before</div>'
         "<p>Bring the X-rays.</p></div>")
SERIES = ('<div class="mb"><div class="ti sm">Weekly review</div><div class="pl">Fridays, 17:30 to 18:00 · Every week until 26 Mar 2027 · Not on 25 Dec</div>'
          "<p>What moved, what slipped, what next week holds.</p></div>")
OUTSIDE = ('<div class="mb"><div class="ti sm">Standup</div><div class="pl">Fri 4 Dec, 09:00 to 09:15 · Work · read at 11:20</div>'
           f'<p class="soft">From another calendar. It cannot be moved or renamed here.</p><div class="btns">{BTN("Keep in the vault")}</div></div>')
DISPLAY = ('<div class="mb kvs"><div class="h">Layout</div>' + kv("A week", "List") + kv("A day", "Hours")
           + '<div class="h">Show</div>' + kv("Tasks", "On") + kv("Notes made", "On") + kv("Work", "On, read at 11:20") + kv("Family", "On, read at 11:20")
           + kv("Project", "Any") + kv("Tag", "Any") + '<div class="h">Add a calendar</div></div>')

# ── Decision 1: the days already past ──────────────────────────────────────────────────────────

D1_QUIET = '<div class="wkl">' + "".join(col(d) for d in range(7)) + "</div>"
D1_SAME = '<div class="wkl">' + "".join(col(d, quiet=False) for d in range(7)) + "</div>"
FOLDED = [("Mon 30", "2 done"), ("Tue 1", "1 done"), ("Wed 2", "1 done"), ("Thu 3", "1 done")]
D1_FOLD = ('<div class="wkl fold">' + "".join(f'<div class="dc fd"><span>{n}</span><span>{c}</span></div>' for n, c in FOLDED)
           + "".join(col(d) for d in (4, 5, 6)) + "</div>")

# ── Decision 2: which hours are drawn ──────────────────────────────────────────────────────────

H_NEED = hours([3, 4], 9, 21, 26, strip=False)
H_ALL = hours([3, 4], 0, 24, 26, strip=False, shift=7 * 26).replace('class="vp"', 'class="vp" style="height:312px"') + '<i class="thumb"></i>'
H_FOLD = hours([3, 4], 9, 19, 26, strip=False, fold=({}, {3: "19:30 Dinner with Sam"}))

# ── Decision 3: what is coming, past Sunday ────────────────────────────────────────────────────

N_NONE = lane(nxt=False)
N_FOOT = lane()
COMING = [("Fri 4", "Today", [b_ev(4, EVENTS[4][3]), b_ev(4, EVENTS[4][4])]), ("Sat 5", "", [b_ev(5, EVENTS[5][0])]),
          ("Wed 9", "", ['<div class="br mk"><b>Milestone</b><span class="nm">Beta closes</span><span class="f">Launch</span></div>',
                         '<div class="br"><span class="tm"></span><span class="nm">Offsite in Lisbon</span><span class="f">to Fri 11</span></div>']),
          ("Sat 12", "", ['<div class="br mk"><b>Due</b><span class="nm">#27 Renew the domain</span><span class="f"></span></div>'])]
N_LIST = (f'<div class="hd">{seg(["Day", "Week", "Month", "Coming"], "Coming")}</div><div class="bands">' + "".join(
    f'<div class="band{" now" if t else ""}"><div class="bh">{d.split()[0]} <b>{d.split()[1]}</b>{f"<span>{t}</span>" if t else ""}</div><div>{"".join(r)}</div></div>'
    for d, t, r in COMING) + "</div>")

H = []
A = H.append
A(f'<title>AnyDag Calendar Screens</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n'
  f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">\n<style>\n{CSS}</style>\n')
A('<div class="wrap">')
A('<p class="meta">AnyDag design refresh · issue #652 · the calendar, depth C4 · 4 December 2026</p><h1>The calendar screens, in grey</h1>')
A('<p class="lede">The agreed ranges and layouts, drawn inside the agreed shell at 0.72 of their pixels, with no hue. Friday 4 December at 11:36, in the development vault. Making, moving and opening are the next depth.</p>')

A('<h2>What the earlier depths already settle</h2>')
A('<div class="scroll"><table><tr><th>Rule</th><th>On these screens</th></tr>'
  '<tr><td>A day is a list (C1.1, C2.0)</td><td>Its marks, then its events by time, then the tasks picked for it, then how many notes were made. In a column a row leads with its time or its state mark and the name wraps under it.</td></tr>'
  '<tr><td>Told by shape (C2.0, T5.0)</td><td>A mark is outlined. An event from another calendar is dashed and quiet. A task carries its state mark. <i>Overdue</i> is heavy and nothing else is.</td></tr>'
  '<tr><td>One header (3.2, C3.0)</td><td>The range, two arrows and Today; how the week is going (T5.4); then Day, Week and Month, Display, New event.</td></tr>'
  '<tr><td>Today is a filled disc (depth 4)</td><td>On its number, in every range. The line of now is drawn on today only.</td></tr>'
  '<tr><td>Finished is quiet (T5.0)</td><td>A done task keeps its day and loses its weight.</td></tr></table></div>')

A('<h2>1. A week, as a list</h2><p>Where the calendar opens (C3.0). Seven columns (C3.1), with the plan at the side.</p>')
A(S.pair(frame(1440, head("30 Nov to 6 Dec", "Week"), WEEK_LIST, "A week as a list at 1440: the plan's side, then seven columns of events and tasks, Friday marked as today."),
         frame(390, '<b>30 Nov to 6 Dec</b>' + G + BTN("Week") + BTN("Plan 2") + BTN("New", True), BANDS, "A week at 390: the days down the page, from today."),
         "1440 px. A column is about 140 px. The side holds the week's tasks with no day, <i>Pull from Todo</i>, and at its foot what next week already holds. A hairline parts a day's events from its tasks.",
         "390 px. The days down the page, opened at today; earlier days are above. The range is a menu, and the plan's side is a sheet."))

A('<h2>2. A week, in hours</h2><p>C3.2: Display offers List or Hours. The same side; a strip holds each day\'s marks and tasks; the events sit at their times.</p>')
A(S.pair(frame(1440, head("30 Nov to 6 Dec", "Week", layout="Hours"), WEEK_HOURS, "A week in hours at 1440: a strip of marks and tasks above the events at their times, from 09:00 to 21:00."), "",
         "1440 px. The hours run from the first event to the last. Two events that overlap are drawn one over the other, the later one set in, so both names stay readable.", ""))

A('<h2>3. A day</h2><p>In hours, the side adds what was picked for the day, so the page is only time. As a list, the day is the reading column.</p>')
A(S.pair(frame(1440, head("Fri 4 Dec", "Day", layout="Hours"), DAY_HOURS, "A day in hours at 1440: the plan at the side with the tasks picked for today, and the day's five events at their times."),
         frame(1024, head("Fri 4 Dec", "Day", count=False), DAY_LIST, "A day as a list at 1024: marks, events, tasks and the notes' count in the reading column."),
         "1440 px, Hours. An event shows its place when it has the room.",
         "1024 px, List. A row is the time, the name and one fact at the right: how long, where, or which calendar."))

A('<h2>4. A month</h2><p>C3.3: days hold what is fixed, and each week begins with what it holds.</p>')
A(S.pair(frame(1440, head("December 2026", "Month", count=False), month(), "A month at 1440: each row begins with the week and its count of tasks; days hold marks and events."),
         frame(390, '<b>December 2026</b>' + G + BTN("Month") + BTN("New", True), phone_month(), "A month at 390: a grid of dots, then the chosen day's list."),
         "1440 px. An event that spans days is one band across them. A day shows three lines, then how many more.",
         "390 px. A dot is an event and a square is a mark. Under the grid, the chosen day, then its week in one line."))

A('<h2>5. A week, when the window is narrow</h2><p>C3.1: under about 1100 px the columns become days down the page.</p>')
A(S.pair(frame(1024, head("30 Nov to 6 Dec", "Week", count=False), WEEK_1024, "A week at 1024: the plan's side, then the days down the page from today."), "",
         "1024 px. The page opens at today, with the earlier days above it. With Details or the Assistant open, 1440 px does the same.", ""))

A('<h2>6. An event, and Display</h2>')
A('<div class="grid two">')
A(mini("An event", False, EVENT, "An event is a file, so it opens as a page: its title, one line of quiet words that are each a control, then its text. More holds <i>Turn into</i> (T3)."))
A(mini("One that repeats", False, SERIES, "The line says the rule in words (C2.1) and the dates it skips."))
A(mini("One from another calendar", False, OUTSIDE, "Not a file, so not a page: a card where it was pressed. <i>Keep in the vault</i> makes the note tied to it (C2.4)."))
A(mini("Display", False, DISPLAY, "The layout of each range, what is shown, each outside calendar by its name and when it was last read."))
A("</div>")

A('<h2>Decision 1: the days already past</h2><p>On a Friday, four of the seven columns are over.</p><div class="grid one">')
A(mini("A. They stay, and go quiet", True, D1_QUIET, "<p>An event that is over loses its weight, as a finished task does. The week still shows what it held.</p><p class='soft'>Things and Linear quieten what is done. Four of seven columns hold little that is still to come.</p>", True))
A(mini("B. They stay as they were", False, D1_SAME, "<p>Past and coming events are drawn alike; only the tasks say what is done.</p><p class='soft'>As the calendar ships, and as most calendars do. The eye has to find today before it reads anything.</p>", True))
A(mini("C. They fold", False, D1_FOLD, "<p>A day that is over folds to its name and what was finished, and the days left take the room.</p><p class='soft'>Names fit on one line. A day changes place and width through the week, and dropping a thing back on Tuesday means unfolding it.</p>", True))
A("</div>")

A('<h2>Decision 2: which hours are drawn</h2><p>Finding 1: most of a week in hours is empty. Thursday and Friday, in each.</p><div class="grid three">')
A(mini("A. The hours the range needs", True, H_NEED, "<p>From the first event to the last, never less than 09:00 to 18:00, fitted to the window. No scroll and no setting.</p><p class='soft'>An hour is not the same height every week, and one late dinner makes every hour shorter.</p>"))
A(mini("B. All twenty-four", False, H_ALL, "<p>The whole day, scrolled to now. As it ships, and as Notion Calendar does.</p><p class='soft'>An hour is always the same height. Dinner at 19:30 is below the window until it is scrolled to.</p>"))
A(mini("C. A working day, the rest folded", False, H_FOLD, "<p>09:00 to 19:00, with what is earlier or later as a line of words above or below.</p><p class='soft'>Steady and compact. An evening is never a block, and an event cannot be pulled past the fold.</p>"))
A("</div>")

A('<h2>Decision 3: what is coming, past Sunday</h2><p>A week ends on Sunday, so on a Friday little of what is coming is on the page. C3 named a list of what is coming and did not draw one.</p><div class="grid three">')
A(mini("A. Nothing more", False, N_NONE, "<p>The arrows and the month answer.</p><p class='soft'>The least. On Friday afternoon the milestone on Wednesday is one press away, not in view.</p>"))
A(mini("B. Next week, at the foot of the side", True, N_FOOT, "<p>The side ends with what next week already holds: its count of tasks and its marks. It opens next week.</p><p class='soft'>A few lines, where the plan is read. It says what is fixed, not the whole week.</p>"))
A(mini("C. A fourth range, Coming", False, N_LIST, "<p>A list of the days from today on, as Things' Upcoming.</p><p class='soft'>A full answer. A fourth entry in the switch, and on a phone it is nearly the week.</p>"))
A("</div>")

A('<div class="ask"><h3 style="margin-top:0">What is asked</h3><ol>'
  '<li><b>The days already past.</b> They stay and go quiet; they stay as they were; or they fold. Recommended: <b>quiet</b>.</li>'
  '<li><b>Which hours are drawn.</b> The hours the range needs; all twenty-four; or a working day with the rest folded. Recommended: <b>the hours the range needs</b>.</li>'
  '<li><b>What is coming, past Sunday.</b> Nothing more; next week at the foot of the side; or a fourth range. Recommended: <b>next week at the foot of the side</b>.</li></ol></div>')
A("</div>")

if __name__ == "__main__":
    (HERE / "screens.html").write_text("\n".join(H))
    print("wrote", HERE / "screens.html", sum(len(x) for x in H) // 1024, "KB")
