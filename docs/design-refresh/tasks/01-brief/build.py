#!/usr/bin/env python3
"""The task module, depth T1 (#652): writes brief.html beside itself.

Run with no arguments. The page's furniture is the landing drawings' (../../landing/03-first-screen/first-screen.css,
up to its frames); brief.css adds the window sketch the three directions are drawn in. Greyscale only.
"""
from pathlib import Path

HERE = Path(__file__).parent
BASE = (HERE.parent.parent / "landing" / "03-first-screen" / "first-screen.css").read_text()
CSS = BASE[:BASE.index("/* A frame")] + (HERE / "brief.css").read_text()
REC = '<span class="tag">Recommended</span>'


def side(*rows):
    out = '<div class="sb"><div class="r"><b class="g">Studio</b></div><div class="fld"><span>Find or run</span><span class="kb">Ctrl K</span></div>'
    for row in rows:
        if isinstance(row, str):
            out += f'<div class="lab">{row}</div>'
        else:
            name, count, cur = (list(row) + ["", ""])[:3]
            out += f'<div class="r{" cur" if cur else ""}"><span class="g">{name}</span><span class="n">{count}</span></div>'
    return out + "</div>"


def task(state, num, title, facts="", warn="", extra=""):
    mark = f'<span class="s {state}"></span>' if state != "box" else '<span class="c"></span>'
    ident = f'<span class="id">{num}</span>' if num else ""
    return (f'<div class="tr {extra}">{mark}{ident}<span class="g">{title}</span>'
            f'{f"<span class=w>{warn}</span>" if warn else ""}{f"<span class=f>{facts}</span>" if facts else ""}</div>')


def band(name, count, note=""):
    return f'<div class="bd">{name} <span class="n">{count}</span>{f"<span class=f>{note}</span>" if note else ""}</div>'


def window(sidebar, head, body, label):
    return (f'<div class="scroll"><div class="tk" role="img" aria-label="{label}">{sidebar}'
            f'<div class="rt"><div class="hd">{head}</div><div class="ls">{body}</div></div></div></div>')


TRACKER = window(
    side(("Inbox", 2), ("My work", 6, 1), "Views", ("Active", 6), ("Backlog", 9), ("Overdue", 1), "Projects", ("Launch", 5), ("Site", 2)),
    '<b>My work</b><span class="q">6 active</span><span class="g"></span><span class="q">Filter</span><span class="q">Display</span><span class="pb">New task</span>',
    band("In progress", 1) + task("ip", "#31", "Interview customers", "Launch · High · today")
    + band("Todo", 4) + task("td", "#29", "Fix the export", "", "Overdue, Tue 1 Dec") + task("td", "#33", "Write the copy", "Launch · High · today")
    + task("td", "#35", "Reply to beta feedback", "Site") + task("td", "#27", "Renew the domain", "Sat 12 Dec")
    + band("Backlog", 9) + task("bk", "#34", "Record the demo", "Launch") + task("bk", "#36", "Price the team plan", "Site"),
    "A tracker: every active task in one list grouped by state, each with a number.")

WEEK = window(
    side(("Inbox", 2), ("This week", 4, 1), ("Backlog", 9), ("All tasks", ""), "Projects", ("Launch", 5), ("Site", 2)),
    '<b>This week</b><span class="q">30 Nov to 6 Dec</span><span class="pg"><i></i></span><span class="q">5 of 9 done</span><span class="g"></span><span class="q">Display</span><span class="pb">New task</span>',
    band("Today", 2) + task("ip", "#31", "Interview customers", "Launch · High") + task("td", "#33", "Write the copy", "Launch · High")
    + band("Left this week", 2) + task("td", "#29", "Fix the export", "carried over", "Overdue, Tue 1 Dec") + task("td", "#35", "Reply to beta feedback", "Site")
    + band("Done this week", 5) + task("dn", "#24", "Book the room", "Launch", extra="done") + task("dn", "#22", "Set up the status page", "Site", extra="done")
    + '<div class="tr pull"><span class="g">Pull from the backlog</span><span class="f">9 waiting</span></div>',
    "A tracker with a week: the tasks promised for this week, today's first, with what is done and what carried over.")

PLANNER = window(
    side(("Inbox", 2), ("Today", 3, 1), ("Upcoming", ""), ("Anytime", ""), ("Someday", ""), "Lists", ("Launch", 5), ("Site", 2)),
    '<b>Today</b><span class="q">Fri 4 Dec</span><span class="g"></span><span class="pb">New to-do</span>',
    task("box", "", "Interview customers", "Launch") + task("box", "", "Write the copy", "Launch") + task("box", "", "Fix the export", "", "Overdue, Tue 1 Dec")
    + band("This evening", 1) + task("box", "", "Reply to beta feedback", "Site"),
    "A planner: today's to-dos as a plain checklist, with no numbers or states.")


