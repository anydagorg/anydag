#!/usr/bin/env python3
"""Depth 5 of the design refresh (#652): writes components.html beside itself from components.css.

Run with no arguments. Every component is drawn at its real size, in greyscale, with the audit
vault's content (Studio). Sizes are the `ui.*` tokens DESIGN.md already has."""

from pathlib import Path

HERE = Path(__file__).parent
CSS = (HERE / "components.css").read_text()
out = []
A = out.append
REC = '<span class="rec">Recommended</span>'


def row(name, facts="", when="", cls="", mark="", style=""):
    m = f'<span class="mk {mark}"></span>' if mark else ""
    f = f'<span class="f">{facts}</span>' if facts else ""
    w = f'<span class="f">{when}</span>' if when else ""
    st = f' style="{style}"' if style else ""
    return f'<div class="c-row {cls}"{st}>{m}<span class="g">{name}</span>{f}{w}</div>'


def plate(inner, cls="", style=""):
    st = f' style="{style}"' if style else ""
    return f'<div class="plate c {cls}"{st}>{inner}</div>'


def s1(inner, small=""):
    sm = f"<small>{small}</small>" if small else ""
    return f'<div class="s1">{inner}{sm}</div>'


def option(title, rec, inner, text):
    return f'<div><h4>{title}{REC if rec else ""}</h4>{inner}<div class="note">{text}</div></div>'


def btn(label, cls=""):
    return f'<span class="c-btn {cls}">{label}</span>'


def seg(items, on=0):
    return '<span class="c-seg">' + "".join(
        f'<span class="{"on" if i == on else ""}">{x}</span>' for i, x in enumerate(items)) + "</span>"


G = '<span class="g"></span>'

A(f"""<title>AnyDag Components</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">
<style>
{CSS}</style>
<div class="wrap">
<p class="meta">AnyDag design refresh, issue 652 · depth 5 of 7 · 3 December 2026</p>
<h1>Components, density and states</h1>
<p class="lede">The parts the agreed screens are made of, at their real size and still without colour. Four things need a decision: how dense a row is, how the type steps, what form a file's property line takes, and what loading looks like. The rest is drawn once, with the reasons.</p>
<p class="toc"><a href="#density">1 Density</a><a href="#type">2 Type</a><a href="#props">3 The property line</a><a href="#loading">4 Loading</a><a href="#states">5 A row's states</a><a href="#controls">6 Controls</a><a href="#bars">7 Bars and how they fold</a><a href="#over">8 Over the page</a><a href="#empty">9 Empty and failed</a><a href="#settings">10 Settings as a dialog</a><a href="#pages">11 The other pages</a><a href="#ask">What is asked</a></p>
<p class="cap">Every size here is one <code>DESIGN.md</code> already has: text 11, 12, 13, 14, 16, 20 and 26 px in two weights, space 4, 8, 12, 16 and 24, corners 9, 12 and 16, controls 24, 30 and 44. The one thing missing from that list is a row, which each list sets for itself today (a task is 39 px in <code>Tasks.tsx</code>, the sidebar's rows are set in its stylesheet).</p>
""")

# ---------------------------------------------------------------- 1 density
def density(rh, rt, nav):
    v = f"--rh:{rh}px;--rt:{rt}px"
    lst = (f'<div class="c-band" style="{v}">Overdue <span class="f">1</span></div>'
           + row("Fix the export", "", "Tue 1 Dec", "line over", "o", v)
           + f'<div class="c-band" style="{v}">Today <span class="f">1</span></div>'
           + row("Interview customers", "Launch", "Thu 3 Dec", "line", "o", v)
           + f'<div class="c-band" style="{v}">Later <span class="f">2</span></div>'
           + row("Write the copy", "Launch · High", "Fri 4 Dec", "line", "o", v)
           + row("Renew the domain", "", "Sat 12 Dec", "line", "o", v))
    nv = f"--rh:{nav}px;--rt:{rt}px"
    side = (row("Home", cls="", style=nv) + row("Tasks", "4", cls="cur", style=nv) + row("Calendar", style=nv)
            + f'<div class="c-label">Files</div>'
            + row("launch", style=nv) + row("reference", "15", style=nv) + row("Field notes", style=nv) + row("Launch plan", style=nv))
    return plate(lst, "flush") + plate(side, "side", "padding:8px;margin-top:8px;max-width:232px")


