#!/usr/bin/env python3
"""The task module, depth T2 (#652): what a task is. Writes task.html beside itself.

Run with no arguments. The page's furniture and the window sketch are depth T1's
(../01-brief/build.py and its brief.css); task.css adds the file, the anatomy card and the state marks.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("brief", HERE.parent / "01-brief" / "build.py")
B = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(B)
CSS = B.CSS + (HERE / "task.css").read_text()
REC = B.REC

FILE = """---
title: Interview customers
kind: task
number: 31
state: in-progress
priority: high
project: Launch
tags: [research]
---
Five calls about the export, to hear where people get stuck.

- [x] Pick five customers
- [ ] Write the questions

## Log
- 2026-11-30 09:12  Made, in Inbox
- 2026-11-30 09:40  Inbox to Todo
- 2026-12-02 10:05  Todo to In progress
- 2026-12-03 16:30  Two calls done. Both stopped at the CSV step."""

STATES = [("in", "Inbox", "captured, not yet decided"), ("bk", "Backlog", "worth doing, not now"), ("td", "Todo", "next"),
          ("ip", "In progress", "being worked on"), ("rv", "In review", "the work is back and waits for me"),
          ("dn", "Done", "finished"), ("cx", "Cancelled", "decided not to")]


def mark(state):
    return f'<span class="s {state}"></span>'


def ladder(keys, renamed=None):
    rows = ""
    for key, name, means in STATES:
        if key in keys:
            rows += f'<div class="st">{mark(key)}<b>{(renamed or {}).get(key, name)}</b><span>{means}</span></div>'
    return f'<div class="m">{rows}</div>'


def row(state, num, title, facts="", warn=""):
    ident = f'<span class="id{" wide" if len(num) > 4 else ""}">{num}</span>' if num else ""
    return (f'<div class="m line">{mark(state)}{ident}<span class="g">{title}</span>'
            f'{f"<span class=w>{warn}</span>" if warn else ""}{f"<span class=f>{facts}</span>" if facts else ""}</div>')


def src(text):
    return f'<pre class="src">{text}</pre>'


def opt(title, body, cost, drawing="", rec=False):
    return (f'<div class="box{" rec" if rec else ""}"><h3>{title}{" " + REC if rec else ""}</h3>{drawing}'
            f'<p>{body}</p><p class="soft">{cost}</p></div>')


ANATOMY = f"""<div class="m card">
  <div class="top">{mark("ip")}<span class="id">#31</span><b class="ttl">Interview customers</b></div>
  <div class="props"><span>In progress</span><span>High</span><span>Launch</span><span>research</span><span>Mine</span></div>
  <p>Five calls about the export, to hear where people get stuck.</p>
  <div class="chk"><span class="c on"></span>Pick five customers</div>
  <div class="chk"><span class="c"></span>Write the questions</div>
  <div class="sec">Sub-tasks <span class="n">1 of 2</span></div>
  {row("dn", "#37", "Book the calls")}
  {row("td", "#38", "Write up what was heard", "", "Blocked by #37")}
  <div class="sec">Log</div>
  <div class="log"><span>30 Nov</span>Made, in Inbox</div>
  <div class="log"><span>30 Nov</span>Inbox to Todo</div>
  <div class="log"><span>2 Dec</span>Todo to In progress</div>
  <div class="log say"><span>3 Dec</span>Two calls done. Both stopped at the CSV step.</div>