def finding(n, title, body, pic=None, alt=""):
    img = f'<img src="screens/{pic}" width="1440" height="900" loading="lazy" alt="{alt}">' if pic else ""
    return f'<div class="finding"><h3><span class="num">{n}</span>{title}</h3><p>{body}</p>{img}</div>'


FINDINGS = [
    ("Nothing says what to do now",
     "The page opens on every open task, grouped by status. The only time a task knows is a due date, and <i>Due soon</i> lives on Home, away from the list. Staying on track needs a plan: the few things promised for today and this week.",
     "tasks.webp", "The Tasks page today: four open tasks grouped under In progress and To do."),
    ("Everything open is To do",
     "Three fixed statuses: to do, in progress, done. There is no place for <i>not yet</i> and none for <i>decided not to</i>, so the open list is the whole pile and it only grows.", None, ""),
    ("A task has no name but its title",
     "No number to say, type or link by. In the sidebar a task is one more file in the tree, between a board and a table.", None, ""),
    ("A task remembers nothing",
     "Its page is a note with a panel beside it. <i>Changed: just now</i> is all the history there is: when it was started, what was tried, why it slipped are nowhere unless typed into the description. In the dev vault the title is also drawn twice.",
     "task-note.webp", "A task's own page today: the title twice, and a Properties panel at the right."),
    ("Opening a task leaves the list",
     "A click replaces the list with the task, and <i>3 of 4</i> with two arrows is the way back and forth. There is no way to read a task with the list still in view.", None, ""),
    ("A filter is forgotten, and controls come first",
     "Filter is this page's state, not something kept, so <i>Launch, high priority</i> is rebuilt each time. Before the first group's heading there are three rows of controls, about 130 px on the picture: the tabs, the filter line and the new-task row.", None, ""),
    ("A project is a folder",
     "Joining one moves the file. A project has a status, a colour and three counts; it has no goal, no date, no milestones and no sense of how far along it is.",
     "project-note.webp", "A project's page today: status, colour and counts of tasks above a note."),
    ("Tasks do not know each other",
     "A sub-task is a check item in the description, with no status or date of its own. Nothing says that one task waits for another.", None, ""),
    ("Converting is a one-way street",
     "A note becomes a task or an event and back. An event cannot become a task, or a task an event, without passing through a note, and <i>Not a task</i> throws the priority away with the status.", None, ""),
]

KEEPS = [
    ("Plain files", "A task is a Markdown file in the folder, readable without the app. That is the product, not a habit."),
    ("The keys", "J and K, one key per property, X to select, one click to finish with an Undo where the click was."),
    ("Filter, Order and Display", "The rules exist and are tested without a browser. What changes is where they are kept and how they are shown."),
    ("Two writers", "A person and an agent write the same file, and every action is also an MCP tool."),
]

