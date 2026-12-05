#!/usr/bin/env python3
"""The task module, depth T3 (#652): time, projects and kinds. Writes time.html beside itself.

Run with no arguments. It reuses depth T1's list rows and depth T2's marks and file blocks
(../01-brief/build.py, ../02-task/build.py); time.css adds the small lists, the project card and the map.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent


def load(name, folder):
    spec = importlib.util.spec_from_file_location(name, HERE.parent / folder / "build.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


T = load("task", "02-task")
B = T.B
CSS = T.CSS + (HERE / "time.css").read_text()
REC, src, opt = B.REC, T.src, T.opt
task, band = B.task, B.band


def mini(*rows, head=""):
    top = f'<div class="hd">{head}</div>' if head else ""
    return f'<div class="tk mini">{top}<div class="ls">{"".join(rows)}</div></div>'


def act(text):
    return f'<div class="tr pull"><span class="g">{text}</span></div>'


# Decision 1: the day inside the week, on Friday 4 December.
DAY_PICK = mini(band("Today", 2), task("ip", "#31", "Interview customers", "Launch"), task("td", "#33", "Write the copy", "Launch"),
                band("Left this week", 2), task("td", "#29", "Fix the export", "", "Overdue, Tue 1 Dec"), task("td", "#35", "Reply to beta feedback", "Site"),
                head="<b>This week</b><span class=q>30 Nov to 6 Dec</span>")
ORDER = mini(task("ip", "#31", "Interview customers", "Launch"), task("td", "#33", "Write the copy", "Launch"),
             task("td", "#29", "Fix the export", "", "Overdue, Tue 1 Dec"), task("td", "#35", "Reply to beta feedback", "Site"),
             head="<b>This week</b><span class=q>in the order you drag them</span>")
DATES = mini(band("Fri 4 Dec, today", 2), task("ip", "#31", "Interview customers", "Launch"), task("td", "#33", "Write the copy", "Launch"),
             band("Sat 5 Dec", 1), task("td", "#35", "Reply to beta feedback", "Site"),
             band("Earlier", 1), task("td", "#29", "Fix the export", "", "Was Tue 1 Dec"),
             head="<b>Upcoming</b><span class=q>every task on a date</span>")

# Decision 2: Monday 7 December, with two tasks unfinished from the week before.
CARRIED = mini(band("Carried over from last week", 2),
               task("td", "#29", "Fix the export", "", "Overdue, Tue 1 Dec"), task("td", "#35", "Reply to beta feedback", "second week"),
               band("This week", 1), task("td", "#30", "Send the release note", "Launch"), act("Pull from Todo, 6 waiting"),
               head="<b>This week</b><span class=q>7 to 13 Dec</span>")
EMPTIED = mini(band("This week", 1), task("td", "#30", "Send the release note", "Launch"), act("Pull from Todo, 8 waiting"),
               head="<b>This week</b><span class=q>7 to 13 Dec</span>")
ROLLED = mini(band("This week", 3), task("td", "#29", "Fix the export", "", "Overdue, Tue 1 Dec"), task("td", "#35", "Reply to beta feedback", "Site"),
              task("td", "#30", "Send the release note", "Launch"), head="<b>This week</b><span class=q>7 to 13 Dec</span>")

PROJECT_FILE = """---
title: Launch
kind: project
state: active
target: 2026-12-18
milestones:
  - Beta closes, 2026-12-09
  - Launch review, 2026-12-17
---
The spring release: the export fixed, the copy written,
five customers heard."""

PROJECT = f"""<div class="m card">
  <div class="top"><b class="ttl">Launch</b></div>
  <div class="props"><span>Active</span><span>Target Fri 18 Dec</span></div>
  <div class="prog"><span class="pg"><i style="width:37.5%"></i></span>3 of 8 done</div>
  <p>The spring release: the export fixed, the copy written, five customers heard.</p>
  <div class="sec">Milestones</div>
  <div class="ms"><b>Beta closes</b><span>Wed 9 Dec</span><span>2 of 3</span></div>
  {T.row("ip", "#31", "Interview customers", "High")}
  <div class="ms"><b>Launch review</b><span>Thu 17 Dec</span><span>1 of 5</span></div>
  {T.row("td", "#33", "Write the copy", "High")}
  {T.row("td", "#30", "Send the release note")}
