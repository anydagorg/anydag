#!/usr/bin/env python3
"""The sidebar, sectioned (#995): writes sidebar.html beside itself.

Run with no arguments. It reuses depth 5's page (../05-components/components.css) and adds
sidebar.css. The icons are the app's own Lucide marks, written once into icons.json by icons.js.
Every column is drawn 1 px to 1 px: 272 px wide and 800 px tall, a laptop's window. The content is
the audit's vault: the dev vault's boards (`boards/local/`) and the audit's tasks (01-audit/capture.js).
"""
import json
from pathlib import Path

HERE = Path(__file__).parent
CSS = (HERE.parent / "05-components" / "components.css").read_text() + (HERE / "sidebar.css").read_text()
I = json.loads((HERE / "icons.json").read_text())
out = []
A = out.append
REC = '<span class="rec">Recommended</span>'

# The vertical budget, in px, of the parts every column is made of (sidebar.css).
HEAD, ROW, LAB, LAB1, FOOT, STUCK, H = 40, 30, 32, 24, 40, 28, 798  # H: 800 less the drawing's border


def ic(name, size=16):
    svg = I[name]
    return svg if size == 16 else svg.replace('width="16" height="16"', f'width="{size}" height="{size}"')


RING = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
HALF = ('<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/>'
        '<path d="M8 4.5a3.5 3.5 0 0 1 0 7z" fill="currentColor"/></svg>')
DONE = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" fill="currentColor"/></svg>'


def r(icon, name, n="", cls="", tw=""):
    mark = icon if icon.startswith("<") else ic(icon)
    count = f'<span class="n">{n}</span>' if n else ""
    return f'<div class="r {cls}">{tw}{mark}<span class="g">{name}</span>{count}</div>'


def lab(name, end="", fold=None, cls="", q=""):
    chev = (ic("ChevronDown", 12) if fold == "open" else ic("ChevronRight", 12)) if fold else ""
    quiet = f'<span class="q">{q}</span>' if q else ""
    tail = f'<span class="end">{end}</span>' if end else ""
    return f'<div class="lab {cls}">{name}{chev}{quiet}{tail}</div>'


def ib(icon, cls=""):
    return f'<span class="ib {cls}">{ic(icon)}</span>'


def vault(cls="", chev="ChevronDown"):
    return f'<span class="vt {cls}"><span class="av">LO</span><span class="nm">local</span>{ic(chev, 14)}</span>'


def col(head, body, foot="", h=800, over="", cls=""):
    f = f'<div class="ft">{foot}</div>' if foot else ""
    return (f'<div class="x {cls}" style="height:{h}px;box-sizing:border-box" role="img">'
            f'<div class="hd">{head}</div><div class="bd">{body}</div>{f}{over}</div>')


TW_C = f'<span class="tw">{ic("ChevronRight", 13)}</span>'
TW_O = f'<span class="tw">{ic("ChevronDown", 13)}</span>'
TW_N = '<span class="tw"></span>'


def places(sub=True, tasks_cur=False, label=True):
    rows = [r("Home", "Home")]
    rows.append(r("ListTodo", "Tasks", "" if sub else "5", "cur" if tasks_cur else "",
                  ""))
    if sub:
        rows += [r("Inbox", "Inbox", "2", "sub"), r("CalendarRange", "This week", "3", "sub"),
                 r("ListChecks", "All tasks", "", "sub"), r("FolderKanban", "Projects", "", "sub")]
    rows += [r("CalendarDays", "Calendar"), r("GraduationCap", "Quizzes"), r("Waypoints", "Graph")]
    return "".join(rows)


FAVS = r("Workflow", "AnyDag — first light", cls="cur") + r(RING, "Fix the export")