PAGE = f"""<title>AnyDag Tasks Brief</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <p class="soft" style="font-size:13px">AnyDag design refresh, issue 652 · the task module, depth T1 · 4 December 2026</p>
  <h1>Tasks, from scratch</h1>
  <p class="lede">The maintainer's brief: after notes, tasks are what matter most, because they keep the work on track, and today's module does not feel right. Something like GitHub Issues or Linear. Nothing has to stay compatible. A task, a note and an event must convert into each other.</p>

  <h2>What is wrong today</h2>
  <p>Measured on the app as it ships, with <code>docs/architecture/tasks-projects-calendar.md</code> beside it. The mechanics are sound: the list is fast, the keys are good. What is missing is what a tracker is for.</p>
  <div class="findings">
    {"".join(finding(i + 1, *f) for i, f in enumerate(FINDINGS))}
  </div>

  <h2>What stays, even from scratch</h2>
  <div class="grid three">
    {"".join(f'<div class="box"><h3>{t}</h3><p>{b}</p></div>' for t, b in KEEPS)}
  </div>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    <div class="box"><h3>One item, three kinds</h3><p>A note, a task and an event are the same file. Converting changes its kind and keeps its text, its links, its number and its history. Any kind becomes any other in one step.</p></div>
    <div class="box"><h3>Nothing is kept for its own sake</h3><p>The file's lines, the statuses and the pages can all change. Old task files are converted by a command a person runs, never by opening the vault.</p></div>
    <div class="box"><h3>It lives in the agreed shell</h3><p>The page header, Display, the Details panel, find and run and the list row from depths 2 to 7. Drawings are grey until the last depth.</p></div>
  </div>

  <h2>Decision 1: what the module is</h2>
  <p>Three answers to the same vault on the same Friday. The sidebars here only show each idea's places; where they sit in the app is depth T3.</p>

  <h3>A. A tracker</h3>
  {TRACKER}
  <div class="note"><p>Linear without cycles, or GitHub Issues with a project view. Every task is an issue: a number, a state from backlog to cancelled, a description and a history. Lists are views you save. <b>Optimises for</b> many tasks across several projects.</p>
    <p class="soft"><b>Costs:</b> nothing says what today is. Each morning the plan is rebuilt by reading the active list, and a tracker run by one person tends to become a backlog.</p></div>

  <h3 style="margin-top:22px">B. A tracker with a week {REC}</h3>
  {WEEK}
  <div class="note"><p>Everything in A, and one more idea: <b>the week</b>, which is Linear's cycle for one person. You pull tasks into it, today's sit first, what is done stays in view, and what is left on Monday carries over and says so. <b>Optimises for</b> staying on track: a small promise, kept or visibly not.</p>
    <p class="soft"><b>Costs:</b> one more concept and a two-minute habit of planning the week. Skipped, it falls back to A, with a week that is empty.</p></div>

  <h3 style="margin-top:22px">C. A planner</h3>
  {PLANNER}
  <div class="note"><p>Things. Inbox, Today, Upcoming, Anytime, Someday; a task is a to-do you tick, a project is a list. <b>Optimises for</b> the day and for lightness.</p>
    <p class="soft"><b>Costs:</b> it is not a tracker: no numbers, no states between open and done, no history. It suits errands better than a product being built, and it is the furthest from what was asked.</p></div>

  <div class="scroll"><table>
    <tr><th>Beside</th><th>What it does with tasks</th><th>Nearest direction</th></tr>
    <tr><td>Linear</td><td>Issues with states and numbers; cycles; My issues; saved views; a peek beside the list</td><td>B, and A without cycles</td></tr>
    <tr><td>GitHub Issues</td><td>A number, labels, a description and a timeline; Projects add views and iterations</td><td>A</td></tr>
    <tr><td>Things</td><td>Today and Upcoming; projects as lists with headings; no states</td><td>C</td></tr>
    <tr><td>Notion</td><td>A database you configure: any property, any view, nothing decided for you</td><td>A, built by hand</td></tr>
    <tr><td>Obsidian</td><td>Check lines inside notes, gathered by a plugin's query</td><td>none: tasks are lines, not things</td></tr>
    <tr><td>Craft</td><td>To-dos inside documents and daily notes, with a combined task list</td><td>C</td></tr>
  </table></div>
  <p class="cap">Described from memory of each product, not re-fetched for this depth.</p>

  <h2>Decision 2: who a task can belong to</h2>
  <div class="dir">
    <div class="box rec"><h3>A. Me, or an agent I hand it to {REC}</h3><p>A task has a <i>who</i>. Handed to an agent, it is worked through the Assistant or MCP, what the agent did lands in the task's history, and it comes back as <i>waiting for me</i>.</p>
      <p class="soft">The builder's half of the product, and what Linear and GitHub now do. It adds a state and a surface to design at depth T5.</p></div>
    <div class="box"><h3>B. Me only</h3><p>No <i>who</i>. An agent can still make and change tasks through MCP, as today, but a task is never its job.</p>
      <p class="soft">The simplest model. The app's two halves, tasks and agents, stay strangers.</p></div>
  </div>

  <h2>The depths after this one</h2>
  <div class="scroll"><table>
    <tr><th>Depth</th><th>Subject</th></tr>
    <tr><td>T2</td><td>The model: what a task is (number, states, properties, history, sub-tasks and links between tasks), projects, and how a note, a task and an event convert</td></tr>
    <tr><td>T3</td><td>The places: where tasks live in the app, the views and how they are kept, capture</td></tr>
    <tr><td>T4</td><td>The screens in grey: the list, the task, the week, a project, the board</td></tr>
    <tr><td>T5</td><td>Interaction: making a task from anywhere, keys, drag, many at once, handing one over</td></tr>
    <tr><td>T6</td><td>Colour on the four themes, and the split into issues</td></tr>
  </table></div>
</div>
"""

(HERE / "brief.html").write_text(PAGE)
print("wrote", HERE / "brief.html", len(PAGE) // 1024, "KB")
