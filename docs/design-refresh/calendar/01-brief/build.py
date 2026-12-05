#!/usr/bin/env python3
"""The calendar, depth C1 (#652): writes brief.html beside itself.

Run with no arguments. The page's furniture is the landing drawings' and the task brief's
(../../tasks/01-brief/brief.css); brief.css adds the week sketches the directions are drawn in.
Greyscale only. The pictures in screens/ are the app as it ships, taken by capture.js.
"""
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
BASE = (ROOT / "landing" / "03-first-screen" / "first-screen.css").read_text()
CSS = BASE[:BASE.index("/* A frame")] + (ROOT / "tasks" / "01-brief" / "brief.css").read_text() + (HERE / "brief.css").read_text()
REC = '<span class="tag">Recommended</span>'
DAYS = [("Mon", 30), ("Tue", 1), ("Wed", 2), ("Thu", 3), ("Fri", 4), ("Sat", 5), ("Sun", 6)]
TODAY = 4
H0, H1, PX = 8, 19, 22


def heads(cls="hh", gut='<span class="gut"></span>'):
    return f'<div class="{cls}">{gut}' + "".join(
        f'<span class="d{" now" if i == TODAY else ""}">{name} <b>{n}</b></span>' for i, (name, n) in enumerate(DAYS)) + "</div>"


def ev(start, hours, text, cls="", lane=(0, 1)):
    """A block in an hour column: its top and height are its time, and `lane` is (which, of how many) when it overlaps."""
    left = 100 * lane[0] / lane[1]
    return (f'<div class="ev {cls}" style="top:{(start - H0) * PX:.0f}px;height:{max(hours * PX - 1, 15):.0f}px;'
            f'left:calc({left:.0f}% + 2px);width:calc({100 / lane[1]:.0f}% - 4px)">{text}</div>')


def hours(strip, cols, now=None):
    """A week as an all-day strip over an hour grid. `strip` and `cols` are seven lists of HTML."""
    labels = "".join(f'<span style="top:{(h - H0) * PX - 6}px">{h:02d}:00</span>' for h in range(H0 + 1, H1))
    line = f'<i class="nowl" style="top:{(now - H0) * PX:.0f}px"></i>' if now else ""
    cells = "".join("<div class=c>" + "".join(chunk) + "</div>" for chunk in strip)
    return (f'<div class="hg">{heads()}'
            f'<div class="ad"><span class="gut">All day</span>{cells}</div>'
            f'<div class="hr" style="height:{(H1 - H0) * PX}px"><div class="gut">{labels}</div>'
            + "".join(f'<div class="c">{"".join(c)}{line if i == TODAY else ""}</div>' for i, c in enumerate(cols)) + "</div></div>")


def chip(text, cls=""):
    return f'<span class="chip {cls}">{text}</span>'


def e(time, name):
    return f'<div class="e"><span class="tm">{time}</span> {name}</div>'


def t(state, num, name, cls="", warn=""):
    w = f'<span class="w">{warn}</span>' if warn else ""
    return f'<div class="t {cls}"><span class="s {state}"></span><span><span class="id">{num}</span> {name}{w}</span></div>'


def window(head, body, label, cls=""):
    return f'<div class="scroll"><div class="cw {cls}" role="img" aria-label="{label}"><div class="hd">{head}</div>{body}</div></div>'


def switch(*names, cur=0):
    return '<span class="sw">' + "".join(f'<span{" class=on" if i == cur else ""}>{n}</span>' for i, n in enumerate(names)) + "</span>"