A('<h2 id="density">1. Density: how tall a row is</h2>')
A('<p>Two rows carry most of the app: the <b>list row</b> agreed at depth 4 (a task, a result, a file on Home, a line in the Trash) and the <b>sidebar row</b> (a place, a file in the tree, a menu item). Each direction is the same Tasks list and the same sidebar, at real size.</p>')
A('<div class="grid three">')
A(option("A. Regular", True, density(36, 13, 30),
         "<p>List row 36 px, sidebar and menu row 30 px (the size a button already has), text 13 px. <b>17</b> tasks and <b>21</b> files in 640 px of height.</p>"
         "<p class=\"soft\">Notion and Linear sit here. A task loses 3 px on today's 39; the sidebar barely moves. The existing Text size setting (Small, Default, Large) stays the only scale, and it scales the rows with the text.</p>"))
A(option("B. Compact", False, density(30, 12, 26),
         "<p>List row 30 px, sidebar row 26 px, text 12 px. <b>21</b> tasks and <b>24</b> files in the same height.</p>"
         "<p class=\"soft\">Obsidian and VS Code. The most in view for the writer of agents with a vault of hundreds of files. 12 px is under the size the chrome reads at today, and a 26 px target is small for a pointer.</p>"))
A(option("C. Roomy", False, density(44, 14, 34),
         "<p>List row 44 px, sidebar row 34 px, text 14 px. <b>14</b> tasks and <b>18</b> files.</p>"
         "<p class=\"soft\">Things and Craft. Calm, and the row a touch screen needs anyway. A third fewer rows than Compact on a laptop, and the tree of a large vault scrolls sooner.</p>"))
A("</div>")
A('<p class="cap">Under 720 px every direction becomes the same: rows and controls at 44 px and text at 15 px, the rule <code>DESIGN.md</code> has now. A second setting for density is not proposed in any of them: with three text sizes it would make nine combinations to keep right.</p>')

# ---------------------------------------------------------------- 2 type
def type_a():
    return plate(
        '<div class="c-hd" style="margin:-12px -12px 0;padding:0 12px"><b>Home</b></div>'
        '<div style="padding:16px 4px 4px">'
        '<div style="font:600 20px/28px var(--sans)">Thursday 3 December</div>'
        '<div class="c-label" style="padding-left:0">Today <span>2</span></div>'
        + row("Fix the export", "", "Overdue, Tue 1 Dec", "over", "o", "padding:0;--rh:36px;border-bottom:1px solid var(--line);border-radius:0")
        + row("Interview customers", "Launch", "due today", "", "o", "padding:0;--rh:36px;border-bottom:1px solid var(--line);border-radius:0")
        + '<div class="c-label" style="padding-left:0">Continue</div>'
        + row("Field notes", "note", "", "", "", "padding:0;--rh:36px;border-bottom:1px solid var(--line);border-radius:0")
        + row("Launch plan", "board", "", "", "", "padding:0;--rh:36px;border-bottom:1px solid var(--line);border-radius:0")
        + "</div>")


def type_b():
    return plate(
        '<div class="c-hd" style="margin:-12px -12px 0;padding:0 12px"><b>Home</b></div>'
        '<div style="padding:20px 4px 4px">'
        '<div class="c-title">Thursday 3 December</div>'
        '<div class="c-label big" style="padding-left:0">Today</div>'
        + row("Fix the export", "", "Overdue, Tue 1 Dec", "over", "o", "padding:0;--rh:36px;--rt:14px;border-bottom:1px solid var(--line);border-radius:0")
        + row("Interview customers", "Launch", "due today", "", "o", "padding:0;--rh:36px;--rt:14px;border-bottom:1px solid var(--line);border-radius:0")
        + '<div class="c-label big" style="padding-left:0">Continue</div>'
        + row("Field notes", "note", "", "", "", "padding:0;--rh:36px;--rt:14px;border-bottom:1px solid var(--line);border-radius:0")
        + row("Launch plan", "board", "", "", "", "padding:0;--rh:36px;--rt:14px;border-bottom:1px solid var(--line);border-radius:0")
        + "</div>")


