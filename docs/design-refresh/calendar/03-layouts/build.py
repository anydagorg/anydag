#!/usr/bin/env python3
"""The calendar, depth C3 (#652): writes layouts.html beside itself.

Run with no arguments. It reuses depth C1's week sketches (../01-brief/build.py) and depth C2's
day list (../02-model/build.py); layouts.css adds the days down a page, the day and the month.
Greyscale only.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


B = load("brief", HERE.parent / "01-brief" / "build.py")
M = load("model", HERE.parent / "02-model" / "build.py")
CSS = M.CSS + (HERE / "layouts.css").read_text()
REC = B.REC
ev, tk, mk = M.ev, M.tk, M.mk


def head(title, rng, cur, extra=""):
    return (f'<b>{title}</b><span class="q">{rng}</span>{extra}<span class="g"></span><span class="q">Today</span>'
            f'{B.switch("Day", "Week", "Month", cur=cur)}<span class="q">Display</span><span class="pb">New event</span>')


BAR = '<span class="pg"><i></i></span><span class="q">5 of 9 done</span>'
LANE = ('<div class="ln"><div class="lh">This week, no day yet <span class="n">2</span></div>'
        + B.t("td", "#29", "Fix the export", warn="Overdue, Tue 1 Dec") + B.t("td", "#35", "Reply to beta feedback")
        + '<div class="pull">Pull from Todo <span class="n">6 waiting</span></div></div>')

# What each day of the week holds, as rows of a list: (day name, number, rows, today).
done = lambda num, name: tk("dn", num, name, cls="fin")
WEEK = [
    ("Mon", 30, [ev("14:00", "Call the accountant"), done("#22", "Set up the status page")]),
    ("Tue", 1, [mk("Due", "#29 Fix the export", "<b>Overdue</b>"), done("#21", "Draft the survey")]),
    ("Wed", 2, [ev("09:30", "Design review", "1 h"), done("#23", "Pick five customers")]),
    ("Thu", 3, [ev("19:30", "Dinner with Sam"), done("#20", "Send the invites"), done("#24", "Book the room")]),
    ("Fri", 4, [ev("09:00", "Standup", "Work", "out"), ev("10:00", "Customer call, Acme", "45 min"), ev("10:30", "Customer call, Globex", "45 min"),
                ev("16:30", "Dentist", "12 Rue Tarik Ibn Ziad"), ev("17:30", "Weekly review", "weekly"),
                tk("ip", "#31", "Interview customers", "Launch"), tk("td", "#33", "Write the copy", "Launch")]),
    ("Sat", 5, [ev("11:00", "Brunch with Leila", "Family", "out")]),
    ("Sun", 6, []),
]


def band(name, n, rows, now=False):
    body = "".join(rows) if rows else '<div class="rw"><span></span><span class="nm q">Nothing yet</span><span></span></div>'
    return (f'<div class="bn{" now" if now else ""}"><div class="bh">{name} <b>{n}</b>{"<span>Today</span>" if now else ""}</div>'
            f'<div class="m dl flat">{body}</div></div>')


# Decision 1. A: seven columns of lists is depth C1's drawing. B: the days down the page.
COLUMNS = B.PLAN.replace(B.switch("Month", "Week", "Day", cur=1), '<span class="q">Today</span>' + B.switch("Day", "Week", "Month", cur=1))
assert COLUMNS != B.PLAN
DOWN = B.window(head("Calendar", "30 Nov to 6 Dec", 1, BAR),
                f'<div class="pw down">{LANE}<div class="dn">' + "".join(band(n, d, r, d == 4) for n, d, r in WEEK) + "</div></div>",
                "The week as days down the page: each day is a band across the full width, its events and tasks as rows.", "tall")
NARROW = ('<div class="cw phone" role="img" aria-label="The week on a phone: the days down the page, today first.">'
          '<div class="hd"><b>30 Nov to 6 Dec</b><span class="g"></span><span class="q">Week</span></div><div class="dn">'
          + band("Fri", 4, WEEK[4][2][1:4] + WEEK[4][2][5:], True) + band("Sat", 5, WEEK[5][2]) + band("Sun", 6, []) + "</div></div>")

# Decision 2. A: the week in hours, a second layout. B: only a day is drawn in hours. C: no hours.
chip = B.chip
HOURS = B.window(
    head("Calendar", "30 Nov to 6 Dec", 1, BAR),
    f'<div class="pw hrs">{LANE}' + B.hours(
        [[], [chip("Due: #29 Fix the export")], [], [], [chip("#31 Interview customers", "tsk"), chip("#33 Write the copy", "tsk")], [], []],
        [[B.ev(14, 1, "14:00 Call the accountant")], [], [B.ev(9.5, 1, "09:30 Design review")], [],
         [B.ev(9, 0.5, "09:00 Standup", "ext"), B.ev(10, 0.75, "10:00 Acme", lane=(0, 2)), B.ev(10.5, 0.75, "10:30 Globex", lane=(1, 2)),
          B.ev(16.5, 0.75, "16:30 Dentist"), B.ev(17.5, 0.5, "17:30 Weekly review")],
         [B.ev(11, 1.5, "11:00 Brunch with Leila", "ext")], []], now=11.6) + "</div>",
    "The week in hours: events at their times, with each day's marks and tasks in a strip above, and the week's tasks with no day at the left.")

DAY = B.window(
    head("Calendar", "Fri 4 Dec", 0),
    '<div class="dw"><div class="dlst"><div class="m dl flat">' + "".join(WEEK[4][2][5:]) + '</div><div class="ft2">3 notes made</div>'
    + '<div class="lh">This week, no day yet</div><div class="m dl flat">' + tk("td", "#29", "Fix the export", "<b>Overdue</b>") + tk("td", "#35", "Reply to beta feedback") + "</div></div>"
    + '<div class="hr1" style="height:' + str((B.H1 - B.H0) * B.PX) + 'px"><div class="gut">'
    + "".join(f'<span style="top:{(h - B.H0) * B.PX - 6}px">{h:02d}:00</span>' for h in range(B.H0 + 1, B.H1)) + '</div><div class="c">'
    + B.ev(9, 0.5, "09:00 Standup, Work", "ext") + B.ev(10, 0.75, "10:00 Customer call, Acme", lane=(0, 2)) + B.ev(10.5, 0.75, "10:30 Customer call, Globex", lane=(1, 2))
    + B.ev(16.5, 0.75, "16:30 Dentist, 12 Rue Tarik Ibn Ziad") + B.ev(17.5, 0.5, "17:30 Weekly review") + '<i class="nowl" style="top:79px"></i></div></div></div>',
    "A day in hours: the day's tasks and notes at the left, its events at their times at the right.")

WORDS = M.day("Fri 4 Dec", "Today", ev("09:00", "Standup", "Work", "out"), ev("10:00", "Customer call, Acme", "to 10:45"),
              ev("10:30", "Customer call, Globex", "<b>overlaps Acme</b>"), ev("16:30", "Dentist", "to 17:15"), ev("17:30", "Weekly review", "to 18:00"))

# Decision 3: the month. Five weeks from 30 November; each cell is a list of short lines.
WEEKS = [("This week", "5 of 9 done"), ("7 to 13 Dec", "4 tasks"), ("14 to 20 Dec", "2 tasks"), ("21 to 27 Dec", ""), ("28 Dec to 3 Jan", "")]
NUMS = [[30, 1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13], [14, 15, 16, 17, 18, 19, 20], [21, 22, 23, 24, 25, 26, 27], [28, 29, 30, 31, 1, 2, 3]]
E = lambda text: f'<span class="l">{text}</span>'
K = lambda text: f'<span class="l k">{text}</span>'
T = lambda text, fin=False: f'<span class="l t{" fin" if fin else ""}">{text}</span>'
X = lambda text: f'<span class="l x">{text}</span>'
PLANS = {  # what a day holds in every month drawing: marks and events
    (0, 0): [E("14:00 Call the accountant")], (0, 1): [K("Due #29 Fix the export")], (0, 2): [E("09:30 Design review")], (0, 3): [E("19:30 Dinner with Sam")],
    (0, 4): [X("09:00 Standup"), E("10:00 Customer call, Acme"), '<span class="l q">3 more</span>'], (0, 5): [X("11:00 Brunch with Leila")],
    (1, 2): [K("Beta closes, Launch"), E("Offsite in Lisbon")], (1, 3): [E("Offsite in Lisbon")], (1, 4): [E("Offsite in Lisbon"), E("17:30 Weekly review")],
    (1, 5): [K("Due #27 Renew the domain")], (2, 3): [K("Launch review, Launch")], (2, 4): [K("Target, Launch"), E("17:30 Weekly review")],
}
TASKS = {  # decision 3 B: tasks on their days as well
    (0, 0): [T("#22 Set up the status page", True)], (0, 1): [T("#21 Draft the survey", True)], (0, 2): [T("#23 Pick five customers", True)],
    (0, 3): [T("#20 Send the invites", True), T("#24 Book the room", True)], (0, 4): [T("#31 Interview customers"), T("#33 Write the copy")],
}


def month(tasks=False):
    names = "".join(f"<span>{n}</span>" for n, _ in B.DAYS)
    out = f'<div class="mo{" all" if tasks else ""}"><div class="mh"><span></span>{names}</div>'
    for w, (title, count) in enumerate(WEEKS):
        cell = f'<div class="wk"><b>{title}</b><span>{count if not tasks else ""}</span></div>'
        for d in range(7):
            lines = PLANS.get((w, d), []) + (TASKS.get((w, d), []) if tasks else [])
            if tasks and (w, d) == (0, 4):
                lines = [X("09:00 Standup"), T("#31 Interview customers"), '<span class="l q">6 more</span>']
            out += cell if d == 0 else ""
            out += f'<div class="dy{" now" if (w, d) == (0, 4) else ""}{" off" if w == 4 and d > 3 else ""}"><i>{NUMS[w][d]}</i>{"".join(lines)}</div>'
    return out + "</div>"


MONTH = B.window(head("Calendar", "December 2026", 2), month(), "A month: each week's row begins with how many tasks it holds; the days hold marks and events.", "mon")
MONTH_ALL = B.window(head("Calendar", "December 2026", 2), month(True), "A month with tasks on their days as well as marks and events.", "mon")
WEEKLIST = B.window(
    head("Calendar", "December 2026", 2),
    '<div class="wl">' + "".join(f'<div class="wr{" now" if i == 0 else ""}"><b>{t}</b><span class="q">{c}</span><span class="g2">{txt}</span></div>' for i, (t, c, txt) in enumerate([
        ("This week", "5 of 9 done", "8 events. <b>Overdue:</b> #29 Fix the export"),
        ("7 to 13 Dec", "4 tasks", "Beta closes, Wed 9. Offsite in Lisbon, Wed 9 to Fri 11. Due: #27 Renew the domain, Sat 12"),
        ("14 to 20 Dec", "2 tasks", "Launch review, Thu 17. Target for Launch, Fri 18"),
        ("21 to 27 Dec", "", "Nothing yet"),
        ("28 Dec to 3 Jan", "", "Nothing yet"),
    ])) + "</div>",
    "A month as a list of its weeks: each week is a row saying how many tasks it holds and what is fixed in it.", "mon")

SETTLED = [
    ("Three ranges: Day, Week, Month", "The switch names how much time is shown. Rows and Days, with its number from 1 to 14, go: a list of a day needs no narrower week. The header's title is the range, <i>Fri 4 Dec</i>, <i>30 Nov to 6 Dec</i>, <i>December 2026</i>, with Today and two arrows beside it."),
    ("It opens on the week", "This week, as the task module opens on This week. The range last used is this browser's, as now."),
    ("The side holds the plan, not a small month", "Beside the days sits <i>This week, no day yet</i>, then <i>Pull from Todo</i>. The small month goes; the header's title opens one to jump to a date."),
    ("Display holds what is shown", "Tasks, the notes' count, each outside calendar by its name, a project and a tag. And the layout, where there is one to choose."),
    ("A day's heading opens the day", "In a week and in a month. <i>3 more</i> in a month opens that day."),
    ("On a phone", "A week is its days down the page, today first. A month keeps its dots and the chosen day's list. The plan's side is a sheet opened from the header."),
]

DEPTHS = B.DEPTHS[2:]

PAGE = f"""<title>AnyDag Calendar Layouts</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <p class="soft" style="font-size:13px">AnyDag design refresh, issue 652 · the calendar, depth C3 · 4 December 2026</p>
  <h1>The ranges and the layouts</h1>
  <p class="lede">How much time is shown, and in what shape. The same week throughout, seen on Friday 4 December. These are sketches of structure; the screens at window scale are the next depth.</p>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    {"".join(f'<div class="box"><h3>{a}</h3><p>{b}</p></div>' for a, b in SETTLED)}
  </div>

  <h2>Decision 1: the week, as lists</h2>
  <p>C1.1 made a day a list. Seven lists can sit side by side or one under another.</p>

  <h3>A. Side by side, and down the page when narrow {REC}</h3>
  {COLUMNS}
  <div class="note"><p>Seven columns, as a calendar is known. A row takes the lines its name needs, so nothing is cut. When a column would be narrower than about 120 px, a working number, the week becomes B: that is a window near 1100 px, and every phone.</p>
    <p class="soft"><b>Costs:</b> names wrap to two or three lines in a column, and a full day makes a tall column beside empty ones. Two shapes of one week to build.</p></div>

  <h3 style="margin-top:22px">B. Down the page, always</h3>
  {DOWN}
  <div class="grid two" style="align-items:start;margin-top:10px">
    <div class="note"><p>Each day is a band across the page, its rows as wide as any list in the app: a time or a mark, a name, a fact at the right. One shape at every width; the phone's week is this with no side.</p>
      <p class="soft"><b>Costs:</b> it reads as a list, not as a calendar: days are not compared side by side, and a full week runs past the window, as this one does.</p></div>
    <div>{NARROW}<p class="cap">Either answer, on a phone: the days down the page, today first.</p></div>
  </div>

  <h2>Decision 2: the hours</h2>
  <p>C1.1 kept the hours for when overlap matters. Where they are is open.</p>

  <h3>A. A second layout, for a week and for a day {REC}</h3>
  {HOURS}
  <div class="note"><p>Display offers <i>List</i> or <i>Hours</i>, as it offers List or Board for tasks (T4.4), and each range remembers its own. In Hours, a day's marks and tasks sit in a strip above its events, and the plan's side stays.</p>
    <p class="soft"><b>Costs:</b> five screens to draw and keep in step: a day and a week in two layouts each, and the month. Hours across a week are narrow again below about 1100 px.</p></div>

  <h3 style="margin-top:22px">B. Only a day is in hours</h3>
  {DAY}
  <div class="note"><p>A week is always lists and a day is always hours: one shape for each range, and no layout to choose. A day has the room for it: its tasks at the left, its events at their times.</p>
    <p class="soft"><b>Costs:</b> a free afternoon is found one day at a time. The person whose week is meetings, C1.1's accepted cost, has no week to look at.</p></div>

  <h3 style="margin-top:22px">C. No hours</h3>
  <div class="grid two"><div>{WORDS}</div>
  <div class="note"><p>Lists only. An event says when it ends, and one that overlaps another says so in words.</p>
    <p class="soft"><b>Costs:</b> free time is never seen, only worked out. The least to build, and the gestures that pull an event's end have nowhere to happen.</p></div></div>

  <h2>Decision 3: the month</h2>
  <p>A task has a day only inside the week being worked. Further out it has a week, so a month cannot put every task on a day.</p>

  <h3>A. Days hold what is fixed; a week says what it holds {REC}</h3>
  {MONTH}
  <div class="note"><p>A day holds its marks and its events, three lines and then <i>3 more</i>. Each week's row begins with the week itself: how many tasks are planned for it, or how it is going. That cell opens the week, and a task dropped on it is planned for that week.</p>
    <p class="soft"><b>Costs:</b> a task picked for today is not on today in the month; it is in the week's count.</p></div>

  <h3 style="margin-top:22px">B. Everything on its day</h3>
  {MONTH_ALL}
  <div class="note"><p>Tasks sit on the days they were picked for or finished on, with the marks and events. Future weeks show nothing of their tasks, which have no day yet.</p>
    <p class="soft"><b>Costs:</b> this week is crowded and every other week looks empty, which says the wrong thing about them.</p></div>

  <h3 style="margin-top:22px">C. A list of weeks</h3>
  {WEEKLIST}
  <div class="note"><p>No grid. A month is its weeks, each a row that says what it holds in words.</p>
    <p class="soft"><b>Costs:</b> the shape of a month, which day of the week the 17th is, is gone, and with it the one place a date is found by eye.</p></div>

  <h2>The depths after this one</h2>
  {B.table(["Depth", "Subject"], DEPTHS)}
</div>
"""

if __name__ == "__main__":
    (HERE / "layouts.html").write_text(PAGE)
    print("wrote", HERE / "layouts.html", len(PAGE) // 1024, "KB")