# A. Every date in the vault: the week as it is today, in the agreed shell.
VAULT = window(
    f'<b>Calendar</b><span class="q">30 Nov to 6 Dec</span><span class="g"></span>{switch("Month", "Week", "Day", cur=1)}<span class="q">Display</span><span class="pb">New event</span>',
    hours(
        [[], [chip("Due: Fix the export")], [], [], [chip("Due: Interview customers"), chip("Field notes", "n"), chip("Pricing ideas", "n")],
         [chip("Due: Write the copy")], []],
        [[ev(14, 1, "14:00 Call the accountant")], [], [ev(9.5, 1, "09:30 Design review")], [],
         [ev(10, 0.75, "10:00 Acme", lane=(0, 2)), ev(10.5, 0.75, "10:30 Globex", lane=(1, 2)), ev(16.5, 0.75, "16:30 Dentist")],
         [ev(11, 1.5, "11:00 Brunch with Leila")], []], now=11.6),
    "The week as an hour grid: events at their hours, and tasks and notes in a strip along the top on the dates their files hold.")

# B. The week's plan, in time: each day is a list of what is fixed and what is promised.
done = lambda num, name: t("dn", num, name, "done")
PLAN = window(
    f'<b>Calendar</b><span class="q">30 Nov to 6 Dec</span><span class="pg"><i></i></span><span class="q">5 of 9 done</span><span class="g"></span>'
    f'{switch("Month", "Week", "Day", cur=1)}<span class="q">Display</span><span class="pb">New event</span>',
    '<div class="pw"><div class="ln"><div class="lh">This week, no day yet <span class="n">2</span></div>'
    + t("td", "#29", "Fix the export", warn="Overdue, Tue 1 Dec") + t("td", "#35", "Reply to beta feedback")
    + '<div class="pull">Pull from Todo <span class="n">6 waiting</span></div></div>'
    + "".join(f'<div class="dc{" now" if i == TODAY else ""}"><div class="dh">{DAYS[i][0]} <b>{DAYS[i][1]}</b></div>{rows}</div>' for i, rows in enumerate([
        e("14:00", "Call the accountant") + done("#22", "Set up the status page"),
        done("#21", "Draft the survey") + '<div class="due"><b>Due</b> #29 Fix the export</div>',
        e("09:30", "Design review") + done("#23", "Pick five customers"),
        done("#20", "Send the invites") + done("#24", "Book the room") + e("19:30", "Dinner with Sam"),
        e("10:00", "Customer call, Acme") + e("10:30", "Customer call, Globex") + e("16:30", "Dentist") + '<hr>'
        + t("ip", "#31", "Interview customers") + t("td", "#33", "Write the copy"),
        e("11:00", "Brunch with Leila"),
        '<span class="none">Nothing yet</span>',
    ])) + "</div>",
    "The week as seven lists: under each day its events with their times, then the tasks picked for that day. At the left, the week's tasks that have no day yet.")

# C. Your calendar: the hour grid first, with repeats, other calendars and tasks given hours.
standup = lambda lane=(0, 1): ev(9, 0.5, "09:00 Standup", "ext", lane)
YOURS = window(
    f'<b>Calendar</b><span class="q">30 Nov to 6 Dec</span><span class="g"></span>{switch("Month", "Week", "Day", cur=1)}<span class="q">Display</span><span class="pb">New event</span>',
    '<div class="yw"><div class="cl"><div class="lh">Calendars</div><div class="ck on">Mine</div><div class="ck on">Work <span class="n">Google</span></div>'
    '<div class="ck on">Family <span class="n">iCloud</span></div><div class="lh" style="margin-top:8px">Tasks to place</div>'
    + t("td", "#35", "Reply to beta feedback") + t("td", "#29", "Fix the export") + "</div>"
    + hours(
        [[], [], [], [], [chip("Leila in Rabat", "x")], [chip("Leila in Rabat", "x")], []],
        [[standup(), ev(14, 1, "14:00 Call the accountant")], [standup(), ev(13, 1, "13:00 1:1 with Omar", "ext")],
         [standup((0, 2)), ev(9.5, 1, "09:30 Design review", lane=(1, 2)), ev(15, 1.5, "15:00 Sprint review", "ext")],
         [standup(), ev(10, 2, "#31 Interview customers", "tb"), ev(16, 1, "16:00 School pickup", "ext")],
         [standup(), ev(10, 0.75, "10:00 Acme", lane=(0, 2)), ev(10.5, 0.75, "10:30 Globex", lane=(1, 2)), ev(14, 2, "#33 Write the copy", "tb"), ev(16.5, 0.75, "16:30 Dentist")],
         [ev(11, 1.5, "11:00 Brunch with Leila")], []], now=11.6) + "</div>",
    "A full calendar: a list of calendars at the left, a daily standup repeating through the week, events from other calendars drawn dashed, and two tasks given hours of their own.")


