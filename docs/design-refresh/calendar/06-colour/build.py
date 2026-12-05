#!/usr/bin/env python3
"""The calendar, depth C6 (#652): colour on the four themes, and the split. Writes colour.html beside itself.

Run with no arguments. The screens are depth C4's (../04-screens/build.py); the four themes' values and the way a
grey frame reads a theme's roles are depth T7's (../../tasks/07-colour/build.py and its colour.css). A frame reads
roles, never a hue.
"""
import importlib.util
import re
from pathlib import Path

HERE = Path(__file__).parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


C = load("screens4c", HERE.parent / "04-screens" / "build.py")
T = load("colour7", HERE.parent.parent / "tasks" / "07-colour" / "build.py")
THEMES, mini = T.THEMES, C.mini
CSS = (C.CSS + (HERE.parent / "05-interaction" / "interaction.css").read_text() + T.THEME_CSS
       + (HERE.parent.parent / "tasks" / "07-colour" / "colour.css").read_text() + (HERE / "colour.css").read_text())


def themed(cls, html, extra=""):
    return f'<div class="th th-{cls} {extra}">{html}</div>'


WEEK = C.frame(1440, C.head("30 Nov to 6 Dec", "Week"), C.WEEK_LIST, "A week as a list, in colour.")
HOURS = C.frame(1440, C.head("30 Nov to 6 Dec", "Week", layout="Hours"), C.WEEK_HOURS, "A week in hours, in colour.").replace("win w1440", "win w1440 tall")


def cr(text, cls="", tm="09:30"):
    return f'<div class="cr {cls}"><span class="tm">{tm}</span> {text}</div>'


STRIP = ('<div class="dh drop">A day a thing is dragged onto</div>' + cr("At rest") + cr("Under the pointer", "hov") + cr("The keys are on it", "foc")
         + cr("Its card is open", "sel") + cr("Being typed<i></i>", "typing", "13:00") + cr("Over", "past") + cr("From another calendar", "out")
         + '<div class="cr mk"><b>Due</b> #29 Fix the export<span class="w">Overdue</span></div>')

ROLES = [
    ("The page; the side, a week's cell in a month, today's column", "<code>paper</code>; <code>paper100</code>"),
    ("An event of the vault, in Hours", "<code>paper200</code> with a <code>slate</code> edge, <code>ink</code> words"),
    ("An event that is over", "<code>paper100</code> and <code>slate</code> words"),
    ("An event from another calendar", "<code>paper</code> with a dashed <code>outline</code>, <code>slate</code> words"),
    ("A mark: a deadline, a milestone, a target", "an <code>outline</code> border and <code>ink</code>; an event across days is a <code>paper200</code> band"),
    ("<i>Overdue</i>", "<code>dangerText</code>, heavy"),
    ("Today's disc, and the line of now", "<code>ink</code> with <code>paper</code> figures: where you are is grey and weight (7.1)"),
    ("The thing whose card is open; the card", "<code>paper200</code> and heavy; <code>card</code> with an <code>outline</code> border and a menu's shadow"),
    ("The row the keys are on; a row being typed", "the <code>accent</code> ring"),
    ("A day, or a week's cell, a thing is dragged onto", "<code>accentSoft</code> with an <code>accent</code> outline (T7.0)"),
    ("<i>New event</i>", "<code>accent</code> with <code>card</code> text: the one strong shape"),
    ("A task's state mark, the week's bar", "<code>slate</code>: shape and length only (T7.0)"),
]

# Decision 1: what has a hue on the calendar. Thursday to Saturday, in hours, in Paper.
D1 = C.hours([3, 4, 5], 9, 21, 26, strip=False)
D1_CAL = re.sub(r'class="eb out([^"]*)"( style="[^"]*"><span class="tm">09:00)', r'class="eb out work\1"\2', D1)
D1_CAL = re.sub(r'class="eb out([^"]*)"( style="[^"]*"><span class="tm">11:00)', r'class="eb out fam\1"\2', D1_CAL)
assert D1_CAL.count("work") == 1 and D1_CAL.count(" fam") == 1