def tree(depth_launch=True):
    t = [r("Folder", "launch", tw=TW_O if depth_launch else TW_C)]
    if depth_launch:
        t += [r(DONE, "Book the room", cls="sub", tw=""), r(HALF, "Interview customers", cls="sub"),
              r("Briefcase", "Launch", cls="sub"), r(RING, "Write the copy", cls="sub")]
    t += [r("Folder", "reference", tw=TW_C), r("Folder", "Templates", tw=TW_C),
          r("Workflow", "AnyDag — first light", cls="cur", tw=TW_N), r(RING, "Fix the export", tw=TW_N),
          r("Workflow", "Icons — the three modes", tw=TW_N), r(RING, "Renew the domain", tw=TW_N),
          r(RING, "Reply to beta feedback", tw=TW_N), r("Workflow", "Untitled", tw=TW_N)]
    return "".join(t)


def rows_left(used):
    return (H - used) // ROW


# ---------------------------------------------------------------- the three directions, at rest
FOLD_O = "open"
A_HEAD = ib("PanelLeft") + vault() + '<span class="gap"></span>' + ib("Search") + ib("SquarePen")
A_BODY = ('<div class="fx">' + lab("Places") + places() + lab("Favourites") + FAVS
          + lab("Files", ib("ListFilter")) + '</div><div class="tr">' + tree() + "</div>")
A_USED = HEAD + LAB1 + 9 * ROW + LAB + 2 * ROW + LAB
DIR_A = col(A_HEAD, A_BODY)

B_HEAD = ib("PanelLeft") + '<span class="lk"><i></i>AnyDag</span><span class="gap"></span>' + ib("Search") + ib("SquarePen")
B_BODY = ('<div class="fx">' + lab("Places") + places() + lab("Favourites") + f'<div class="well">{FAVS}</div>'
          + lab("Files", ib("ListFilter")) + '</div><div class="tr">' + tree() + "</div>")
B_FOOT = vault(chev="ChevronsUpDown") + '<span class="gap"></span>' + ib("Trash2") + ib("MessageCircleWarning") + ib("Settings2")
B_USED = HEAD + LAB1 + 9 * ROW + LAB + 2 * ROW + 10 + LAB + FOOT
DIR_B = col(B_HEAD, B_BODY, B_FOOT)

C_BODY = ('<div class="fx" style="padding-top:4px">' + places(sub=False) + lab("Favourites") + FAVS
          + lab("Files", ib("ListFilter")) + '</div><div class="tr">' + tree() + "</div>")
C_USED = HEAD + 4 + 5 * ROW + LAB + 2 * ROW + LAB
DIR_C = col(A_HEAD, C_BODY)

# ---------------------------------------------------------------- the second states
MENU = ('<div class="menu" style="left:16px;top:38px">' + lab("Vaults")
        + '<div class="r cur"><span class="av">LO</span><span class="g">local</span><span class="n">' + ic("Check", 14) + "</span></div>"
        + '<div class="r"><span class="av">ST</span><span class="g">Studio</span></div>'
        + r("FolderPlus", "Open another folder…") + "<hr>"
        + r("Settings2", "Settings", cls="") .replace('</div>', '<kbd>Ctrl</kbd><kbd>,</kbd></div>')
        + r("Trash2", "Trash") + r("MessageCircleWarning", "Send feedback") + "<hr>"
        + r("Cloud", "Synced a minute ago", cls="q") + "</div>")
A_MENU = col(ib("PanelLeft") + vault("on") + '<span class="gap"></span>' + ib("Search") + ib("SquarePen"), A_BODY, h=420, over=MENU)

A_FOLDED_BODY = ('<div class="fx">' + lab("Places", fold=FOLD_O, cls="hov") + places(sub=False) + lab("Favourites", fold="shut", q="2")
                 + lab("Files", ib("ListFilter")) + '</div><div class="tr">' + tree() + "</div>")
A_FOLDED_USED = HEAD + LAB1 + 5 * ROW + LAB + LAB
A_FOLDED = col(A_HEAD, A_FOLDED_BODY)

TIP = '<span class="tip" style="left:150px;top:40px">Find and run <kbd>Ctrl</kbd> <kbd>K</kbd></span>'
TIP_NEW = '<span class="tip" style="left:118px;top:40px">New board, note, task…</span>'
B_232 = col(ib("PanelLeft") + '<span class="lk"><i></i>AnyDag</span><span class="gap"></span>' + ib("Search", ) + ib("SquarePen"),
            '<div class="fx">' + lab("Places") + places(sub=False) + "</div>", B_FOOT, h=300, cls="w232")