A('<h2 id="type">2. Type: how the steps are told apart</h2>')
A('<p>The audit\'s F9: the sidebar reads as one list of twenty rows, because a section\'s label, a place and a file are all 12 to 13 px at nearly one weight. Both directions use only the seven sizes and two weights that exist, and neither uses capitals.</p>')
A('<div class="grid two" style="margin-top:20px;align-items:start">')
A(option("A. Weight and tone", True, type_a(),
         "<p>Four voices, each with one job. A <b>title</b> (20 px, and 26 px for a file's own title) once per page. A <b>label</b> for a section: 11 px, heavy, quiet, with 12 px of space above it, so the space does the dividing. A <b>row</b>: 13 px. A <b>fact</b> beside it: 12 px, quiet. Heavy weight inside a list means one thing only: current, or needs you (an overdue date).</p>"
         "<p class=\"soft\">Linear and Notion. The most rows in view, and the quiet label is what lets the sidebar's sections separate without lines. It asks for discipline: nothing else may be heavy.</p>"))
A(option("B. Size steps", False, type_b(),
         "<p>The same four jobs told apart by size: a 26 px title on every page, places included; section headings at 14 px, heavy, in full ink; rows at 14 px.</p>"
         "<p class=\"soft\">Things and Craft. Friendlier to someone new and easier to scan from a distance. It costs about 60 px of every page before the first row, a place then says its name twice (header and title), and the sidebar gains nothing, since its rows cannot grow.</p>"))
A("</div>")

# ---------------------------------------------------------------- 3 property line
def prop(form):
    head = '<div class="c-hd" style="margin:-12px -12px 0;padding:0 12px"><span class="soft">launch /</span><b>Write the copy</b>' + G + btn("Details", "q sm") + "</div>"
    title = '<div style="padding:16px 4px 0"><div class="c-title">Write the copy</div>'
    body = '<p style="margin:0;color:var(--soft)">The landing page and the release note.</p></div>'
    if form == "words":
        line = ('<div class="c-props"><span class="mk o"></span><span class="c-word">To do</span>·<span class="c-word hov">High</span>·'
                '<span class="c-word">Launch</span>·<span class="c-word">Due Fri 4 Dec</span>·<span class="c-word">writing</span></div>')
    elif form == "chips":
        line = ('<div class="c-props"><span class="c-chip">To do</span><span class="c-chip">High</span><span class="c-chip">Launch</span>'
                '<span class="c-chip">Due Fri 4 Dec</span><span class="c-chip">writing</span></div>')
    else:
        line = ('<div class="c-pair"><span>Status</span><span>To do</span><span>Priority</span><span>High</span><span>Project</span><span>Launch</span>'
                '<span>Due</span><span>Fri 4 Dec</span><span>Tags</span><span>writing</span></div>')
    return plate(head + title + line + body)


A('<h2 id="props">3. The property line: its form</h2>')
A('<p>Depth 4 agreed that a file\'s key properties are a line under its title, each one a control, with Details holding the rest. This is what that line is made of. The file is the task <i>Write the copy</i>.</p>')
A('<div class="grid three">')
A(option("A. Quiet words", True, prop("words"),
         "<p>Words at 12 px with a dot between them and the status mark in front. Each is a control: it takes a fill under the pointer (<i>High</i> here), and a press opens its menu. A property that needs you is heavy: <b>Overdue, Tue 1 Dec</b>.</p>"
         "<p class=\"soft\">Things. One line in the reading column, wrapping like a sentence where there is less room, and it reads as one about the file. It says less clearly that it can be pressed, so the fill under the pointer and the focus ring have to do that work.</p>"))
A(option("B. Chips", False, prop("chips"),
         "<p>Each property in a bordered pill.</p>"
         "<p class=\"soft\">Linear's issue header. Plainly pressable. Five outlines sit between the title and the text, they wrap to two lines at 390 px, and a tag is already a pill, so a status and a tag look the same.</p>"))
A(option("C. Label and value", False, prop("pairs"),
         "<p>A small table: the name of each property, then its value.</p>"
         "<p class=\"soft\">Notion and Obsidian's Properties. Nothing to guess for someone new. Five lines before the text starts, and it draws again what Details shows one press away.</p>"))
A("</div>")