ISSUES = [
    ("Wave 1: the model", [
        ("C-01", "The event's file", "<code>kind: event</code> with <code>start:</code>, <code>end:</code> and <code>where:</code>; all day, and across days. The reader, the writer, the index, the routes and the MCP tools. Today's calendar keeps working on it.", "C2.0", "M", "#721"),
        ("C-02", "An event repeats", "<code>repeat:</code>, <code>until:</code> and <code>skip:</code>. One file is the series; its days are worked out, not stored. Moving one asks <i>this one</i> or <i>all</i>.", "C2.1", "L", "C-01"),
        ("C-03", "Reminders", "<code>remind:</code> on an event. The system's notification from the desktop app, the page's permission in a browser, and a plain line in Settings that it is silent when the app is closed.", "C2.2, C5.0", "M", "C-01"),
        ("C-04", "Other calendars, read by address", "A name and an address, or a file. Read on opening and on asking; the last copy when offline. The address is kept in the app's home on this machine: never in the vault, never synced, never in a log. Settings lists them under This computer.", "C1.2, C2.0, C5.0", "L", ""),
        ("C-05", "Keeping an outside event", "<i>Keep in the vault</i> makes an event file with <code>from:</code> and <code>uid:</code>. One row, not two; the file is never rewritten by a refresh.", "C2.4", "M", "C-01, C-04"),
        ("C-06", "What a range holds", "One route and one MCP tool that answer a day, a week or a month: each day's marks, events, picked tasks and count of notes; the week's tasks with no day; what next week holds; a month's count for each week.", "C2.0, C2.3, C3.3, C4.3", "L", "C-01, #719, #720"),
    ]),
    ("Wave 2: the screens", [
        ("C-07", "The calendar's frame", "Day, Week and Month; the range, its arrows and Today in the header, with how the week is going; Display; the plan's side. <i>Rows</i> and <i>Days</i> go, and the small month with them.", "C3.0, C4.0, C4.3", "L", "C-06, #668"),
        ("C-08", "A week and a day, as lists", "Seven columns, and the days down the page when narrow and on a phone. The row, the marks, the notes' count. Past days go quiet.", "C3.1, C4.0, C4.1", "L", "C-07"),
        ("C-09", "The hours", "The second layout of a week and a day: the strip, the hours the range needs, two events that overlap, the line of now.", "C3.2, C4.0, C4.2", "L", "C-07"),
        ("C-10", "The month", "Days hold what is fixed; each week begins with what it holds; an event across days is one band. On a phone, the dots and the chosen day.", "C3.3, C4.0", "M", "C-07"),
        ("C-11", "An event's page, and the card", "The property line of an event: when, where, how it repeats, its reminder, each a control. The card where a thing was pressed, for an event, a task, a mark and an event from another calendar.", "C4.0, C5.0, C5.1", "L", "C-01, C-08, #679"),
    ]),
    ("Wave 3: working it", [
        ("C-12", "Making an event", "A row to type in, the time first; <i>New event</i> in find and run; a drag over the hours.", "C5.2", "M", "C-08, C-09, #676"),
        ("C-13", "The keys and the drags", "The keys of C5.0, checked against the page's own, and every drag in its table, each with its key.", "C5.0", "L", "C-08, C-09, C-10"),
        ("C-14", "Colour on the calendar", "The map from each calendar surface to its role, in <code>DESIGN.md</code>.", "C6.0, C6.1", "S", "C-08, #683"),
    ]),
]
AMENDS = [
    ("#668", "Every place on the page header", "The Calendar's header is the range with its arrows and Today, then <i>Day, Week, Month</i>: <i>Rows</i> and <i>Days</i> go (C3.0 amends depth 4's drawing)."),
    ("#678", "Settings: one door, documents out", "This computer gains the list of other calendars, since their addresses stay on this machine (C5.0)."),
    ("#679", "The reading column and the property line", "An event's line is when, where, how it repeats and its reminder (C4.0)."),
    ("#720", "The week and the day", "It writes <code>week:</code> and <code>day:</code> and leaves today's calendar as it is; how the calendar draws a task on its day is C-06 and C-08."),
    ("#721", "Kinds convert", "It converts, and <code>kind: event</code> is read. The event's own lines are C-01 to C-05."),
    ("#729", "The keys and the drags", "A row dragged onto a calendar day lands with C-13."),
]