A_232 = col(ib("PanelLeft") + vault() + '<span class="gap"></span>' + ib("Search", "on") + ib("SquarePen"),
            '<div class="fx">' + lab("Places") + places(sub=False) + "</div>", h=300, cls="w232",
            over=TIP.replace("left:150px", "left:64px"))
C_SCROLLED_BODY = (lab("Files", ib("ListFilter"), cls="stuck") + '<div class="tr">'
                   + r("Folder", "reference", tw=TW_O)
                   + "".join(r("Workflow", t, cls="sub") for t in [
                       "AnyDag — charts", "AnyDag — how it was built", "AnyDag — the free canvas", "AnyDag — the plan",
                       "AnyDag — what it has to draw", "Components and links", "HunterOS — a CV becomes an anonymised dossier",
                       "HunterOS — an application moves through the funnel", "HunterOS — candidates, jobs and the tenant they live in",
                       "HunterOS — one slice of the hexagon", "HunterOS — publishing a dossier", "HunterOS — what people come to do",
                       "Larkspur — clearing a node", "Larkspur — containers", "Larkspur — what runs where"])
                   + r("Folder", "Templates", tw=TW_C) + r("Workflow", "AnyDag — first light", cls="cur", tw=TW_N)
                   + r(RING, "Fix the export", tw=TW_N) + r("Workflow", "Icons — the three modes", tw=TW_N)
                   + r(RING, "Renew the domain", tw=TW_N) + r(RING, "Reply to beta feedback", tw=TW_N) + "</div>")
C_SCROLLED = col(A_HEAD, C_SCROLLED_BODY)
C_TASKS_BODY = ('<div class="fx" style="padding-top:4px">' + r("Home", "Home") + r("ListTodo", "Tasks")
                + r("Inbox", "Inbox", "2", "sub") + r("CalendarRange", "This week", "3", "sub cur")
                + r("ListChecks", "All tasks", "", "sub") + r("FolderKanban", "Projects", "", "sub")
                + r("CalendarDays", "Calendar") + r("GraduationCap", "Quizzes") + r("Waypoints", "Graph") + "</div>")
C_TASKS = col(A_HEAD, C_TASKS_BODY, h=330)

TODAY_TREE = 4  # measured: the tree's part of an 800 px window with two favourites, 132 px

# ---------------------------------------------------------------- the page
A(f"""<title>AnyDag Sidebar</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">
<style>
{CSS}</style>
<div class="wrap">
<p class="meta">AnyDag design refresh, issue 995 · amends 2.0, 3.0, 5.2 and T4.1 · 7 December 2026</p>
<h1>The sidebar, sectioned</h1>
<p class="lede">The sidebar's sections do not read as sections, its tools sit at the foot, and on a laptop the files get four rows. Three directions answer the four complaints, each drawn at its real size: 272 px wide, on an 800 px window.</p>
<p class="toc"><a href="#today">1 As it ships</a><a href="#common">2 Common to all three</a><a href="#directions">3 The directions</a><a href="#states">4 Their other states</a><a href="#narrow">5 At 232 px and under 720 px</a><a href="#cost">6 What each costs and amends</a><a href="#ask">What is asked</a></p>
<p class="cap">Greyscale, as every structural depth is. The content is the audit's vault: the dev vault's boards and the audit's tasks, with two favourites. The marks are the app's own Lucide icons. Every size is an agreed one: a 30 px row at 13 px (5.1), an 11 px heavy quiet label with 12 px of space above it (5.2), a 40 px head beside the window row (3.2).</p>
""")