# ---------------------------------------------------------------- 4 loading
A('<h2 id="loading">4. Loading: what waiting looks like</h2>')
A('<p>The files are on this computer, so most things arrive before a person could read a placeholder. What does take time is a large vault\'s first index, an export, a sync and a model\'s answer.</p>')
A('<div class="grid three">')
A(option("A. Quiet, then a line", True,
         plate('<div class="c-hd" style="margin:-12px -12px 0;padding:0 12px"><b>Tasks</b>' + seg(["Open", "Done", "All"]) + "</div>"
               '<div style="padding:28px 4px 20px" class="soft">Reading 28 files…</div>') +
         plate('<div style="display:flex;justify-content:space-between"><span>Uploading…</span><span class="f num soft">12 of 28</span></div>'
               '<div style="height:4px;border-radius:2px;background:var(--fill-2);margin-top:8px"><div style="width:43%;height:4px;border-radius:2px;background:var(--strong)"></div></div>', "", "margin-top:8px"),
         "<p>The page's frame is drawn at once and its body stays blank for a beat. If the wait goes on, one quiet line says what is being read. Work with a length shows it: a count and a bar, where it was asked for.</p>"
         "<p class=\"soft\">Things and Obsidian. Nothing flashes on a fast disk, and the words are the ones the app already uses (<i>Uploading…</i>). A slow vault shows a nearly empty page for a moment.</p>"))
A(option("B. Skeleton rows", False,
         plate('<div class="c-hd" style="margin:-12px -12px 0;padding:0 12px"><b>Tasks</b>' + seg(["Open", "Done", "All"]) + "</div>"
               + "".join(f'<div class="c-row line" style="--rh:36px;padding:0 4px"><span class="mk o" style="border-color:var(--fill-2)"></span><span class="sk" style="width:{w}%"></span><span class="g"></span><span class="sk" style="width:14%"></span></div>' for w in (38, 52, 31, 44))),
         "<p>Grey bars in the shape of the rows to come.</p>"
         "<p class=\"soft\">Linear and Notion, which wait on a network. Here they would show for a few frames and read as a flicker, and each list needs its own skeleton kept in step with its row.</p>"))
A(option("C. A spinner", False,
         plate('<div class="c-hd" style="margin:-12px -12px 0;padding:0 12px"><b>Tasks</b>' + seg(["Open", "Done", "All"]) + "</div>"
               '<div style="padding:44px 0;display:flex;justify-content:center"><span class="spin"></span></div>'),
         "<p>One turning mark in the middle of the page.</p>"
         "<p class=\"soft\">The least to build. It says nothing about what or how long, and motion in the middle of the page draws the eye to the one thing with no information in it.</p>"))
A("</div>")
A('<p class="cap">In all three a control that is working says so in its own words and holds its width: <i>Send</i> becomes <i>Sending…</i>. The timings (how long a beat is) are depth 6.</p>')

# ---------------------------------------------------------------- 5 states
A('<h2 id="states">5. A row\'s states, without hue</h2>')
A('<p>Drawn once; no fork. Five things can be true of a row and each has its own means, so two of them can show together and none is told by colour. Depth 7 gives each a hue on top; it does not replace any of these.</p>')
A('<div class="spec wide">')
for cls, lab, small, mk in [
    ("", "Field notes", "<b>Rest.</b> No fill.", ""),
    ("hov", "Field notes", "<b>Under the pointer.</b> The lightest fill.", ""),
    ("cur", "Field notes", "<b>Current</b>: the page in view. A darker fill and the heavy weight.", ""),
    ("hov sel", "Field notes", "<b>Selected</b>, as one of several. A fill, an outline and a tick.", "tick"),
    ("foc", "Field notes", "<b>Focus</b> from the keyboard. The one ring, inside the row.", ""),
    ("cur foc", "Field notes", "<b>Current and focused.</b> Both show.", ""),
]:
    st = "box-shadow:inset 0 0 0 1px var(--strong)" if "sel" in cls else ""
    A(s1(plate(row(lab, "note", "", cls, mk, st + ";--rh:30px"), "side", "padding:6px"), small))
A("</div>")
A('<div class="spec wide">')
A(s1(plate(row("Fix the export", "", "Overdue, Tue 1 Dec", "over line", "o", "--rh:36px;padding:0 4px"), "", "padding:4px 12px"), "<b>Needs you.</b> Said in words, and heavy: the date and the name."))
A(s1(plate(row('<span style="color:var(--soft)">Book the room</span>', "Launch", "Done", "line", "o tick", "--rh:36px;padding:0 4px"), "", "padding:4px 12px"), "<b>Done.</b> The mark is filled and the name goes quiet. No line through it."))
A(s1(plate(row("Launch plan", "board", "Read only", "line dis", "", "--rh:36px;padding:0 4px"), "", "padding:4px 12px"), "<b>Refused.</b> Dimmed, and the reason beside it in words."))
A("</div>")