</div>"""

MAP = """<svg class="map" viewBox="0 0 720 210" role="img" aria-label="A note, a task and an event each convert into the other two in one step; a task that grew becomes a project.">
  <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="ah"/></marker></defs>
  <g class="nd"><rect x="20" y="70" width="150" height="56" rx="10"/><text x="95" y="94" class="nm">Note</text><text x="95" y="112" class="sb">no line</text></g>
  <g class="nd"><rect x="285" y="70" width="150" height="56" rx="10"/><text x="360" y="94" class="nm">Task</text><text x="360" y="112" class="sb">kind: task</text></g>
  <g class="nd"><rect x="550" y="70" width="150" height="56" rx="10"/><text x="625" y="94" class="nm">Event</text><text x="625" y="112" class="sb">kind: event</text></g>
  <g class="nd"><rect x="285" y="160" width="150" height="40" rx="10"/><text x="360" y="185" class="nm">Project</text></g>
  <path class="ar" d="M172 98H283" marker-start="url(#ah)" marker-end="url(#ah)"/>
  <path class="ar" d="M437 98H548" marker-start="url(#ah)" marker-end="url(#ah)"/>
  <path class="ar" d="M95 68C95 14 625 14 625 68" marker-start="url(#ah)" marker-end="url(#ah)"/>
  <path class="ar" d="M360 128V158" marker-end="url(#ah)"/>
  <text x="227" y="88" class="lb">gains a number</text><text x="492" y="88" class="lb">its day, at an hour</text>
  <text x="360" y="22" class="lb">a note with a time</text><text x="444" y="148" class="lb" style="text-anchor:start">a task that grew</text>