H = []
A = H.append
A(f'<title>AnyDag Calendar Colour</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n'
  f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">\n<style>\n{CSS}</style>\n')
A('<div class="wrap">')
A('<p class="meta">AnyDag design refresh · issue #652 · the calendar, depth C6 · 4 December 2026</p><h1>The calendar in colour, and the split</h1>')
A('<p class="lede">The last depth. The grey screens take the roles depth 7 agreed, on the four themes depth 8 leaves the app with. No hue is invented and no role is added. Then the work, cut into issues.</p>')

A('<h2>From grey to role</h2><p>Every grey on the calendar maps onto a role that exists, by the rules of 7.0, 7.1 and T7.0.</p>')
A('<div class="scroll"><table><tr><th>On the calendar</th><th>Role</th></tr>' + "".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in ROLES) + "</table></div>")

A('<h2>A week, as a list, on the four themes</h2>')
for cls, name, _ in THEMES:
    A(f"<h3>{name}</h3>" + themed(cls, WEEK))
A('<p class="cap">The one hue that is not the accent is <i>Overdue</i>. In Neutral and Neutral Dark the accent is ink, so the page has one hue in all.</p>')

A('<h2>The same week, in hours</h2>')
for cls, name, _ in THEMES[:2]:
    A(f"<h3>{name}</h3>" + themed(cls, HOURS))

A('<h2>A row\'s states, on the four themes</h2><div class="grid half">')
for cls, name, _ in THEMES:
    A(f"<div><h4>{name}</h4>" + themed(cls, f'<div class="mini flat">{STRIP}</div>') + "</div>")
A("</div>")

A('<h2>Decision 1: what has a hue on the calendar</h2><p>Thursday to Saturday, in hours, drawn in Paper.</p><div class="grid three">')
A(mini("A. Only what is overdue", True, themed("paper", D1),
       "<p>Today's disc and the line of now are ink. An event is told from another calendar's by its shape.</p><p class='soft'>Depth 7 and T7.1 as agreed, and the same page in Neutral. Now is found by its weight, not by a colour.</p>"))
A(mini("B. And now is the accent", False, themed("paper", D1, "hueB"),
       "<p>Today's disc and the line of now take the accent.</p><p class='soft'>Most calendars colour now, and it is found at a glance. It amends 7.1: the accent would say where you are as well as what can be acted on, and in Neutral it is ink again.</p>"))
A(mini("C. And each calendar has a hue", False, themed("paper", D1_CAL, "hueC"),
       "<p>The vault, Work and Family each take one of the theme's ten hues as an edge.</p><p class='soft'>Notion Calendar and Google Calendar. Two calendars are told apart without reading. A hue on every event, a colour to pick for each calendar, and greys in Neutral. C2 left it out.</p>"))
A("</div>")

A('<h2>The split into issues</h2><p>Proposed, not filed. Each lands alone, carries the decisions it builds and an acceptance list, and extends <code>DESIGN.md</code> and <code>docs/architecture/tasks-projects-calendar.md</code> in the same pull request, as the first split agreed.</p>')
for wave, items in ISSUES:
    A(f'<h3>{wave}</h3><div class="scroll"><table><tr><th>#</th><th>Issue</th><th>Builds</th><th>Size</th><th>Needs</th></tr>'
      + "".join(f"<tr><td>{n}</td><td><b>{t}.</b> {d}</td><td>{b}</td><td>{s}</td><td>{need}</td></tr>" for n, t, d, b, s, need in items) + "</table></div>")
A('<h3>What it changes in issues already filed</h3><p>A comment on each, not a rewrite.</p><div class="scroll"><table><tr><th>#</th><th>Issue</th><th>The comment</th></tr>'
  + "".join(f"<tr><td>{n}</td><td>{t}</td><td>{c}</td></tr>" for n, t, c in AMENDS) + "</table></div>")
A('<p class="cap">One thing C5.0 said too easily: <i>the clock Settings says</i>. Settings has <i>Weeks start on</i> and no choice of clock today. C-11 uses the 24-hour clock the calendar already draws, in its fields too; a 12-hour choice is an open question for that issue.</p>')

A('<div class="ask"><h3 style="margin-top:0">What is asked</h3><ol>'
  '<li><b>What has a hue on the calendar.</b> Only what is overdue; that and now in the accent; or each calendar in a hue. Recommended: <b>only what is overdue</b>.</li>'
  '<li><b>The issues.</b> File the fourteen and comment on the six, or change the cut first.</li></ol></div>')
A("</div>")

if __name__ == "__main__":
    (HERE / "colour.html").write_text("\n".join(H))
    print("wrote", HERE / "colour.html", sum(len(x) for x in H) // 1024, "KB")