# ---------------------------------------------------------------- 6 controls
A('<h2 id="controls">6. Controls</h2>')
A('<p>The existing set (<code>Button</code>, <code>IconButton</code>, <code>Switch</code>, <code>Check</code>, <code>TextField</code>, the select), with what each state is made of. One primary button on a surface, as now.</p>')
A('<div class="spec">')
A(s1(plate(btn("New task", "p") + " " + btn("New task", "p focout"), "", "display:flex;gap:16px"), "<b>Primary.</b> The one filled shape on a surface. Right: with focus."))
A(s1(plate(btn("Export") + " " + btn("Export", "hov"), "", "display:flex;gap:8px"), "<b>Secondary.</b> An outline; a fill under the pointer."))
A(s1(plate(btn("Display", "q") + " " + btn("Display", "q hov"), "", "display:flex;gap:8px"), "<b>Quiet.</b> Words only, for a header's controls."))
A(s1(plate(btn("Sending…", "p dis") + " " + btn("Empty trash", ""), "", "display:flex;gap:8px"), "<b>Busy</b> holds its width and says what it is doing. <b>Danger</b> is told by its words and by a question before it acts; its hue is depth 7."))
A("</div>")
A('<div class="spec">')
A(s1(plate(seg(["Month", "Week", "Rows", "Days"])), "<b>A switch between views.</b> One is on: a fill and the heavy weight."))
A(s1(plate('<span style="display:inline-flex;gap:16px;align-items:center">'
               '<span style="width:30px;height:18px;border-radius:999px;border:1.5px solid var(--soft);box-sizing:border-box;display:inline-flex;align-items:center;padding:0 2px"><span style="width:11px;height:11px;border-radius:50%;background:var(--soft)"></span></span>'
               '<span style="width:30px;height:18px;border-radius:999px;background:var(--strong);display:inline-flex;align-items:center;justify-content:flex-end;padding:0 3px;box-sizing:border-box"><span style="width:12px;height:12px;border-radius:50%;background:var(--on-strong)"></span></span>'
               '<span class="mk"></span><span class="mk tick"></span></span>'),
        "<b>Switch and check.</b> Off is an outline, on is filled, and the knob moves. Never told by fill alone."))
A(s1(plate('<div class="c-field"><span>Server address</span></div>'
               '<div class="c-field" style="margin-top:8px;border:2px solid var(--strong);color:var(--fg)"><span>https://sync.example.com</span></div>'),
        "<b>A field</b>, and with focus: a heavier border in place of the ring, since the field is the thing typed in."))
A(s1(plate('<div class="c-field" style="border:2px solid var(--strong);color:var(--fg)"><span>abc</span></div>'
               '<div style="font-size:12px;margin-top:5px;font-weight:600">At least 8 characters.</div>'),
        "<b>A field that is refused.</b> The reason under it, heavy, in the words of the hint it already had."))
A("</div>")

# ---------------------------------------------------------------- 7 bars
def tabs(names, cur, tail):
    t = "".join(f'<span class="c-tab {"on" if n == cur else ""}">{n}</span>' for n in names)
    return f'<div class="c-tabs"><span class="soft" style="align-self:center;padding:0 6px">‹ ›</span>{t}<span class="end">{tail}</span></div>'


A('<h2 id="bars">7. The two rows, the foot, and how they fold</h2>')
A('<p>The window row and the page header agreed at depth 3, at real size. A header never wraps: it gives things up in a fixed order instead.</p>')
A('<div class="scroll"><div class="plate c flush" style="min-width:860px">')
A(tabs(["Field notes", "Launch plan", "Tasks", "Calendar"], "Tasks", btn("Details", "q sm") + btn("Assistant", "q sm")))
A('<div class="c-hd"><b>Tasks</b>' + seg(["Open 4", "Done 1", "All"]) + seg(["List", "Board"]) + G + btn("Filter", "q") + btn("Display", "q") + btn("New task", "p") + btn("More", "q") + "</div>")
A("</div></div>")
A('<p class="cap">Wide. Window row 40 px: back and forward, the tabs, the two side-panel buttons. Page header 40 px: where you are, the page\'s views, then Display, the main action, More.</p>')
A('<div class="pair"><div><div class="plate c flush" style="width:620px;max-width:100%">')
A(tabs(["Field notes", "Launch plan", "Tasks"], "Tasks", btn("Details", "q sm") + btn("Assistant", "q sm")))
A('<div class="c-hd"><b>Tasks</b>' + seg(["Open 4", "Done 1", "All"]) + G + btn("Display", "q") + btn("New", "p") + btn("More", "q") + "</div>")
A('</div><p class="cap">The page at 1024 px with the sidebar open. In this order: the main action shortens to its verb; Filter and the second switch move into Display; a file\'s folder drops from its path.</p></div>')
A('<div><div class="plate c flush" style="width:300px;max-width:100%">')
A('<div class="c-hd" style="height:44px"><b>Tasks</b>' + G + btn("New", "p") + btn("More", "q") + "</div>")
A('<div class="c-hd" style="height:44px;border-bottom:0">' + seg(["Open 4", "Done 1", "All"]) + "</div>")
A('</div><p class="cap">Under 720 px. The tabs fold into the title; the views take a row of their own; everything else is in More.</p></div></div>')
A('<div class="spec wide">')
A(s1('<div class="plate c flush"><div style="height:44px"></div><div class="c-foot"><span class="on">Plan</span><span>Risks</span><span>Add page</span></div></div>',
     "<b>A document's pages</b>, at the foot (32 px). Plain words; the current one is heavy with a rule under it. A document with one page draws no foot."))
