#!/usr/bin/env python3
"""The task module, depth T4 (#652): the places. Writes places.html beside itself.

Run with no arguments. It reuses depth T3's small lists (../03-time/build.py), which bring depth T1's
window sketch and depth T2's file blocks; places.css adds the nested sidebar, the task pane and the board.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("time3", HERE.parent / "03-time" / "build.py")
W = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(W)
CSS = W.CSS + (HERE / "places.css").read_text()
REC, src, opt, task, band, mini = W.REC, W.src, W.opt, W.task, W.band, W.mini


def sb(*rows):
    out = '<div class="sb"><div class="r"><b class="g">Studio</b></div><div class="fld"><span>Find or run</span><span class="kb">Ctrl K</span></div>'
    for row in rows:
        if isinstance(row, str):
            out += f'<div class="lab">{row}</div>'
        else:
            name, count, flag = (list(row) + ["", ""])[:3]
            cls = (" cur" if "cur" in flag else "") + (" in" if "in" in flag else "") + (" soft" if "soft" in flag else "")
            out += f'<div class="r{cls}"><span class="g">{name}</span><span class="n">{count}</span></div>'
    return out + "</div>"


def win(sidebar, head, body, label, h=344, cls="ls"):
    return (f'<div class="scroll"><div class="tk" style="height:{h}px" role="img" aria-label="{label}">{sidebar}'
            f'<div class="rt"><div class="hd">{head}</div><div class="{cls}">{body}</div></div></div></div>')


WEEK_HEAD = '<b>This week</b><span class="q">30 Nov to 6 Dec</span><span class="g"></span><span class="q">Display</span><span class="pb">New task</span>'
WEEK_BODY = (band("Today", 2) + task("ip", "#31", "Interview customers", "Launch · High") + task("td", "#33", "Write the copy", "Launch · High")
             + band("Left this week", 2) + task("td", "#29", "Fix the export", "", "Overdue, Tue 1 Dec") + task("td", "#35", "Reply to beta feedback", "Site"))
FILES = ("Files", ("Meetings",), ("Notes",), ("Tasks",))

# Decision 1: where the places sit.
IN_SIDEBAR = win(
    sb(("Home",), ("Tasks",), ("Inbox", 2, "in"), ("This week", 4, "in cur"), ("All tasks", "", "in"), ("Projects", "", "in"),
       ("Launch", "3 of 8", "in"), ("Overdue", 1, "in"), ("Calendar",), ("Quizzes",), ("Graph",), *FILES),
    WEEK_HEAD, WEEK_BODY, "The sidebar with Tasks opened: Inbox, This week, All tasks, Projects, then a pinned project and a pinned view.", 420)
IN_HEADER = win(
    sb(("Home",), ("Tasks", 2, "cur"), ("Calendar",), ("Quizzes",), ("Graph",), *FILES),
    '<b>Tasks</b><span class="sw"><span>Inbox 2</span><span class="on">This week</span><span>All</span><span>Projects</span></span><span class="q">Views</span>'
    '<span class="g"></span><span class="q">Display</span><span class="pb">New task</span>',
    WEEK_BODY, "Tasks as one sidebar row, with its places as a switch in the page header.", 300)
AS_MODE = win(
    sb(("Home",), ("Tasks", "", "cur"), ("Calendar",), ("Quizzes",), ("Graph",), "Tasks", ("Inbox", 2), ("This week", 4, "cur"), ("All tasks",),
       "Projects", ("Launch", "3 of 8"), ("Site", "1 of 4"), "Views", ("Overdue", 1), ("Show files", "", "soft")),
    WEEK_HEAD, WEEK_BODY, "The sidebar's lower list holding the tracker's places in place of the files.", 420)

# Decision 2: opening a task.
PANE = """<div class="pane"><div class="pt"><span class="s ip"></span><span class="id">#31</span><b>Interview customers</b></div>
<div class="pl">In progress · High · Launch · today</div>
<p>Five calls about the export, to hear where people get stuck.</p>
<div class="chk"><span class="c on"></span>Pick five customers</div><div class="chk"><span class="c"></span>Write the questions</div>
<div class="sec">Log</div>
<div class="lg"><span>2 Dec</span>Todo to In progress</div><div class="lg say"><span>3 Dec</span>Two calls done. Both stopped at the CSV step.</div></div>"""
SIDE = sb(("Home",), ("Tasks",), ("Inbox", 2, "in"), ("This week", 4, "in cur"), ("All tasks", "", "in"), ("Projects", "", "in"), ("Calendar",), ("Quizzes",), ("Graph",))
NARROW = (band("Today", 2) + task("ip", "#31", "Interview customers", extra="sel") + task("td", "#33", "Write the copy")
          + band("Left this week", 2) + task("td", "#29", "Fix the export") + task("td", "#35", "Reply to beta feedback"))
SPLIT = win(SIDE, WEEK_HEAD, f'<div class="ls">{NARROW}</div>{PANE}', "The list narrowed to marks, numbers and titles, with the chosen task open beside it.", 300, "spl")
PEEK = win(SIDE, WEEK_HEAD, WEEK_BODY + f'<div class="peek">{PANE}</div>', "The list at full width with a sheet holding the task over its right half.", 300)
FULL = win(SIDE, '<span class="q">This week</span><span class="q">/</span><b>#31</b><span class="g"></span><span class="q">1 of 4</span><span class="q">More</span>',
           PANE, "The task as a page of its own, with its place in the list said in the header.", 300, "full")

# Decision 3: how a view is kept.
VIEW_ROWS = (task("ip", "#31", "Interview customers", "High"), task("td", "#33", "Write the copy", "High"))
NAMED = mini(*VIEW_ROWS, head="<b>Launch, high</b><span class=q>a kept view of All tasks</span>")
REMEMBERED = mini(*VIEW_ROWS, head="<b>All tasks</b><span class=q>Project is Launch, Priority is High</span>")
VIEW_FILE = """---
title: Launch, high
kind: view
of: tasks
filter: project is Launch, priority is high
group: state
---"""


# Decision 4: the shapes a list takes.
def col(name, n, *cards):
    return (f'<div class="col"><b>{name} <span class="n">{n}</span></b>'
            + "".join(f'<div class="cd"><span class="id">{i}</span>{t}</div>' for i, t in cards) + "</div>")


BOARD = ('<div class="brd" role="img" aria-label="The Launch project as a board: a column for each state, a card for each task.">'
         + col("Backlog", 1, ("#34", "Record the demo")) + col("Todo", 2, ("#33", "Write the copy"), ("#30", "Send the release note"))
         + col("In progress", 1, ("#31", "Interview customers")) + col("In review", 1, ("#28", "Draft the pricing page"))
         + col("Done", 3, ("#24", "Book the room"), ("#21", "Choose the date"), ("#19", "Write the brief")) + "</div>")

PLACES = [
    ("Inbox", "What was captured and not yet decided: the tasks in state Inbox", "Each is sent to Todo, to Backlog or cancelled; the place is meant to be empty"),
    ("This week", "The plan: Today, Left this week, Carried over, Done this week", "Where the module opens"),
    ("All tasks", "Every task, grouped by state. Backlog is one of its bands", "The tracker: Filter, Order and Display"),
    ("Projects", "Every project with its state, target date and progress", "A project opens as a page: its goal, its milestones and its tasks"),
    ("A kept view", "A filter, an order and a display, under a name", "Decision 3"),
]

PAGE = f"""<title>AnyDag Tasks Places</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <p class="soft" style="font-size:13px">AnyDag design refresh, issue 652 · the task module, depth T4 · 4 December 2026</p>
  <h1>The places</h1>
  <p class="lede">The model is agreed. This depth is where it lives in the app: which places the module has, where they sit, how a task opens, how a view is kept and what shapes a list takes. The screens themselves are the next depth.</p>

  <h2>Settled with no fork</h2>
  <div class="scroll"><table>
    <tr><th>Place</th><th>Holds</th><th>Note</th></tr>
    {"".join(f"<tr><td>{a}</td><td>{b}</td><td>{c}</td></tr>" for a, b, c in PLACES)}
  </table></div>
  <div class="grid three" style="margin-top:14px">
    <div class="box"><h3>A task lands where it was made</h3><p>Made from anywhere, it lands in Inbox. Made in This week, it is in Todo and in this week. Made in a project, it is in that project's Backlog.</p></div>
    <div class="box"><h3>A task is still a file</h3><p>A new one is made in one folder, <code>Tasks/</code> unless the vault says otherwise, named after its title as a note is. It can be moved anywhere and nothing changes.</p></div>
    <div class="box"><h3>Home and the calendar read the plan</h3><p>Home's Today is today's picks and today's events, then how many are left this week. The calendar draws a task on its day and a deadline on its due date.</p></div>
  </div>

  <h2>Decision 1: where the places sit</h2>
  <p>Depth 2 agreed a sidebar of five named places, then the files. Tasks is one of the five.</p>

  <h3>A. In the sidebar, under Tasks {REC}</h3>
  {IN_SIDEBAR}
  <div class="note"><p>The Tasks row opens like a folder: Inbox, This week, All tasks and Projects, then whatever is pinned, a project or a kept view. Closed, it is one row. <b>Optimises for</b> one click to the week from anywhere, and an Inbox count that is always in view.</p>
    <p class="soft"><b>Costs:</b> Linear's sidebar. Four to eight more rows above the files, and it amends decision 2.1: one of the five places has places inside it.</p></div>

  <h3 style="margin-top:22px">B. In the page's header</h3>
  {IN_HEADER}
  <div class="note"><p>Tasks stays one row. Its places are a switch in the header, as depth 4 drew <i>Open, Done, All</i>, and kept views are a menu beside it.</p>
    <p class="soft"><b>Costs:</b> the sidebar stays as agreed. Every place is two clicks from a note, a pinned project has nowhere to be, and the header carries six things before Display.</p></div>

  <h3 style="margin-top:22px">C. The sidebar follows the place</h3>
  {AS_MODE}
  <div class="note"><p>While Tasks is open, the sidebar's lower list is the tracker's: places, projects and views where the files were.</p>
    <p class="soft"><b>Costs:</b> room for every project and view. It is a mode: the files are gone while tasks are open, and a note cannot be dragged onto a project.</p></div>

  <h2>Decision 2: opening a task</h2>
  <p>Finding 5: today a click replaces the list with the task.</p>

  <h3>A. Beside the list {REC}</h3>
  {SPLIT}
  <div class="note"><p>The page splits. The list narrows to marks, numbers and titles, and the task takes the rest at reading width. J and K walk the list and the task follows. Enter opens it as a page in its own tab.</p>
    <p class="soft"><b>Costs:</b> a mail client's layout. The list loses its facts while a task is open, and when the page is under about 900 px the task opens as a page instead.</p></div>

  <h3 style="margin-top:22px">B. A sheet over the list</h3>
  {PEEK}
  <div class="note"><p>The list keeps its width and a sheet with the task comes over its right half.</p>
    <p class="soft"><b>Costs:</b> Linear's peek and Notion's side peek. Nothing reflows. The sheet covers the facts of every row, and it is a third thing at the right edge beside Details and the Assistant.</p></div>

  <h3 style="margin-top:22px">C. A page of its own</h3>
  {FULL}
  <div class="note"><p>As today, and as Linear and GitHub open an issue: the task replaces the list, and the header says <i>1 of 4</i> with J and K to step.</p>
    <p class="soft"><b>Costs:</b> the most room for the task. Finding 5 stands.</p></div>

  <h2>Decision 3: how a view is kept</h2>
  <p>Finding 6: today a filter is forgotten when the page is left.</p>
  <div class="dir">
    {opt("A. A name, kept in the vault", "Every place remembers its own Filter, Order and Display. <i>Keep view</i> gives the current one a name; it is found in find and run and can be pinned under Tasks. The names are kept in the vault's settings folder beside the tags, so they sync and an agent can list them.",
         "Linear's custom views. A list of views to look after.", NAMED, True)}
    {opt("B. Remembered, not named", "Each place remembers the last Filter, Order and Display it had, and that is all.",
         "Nothing to manage. One filter per place, so <i>Launch, high</i> and <i>Overdue</i> cannot both be kept.", REMEMBERED)}
    {opt("C. A view is a file", "A view is a document in the tree. It can be linked, moved into a folder and embedded in a note.",
         "Obsidian's Bases and Notion's linked database. The most a view can be, and a new kind of file to parse, edit and give to an agent. Nothing in A prevents it later.", src(VIEW_FILE))}
  </div>

  <h2>Decision 4: the shapes a list takes</h2>
  <div class="grid two">
    <div><h3>A. A list, and a board {REC}</h3>{BOARD}</div>
    <div class="note"><p>Display offers <i>List</i> or <i>Board</i> in All tasks, in a project and in a kept view. A board's columns are the states, a card is a task, and dragging a card changes its state. Empty columns fold to their heading. This week stays a list: its bands are days, not states.</p>
      <p class="soft">Linear's and GitHub Projects' two layouts. A second layout to draw, to key and to keep in step with the list.</p></div>
  </div>
  <div class="dir" style="margin-top:14px">
    {opt("B. A list only", "One layout everywhere, grouped by state.", "The least to build. How the work is spread across the states is read from band counts, and a state is changed by a key or a menu, never by a drag.")}
    {opt("C. A list, a board and a timeline", "A third layout: projects and their milestones along dates.", "Linear's timeline. It suits many projects with dates; one person's vault has a few, and the calendar already shows a target date.")}
  </div>

  <h2>What is asked</h2>
  <ol>
    <li><b>Where the places sit.</b> In the sidebar under Tasks; in the page's header; or the sidebar follows the place. Recommended: <b>in the sidebar, under Tasks</b>.</li>
    <li><b>Opening a task.</b> Beside the list; a sheet over the list; or a page of its own. Recommended: <b>beside the list</b>.</li>
    <li><b>How a view is kept.</b> A name kept in the vault; remembered and not named; or a view is a file. Recommended: <b>a name, kept in the vault</b>.</li>
    <li><b>The shapes a list takes.</b> A list and a board; a list only; or a list, a board and a timeline. Recommended: <b>a list and a board</b>.</li>
  </ol>
</div>
"""

(HERE / "places.html").write_text(PAGE)
print("wrote", HERE / "places.html", len(PAGE) // 1024, "KB")