def finding(n, title, body, pic=None, alt="", w=1440, h=900):
    img = f'<img src="screens/{pic}" width="{w}" height="{h}" loading="lazy" alt="{alt}">' if pic else ""
    return f'<div class="finding"><h3><span class="num">{n}</span>{title}</h3><p>{body}</p>{img}</div>'


FINDINGS = [
    ("Most of the week is empty hours",
     "The week gives the hours from eight to eight, on seven days, to six timed events. The week's other seven things, four tasks and three notes, share a strip along the top that shows three to a day and puts the rest behind <i>1 more</i>.",
     "week.webp", "The week today: an hour grid with six events, and a strip of tasks and notes along the top."),
    ("A task is drawn where it is due",
     "A task sits in the strip on its due date. On the model agreed in T3 a task has a week, a day and, rarely, a deadline. A task promised for this week with no day yet has no square to be in, so the calendar cannot show the plan.", None, ""),
    ("Notes are here by the day they were made",
     "A note sits on the day the index first saw it: history, among plans. Three of Friday's four things in the strip are notes made that day. A note cannot be moved, because no line of its file says its day.", None, ""),
    ("Four views, and two are the same week",
     "Month, Week, Rows and Days, with a number from 1 to 14. Rows is the week on its side: 24 hours across about 600 px, so a 45-minute call is a mark 20 px wide with no name and no time, and the lower half of the page is empty.",
     "rows.webp", "The Rows view today: seven rows, the hours across, each event a small mark with no name."),
    ("A name often does not fit",
     "At 1440 px two calls that overlap show <i>10:00</i> and <i>10:30</i> and no name. At 1024 px a week's column is about 40 px wide, and at 390 px about 44 px, where a task reads <i>F.</i> and <i>W</i>. What can be read is three days wide, or the phone's month with a day's list under it.",
     "laptop-week.webp", "The week at 1024 px: columns too narrow to name anything.", 1024, 700),
    ("Opening anything leaves the calendar",
     "A click opens the event or the task as a page. Reading Friday's three events is three trips there and back, and nothing shows an event's text beside the days.", None, ""),
    ("An event knows only when",
     "A start, an end, the zone and tags. No place, no repeat and no reminder: a weekly call is a file a week. The architecture notes list these as left out on purpose. From scratch, each is asked again at C2.",
     "event.webp", "An event's page today: All day, Starts, Ends and Tags above the note."),
    ("Only what was typed here is here",
     "The person's other calendars, a team's, a family's, the phone's, are not shown. An empty Friday here does not mean a free Friday, so the day is planned in two places.", None, ""),
    ("Its own header, its own names, its own clock",
     "<i>Calendar</i> in the top bar and <i>December 2026</i> under it. View options are called <i>Show</i>, where the agreed name is Display. The grid says 14:00 while the event's page and the card that makes one use the browser's own fields, which in the capture say 02:00 PM and 12/05/2026.",
     "new.webp", "The card that makes an event: a title, an all-day switch, and the browser's date and time fields."),
    ("No keys, and a menu that cannot plan",
     "No key goes to today, to the next week or to another view: the page answers Escape and the menu key. An item's menu is Open, Open in new tab, Duplicate and Move to trash. Nothing turns an event into a task, and no list of tasks sits beside the days to drag from.", None, ""),
]