A(s1(plate('<div class="c-label" style="padding:0 0 4px">Edge</div><div class="c-kv"><span>From</span><span>01 Draft the copy</span></div><div class="c-kv"><span>To</span><span>02 Approved?</span></div>'
               '<div class="c-label" style="padding:16px 0 4px">Launch plan</div><div class="c-kv"><span>Tags</span><span class="soft">None</span></div><div class="c-kv"><span>Backlinks</span><span class="soft">None</span></div>'),
        "<b>Details.</b> The selected thing first, then the file. A property is one 32 px line: its name quiet on the left, its value on the right, pressed to change."))
A("</div>")

# ---------------------------------------------------------------- 8 overlays
A('<h2 id="over">8. Over the page</h2>')
A('<p>The four layers <code>DESIGN.md</code> has, redrawn in the same parts as everything else: a menu\'s row is the sidebar\'s row, and the field\'s results are list rows.</p>')
A('<div class="spec wide">')
A(s1('<div class="c-pop c" style="max-width:240px">' + row("Rename", "", '<span class="kbd">F2</span>', "", "", "--rh:30px") + row("Duplicate", "", "", "hov", "", "--rh:30px")
     + row("Move to…", "", "", "", "", "--rh:30px") + '<div style="height:1px;background:var(--line);margin:4px 0"></div>' + row("Move to trash", "", "", "", "", "--rh:30px") + "</div>",
     "<b>A menu.</b> Sidebar rows on a raised card. A rule divides what cannot be undone at once from what can."))
A(s1('<div class="c-pop c"><div class="c-field" style="border:0;height:36px;color:var(--fg)"><span>exp</span><span class="kbd">Esc</span></div><div style="height:1px;background:var(--line);margin:0 -6px 4px"></div>'
     + '<div class="c-label" style="padding-top:4px">Files</div>' + row("Fix the export", "task", "", "hov", "", "--rh:30px")
     + '<div class="c-label">Commands</div>' + row("Export this board…", "", "", "", "", "--rh:30px")
     + '<div class="c-label">In the text</div>' + row("Field notes", "…about the export…", "", "", "", "--rh:30px")
     + '<div style="height:1px;background:var(--line);margin:4px -6px"></div>' + row("Search the vault for “exp”", "", '<span class="kbd">Tab</span>', "", "", "--rh:30px") + "</div>",
     "<b>Find and run</b> (depth 2). Labels divide files, commands and passages; the last row opens Search as a page."))
A(s1('<div style="display:grid;gap:10px;justify-items:start"><div class="c-toast c"><span>Moved <b>Field notes</b> to the trash</span>' + btn("Undo", "sm") + '<span class="soft" style="padding:0 6px">×</span></div>'
     '<div class="c-toast c"><span><b>That did not save.</b> Try again in a moment.</span><span class="soft" style="padding:0 6px">×</span></div>'
     '<div class="c-pop c" style="padding:3px 8px;font-size:12px;border-radius:9px">Hide the sidebar <span class="soft">(Ctrl+B)</span></div></div>',
     "<b>A toast</b>: one line and its actions; a failure leads with what did not happen, heavy. <b>A tooltip</b>: a name, then the chord."))
A("</div>")