</div>"""

LEFT_OUT = [
    ("Estimates and points", "One person's week is measured by how many tasks it holds. They can be added without changing anything here."),
    ("Recurring tasks", "A rule that makes tasks is its own design, and events do not recur yet either."),
    ("Reminders and notifications", "Out of tasks and of the calendar today; a decision for the whole app."),
    ("Other people", "The vault has one user. <i>Who</i> is me or an agent."),
    ("Fields of your own", "Tags already say what a task is about. A custom field is a settings surface and a line no other reader understands."),
    ("Time tracking", "The log says when a task started and finished, which is enough to see how long things take."),
]

PAGE = f"""<title>AnyDag Tasks Model</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <p class="soft" style="font-size:13px">AnyDag design refresh, issue 652 · the task module, depth T2 · 4 December 2026</p>
  <h1>What a task is</h1>
  <p class="lede">The thing itself, before any screen: what it is called, the states it moves through, what it remembers and how tasks know each other. Time, projects and converting are the next depth.</p>

  <h2>A task, in the folder and in the app</h2>
  <div class="grid two">
    <div><h3>The file</h3>{src(FILE)}<p class="cap">A Markdown file like any note. The lines at the top say what it is; the log at the foot is plain text another editor can read.</p></div>
    <div><h3>The same task, as the app understands it</h3>{ANATOMY}<p class="cap">Not a screen. The parts a screen will have to place: the number and state, the properties, the description, the sub-tasks and the log.</p></div>
  </div>
  <p class="cap">Drawn with every recommendation below. The week a task is planned for, its dates and its project are depth T3.</p>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    <div class="box"><h3>A line says the kind</h3><p><code>kind: task</code>. Today a task is any note with a <code>status:</code>, so a note cannot keep its state when it stops being a task. With a line of its own the kind can change and everything else stays.</p></div>
    <div class="box"><h3>Priority stays four words</h3><p>Urgent, high, medium, low, or none. It was decided in #311 and nothing in the audit argues with it.</p></div>
    <div class="box"><h3>Labels are tags</h3><p>A task carries the vault's tags like any document. There is no second vocabulary.</p></div>
    <div class="box"><h3>Who is me, unless it says so</h3><p>No line means mine. <code>who:</code> names an agent, and <i>In review</i> is where its work comes back (T1.2).</p></div>
    <div class="box"><h3>One click still finishes</h3><p>The mark is the checkbox, with the Undo where the click was. Cancelling is in the menu. A finished task reopened goes to Todo.</p></div>
    <div class="box"><h3>The description is a note</h3><p>The whole editor: headings, equations, pictures, links to anything in the vault. Check items stay for the small steps.</p></div>
  </div>

  <h2>Decision 1: what a task is called</h2>
  <div class="dir">
    {opt("A. A number in the vault", "<code>#31</code>, counted once for the whole vault and never reused. Typed in a note it links; typed in find and run it opens. It is minted when something first becomes a task and stays through every conversion.",
         "GitHub's. Short, and it does not change when a task moves project. It says nothing about which project a task is in.", row("ip", "#31", "Interview customers", "Launch · High"), True)}
    {opt("B. A key for each project", "<code>LAU-31</code>: the project's letters and its own count.",
         "Linear's. The name says where the task belongs. Every project needs letters, a task with no project needs some too, and moving a task between projects renames it.", row("ip", "LAU-31", "Interview customers", "High"))}
    {opt("C. No number", "The title is the name, as today, and a link is a link to the file.",
         "Things, Notion and Obsidian. Nothing to mint or keep. A task cannot be said, typed or found by anything shorter than its title.", row("ip", "", "Interview customers", "Launch · High"))}
  </div>

  <h2>Decision 2: the states</h2>
  <div class="dir">
    {opt("A. Seven, fixed", "Three that wait, two under way, two finished. Inbox is where a captured thought lands; In review is where an agent's work, or anything waiting on my look, sits.",
         "Linear's defaults, named once for everyone. The file, the app and an agent all know the same seven words. They cannot be renamed or added to.", ladder("in bk td ip rv dn cx".split()), True)}
    {opt("B. Yours, in three groups", "The same seven to start with. In Settings a state can be renamed, added or removed, inside waiting, under way and finished.",
         "Linear's workflow settings. It fits any way of working. It costs a settings page, a list in the vault every reader must look up, and columns that differ from vault to vault.", ladder("in bk td ip rv dn cx".split(), {"rv": "Waiting on someone", "bk": "Later"}))}
    {opt("C. Five, fixed", "Backlog, Todo, In progress, Done, Cancelled. A captured thought is a Backlog task with a mark, and returned work is In progress.",
         "The fewest words. Inbox and review become marks beside the state, two more things to learn instead of two more states.", ladder("bk td ip dn cx".split()))}
  </div>
  <p class="cap">GitHub has open and closed, with <i>not planned</i>; its Projects add a status of your own. Things has open, completed and cancelled, with Someday as a place.</p>

  <h2>Decision 3: what a task remembers</h2>
  <div class="dir">
    {opt("A. A log, kept in the file", "The app adds a line when the state, the week, the project or the owner changes, and you add lines of your own: what was tried, why it slipped. It is the last section of the file.",
         "GitHub's timeline and Linear's activity, for one person. A task explains itself months later. Every change of state is a line written to the file, which shows in git and in sync.",
         src("## Log\n- 2026-12-02 10:05  Todo to In progress\n- 2026-12-03 16:30  Two calls done."), True)}
    {opt("B. Dates only", "Three lines the app keeps: when it was made, started and finished. Anything else is whatever you type in the description.",
         "Enough to see how long things take, and almost nothing is written. Why a task slipped, or what an agent did, has nowhere to go.",
         src("made: 2026-11-30\nstarted: 2026-12-02\nfinished:"))}
    {opt("C. Nothing", "As today: the file's own modified time.", "Nothing to keep. Finding 4 stands.", src("(no lines)"))}
  </div>

  <h2>Decision 4: how tasks know each other</h2>
  <div class="dir">
    {opt("A. Sub-tasks, and blocked by", "A sub-task is a task with a <code>parent:</code>, so it has a number, a state and a week of its own, and its parent shows <i>1 of 2</i>. <code>blocked-by:</code> names a task that must finish first, and the list says so. Check items stay for steps too small to track.",
         "GitHub's sub-issues and Linear's relations, without <i>related</i> and <i>duplicate</i>: a link in the text already says related. Two more lines to keep true.",
         row("td", "#38", "Write up what was heard", "", "Blocked by #37"), True)}
    {opt("B. Sub-tasks only", "<code>parent:</code> and nothing else.", "Breaking work down is the common need. Waiting on another task is said in words, in the description.", row("ip", "#31", "Interview customers", "1 of 2"))}
    {opt("C. Check items only", "As today: a step is a line in the description.", "Nothing to add. A step cannot have its own state, date or week, and finding 8 stands.", row("ip", "#31", "Interview customers", "1 of 2 items"))}
  </div>

  <h2>Left out, and why</h2>
  <div class="scroll"><table>
    <tr><th>Not in the model</th><th>Why</th></tr>
    {"".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in LEFT_OUT)}
  </table></div>

  <h2>What is asked</h2>
  <ol>
    <li><b>What a task is called.</b> A number in the vault; a key for each project; or no number. Recommended: <b>a number in the vault</b>.</li>
    <li><b>The states.</b> Seven, fixed; yours, in three groups; or five, fixed. Recommended: <b>seven, fixed</b>.</li>
    <li><b>What a task remembers.</b> A log kept in the file; dates only; or nothing. Recommended: <b>a log</b>.</li>
    <li><b>How tasks know each other.</b> Sub-tasks and blocked by; sub-tasks only; or check items only. Recommended: <b>sub-tasks and blocked by</b>.</li>
  </ol>
</div>
"""

(HERE / "task.html").write_text(PAGE)
print("wrote", HERE / "task.html", len(PAGE) // 1024, "KB")