KEEPS = [
    ("Plain files", "An event is a Markdown file with its time in the frontmatter, readable without the app."),
    ("The arithmetic", "Placing, packing and snapping are in <code>src/calendar/model.ts</code>, with no drawing and tested without a browser. A time carries its offset, and one zone serves the page."),
    ("The gestures", "A drag on empty time makes an event, a drag on one moves it, its last pixels pull an end, and Enter in the title makes it at once."),
    ("Two writers", "A person and an agent write the same file, and every action is also an MCP tool."),
    ("The phone's month", "Dots under the days and the chosen day's list beneath: the one layout today in which every name can be read."),
]

SETTLED = [
    ("It lives in the agreed shell", "One page header with the range, the views, Display, <i>New event</i> and More. One side panel. Find and run. Calendar stays one of the five places."),
    ("It reads the agreed task model", "<code>kind: event</code>. A task has a day, not an hour, and one that needs an hour becomes an event. A task is drawn on its day and a deadline on its due date. The week is the one <i>Weeks start on</i> says. Kinds convert in one step (T3, T4.0)."),
    ("No hue of its own", "A project is its name (T7.2), so an event is not coloured by its project. Only what is overdue has a hue. The drawings are grey until the last depth."),
    ("Nothing is kept for its own sake", "The four views, the strip, the card and the event's lines can all change, as the task module's did."),
]

WEIGH = [
    ("It does not show the plan", "Findings 1, 2 and 3: empty hours, tasks only where they are due, notes among plans."),
    ("It is hard to read", "Findings 4 and 5: four views, and names that do not fit at any common width."),
    ("An event is thin and alone", "Findings 7 and 8: no repeat, place or reminder, and no other calendar."),
    ("How it feels", "Findings 6, 9 and 10: it leaves the calendar to open a thing, its own header and clock, no keys."),
]

DEPTHS = [
    ("C2", "What is on it: the event (a repeat, a place, a reminder), a task's three dates, notes, a project's target and milestones"),
    ("C3", "The ranges and layouts: month, week and day, what Rows and Days become, a list of what is coming, the phone"),
    ("C4", "The screens in grey"),
    ("C5", "Interaction: making, moving, opening a thing beside the days, the keys, giving a task a day"),
    ("C6", "Colour on the four themes, and the split into issues"),
]

BESIDE = [
    ("Notion", "A calendar is a view of a database; Notion Calendar, a separate app, is a full calendar over Google's", "A in the app, C beside it"),
    ("Obsidian", "No calendar of its own; daily notes, and plugins that draw a month of them", "A"),
    ("Linear", "No calendar; a cycle is the week's plan, as a list", "B, without the days"),
    ("Things", "Upcoming is a list of days, each with its to-dos and the system calendar's events, read only", "B, and reads other calendars"),
    ("Craft", "A daily note for each day, with the device's calendar events shown in it", "between A and B"),
]


def boxes(items, cls="three"):
    return f'<div class="grid {cls}">' + "".join(f'<div class="box"><h3>{a}</h3><p>{b}</p></div>' for a, b in items) + "</div>"


def table(head, rows):
    return ('<div class="scroll"><table><tr>' + "".join(f"<th>{x}</th>" for x in head) + "</tr>"
            + "".join("<tr>" + "".join(f"<td>{x}</td>" for x in r) + "</tr>" for r in rows) + "</table></div>")


