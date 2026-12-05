#!/usr/bin/env python3
"""The task module, depth T6 (#652): interaction. Writes interaction.html beside itself.

Run with no arguments. The rows, marks and small frames are depth T5's (../05-screens/build.py, which brings
depth 4's window); interaction.css adds the find-and-run sketch, a dialog and a key.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("screens5", HERE.parent / "05-screens" / "build.py")
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)
CSS = P.CSS + (HERE / "interaction.css").read_text()
G, BTN, st, tr, gh, lg, mini = P.G, P.BTN, P.st, P.tr, P.gh, P.lg, P.mini


def k(*keys):
    return " ".join(f'<kbd>{x}</kbd>' for x in keys)


KEYS = [
    (k("J", "K"), "Walk the rows, as now. With a task open beside the list, the task follows."),
    (k("Enter"), "Open the task beside the list. Again: open it as a page in its own tab."),
    (k("Ctrl/⌘", "Enter"), "Finish, or reopen. As now, with the Undo where the row was."),
    (k("S"), "The state menu; " + k("1") + " to " + k("7") + " pick. As now, with seven states."),
    (k("W"), "Into this week, or out of it. New."),
    (k("T"), "Picked for today, or put back. New."),
    (k("P") + " " + k("D") + " " + k("M"), "Priority, due date, project. As now; the project no longer moves the file."),
    (k("L"), "Add a line to the log of the task in hand. New."),
    (k("X"), "Select; Shift with " + k("J") + " or " + k("K") + " extends. Every key above then acts on the selection, and the bar at the foot says how many."),
    (k("N"), "A new task in this place, as a row to type in. As now."),
    (k("Esc"), "Close the task beside the list, then let go of the selection, then of the filter."),
]

DRAGS = [
    ("A row or a card", "This week, in the sidebar", "It is in this week"),
    ("A row in This week", "Today, or Left this week", "It is picked for today, or put back"),
    ("A card on a board", "Another column", "Its state changes (T4.4)"),
    ("A row or a card", "A project in the sidebar or in Projects", "It joins the project; its file does not move"),
    ("A row or a card", "A day in the calendar", "Its day is that day"),
    ("A note in the files", "Inbox or This week", "It becomes a task there (T3.0)"),
    ("A row", "Another task", "It becomes that task's sub-task"),
]

LIFE = [
    (k("Ctrl/⌘", "K") + " Call the printer " + k("Ctrl/⌘", "Enter"), "A task is made, in Inbox, from wherever you are."),
    (k("W"), "On Monday, or whenever: it is in this week, in Todo."),
    (k("T"), "This morning: it is under Today."),
    (k("S") + " " + k("4"), "It is In progress. The log says when."),
    (k("L") + " Left a message, calling back at three", "A line of yours in the log."),
    (k("Ctrl/⌘", "Enter"), "Done. It moves to Done this week, with an Undo."),
]

# Decision 1: making a task from anywhere.
PK_RUN = ('<div class="mb"><div class="pk"><div class="q"><span>Call the printer</span><span class="soft">Ctrl K</span></div>'
          '<div class="s">Nothing in the vault is called that</div>'
          f'<div class="r cur"><span class="g">New task: Call the printer</span>{k("Ctrl/⌘", "Enter")}</div>'
          '<div class="r"><span class="g">New note: Call the printer</span></div>'
          '<div class="r"><span class="g">Search the vault for it</span></div></div></div>')
PK_LINE = ('<div class="mb"><div class="pk"><div class="q"><span>Call the printer</span><span class="soft">New task</span></div>'
           f'<div class="r"><span class="g soft">Lands in Inbox</span>{k("Enter")}</div></div></div>')
PK_FORM = ('<div class="mb"><div class="pk"><div class="q"><span>Call the printer</span></div>'
           '<div class="r soft">Add a description</div>'
           '<div class="r wrap"><span class="chip">Inbox</span><span class="chip">No priority</span><span class="chip">No project</span><span class="chip">Not this week</span></div>'
           f'<div class="r"><span class="g"></span>{BTN("Make task", True)}</div></div></div>')

# Decision 2: handing a task to an agent.
H_TASK = ('<div class="mb"><div class="ti sm">Draft the pricing page</div><div class="pl">' + st("rv") + 'In review · Launch · <b>Waiting for you</b></div>'
          + '<div class="h">Log</div>' + lg("09:10", "Handed to the Assistant") + lg("09:14", "Assistant: three sections drafted in Pricing page", True)
          + lg("09:15", "Came back, In review") + f'<div class="btns">{BTN("Done", True)}{BTN("Send back")}{BTN("Open the chat")}</div></div>')
H_PLACE = ('<div class="hd"><b>Handed over</b><span class="soft">2</span></div>'
           + f'<div class="tr">{st("ip")}<span class="num">#43</span><span class="nm">Tidy the note templates</span>{G}<span class="sl dt">Working, 4 min</span></div>'
           + f'<div class="tr">{st("rv")}<span class="num">#28</span><span class="nm">Draft the pricing page</span>{G}<span class="sl dt need">Waiting for you</span></div>')
H_LINE = '<div class="mb">' + P.S.kv("State", "Todo") + P.S.kv("Who", "agent") + '<p class="soft" style="margin-top:10px">An agent connected through MCP lists the tasks handed to it and takes one. The app runs nothing.</p></div>'

# Decision 3: planning the week.
A3 = (gh("Carried over from last week", 2)
      + f'<div class="tr sel">{st("td")}<span class="num">#29</span><span class="nm">Fix the export</span>{G}{BTN("Keep")}{BTN("Backlog")}{BTN("Cancel")}</div>'
      + f'<div class="tr">{st("td")}<span class="num">#35</span><span class="nm">Reply to beta feedback</span>{G}<span class="sl dt">second week</span></div>'
      + gh("This week", 1) + tr("td", "#30", "Send the release note", slots=False) + '<div class="tr pull">Pull from Todo</div>')
B3 = ('<div class="mb"><div class="pk"><div class="q"><span>Plan the week</span><span class="soft">1 of 3</span></div>'
      '<div class="s">Two tasks were not finished last week</div>'
      f'<div class="r">{st("td")}<span class="g">Fix the export</span>{BTN("Keep")}{BTN("Backlog")}</div>'
      f'<div class="r">{st("td")}<span class="g">Reply to beta feedback</span>{BTN("Keep")}{BTN("Backlog")}</div>'
      f'<div class="r"><span class="g soft">Skip</span>{BTN("Next", True)}</div></div></div>')
C3 = ('<div class="hd"><b>All tasks</b><span class="soft">Todo</span></div>'
      + tr("td", "#29", "Fix the export", slots=False) + tr("td", "#30", "Send the release note", slots=False)
      + f'<div class="tr pull">{k("W")} on a row puts it in this week</div>')

H = []
A = H.append
A(f'<title>AnyDag Tasks Interaction</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n'
  f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">\n<style>\n{CSS}</style>\n')
A('<div class="wrap">')
A('<p class="meta">AnyDag design refresh · issue #652 · the task module, depth T6 · 4 December 2026</p><h1>Tasks, in the hand</h1>')
A('<p class="lede">How the agreed screens are worked: the keys, what can be dragged where, how a task is made from anywhere, how a week is planned, and how a task is handed to an agent. Motion is depth 6\'s and is not reopened: what you do to your own tasks is instant, and what arrives moves in.</p>')

A('<h2>A task\'s life, by key</h2><p>Six steps, none of which needs the pointer.</p>')
A('<div class="scroll"><table class="life">' + "".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in LIFE) + "</table></div>")

A('<h2>Settled with no fork: the keys</h2><p>While a row or a card has the focus. They are bare keys, answered only when nothing is being typed into, as the task keys are today; the leader stays the board\'s (6.3).</p>')
A('<div class="scroll"><table class="life">' + "".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in KEYS) + "</table></div>")
A('<p class="cap">Inbox has no keys of its own: its four answers are <kbd>W</kbd>, and <kbd>S</kbd> with Todo, Backlog or Cancelled. Every command is also a row in find and run, with its key beside it.</p>')

A('<h2>Settled with no fork: the pointer</h2>')
A('<div class="grid three">'
  '<div class="box"><h4>One click finishes</h4><p>The state mark is the control. A click finishes the task and leaves an Undo where the row was; a click on a finished mark reopens it in Todo (T2.0).</p></div>'
  '<div class="box"><h4>A fact is its own menu</h4><p>A click on a slot in a row, or on a word in the property line, opens that fact\'s menu. An empty slot shows what it would hold under the pointer and on focus.</p></div>'
  '<div class="box"><h4>The rest is in the menu</h4><p>A row\'s menu holds <i>Turn into</i>, <i>Hand to</i>, <i>Make a sub-task of</i>, <i>Blocked by</i>, <i>Copy the link</i> and <i>Move to trash</i>.</p></div></div>')
A('<h3>What can be dragged where</h3><div class="scroll"><table><tr><th>Drag</th><th>Onto</th><th>What happens</th></tr>'
  + "".join(f"<tr><td>{a}</td><td>{b}</td><td>{c}</td></tr>" for a, b, c in DRAGS) + "</table></div>")
A('<p class="cap">A list keeps the order its Order says; rows are not dragged into a hand-made order (T3.1). Every drag has a key or a menu that does the same.</p>')

A('<h2>Decision 1: making a task from anywhere</h2><p>In a place, <kbd>N</kbd> makes a row to type in and the task lands there (T4.0). This is the other case: a thought while a note or a board is open.</p><div class="grid three">')
A(mini("A. In find and run", True, PK_RUN, "<p>The field that is already everywhere. Type the task and press <kbd>Ctrl/⌘</kbd> <kbd>Enter</kbd>: it is made, in Inbox, and the field closes. <i>New task</i> is also a row in the list.</p><p class='soft'>Nothing new to learn or to find a chord for. The field does two jobs, told apart by the key that ends it.</p>"))
A(mini("B. A field of its own", False, PK_LINE, "<p>A second chord opens a one-line field that only makes tasks.</p><p class='soft'>Things' Quick Entry. One meaning per field. It needs a chord the browser and the note editor do not own, and it looks like the first field.</p>"))
A(mini("C. A dialog", False, PK_FORM, "<p>A chord opens a dialog: the title, a description, and the state, priority, project and week.</p><p class='soft'>Linear's new issue. Everything can be said at once, so it asks for decisions at the moment a thought should only be caught.</p>"))
A("</div>")

A('<h2>Decision 2: handing a task to an agent</h2><p>T1.2 agreed that a task has a <i>who</i>, and that handed work comes back as waiting for me.</p><div class="grid three">')
A(mini("A. From the task, to the Assistant", True, H_TASK, "<p><i>Hand to</i> is a word in the property line and a row in the menu. The task's text is the brief, the Assistant works it in a chat tied to the task, writes what it did to the log, and the task comes back In review. You finish it, or send it back with a line.</p><p class='soft'>The <code>who:</code> line is in the file, so an agent outside the app can take a task through MCP the same way. While it works the mark turns, the one thing that loops (6.0).</p>"))
A(mini("B. A place for handed work", False, H_PLACE, "<p>Everything in A, and a place under Tasks that lists what agents hold and what came back.</p><p class='soft'>One list to watch. One more row in the sidebar for something All tasks already shows under In review.</p>"))
A(mini("C. A line, and nothing else", False, H_LINE, "<p>The app writes <code>who:</code> and stops. An agent connected through MCP finds the task.</p><p class='soft'>The least to build. Nothing happens unless an agent is watching, and the Assistant in the app is not one.</p>"))
A("</div>")

A('<h2>Decision 3: planning the week</h2><p>T3.2 agreed that what is unfinished is carried over and asks for an answer. Monday 7 December.</p><div class="grid three">')
A(mini("A. In place", True, A3, "<p>No mode. The carried rows offer their three answers, as an Inbox row does. <i>Pull from Todo</i> opens Todo beside the week, and <kbd>W</kbd> on a row brings it in.</p><p class='soft'>Nothing to start or to finish, so it can be done in half a minute or left. It does not remind you.</p>"))
A(mini("B. A step, on Monday", False, B3, "<p>The first time This week is opened in a new week, a three-step sheet: last week's leftovers, pull from Todo, pick today.</p><p class='soft'>A ritual that makes the habit. A dialog stands between you and the list, and it needs a Skip that is not a failure.</p>"))
A(mini("C. Nothing of its own", False, C3, "<p>The carried rows are plain rows. Planning is pressing <kbd>W</kbd> in All tasks.</p><p class='soft'>The least. The carried band only says; it never asks.</p>"))
A("</div>")

A('<div class="ask"><h3 style="margin-top:0">What is asked</h3><ol>'
  '<li><b>Making a task from anywhere.</b> In find and run; a field of its own; or a dialog. Recommended: <b>in find and run</b>.</li>'
  '<li><b>Handing a task to an agent.</b> From the task, to the Assistant; that and a place for handed work; or a line and nothing else. Recommended: <b>from the task, to the Assistant</b>.</li>'
  '<li><b>Planning the week.</b> In place; a step on Monday; or nothing of its own. Recommended: <b>in place</b>.</li></ol></div>')
A("</div>")

(HERE / "interaction.html").write_text("\n".join(H))
print("wrote", HERE / "interaction.html", sum(len(x) for x in H) // 1024, "KB")
