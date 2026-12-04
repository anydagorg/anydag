#!/usr/bin/env python3
"""The calendar, depth C5 (#652): interaction. Writes interaction.html beside itself.

Run with no arguments. The columns, rows and small frames are depth C4's (../04-screens/build.py, which brings
depth T5's marks and depth 4's window); the key, the box and the find-and-run sketch are depth T6's
(../../tasks/06-interaction/interaction.css); interaction.css adds a card, a row being typed and a split.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
_spec = importlib.util.spec_from_file_location("screens4c", HERE.parent / "04-screens" / "build.py")
C = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(C)
CSS = C.CSS + (HERE.parent.parent / "tasks" / "06-interaction" / "interaction.css").read_text() + (HERE / "interaction.css").read_text()
BTN, kv, mini, col = C.BTN, C.kv, C.mini, C.col


def k(*keys):
    return " ".join(f"<kbd>{x}</kbd>" for x in keys)


LIFE = [
    (k("N") + " 13:00 Lunch with Leila " + k("Enter"), "An event is made on the day in hand, at one o'clock, for an hour."),
    (k("Shift", "→"), "It is on Saturday. In Hours, " + k("Shift", "↓") + " makes it a quarter of an hour later."),
    (k("Enter"), "Its card: when, where, its text. " + k("Enter") + " again opens it as a page in its own tab."),
    (k("↓") + " " + k("T"), "On a task in the side: it is picked for today, as in Tasks."),
    (k("Ctrl/⌘", "Enter"), "The task is done. It stays on today, quiet."),
    (k("3") + " " + k("]"), "The month, then the next one."),
]

KEYS = [
    (k("←", "→"), "The day before, the day after. Past the edge of the range, the range follows."),
    (k("↑", "↓") + " or " + k("J", "K"), "Walk a day's rows. From the first day, " + k("←") + " goes to the side."),
    (k("Enter"), "Open what is in hand. Again: open it as a page in its own tab. On a day's heading: open the day."),
    (k("N"), "A new event on the day in hand, as a row to type in."),
    (k("Shift", "←", "→"), "Move what is in hand a day earlier or later: an event, a task, a deadline, a milestone."),
    (k("Shift", "↑", "↓"), "In Hours: a quarter of an hour earlier or later. With " + k("Alt") + ": its end."),
    (k("1") + " " + k("2") + " " + k("3"), "Day, Week, Month."),
    (k("H"), "List or Hours."),
    (k("[") + " " + k("]"), "The range before, the range after. " + k(".") + " is today."),
    (k("Esc"), "Close the card, then let go of what is in hand."),
]

DRAGS = [
    ("An event", "Another day", "Its date changes and its time stays. In Hours it also takes the hour it is dropped on, to the quarter"),
    ("The lower edge of an event, in Hours", "Down or up", "Its end changes"),
    ("A task in the side", "A day", "Its day is that day (T6.0)"),
    ("A task on a day", "Another day, or the side", "Its day changes, or it has no day again"),
    ("A task", "<i>Next week</i> in the side, or a week's cell in a month", "It is planned for that week (C3.3)"),
    ("A deadline", "Another day", "The task's due date changes"),
    ("A milestone or a target", "Another day", "The date in the project's file changes (C2.0)"),
    ("A row in Tasks, or a note in the files", "A day", "Its day is that day; a note becomes a task there (T6.0)"),
    ("An empty hour, in Hours", "Down", "An event is made over those hours, with its name to type"),
]

# Decision 1: opening a thing from the calendar.
PAGE = ('<div class="ti sm">Dentist</div><div class="pl">Fri 4 Dec, 16:30 to 17:15 · 12 Rue Tarik Ibn Ziad · Reminder 30 min before</div>'
        "<p>Bring the X-rays.</p>")
CARD = (f'<div class="pc"><div class="ti sm">Dentist</div><div class="pl">Fri 4 Dec, 16:30 to 17:15 · 12 Rue Tarik Ibn Ziad · Reminder 30 min before</div>'
        f'<p>Bring the X-rays.</p><div class="btns">{BTN("Open")}{BTN("More")}</div></div>')
SEL = '<div class="cr"><span class="tm">16:30</span> Dentist</div>'
FRI = col(4).replace(SEL, SEL.replace('class="cr"', 'class="cr sel"'))
assert FRI != col(4)
O_CARD = f'<div class="wkl n3 rel">{FRI}{col(5)}{col(6)}{CARD}</div>'
O_SPLIT = f'<div class="spl"><div class="wkl n1">{FRI}</div><div class="mb">{PAGE}</div></div>'
O_PANEL = (f'<div class="spl pan"><div class="wkl n1">{FRI}</div><div class="sp"><div class="t">Dentist</div><div class="soft">event</div>'
           + kv("Day", "Fri 4 Dec") + kv("From", "16:30") + kv("To", "17:15") + kv("Where", "12 Rue Tarik Ibn Ziad") + kv("Reminder", "30 min before") + "</div></div>")

# Decision 2: making an event.
TYPING = '<div class="cr typing"><span class="tm">13:00</span> Lunch with Leila<i></i></div>'
M_ROW = f'<div class="wkl n3">{col(3)}{col(4).replace(SEL, TYPING + SEL)}{col(5)}</div>'
M_CARD = ('<div class="mb"><div class="pc flat">' + kv("Title", "Lunch with Leila") + kv("Day", "Fri 4 Dec") + kv("From", "13:00") + kv("To", "14:00")
          + kv("Where", "") + kv("Repeats", "No") + kv("Reminder", "None") + f'<div class="btns">{BTN("Make event", True)}{BTN("Cancel")}</div></div></div>')
M_WORDS = ('<div class="mb"><div class="pk"><div class="q"><span>Lunch with Leila Friday at 1</span><span class="soft">Ctrl K</span></div>'
           '<div class="s">Nothing in the vault is called that</div>'
           f'<div class="r cur"><span class="g">New event: Lunch with Leila, Fri 4 Dec, 13:00</span>{k("Enter")}</div>'
           '<div class="r"><span class="g">New task: Lunch with Leila Friday at 1</span></div>'
           '<div class="r"><span class="g">Search the vault for it</span></div></div></div>')

H = []
A = H.append
A(f'<title>AnyDag Calendar Interaction</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n'
  f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">\n<style>\n{CSS}</style>\n')
A('<div class="wrap">')
A('<p class="meta">AnyDag design refresh · issue #652 · the calendar, depth C5 · 4 December 2026</p><h1>The calendar, in the hand</h1>')
A('<p class="lede">How the agreed screens are worked: the keys, what can be dragged where, how a thing is opened without leaving the days, and how an event is made. Motion is depth 6\'s and is not reopened.</p>')

A('<h2>An afternoon, by key</h2><p>Six steps, none of which needs the pointer. The calendar ships with no keys of its own (finding 10).</p>')
A('<div class="scroll"><table class="life">' + "".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in LIFE) + "</table></div>")

A('<h2>Settled with no fork: the keys</h2><p>One day and one row are in hand, as one row is in a list. Bare keys, answered only when nothing is being typed into, and proposals to check against the page\'s own keys when built, as T6.0\'s are.</p>')
A('<div class="scroll"><table class="life">' + "".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in KEYS) + "</table></div>")
A('<p class="cap">On a task, every key of T6.0 means what it means in Tasks: <kbd>T</kbd> picks it for today or puts it back, <kbd>W</kbd> takes it into the week or out, <kbd>S</kbd> its state, <kbd>D</kbd> its due date. That is why the ranges are <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> and today is <kbd>.</kbd>, not letters. Every command is also a row in find and run.</p>')

A('<h2>Settled with no fork: the pointer</h2>')
A('<div class="grid three">'
  '<div class="box"><h4>A press takes it in hand</h4><p>A press on a row, a block or a mark takes it in hand and opens it (decision 1). A day\'s heading opens the day. A task\'s state mark finishes it, as in Tasks.</p></div>'
  '<div class="box"><h4>A word is its own control</h4><p>In an event\'s line, <i>when</i> opens the app\'s date menu with a time to type, in the clock Settings says: one clock everywhere (finding 9). <i>Where</i>, the repeat and the reminder are each a word to press.</p></div>'
  '<div class="box"><h4>The rest is in the menu</h4><p>An event\'s menu holds <i>Open in a new tab</i>, <i>Duplicate</i>, <i>Turn into</i>, <i>Copy the link</i> and <i>Move to trash</i>. A task\'s menu is its own (T6.0). An event from another calendar has <i>Keep in the vault</i> and nothing else.</p></div></div>')
A('<h3>What can be dragged where</h3><div class="scroll"><table><tr><th>Drag</th><th>Onto</th><th>What happens</th></tr>'
  + "".join(f"<tr><td>{a}</td><td>{b}</td><td>{c}</td></tr>" for a, b, c in DRAGS) + "</table></div>")
A('<p class="cap">A task dropped on an hour takes the day and no hour: a thing with an hour is an event (T3.0, C1.1). A repeating event asks <i>this one</i> or <i>all</i> (C2.1). An event from another calendar does not move. Every drag has a key or a menu that does the same, and a move is undone with <kbd>Ctrl/⌘</kbd> <kbd>Z</kbd>, a proposal to check when built.</p>')

A('<h3>Three smaller things</h3><div class="grid three">'
  '<div class="box"><h4>A reminder</h4><p>The notification says the event, how long until it, its time and its place (C2.2). Pressing it opens the calendar on that event\'s card.</p></div>'
  '<div class="box"><h4>Another calendar</h4><p><i>Add a calendar</i> in Display asks for a name and an address, or a file. The list of them, with <i>Read again</i> and <i>Remove</i>, is in Settings under This computer, since the address stays on this machine (C2.0).</p></div>'
  '<div class="box"><h4>A new event\'s length</h4><p>An event made with a time and no end lasts an hour, a working number. With no time it is all day.</p></div></div>')

A('<h2>Decision 1: opening a thing from the calendar</h2><p>Finding 6: opening anything leaves the calendar. T4.2 opens a task beside its list; a week of columns has less room to give.</p><div class="grid three">')
A(mini("A. A card, where it was pressed", True, O_CARD, "<p>The title, the line of words that are each a control, the start of the text, and <i>Open</i>. <kbd>Enter</kbd> again opens it as a page in its own tab. An event from another calendar already opens this way (C4.0).</p><p class='soft'>Notion Calendar and most calendars. The week keeps its shape. A third way for a thing to open, after the page and the split, and a long note needs the second step.</p>"))
A(mini("B. Beside the days", False, O_SPLIT, "<p>The page splits, as Tasks does (T4.2): the days at the left, the event's page at the right.</p><p class='soft'>One rule for the whole app, and the whole text at once. At 1440 px the days no longer fit as columns, so the week becomes a list down the page for as long as a thing is open.</p>"))
A(mini("C. In Details", False, O_PANEL, "<p>The side panel shows the facts of what is in hand, as it does everywhere (3.1).</p><p class='soft'>Nothing new. The text is not in Details, the panel takes the Assistant's place, and with it open the week is again a list down the page.</p>"))
A("</div>")

A('<h2>Decision 2: making an event</h2><p>Today: a drag over hours, or a card of native fields. In Hours the drag stays (above). This is the other case: the keys, and a week of lists.</p><div class="grid three">')
A(mini("A. A row to type in", True, M_ROW, "<p><kbd>N</kbd>, or a press on the empty part of a day, makes a row in that day. A time typed first is its time; <kbd>Enter</kbd> makes it. As <kbd>N</kbd> makes a task in a list (T6.0). <i>New event</i> is also a row in find and run, as <i>New task</i> is (T6.1).</p><p class='soft'>Things and Linear make things this way. One rule to learn: the time goes first. Where, repeat and reminder are set after, on its card.</p>"))
A(mini("B. A card of fields", False, M_CARD, "<p>A card asks for the title, the day, the times, the place, the repeat and the reminder.</p><p class='soft'>As it ships, and as most calendars do. Everything can be said at once, so seven fields stand between a thought and its event.</p>"))
A(mini("C. In words, in find and run", False, M_WORDS, "<p>The field reads a sentence: the day and the time are found in it.</p><p class='soft'>Fantastical and Todoist. The quickest when it is right. A reader of dates to build and to be wrong, in every language the app is used in.</p>"))
A("</div>")

A('<div class="ask"><h3 style="margin-top:0">What is asked</h3><ol>'
  '<li><b>Opening a thing from the calendar.</b> A card where it was pressed; beside the days; or in Details. Recommended: <b>a card</b>.</li>'
  '<li><b>Making an event.</b> A row to type in; a card of fields; or in words in find and run. Recommended: <b>a row to type in</b>.</li></ol></div>')
A("</div>")

if __name__ == "__main__":
    (HERE / "interaction.html").write_text("\n".join(H))
    print("wrote", HERE / "interaction.html", sum(len(x) for x in H) // 1024, "KB")