# ---------------------------------------------------------------- 1 today
A('<h2 id="today">1. As it ships</h2>')
A('<div class="cols"><div><img class="shot" src="today.webp" alt="The sidebar as it ships at 272 by 800 px: the lockup, Places with Tasks open, a Files label, Favourites, the tree, Tools and the foot." width="272" height="800">'
  '<p class="cap">Taken from <code>npm run dev</code> at 1280 by 800, shown in grey.</p></div>'
  '<div style="width:auto;flex:1;min-width:280px"><table class="bud"><tr><th>Part, top to bottom</th><th>px</th></tr>'
  '<tr><td>The toggle and the lockup</td><td>72</td></tr>'
  '<tr><td>Places, with Tasks\' four places open</td><td>208, scrolled: Quizzes and Graph are below its own fold</td></tr>'
  '<tr><td>The Files label, then the Favourites label and two rows</td><td>132</td></tr>'
  f'<tr><td><b>The tree</b></td><td><b>132, {TODAY_TREE} rows</b></td></tr>'
  '<tr><td>Tools: its label, Search and New</td><td>69</td></tr>'
  '<tr><td>The foot: the vault, Trash, Send feedback, Settings</td><td>155</td></tr></table>'
  '<p style="margin-top:14px"><b>What the maintainer said, and what the picture shows.</b></p><ol style="margin-top:0;padding-left:20px;max-width:62ch">'
  '<li><b>Favourites does not look apart from the files.</b> Its label sits <i>under</i> the Files label, so it reads as part of Files, and its rows are the tree\'s rows.</li>'
  '<li><b>The files have no name of their own.</b> The tree begins under Favourites\' rows; only a scroll bar says where.</li>'
  '<li><b>The tools are at the foot.</b> Tools and the foot take 224 px, 28% of the window, for six things a person presses a few times a day.</li>'
  '<li><b>It uses more height than it needs.</b> With two favourites the places are squeezed into a scroll of their own, and the files get four rows.</li>'
  '<li><b>Tasks\' four places have no icon</b>; every other row has one.</li></ol></div></div>')

# ---------------------------------------------------------------- 2 common
A('<h2 id="common">2. Common to all three</h2>')
A('<p>These answer the complaints the same way in every direction, so they are proposed with no fork. Say so if any should be a decision.</p>')
A("""<div class="scroll"><table>
<tr><th>Part</th><th>What it becomes</th></tr>
<tr><td>Find and run, New</td><td>Two 28 px icon buttons at the right of the sidebar's head: a magnifier and a pencil on a square (Linear's compose). Each has a name and a tooltip: <i>Find and run Ctrl K</i>, <i>New</i>, which opens today's New menu under it. The Tools label and its two rows go.</td></tr>
<tr><td>Favourites</td><td>Its own section with its own label, <b>above</b> the Files label rather than under it. Drawn only when something is a favourite, as now.</td></tr>
<tr><td>Files</td><td>The label right above the tree, with the filter beside it as now, so the scrolling part is named where it starts.</td></tr>
<tr><td>Every row has an icon</td><td>Tasks' places get theirs: Inbox a tray, This week a week on a calendar, All tasks a list with ticks, Projects a board of folders. A pinned project wears its project mark and a kept view a stack.</td></tr>
<tr><td>Putting a place away</td><td>Stays as it ships (2.1): a place's ⋯ menu, back from Settings → Appearance. Nothing new.</td></tr>
<tr><td>Keyboard and F6</td><td>F6 still lands on the sidebar as one region. Tab walks it top to bottom in reading order: the head's buttons, then each section. A folding label (A) is a button with <code>aria-expanded</code>.</td></tr>
</table></div>""")

# ---------------------------------------------------------------- 3 the directions
A('<h2 id="directions">3. The directions</h2>')
A('<p>The same vault, the same open file (<i>AnyDag — first light</i>), Tasks open, two favourites. What differs is how a section is set apart, where housekeeping goes, and how much the column moves by itself.</p>')
A('<div class="cols">')
A(f'<div><h4>A. Folding labels, housekeeping in the vault\'s menu{REC}</h4>{DIR_A}<div class="note">'
  '<p>The head is the vault\'s menu, then find and run and New: Linear\'s top row. The vault switcher, Trash, Send feedback, Settings and sync all go into the vault\'s menu, so there is no foot. Every section label folds its section, and says how many it holds while folded.</p>'
  f'<p><b>The tree:</b> {rows_left(A_USED)} rows, against {TODAY_TREE}. {rows_left(A_FOLDED_USED)} with Tasks\' places and Favourites folded.</p></div></div>')