PAGE = f"""<title>AnyDag Calendar Brief</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <p class="soft" style="font-size:13px">AnyDag design refresh, issue 652 · the calendar, depth C1 · 4 December 2026</p>
  <h1>The calendar, from scratch</h1>
  <p class="lede">The maintainer's brief: most of the app is redesigned, so it is the calendar's turn, to be imagined again as the task module was.</p>

  <h2>What is wrong today</h2>
  <p>Read off the app as it ships, on a week holding what one person's week holds: eight events, six tasks, three notes. The mechanics are sound: the time zone is handled with care and the gestures are good. What is missing is a reason to open it.</p>
  <div class="findings">
    {"".join(finding(i + 1, *f) for i, f in enumerate(FINDINGS))}
  </div>

  <h2>What stays, even from scratch</h2>
  {boxes(KEEPS)}

  <h2>Settled with no fork</h2>
  {boxes(SETTLED, "two")}

  <h2>Decision 1: what the calendar is</h2>
  <p>Three answers to the same week, seen on Friday 4 December. Which layouts each has, and what a day looks like on a phone, are depth C3.</p>

  <h3>A. Every date in the vault</h3>
  {VAULT}
  <div class="note"><p>What it is today, put in the agreed shell: a grid of hours with a strip above it, drawing whatever file holds a date. <b>Optimises for</b> seeing everything dated in one place, with nothing new to learn.</p>
    <p class="soft"><b>Costs:</b> it says nothing about the plan. A task shows only where it is due, the grid is mostly empty hours for one person, and findings 1 to 3 stand.</p></div>

  <h3 style="margin-top:22px">B. The week's plan, in time {REC}</h3>
  {PLAN}
  <div class="note"><p>The calendar is the other face of <i>This week</i>. A day is a list: what is fixed, its events with their times, then what is promised, the tasks picked for it. The week's tasks with no day yet wait at the side, to be dragged onto one. A deadline is a mark on its day. The hours are a layout for when overlap matters, not the first thing drawn. <b>Optimises for</b> staying on track: one picture of what the week holds and how it is going.</p>
    <p class="soft"><b>Costs:</b> the week is now shown in two places, a list in Tasks and days here, and they must be one plan in two layouts, never two plans. It is less of a calendar app: a person with ten meetings a day will want the hours first.</p></div>

  <h3 style="margin-top:22px">C. Your calendar</h3>
  {YOURS}
  <div class="note"><p>A full calendar: the hours first, events that repeat, other calendars drawn among your own, and a task given hours of its own. <b>Optimises for</b> days made of meetings, and for having one calendar instead of two.</p>
    <p class="soft"><b>Costs:</b> the most to build, a language for repeats, reminders, accounts to sign in to, and it is measured against the calendar people already have. Giving a task hours reopens T3.0, which said a task has a day, not an hour.</p></div>

  {table(["Beside", "What it does with time", "Nearest direction"], BESIDE)}
  <p class="cap">Described from memory of each product, not re-fetched for this depth.</p>

  <h2>Decision 2: the calendars a person already has</h2>
  <p>Work, family, a phone's. Whatever decision 1 is, they are either here or they are not.</p>
  <div class="dir three">
    <div class="box"><h3>A. Not here</h3><p>As today. The calendar holds what was written in the vault and nothing else.</p>
      <p class="soft">Nothing leaves the machine and nothing is read from outside. Finding 8 stands: the day is planned in two places.</p></div>
    <div class="box rec"><h3>B. Read, by address {REC}</h3><p>A calendar is added by the address it publishes, or from a file. Its events are drawn among the vault's, quieter, and cannot be changed here. <i>Keep in the vault</i> makes one a file of its own, to write notes on.</p>
      <p class="soft">What Things and Craft do. The app then asks another host for something, only at addresses the person added. Those events are not files: they are a copy the app can rebuild, kept outside the vault. Repeats have to be read, though not written.</p></div>
    <div class="box"><h3>C. Both ways</h3><p>Sign in to Google or Microsoft. Their events are changed here and written back.</p>
      <p class="soft">One calendar for everything. It needs an account, a sign-in and a way to settle two writers on a server the app does not own, which is what the product says it is not.</p></div>
  </div>

  <h2>And what weighs most</h2>
  <p>The ten findings are four kinds of problem. Naming the ones that hurt sets how deep each later depth goes.</p>
  {boxes(WEIGH, "two")}

  <h2>The depths after this one</h2>
  {table(["Depth", "Subject"], DEPTHS)}
</div>
"""

if __name__ == "__main__":
    (HERE / "brief.html").write_text(PAGE)
    print("wrote", HERE / "brief.html", len(PAGE) // 1024, "KB")