# ---------------------------------------------------------------- 9 empty and failed
def read(title, text, acts):
    return plate(f'<div class="c-read"><h5>{title}</h5><p>{text}</p><div class="acts">{acts}</div></div>', "", "padding:20px")


A('<h2 id="empty">9. Empty, failed and refused</h2>')
A('<p>One form for all of them: a heading that says the state, one sentence, and at most two actions, set at the top of the page\'s reading column where its content would begin. No picture, no centred card. The words follow the Voice rules already in <code>DESIGN.md</code>: what did not happen, then what to do.</p>')
A('<div class="spec wide">')
A(s1(read("No open tasks", "A task is a note with a status. It shows here until it is done.", btn("New task", "p")), "<b>Empty, first time.</b> What belongs here and the one way to make it."))
A(s1(read("Nothing matches “exq”", "Searched 28 files in Studio.", btn("Clear", "")), "<b>Empty after a filter.</b> Says what was searched; the action undoes the filter."))
A(s1(read("This file could not be read", "<span class=\"num\">launch/Write the copy.md</span> is still in the folder. It may be open in another program.", btn("Try again", "p") + btn("Show in folder", "")), "<b>A file that failed.</b> In the page, not a dialog. The file's tab stays."))
A(s1(read("The app lost its server", "Nothing you wrote is lost: it is in the folder. This page will come back by itself.", btn("Restart it", "p")), "<b>The server is gone.</b> The one state that takes the whole page."))
A(s1(plate('<div class="c-hd" style="margin:-12px -12px 0;padding:0 12px"><b>Launch plan</b><span class="c-chip" style="font-size:12px">Read only</span>' + G + btn("Unlock", "sm") + "</div><div style=\"height:36px\"></div>"), "<b>Read only.</b> A badge beside the name and the way out beside it. A refused write says: <i>Read only: unlock to change this.</i>"))
A(s1(plate('<div class="c-read"><h5 style="font-size:14px">Send anonymous logs to help fix crashes?</h5><p>Never your files or names.</p><div class="acts">' + btn("Send", "p") + btn("Do not send", "") + btn("What's sent", "q") + "</div></div>"), "<b>A question</b> the app asks once. It says what it costs and waits; it never takes the focus."))
A("</div>")

# ---------------------------------------------------------------- 10 settings
def dlg(w, h, dw, dh, left, body, x=None, y=None, cur="Appearance"):
    x = (w - dw) // 2 if x is None else x
    y = (h - dh) // 2 if y is None else y
    cols = "grid-template-columns:%dpx minmax(0,1fr)" % left if left else "grid-template-columns:minmax(0,1fr)"
    names = ["#You", "Appearance", "AI", "Calendar", "Quizzes", "Keyboard shortcuts", "#This computer", "Providers", "Privacy", "About",
             "#This vault", "General", "Files", "Tags", "Export", "Sync", "Agent access"]
    lst = ('<div class="l">' + "".join(
        f"<div><b>{n[1:]}</b></div>" if n[0] == "#" else f'<div><span class="{"on" if n == cur else ""}">{n}</span></div>' for n in names) + "</div>"
           if left else "")
    return (f'<div class="dlgf" style="width:{w}px;height:{h}px;max-width:100%"><div class="d" style="left:{x}px;top:{y}px;width:{dw}px;height:{dh}px;{cols}">'
            f'{lst}<div class="p">{body}</div></div></div>')


PANE = ('<b style="font-size:14px">Appearance</b><div class="c-kv" style="height:26px"><span>Theme</span><span>Paper</span></div>'
        '<div class="c-kv" style="height:26px"><span>Text size</span><span>Default</span></div>')
SYNC = ('<b style="font-size:14px">Sync</b><div class="soft" style="margin:4px 0 8px">Upload this vault</div>'
        '<div><b>1</b> Server address <span class="soft">· done</span></div><div><b>2</b> Passphrase <span class="soft">· done</span></div>'
        '<div><b>3 Uploading…</b> <span class="soft num">12 of 28</span></div>'
        '<div style="height:4px;border-radius:2px;background:var(--fill-2);margin:6px 0 8px"><div style="width:43%;height:4px;border-radius:2px;background:var(--strong)"></div></div>'
        '<div class="soft">You can close Settings. The upload carries on.</div>')