A(f'<div><h4>B. Fixed labels, Favourites in a well, a foot of icons</h4>{DIR_B}<div class="note">'
  '<p>The head keeps the lockup and gains the two icons. Favourites sit in a raised well, so they read apart before the label is read. The foot is one row: the vault\'s name and its switcher, then Trash, Send feedback and Settings as icons with tooltips.</p>'
  f'<p><b>The tree:</b> {rows_left(B_USED)} rows, against {TODAY_TREE}.</p></div></div>')
A(f'<div><h4>C. One scroll, the column follows the place</h4>{DIR_C}<div class="note">'
  '<p>The head is A\'s. The places lose their label and lead, as Linear\'s first group does. Tasks\' places are drawn only while a task place is open (section 4). Everything under the head is one scroll, and the label of the section in view sticks to its top.</p>'
  f'<p><b>The tree:</b> {rows_left(C_USED)} rows at rest, {(H - HEAD - STUCK) // ROW} scrolled down to it.</p></div></div>')
A("</div>")

# ---------------------------------------------------------------- 4 other states
A('<h2 id="states">4. Their other states</h2>')
A('<div class="cols">')
A(f'<div><h4>A, the vault\'s menu open</h4>{A_MENU}<div class="note"><p>Housekeeping behind one press, in the order a person looks for it: the vaults, then Settings, Trash and Send feedback, then sync\'s line when the vault is linked. <i>Update</i>, when one is waiting, is a row at the column\'s foot as now: the one thing housekeeping draws unasked.</p></div></div>')
A(f'<div><h4>A, two sections folded</h4>{A_FOLDED}<div class="note"><p>Tasks\' places folded from the Tasks row (as now), and Favourites folded from its label, which keeps its count. A label shows its chevron under the pointer and on focus, drawn here on Places. Whether a section is folded is a preference of the person\'s, as <code>dag:tasks-open</code> is.</p></div></div>')
A(f'<div><h4>C, scrolled to the files</h4>{C_SCROLLED}<div class="note"><p>The Files label stuck under the head with a hairline under it, <i>reference</i> open. The places are out of view until the column is scrolled back up.</p></div></div>')
A(f'<div><h4>C, while a task place is open</h4>{C_TASKS}<div class="note"><p>Tasks\' four places appear when This week, Inbox, All tasks or Projects is open, and go when another page is. The Inbox count is then only in view while Tasks is: T4.1\'s reason for the sidebar placement weakens.</p></div></div>')
A("</div>")

# ---------------------------------------------------------------- 5 narrow
A('<h2 id="narrow">5. At 232 px and under 720 px</h2>')
A('<p>The head is the part that has to fit at the narrowest the column goes. A and C put four things in it, B three and the foot\'s four.</p>')
A('<div class="cols">')
A(f'<div style="width:232px"><h4>A and C at 232 px</h4>{A_232}<div class="note"><p>The vault\'s name gives way first, to an ellipsis; the two icons never move. The tooltip under the pointer is drawn on find and run.</p></div></div>')
A(f'<div style="width:232px"><h4>B at 232 px</h4>{B_232}<div class="note"><p>The lockup fits; the foot\'s vault name gives way to an ellipsis before its three icons do.</p></div></div>')
A('<div style="width:auto;flex:1;min-width:280px"><p><b>At 640 px</b> nothing changes but the rows\' width. <b>Under 720 px</b> the sidebar is a sheet over the window, as now: its head is the close button, then the same icons at 44 px, the size every control has there. In A and C the vault\'s menu takes the head\'s middle; in B the foot is one 44 px row of icons. The sheet keeps its Home row at the top, since the page header has no logo.</p></div>')
A("</div>")