</svg>"""

CONVERT = [
    ("Note to task", "It gains <code>kind: task</code> and a number if it never had one. It lands in Inbox, or in Todo and this week if it was made a task by dropping it there."),
    ("Task to event", "It starts on the task's day, else its due date, else today, at the next whole hour and for an hour. Its state is no longer shown."),
    ("Event to task", "Its day is the day the event starts. Its state is the one it had before, else Todo."),
    ("Task or event to note", "Only the kind goes. The number still links to it."),
    ("Task to project", "For a task that grew: its sub-tasks become the project's tasks, and its description the project's."),
]

KEPT = """title: Interview customers
number: 31
state: in-progress
priority: high
week: 2026-W49
---
Five calls about the export."""
CLEAN = """title: Interview customers
number: 31
---
Five calls about the export."""

PAGE = f"""<title>AnyDag Tasks Time</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <p class="soft" style="font-size:13px">AnyDag design refresh, issue 652 · the task module, depth T3 · 4 December 2026</p>
  <h1>Time, projects and kinds</h1>
  <p class="lede">The other half of the model: how a week and a day are planned, what happens when a week ends, what a project is, and how a note, a task and an event turn into each other.</p>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    <div class="box"><h3>The week is the calendar's</h3><p>It starts on the day <i>Weeks start on</i> says in Settings. A task planned for it carries <code>week: 2026-W49</code>. A sub-task has a week of its own.</p></div>
    <div class="box"><h3>Due is a deadline, and rare</h3><p><code>due:</code> is a date something outside you sets. It is not a plan: most tasks have a week and no due date. Overdue is said in words.</p></div>
    <div class="box"><h3>A task has a day, not an hour</h3><p>It shows on the calendar on its day. A thing with an hour is an event; a task that needs one becomes an event in one step.</p></div>
  </div>

  <h2>Decision 1: the day inside the week</h2>
  <p>Friday 4 December, with four tasks left in the week.</p>
  <div class="dir">
    {opt("A. A week, and a day you pick", "Each morning you pick from the week what today holds: one key on a row. A pick is <code>day: 2026-12-04</code>. What is not finished goes back to <i>Left this week</i> the next morning.",
         "Two sizes of promise: the week, and today. One more line and one more key. A day never has to be given to a task you are not doing yet.", DAY_PICK, True)}
    {opt("B. A week, in your order", "No day. The week is one list you drag into order, and today is whatever is on top.",
         "Linear's cycle as it is. One concept fewer. Nothing separates what today holds from the rest of the week, and the order has to be kept somewhere.", ORDER)}
    {opt("C. Every task on a date", "No week line. Planning is giving each task a date, and this week is the dates that fall in it.",
         "Things. It reads like a calendar. Every task needs a date to be planned at all, and a date that passes is a small failure each time.", DATES)}
  </div>

  <h2>Decision 2: when a week ends</h2>
  <p>Monday 7 December. Two tasks from last week are not finished.</p>
  <div class="dir">
    {opt("A. Carried over, and it says so", "They stay at the top of the new week under their own heading, each saying how long it has been carried, until you keep it, send it to Backlog or cancel it. The log gets a line.",
         "The promise stays visible, and the second week of carrying a task is the moment to drop it. It asks for a decision on Monday.", CARRIED, True)}
    {opt("B. Back to Todo", "The week starts empty. What was not finished returns to Todo, to be pulled again or not.",
         "A clean start. Nothing shows that the same task has been pulled four weeks running.", EMPTIED)}
    {opt("C. Rolled over", "They move into the new week by themselves.",
         "Linear's default. No decision is asked, and a week stops meaning anything: it only grows.", ROLLED)}
  </div>

  <h2>Decision 3: what a project is</h2>
  <div class="grid two">
    <div><h3>A. A thing of its own kind {REC}</h3>{PROJECT}</div>
    <div>{src(PROJECT_FILE)}
      <div class="note"><p><code>kind: project</code>: a goal in words, a state (planned, active, paused, done, cancelled), a target date, and milestones that group its tasks. How far along it is comes from its tasks. <b>A task joins by a line</b>, <code>project: Launch</code>, so its file can be anywhere and joining moves nothing.</p>
        <p class="soft">Linear's projects. It answers finding 7. A project renamed rewrites that line in each of its tasks, as a renamed tag does today.</p></div></div>
  </div>
  <div class="dir" style="margin-top:14px">
    {opt("B. A folder, with a goal and a date", "As today: a task is in a project when its file is in the project's folder. The project's note gains a target date and its progress.",
         "Nothing new to learn, and the folder is the project in every other editor. Joining still moves the file, a task cannot be in a project and stay where it is, and there are no milestones.")}
    {opt("C. A view over a tag", "No project at all. <i>Launch</i> is a tag and a kept view of the tasks that carry it.",
         "The least machinery. No goal, no date, no state and no sense of being finished.")}
  </div>

  <h2>How the kinds convert</h2>
  <p>Settled at T1.0: any kind becomes any other in one step, and the text, the links, the number and the log stay. The step is <i>Turn into</i> in the page's More menu, in a row's menu and in find and run.</p>
  {MAP}
  <div class="scroll"><table>
    <tr><th>Converting</th><th>What happens</th></tr>
    {"".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in CONVERT)}
  </table></div>

  <h2>Decision 4: what a conversion leaves behind</h2>
  <p>The task <i>Interview customers</i>, turned into a note.</p>
  <div class="dir">
    {opt("A. Everything stays in the file", "Only the kind line goes. The state, the priority and the week stay, unread, so turning it back into a task restores it exactly as it was.",
         "Converting is safe to try and to undo, at any distance in time. A note can carry lines that mean nothing while it is a note.", src(KEPT), True)}
    {opt("B. The old kind's lines go", "The number and the log stay. The state, the priority and the week are removed, and a task made from it again starts in Inbox.",
         "The file says only what is true now. Converting back is a fresh start, which is the loss finding 9 describes.", src(CLEAN))}
  </div>

  <h2>What is asked</h2>
  <ol>
    <li><b>The day inside the week.</b> A week and a day you pick; a week in your order; or every task on a date. Recommended: <b>a week, and a day you pick</b>.</li>
    <li><b>When a week ends.</b> Carried over and it says so; back to Todo; or rolled over. Recommended: <b>carried over</b>.</li>
    <li><b>What a project is.</b> A thing of its own kind, joined by a line; a folder with a goal and a date; or a view over a tag. Recommended: <b>its own kind</b>.</li>
    <li><b>What a conversion leaves behind.</b> Everything stays in the file; or the old kind's lines go. Recommended: <b>everything stays</b>.</li>
  </ol>
</div>
"""

(HERE / "time.html").write_text(PAGE)
print("wrote", HERE / "time.html", len(PAGE) // 1024, "KB")
