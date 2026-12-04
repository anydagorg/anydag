#!/usr/bin/env python3
"""The calendar, depth C2 (#652): writes model.html beside itself.

Run with no arguments. It reuses depth C1's furniture (../01-brief/build.py) and the task module's
file and state marks (../../tasks/02-task/task.css); model.css adds the day's list. Greyscale only.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("brief", HERE.parent / "01-brief" / "build.py")
B = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(B)
CSS = B.CSS + (HERE.parent.parent / "tasks" / "02-task" / "task.css").read_text() + (HERE / "model.css").read_text()
REC = B.REC

EVENT = """---
title: Dentist
kind: event
start: 2026-12-04T16:30+00:00
end: 2026-12-04T17:15+00:00
where: 12 Rue Tarik Ibn Ziad
remind: 30m
---
Bring the X-rays."""

SERIES = """---
title: Weekly review
kind: event
start: 2026-12-04T17:30+00:00
end: 2026-12-04T18:00+00:00
repeat: weekly
until: 2027-03-26
skip: [2026-12-25]
---
What moved, what slipped, what next week holds."""

KEPT = """---
title: 1:1 with Omar
kind: event
from: Work
uid: 7f3a09c2@calendar.example
start: 2026-12-01T13:00+00:00
end: 2026-12-01T14:00+00:00
---
Ask about the pricing page."""


def src(text):
    return f'<pre class="src">{text}</pre>'


def ev(time, name, fact="", cls=""):
    return f'<div class="rw {cls}"><span class="tm">{time}</span><span class="nm">{name}</span><span class="f">{fact}</span></div>'


def mk(kind, name, fact="", cls=""):
    return f'<div class="rw mk {cls}"><span class="pill">{kind}</span><span class="nm">{name}</span><span class="f">{fact}</span></div>'


def tk(state, num, name, fact="", cls=""):
    return (f'<div class="rw {cls}"><span class="s {state}"></span><span class="nm"><span class="id">{num}</span> {name}</span>'
            f'<span class="f">{fact}</span></div>')


def day(title, sub, *rows, foot=""):
    f = f'<div class="ft">{foot}</div>' if foot else ""
    return f'<div class="m dl"><div class="dhd"><b>{title}</b><span>{sub}</span></div>{"".join(rows)}{f}</div>'


def opt(title, body, cost, drawing="", rec=False):
    return (f'<div class="box{" rec" if rec else ""}"><h3>{title}{" " + REC if rec else ""}</h3>{drawing}'
            f'<p>{body}</p><p class="soft">{cost}</p></div>')


FRIDAY = day("Fri 4 Dec", "Today",
             ev("09:00", "Standup", "Work, weekly", "out"),
             ev("10:00", "Customer call, Acme", "45 min"),
             ev("10:30", "Customer call, Globex", "45 min"),
             ev("16:30", "Dentist", "12 Rue Tarik Ibn Ziad"),
             ev("17:30", "Weekly review", "weekly"),
             tk("ip", "#31", "Interview customers", "Launch"),
             tk("td", "#33", "Write the copy", "Launch"),
             foot="3 notes made")

WEDNESDAY = day("Wed 9 Dec", "next week",
                mk("Milestone", "Beta closes", "Launch"),
                mk("All day", "Offsite in Lisbon", "to Fri 11 Dec"),
                ev("09:00", "Standup", "Work, weekly", "out"),
                tk("td", "#34", "Record the demo", "Launch"))

SATURDAY = day("Sat 12 Dec", "next week",
               mk("Due", "#27 Renew the domain"),
               ev("11:00", "Brunch with Leila", "Family", "out"))

LANE = ('<div class="m dl"><div class="dhd"><b>This week, no day yet</b><span>2</span></div>'
        + tk("td", "#29", "Fix the export", "<b>Overdue, Tue 1 Dec</b>") + tk("td", "#35", "Reply to beta feedback", "Site") + "</div>")

SETTLED = [
    ("A day holds marks, events, then tasks",
     "Its marks first: a deadline, a project's milestone or target, an event that lasts all day. Then its events in the order of their times. Then the tasks picked for it. A finished task stays on the day it was finished."),
    ("An event is its own kind",
     "<code>kind: event</code>, with <code>start:</code> and <code>end:</code> as today: a date is all day, a time is a time and carries its offset. An event that spans days is one mark across them."),
    ("A place is a line",
     "<code>where:</code> holds an address or a link, and a link opens. It is the one fact about an event a person looks for in a hurry."),
    ("A task is here three ways",
     "On its day. Beside the days when it has a week and no day. As a mark on its due date, which says <i>Overdue</i> once passed. It is never given an hour (T3.0)."),
    ("A project is its marks",
     "Each milestone and the target date are marks on their days, saying the project's name. Moving a mark changes the date in the project's file."),
    ("An outside calendar is a name and an address",
     "The address is a secret: whoever holds it reads the calendar. It is kept in the app's home on this machine, never in the vault and never synced. It is read when the calendar opens and on asking. Offline, the last copy is drawn and says when it was read. A calendar file dropped on the page is read the same way, once."),
    ("An outside event is not a file",
     "It says which calendar it is from, is told from the vault's own by its shape, cannot be moved or renamed, and is not counted in what the week has done."),
]

LEFT_OUT = [
    ("Guests and invitations", "One person's calendar. Who is coming is written in the text"),
    ("A colour for each event", "A project is its name (T7.2), and hue is kept for what is overdue"),
    ("Busy and free", "Nothing here is shared, so nothing asks"),
    ("An hour on a task", "A thing with an hour is an event (T3.0)"),
    ("Repeating tasks", "Left out at T2.0; an event repeats, a task is done once"),
    ("Writing to an outside calendar", "Rejected at C1.2"),
]

DEPTHS = B.DEPTHS[1:]

PAGE = f"""<title>AnyDag Calendar Model</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <p class="soft" style="font-size:13px">AnyDag design refresh, issue 652 · the calendar, depth C2 · 4 December 2026</p>
  <h1>What is on the calendar</h1>
  <p class="lede">The things themselves, before any screen: what a day holds, what an event's file says, and what comes from outside the vault. Which layouts draw them is the next depth.</p>

  <h2>What a day holds</h2>
  <p>Not a screen: the parts a screen will have to place, drawn with every recommendation below.</p>
  <div class="grid two">
    <div>{FRIDAY}<p class="cap">Today. An outside event (<i>Standup</i>, from Work) among the vault's own, an event with a place, one that repeats, then the two tasks picked for the day.</p></div>
    <div>{WEDNESDAY}{SATURDAY}{LANE}<p class="cap">Marks come first: a project's milestone, an event that lasts days, a deadline. Beside the days, the week's tasks that have no day yet.</p></div>
  </div>

  <h2>An event, in the folder</h2>
  <div class="grid two">
    <div>{src(EVENT)}<p class="cap">A Markdown file like any note. Two new lines: where it is, and when to say so.</p></div>
    <div>{src(SERIES)}<p class="cap">One file is the whole series. A week it does not happen is a date in <code>skip:</code>.</p></div>
  </div>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    {"".join(f'<div class="box"><h3>{a}</h3><p>{b}</p></div>' for a, b in SETTLED)}
  </div>

  <h2>Decision 1: an event that repeats</h2>
  <div class="dir three">
    {opt("A. It does not", "As today. A weekly review is a file a week, made by hand or by duplicating.", "Nothing to build or to learn. Finding 7 stands, and an outside calendar's repeats are still read.", src("Weekly review 2026-12-04.md\nWeekly review 2026-12-11.md\nWeekly review 2026-12-18.md"))}
    {opt("B. A line, in a few words", "<code>repeat:</code> says daily, weekdays, weekly, every 2 weeks, monthly or yearly, and <code>until:</code> when it stops. One file is the series. Moving one asks <i>this one</i> or <i>all</i>: this one becomes a file of its own, and the series skips that date.", "A file a person can read and write by hand. It cannot say <i>the third Thursday</i>, and every move of a repeating event asks a question.", src("repeat: weekly\nuntil: 2027-03-26\nskip: [2026-12-25]"), True)}
    {opt("C. The calendar standard's rules", "The rule every calendar exchanges, kept as it is written there.", "Says anything, and an event kept from outside keeps its rule. Nobody reads or writes it by hand, so it needs a builder on the page.", src("rrule: FREQ=MONTHLY;BYDAY=3TH;COUNT=12"))}
  </div>

  <h2>Decision 2: reminders</h2>
  <p>Left open for the whole app at T2.0. A reminder is the first time the app would speak without being looked at.</p>
  <div class="dir three">
    {opt("A. None", "As today. The calendar is read, never heard.", "Nothing to trust and nothing to doubt. An event typed only here is easy to miss; the calendars read from outside still remind on the phone they live on.")}
    {opt("B. On an event, while the app is open", "<code>remind: 30m</code> on an event. The desktop app shows the system's notification; in a browser, the page asks for permission once.", "Enough for a call in half an hour. It is silent when the app is closed, and Settings has to say so plainly.", '<div class="ntf"><b>Dentist, in 30 minutes</b><span>16:30, 12 Rue Tarik Ibn Ziad</span></div>', True)}
    {opt("C. On events, deadlines and the morning", "Everything in B, and a deadline the day before, and one line each morning saying what the day holds.", "The app keeps the day in front of the person. Three more things that can interrupt, and a morning line is unwelcome on a day off.", '<div class="ntf"><b>Today: 2 tasks, 5 events</b><span>Fix the export is overdue</span></div>')}
  </div>

  <h2>Decision 3: notes</h2>
  <p>Today a note sits on the day it was made, among the plans (finding 3).</p>
  <div class="dir three">
    {opt("A. Plans only", "Notes leave the calendar. What was written when is found from Home and from search.", "The calendar says one thing. The answer to <i>what did I write last Tuesday</i> moves elsewhere.", day("Fri 4 Dec", "Today", ev("16:30", "Dentist"), tk("td", "#33", "Write the copy")))}
    {opt("B. A count on the day", "A day says how many notes were made on it. The count opens their list. No note is a row among the plans.", "The memory stays, out of the way. One more small thing on every day that has notes.", day("Fri 4 Dec", "Today", ev("16:30", "Dentist"), tk("td", "#33", "Write the copy"), foot="3 notes made"), True)}
    {opt("C. A note for each day", "Each day has a note of its own, made the first time it is opened from the day's heading.", "The daily note of Obsidian and Craft. A new habit and a folder of dated files; it can be added later without undoing B.", day("Fri 4 Dec", "Today", ev("16:30", "Dentist"), tk("td", "#33", "Write the copy"), foot="Open the day's note") + src("Days/2026-12-04.md"))}
  </div>

  <h2>Decision 4: keeping an outside event</h2>
  <p><i>Keep in the vault</i> makes a file for an event that came from another calendar, so notes can be written on it.</p>
  <div class="dir three">
    {opt("A. A copy that goes its own way", "A plain event with the time copied. The outside event is no longer drawn.", "The simplest file. When the meeting moves in the outside calendar, the copy is wrong and nothing says so.", day("Tue 1 Dec", "", ev("13:00", "1:1 with Omar", "")))}
    {opt("B. A note tied to the outside event", "The file says which calendar it is from. One row is drawn, not two. When the outside event moves, the row shows the new time and offers to update the file; when it is gone, the file stays and says so.", "Notes on a meeting survive the meeting moving. The file is never rewritten by a refresh, so it can be a step behind until the person says yes.", day("Tue 1 Dec", "", ev("13:00", "1:1 with Omar", "Work, has a note", "out")) + src("from: Work\nuid: 7f3a09c2@calendar.example"), True)}
    {opt("C. Not kept", "An outside event is only looked at. Notes about it are a note, linked by hand.", "Nothing to keep in step. The meeting and what was said in it are never one thing.", day("Tue 1 Dec", "", ev("13:00", "1:1 with Omar", "Work", "out")))}
  </div>
  <div class="grid two" style="margin-top:14px">
    <div>{src(KEPT)}<p class="cap">Decision 4 B: the kept event's file. <code>from:</code> names the calendar and <code>uid:</code> is the outside event's own id, so the tie survives a rebuilt index and another machine. Where that calendar is not added, the file is a plain event at the time it holds.</p></div>
  </div>

  <h2>Left out, and why</h2>
  {B.table(["Left out", "Why"], LEFT_OUT)}

  <h2>The depths after this one</h2>
  {B.table(["Depth", "Subject"], DEPTHS)}
</div>
"""

if __name__ == "__main__":
    (HERE / "model.html").write_text(PAGE)
    print("wrote", HERE / "model.html", len(PAGE) // 1024, "KB")