# ---------------------------------------------------------------- 6 cost
A('<h2 id="cost">6. What each costs and amends</h2>')
A(f"""<div class="scroll"><table>
<tr><th></th><th>A. Folding labels, menu{REC}</th><th>B. Well and icon foot</th><th>C. One scroll, follows the place</th></tr>
<tr><td>Tree rows at 800 px</td><td>{rows_left(A_USED)}, and {rows_left(A_FOLDED_USED)} folded</td><td>{rows_left(B_USED)}</td><td>{rows_left(C_USED)}, and {(H - HEAD - STUCK) // ROW} scrolled</td></tr>
<tr><td>Favourites apart from Files</td><td>its own label, above Files', and space</td><td>a raised well: seen before it is read</td><td>its own label, which sticks while in view</td></tr>
<tr><td>Housekeeping</td><td>the vault's menu, one press</td><td>a foot of three icons and the vault</td><td>the vault's menu, one press</td></tr>
<tr><td>Buys</td><td>The most room that does not move by itself. Linear's shape: the vault and the tools at the top, named sections that fold. Nothing is drawn that is not pressed often.</td><td>The least change to what was agreed: housekeeping stays where 2.0 put it, Trash is still one press, and the brand stays at the top.</td><td>The most rows, and a scroll that always says what part it is in.</td></tr>
<tr><td>Costs</td><td>Trash and Settings are one press further (Settings keeps <kbd>Ctrl</kbd> <kbd>,</kbd>; both are in find and run). The AnyDag lockup leaves the head; the Home row is the way home. A fold to remember per section.</td><td>Three unlabelled icons at the foot, learned from tooltips. A well is a second way to set a section apart, beside space. 40 px of foot stays.</td><td>Rows appear and go by themselves. The places scroll out of view in a long tree. The Inbox count is in view only while Tasks is open. Sticky labels need care at every text size.</td></tr>
<tr><td>Amends 2.0</td><td>Housekeeping is behind the vault's menu only. Tools are the two icons in the sidebar's head.</td><td>Tools are the two icons in the head; housekeeping stays at the foot, as one row.</td><td>As A.</td></tr>
<tr><td>Amends 3.0</td><td>The sidebar holds the vault's menu, find and run and New in its head, then the places, Favourites and the files. Trash leaves it.</td><td>The sidebar holds the lockup, find and run and New, the places, Favourites, the files, and a foot of housekeeping.</td><td>As A.</td></tr>
<tr><td>Amends 5.2</td><td>A section's label also folds it.</td><td>A section may be set apart by a fill as well as by space (Favourites only).</td><td>The places have no label; the others stick.</td></tr>
<tr><td>Amends T4.1</td><td>Tasks' places carry icons.</td><td>As A.</td><td>Tasks' places carry icons and are drawn only while one is open: closed is no longer the person's choice.</td></tr>
<tr><td>Touches 2.1</td><td>No: five places, then the files.</td><td>No.</td><td>Yes: the places lose their label and their fixed place above the files.</td></tr>
</table></div>""")
A('<p class="cap">Linear\'s sidebar is from the maintainer\'s description and from memory, not re-read for this page.</p>')

# ---------------------------------------------------------------- ask
A(f"""<div class="ask" id="ask"><h3 style="margin-top:0">What is asked</h3><ol>
<li><b>The direction.</b> A (folding labels, housekeeping in the vault's menu), B (fixed labels, Favourites in a well, a foot of icons) or C (one scroll that follows the place). Recommended: <b>A</b>. It gives the files nearly three times today's rows without moving anything by itself, and it is what 3.0 already half said: housekeeping "behind the vault's menu".</li>
</ol><p class="soft" style="margin:12px 0 0">Section 2 is proposed as drawn in all three. A part of one direction can be taken into another: B's well would sit in A, for one.</p></div>
</div>
""")

(HERE / "sidebar.html").write_text("".join(out))
print(len("".join(out)), "bytes;", "tree rows A", rows_left(A_USED), "A folded", rows_left(A_FOLDED_USED), "B", rows_left(B_USED), "C", rows_left(C_USED))