A('<h2 id="settings">10. Settings as a dialog</h2>')
A('<p>Decision 4.3 kept Settings a dialog and left three things to draw: how it fits a narrow window, how it fits a phone, and how a long task in it reads. Drawn here at two fifths of real size.</p>')
A('<div class="pair same">')
A("<div>" + dlg(576, 320, 360, 272, 100, PANE) + '<p class="cap" style="max-width:576px"><b>1440 px.</b> 900 by 680 as now, with the list of panes on its left. The pane is the reading column, so a setting sits where a note\'s line would.</p></div>')
A("<div>" + dlg(328, 320, 308, 272, 100, PANE) + '<p class="cap" style="max-width:328px"><b>820 px</b>, half of a laptop\'s screen. The same dialog, the window less 24 px a side. The list stays down to 720 px.</p></div>')
A("<div>" + dlg(156, 320, 156, 320, 0, '<span class="soft">‹ Settings</span><br>' + PANE, 0, 0) + '<p class="cap" style="max-width:156px"><b>390 px.</b> The whole window: the list, then one pane with a way back. As it ships.</p></div>')
A("<div>" + dlg(328, 320, 308, 272, 100, SYNC, cur="Sync") + '<p class="cap" style="max-width:328px"><b>A long task.</b> Steps in the pane, in words, with a count. Closing Settings does not stop it.</p></div>')
A("</div>")
A('<p><b>The rule for long work.</b> A moment of work (saving a key, pairing a device) holds the dialog as now, and its button says <i>Looking…</i>. Work that outlasts a few seconds (the first upload, a download into the vault) lets go of the dialog: it carries on when Settings closes, the sidebar\'s sync status shows it, and a toast says when it ends or fails. Settings never has to be kept open to finish something.</p>')

# ---------------------------------------------------------------- 11 other pages
A('<h2 id="pages">11. The pages not drawn at depth 4</h2>')
A('<p>Each is made of the parts above and the four shared rules, with nothing new. They are drawn in full when their issue is built.</p>')
A("""<div class="scroll"><table>
<tr><th>Page</th><th>Header: views, then the main action</th><th>Body</th><th>When empty</th></tr>
<tr><td>Quizzes</td><td>a filter field · New quiz</td><td>list rows: the quiz and its question count</td><td>No quizzes yet, and New quiz</td></tr>
<tr><td>A quiz</td><td>Practise</td><td>the reading column: a question a block, its answer under it</td><td>No questions yet, and the first one ready to type</td></tr>
<tr><td>A practice run, the flashcards</td><td>the count, and a way out</td><td>one question in the reading column; nothing else on the page</td><td>does not apply</td></tr>
<tr><td>A table</td><td>Display · New row</td><td>the grid, full width; its views are pages at the foot</td><td>the column heads and one empty row</td></tr>
<tr><td>A project</td><td>New task</td><td>the title and its property line, then its tasks and events as list rows</td><td>No tasks in this project yet</td></tr>
<tr><td>An event</td><td>none</td><td>a note with a property line: when it is, and its project</td><td>the title, ready to type</td></tr>
<tr><td>An attachment</td><td>its name, and More</td><td>the picture or the file's facts in the reading column</td><td>does not apply</td></tr>
<tr><td>Trash</td><td>a filter field · Empty trash</td><td>list rows: the name, where it was, when it was removed; Put back on the row</td><td>The trash is empty</td></tr>
<tr><td>The Assistant, as a page</td><td>the conversation's name, and a way to start another</td><td>the reading column; the field at its foot</td><td>one sentence on what it can do here, and the field</td></tr>
</table></div>""")

# ---------------------------------------------------------------- ask
A("""<div class="ask" id="ask"><h3 style="margin-top:0">What is asked</h3><ol>
<li><b>Density.</b> Regular (36 and 30 px rows, 13 px text), Compact (30 and 26, 12 px) or Roomy (44 and 34, 14 px). Recommended: <b>Regular</b>, with Text size as the only scale.</li>
<li><b>Type.</b> Weight and tone, or size steps. Recommended: <b>weight and tone</b>.</li>
<li><b>The property line.</b> Quiet words, chips, or label and value. Recommended: <b>quiet words</b>.</li>
<li><b>Loading.</b> Quiet then a line, skeleton rows, or a spinner. Recommended: <b>quiet, then a line</b>.</li>
</ol><p class="soft" style="margin:12px 0 0">Sections 5 to 11 are proposed as drawn. Say so if any of them should be a decision instead.</p></div>
</div>
""")

(HERE / "components.html").write_text("".join(out))
print(len("".join(out)), "bytes")
