#!/usr/bin/env python3
"""Depth 6 of the design refresh (#652): writes motion.html beside itself.

Run with no arguments. The page's furniture and components come from ../05-components/components.css,
the stages that move from motion.css. Greyscale; the three stages play the same sequence at each
direction's timings."""

from pathlib import Path

HERE = Path(__file__).parent
CSS = (HERE.parent / "05-components" / "components.css").read_text().replace(
    "components are drawn at their real size, 1 px to 1 px", "the stages are small windows that play on a press") + (HERE / "motion.css").read_text()
REC = '<span class="rec">Recommended</span>'
out = []
A = out.append


def keys(*ks):
    return '<span class="keys">' + "".join(f'<span class="kbd">{k}</span>' for k in ks) + "</span>"


def stage(d):
    return f"""<div class="stage" data-dir="{d}" role="img" aria-label="A small window that plays: the side panel opens, a toast rises, the tab changes, and all three go back.">
<div class="st-side"><b>Studio</b><span>Home</span><span>Tasks</span><span class="on">Launch plan</span><span>Field notes</span></div>
<div class="st-main"><div class="st-tabs"><span class="t on" data-t="0">Launch plan</span><span class="t" data-t="1">Field notes</span><span class="pb">Details</span></div>
<div class="st-body"><div class="st-pg on" data-p="0"><span class="nd">Draft the copy</span><span class="nd">Approved?</span><span class="nd">Ship it</span></div>
<div class="st-pg" data-p="1"><b style="font-size:14px">Field notes</b><div class="ln" style="width:86%"></div><div class="ln" style="width:72%"></div><div class="ln" style="width:80%"></div><div class="ln" style="width:44%"></div></div>
<div class="st-toast">In the trash · <b>Undo</b></div></div></div>
<div class="st-panel"><div><b>Edge</b><div class="kvl"><span>From</span><span>01</span></div><div class="kvl"><span>To</span><span>02</span></div></div></div>
</div>"""


def option(title, rec, inner, text):
    return f'<div><h4>{title}{REC if rec else ""}</h4>{inner}<div class="note">{text}</div></div>'


A(f"""<title>AnyDag Motion and Keys</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">
<style>
{CSS}</style>
<div class="wrap">
<p class="meta">AnyDag design refresh, issue 652 · depth 6 of 7 · 3 December 2026</p>
<h1>Motion and interaction detail</h1>
<p class="lede">What moves, for how long, and what the keys do. Three things need a decision: how much moves, the chord that opens find and run, and how far the leader key reaches. The rest is drawn once.</p>
<p class="toc"><a href="#motion">1 How much moves</a><a href="#chord">2 The chord for find and run</a><a href="#leader">3 The leader key</a><a href="#times">4 Timings</a><a href="#keys">5 The keys every page shares</a><a href="#escape">6 Escape, and moving between regions</a><a href="#rules">7 Small rules</a><a href="#ask">What is asked</a></p>
<p class="cap"><code>DESIGN.md</code> already has two durations (120 ms for a hover, a fade or a small move; 160 ms for something arriving), one easing, and the rule that motion says something arrived or answered. Reduced motion turns all of it off. Nothing here adds a duration.</p>

<h2 id="motion">1. How much moves</h2>
<p>Each stage is the same small window playing the same four things: the side panel opens, a toast rises, the tab changes, and they go back. Press <b>Play</b> under one, or play all three together.</p>
<div class="playrow"><button class="c-btn p" data-play="all">Play all three</button><span class="soft" style="font-size:13px" id="rm"></span></div>
<div class="grid three">
""")
A(option("A. Arrivals only", True, stage("a") + '<div class="playrow"><button class="c-btn" data-play="a">Play</button></div>',
         "<p>What comes from outside the page moves in: the side panel, a drawer, a sheet, the dock's tray, a menu, a toast, all at the 160 ms that exists. What the person did to their own content is instant: changing tab, page or view, selecting, typing, a list after it is sorted.</p>"
         "<p class=\"soft\">Linear, and the rule <code>DESIGN.md</code> already states. The motion says where a thing came from, and nothing stands between a press and its result. It is the plainest of the three to look at.</p>"))
A(option("B. Still", False, stage("b") + '<div class="playrow"><button class="c-btn" data-play="b">Play</button></div>',
         "<p>Nothing moves except a bar that is counting work. Panels, toasts and menus are simply there.</p>"
         "<p class=\"soft\">Obsidian and VS Code. The fastest feel and nothing to tune. A panel that appears at once on a wide window can be missed, and a toast with no rise is easy not to see: the eye has nothing to follow.</p>"))
A(option("C. Everything eases", False, stage("c") + '<div class="playrow"><button class="c-btn" data-play="c">Play</button></div>',
         "<p>Everything is eased: panels at 320 ms, a page fades and rises when the tab changes, rows glide when a list is sorted.</p>"
         "<p class=\"soft\">Things and Craft. Soft and continuous, and pleasant the first week. It puts a quarter of a second between a press and the page a hundred times a day, it needs a third duration, and every list needs its own choreography.</p>"))
A("</div>")

# ------------------------------------------------------------------ chord
A('<h2 id="chord">2. The chord that opens find and run</h2>')
A('<p>Depth 2 agreed one field for files, places, commands and passages, opened by one chord everywhere. Today the way in is the leader chord ' + keys("space", "O") + ', which cannot work in a note, where space types a space. In a note ' + keys("Ctrl", "K") + ' already makes a link.</p>')
A('<div class="scroll"><table>')
A('<tr><th>Where you are</th><th>A. ' + keys("Ctrl/⌘", "K") + REC + '</th><th>B. ' + keys("Ctrl/⌘", "P") + '</th><th>C. The leader only, as now</th></tr>')
A('<tr><td>A board, Tasks, the Calendar</td><td>opens the field</td><td>opens the field</td><td>' + keys("space", "O") + ' opens it</td></tr>')
A('<tr><td>A note, nothing selected</td><td>opens the field</td><td>opens the field</td><td>nothing: only the sidebar\'s field, by pointer</td></tr>')
A('<tr><td>A note, text selected</td><td>makes the selection a link, as now</td><td>opens the field; ' + keys("Ctrl", "K") + ' still links</td><td>as now</td></tr>')
A('<tr><td>In a browser (<code>anydag serve</code>)</td><td>the page takes it; Firefox gives up its search-bar chord</td><td>the page must take the browser\'s Print</td><td>nothing taken</td></tr>')
A('<tr><td>Who does it</td><td>Notion, Linear, Slack</td><td>VS Code (files); Obsidian uses it for commands and Ctrl+O for files</td><td>AnyDag today</td></tr>')
A('<tr><td>Costs</td><td>one chord with two meanings in a note, told apart by whether text is selected</td><td>Print is lost in the browser, and Obsidian\'s users expect commands only</td><td>no chord at all while writing, which is where a person who keeps notes spends the day</td></tr>')
A("</table></div>")
A('<p class="cap">In every direction ' + keys("space", "O") + ' keeps working on a board, as agreed at depth 2, and the sidebar\'s field shows the chord beside its name.</p>')

# ------------------------------------------------------------------ leader
A('<h2 id="leader">3. How far the leader key reaches</h2>')
A('<p>On a board, ' + keys("space") + ' then a letter runs a command (' + keys("space", "N") + ' a note, ' + keys("space", "T") + ' tidy, ' + keys("space", "L") + ' the library), and holding it lists them. The refresh adds places made of rows and buttons, where space already means <i>press this</i>: it ticks a task, presses the focused button.</p>')
A('<div class="grid three">')
A(option("A. The board's, as now", True, "",
         "<p>The leader stays what it is: the board's vocabulary for making and arranging, on the one surface where space has no other job. Everything that is the app's (find and run, the panels, tabs, Settings) has a chord with a modifier that works on every page, and find and run lists every command with its chord.</p>"
         "<p class=\"soft\">Figma keeps its single-letter tools on the canvas the same way. Two vocabularies, with a clear line between them: the leader for the board, modifiers for the app.</p>"))
A(option("B. Every page not typed in", False, "",
         "<p>The leader works on a board, Tasks, the Calendar, the Graph and Home; each page lists its own letters first.</p>"
         "<p class=\"soft\">One vocabulary to learn. Space must then stop ticking a focused task and pressing a focused button on those pages, which breaks what a keyboard and a screen reader expect of them, and it still cannot work in a note.</p>"))
A(option("C. Retire it", False, "",
         "<p>Every command gets a modifier chord or lives in find and run only.</p>"
         "<p class=\"soft\">One system. It throws away a vocabulary the board's users have learnt, the which-key overlay that teaches it, and about fifteen chords would need modifiers that do not collide with the browser's.</p>"))
A("</div>")

# ------------------------------------------------------------------ timings
A('<h2 id="times">4. Timings</h2>')
A('<p>Proposed as drawn, on direction A. Two durations and one easing, as now, and one new constant: the beat.</p>')
A("""<div class="scroll"><table>
<tr><th>What</th><th>How long</th><th>Why</th></tr>
<tr><td>Changing tab, page or view; selecting; typing; a list after a sort</td><td>instant</td><td>the person did it; the result is the answer</td></tr>
<tr><td>A fill under the pointer, a tooltip or a menu appearing</td><td>120 ms</td><td>a fade, the existing fast token</td></tr>
<tr><td>The side panel, a drawer, a sheet, the dock's tray, a toast</td><td>160 ms</td><td>it arrives from an edge, and leaves by the same one; the existing base token</td></tr>
<tr><td>The beat before a loading line (decision 5.4)</td><td>400 ms</td><td>the delay a tooltip already waits; under it, nothing is shown at all</td></tr>
<tr><td>A tooltip</td><td>after 400 ms</td><td>as now</td></tr>
<tr><td>A toast that leaves by itself</td><td>as now</td><td>never while the pointer or the focus is on it</td></tr>
<tr><td>A refusal</td><td>one shake, 320 ms</td><td>as now: the <i>Read only</i> pill</td></tr>
<tr><td>Work in flight</td><td>loops until done</td><td>the only thing that loops; a bar with a count where the length is known</td></tr>
</table></div>
<p class="cap">The page under a panel does not animate its own width: the panel moves and the page is redrawn at its new size once, so a board is laid out once, not on every frame.</p>
""")

# ------------------------------------------------------------------ keys
A('<h2 id="keys">5. The keys every page shares</h2>')
A('<p>Proposed as drawn. The first is decision 2; the three marked <i>new</i> are the only additions; the rest ship today.</p>')
A('<div class="scroll"><table><tr><th>Key</th><th>What it does</th><th></th></tr>')
for k, what, st in [
    (keys("Ctrl/⌘", "K"), "find and run", "decision 2"),
    (keys("Ctrl/⌘", "\\"), "show or hide the sidebar", "as now"),
    (keys("Ctrl/⌘", "Shift", "\\"), "show or hide Details", "new"),
    (keys("Ctrl/⌘", "J"), "show or hide the Assistant", "new; Notion's key for its AI"),
    (keys("Ctrl/⌘", ","), "Settings", "as now"),
    (keys("Ctrl/⌘", "T") + " " + keys("Ctrl/⌘", "W") + " " + keys("Ctrl/⌘", "Shift", "T"), "a new tab on Home, close the tab, reopen the last closed", "as now"),
    (keys("Ctrl", "Tab") + " " + keys("Ctrl/⌘", "1…9"), "the next tab, the tab at that place", "as now"),
    (keys("F6") + " " + keys("Shift", "F6"), "the next region, the one before", "new"),
    (keys("Esc"), "closes the innermost thing", "see below"),
]:
    A(f"<tr><td>{k}</td><td>{what}</td><td class=\"soft\">{st}</td></tr>")
A("</table></div>")

# ------------------------------------------------------------------ escape and regions
A('<h2 id="escape">6. Escape, and moving between regions</h2>')
A('<div class="grid two" style="align-items:start">')
A('<div><h4>Escape closes one thing at a time, innermost first</h4><div class="ladder"><div>a menu, a popover, a tooltip</div><div>find and run, or a dialog</div><div>the dock\'s tray</div><div>the side panel, when it is a drawer over the page</div><div>what is selected on the page</div></div>'
  '<p class="cap">A docked side panel is not closed by Escape: it is part of the window, and its button closes it. After the last step the focus is on the page.</p></div>')
A('<div><h4>F6 walks the regions, in reading order</h4><div class="regions"><div class="r1">1 Sidebar</div><div class="r2">2 Window row</div><div class="r3">3 Page header</div><div class="r5">5 Side panel</div><div class="r4">4 Page</div></div>'
  '<p class="cap">The focus lands on the region\'s current thing (the current row, the tab in front) and the one ring shows it. Inside a region the arrow keys move and Tab leaves it, as the tree and the tabs do now. A region that is closed is skipped.</p></div>')
A("</div>")

# ------------------------------------------------------------------ rules
A('<h2 id="rules">7. Small rules</h2>')
A("""<div class="scroll"><table>
<tr><th>Rule</th><th>What it means</th></tr>
<tr><td>Nothing opens under the pointer</td><td>Only a tooltip appears on hover. A menu, a popover, the tray and a panel open on a press.</td></tr>
<tr><td>Shown on hover means shown on focus</td><td>A row's actions (a tab's close, a row's More) appear under the pointer and when the row has the focus, and are always drawn where there is no pointer.</td></tr>
<tr><td>Details follows, and never opens by itself</td><td>While it is open it shows what is selected, at once. Selecting something never opens it (decision 4.2).</td></tr>
<tr><td>A thing leaves the way it came</td><td>The panel to the right edge, a sheet to the foot, a toast downwards. Closing is the same duration as opening.</td></tr>
<tr><td>The focus goes back where it was</td><td>Closing a menu, a dialog, the field or a drawer returns the focus to what opened it. A toast never takes it.</td></tr>
<tr><td>Reduced motion turns movement off</td><td>As now: both durations become zero, and what remains is the state itself.</td></tr>
</table></div>""")

A("""<div class="ask" id="ask"><h3 style="margin-top:0">What is asked</h3><ol>
<li><b>How much moves.</b> Arrivals only, still, or everything eases. Recommended: <b>arrivals only</b>.</li>
<li><b>The chord for find and run.</b> Ctrl/⌘+K, Ctrl/⌘+P, or the leader only. Recommended: <b>Ctrl/⌘+K</b>, which makes a link when text is selected in a note.</li>
<li><b>The leader key.</b> The board's as now, every page not typed in, or retired. Recommended: <b>the board's, as now</b>.</li>
</ol><p class="soft" style="margin:12px 0 0">Sections 4 to 7 are proposed as drawn. Say so if any of them should be a decision instead.</p></div>
</div>
<script>
(function () {
  var steps = [[0, "panel", true], [900, "toast", true], [1900, "tab", 1], [2900, "toast", false], [3500, "panel", false], [4300, "tab", 0]];
  function set(st, what, v) {
    if (what === "panel") { st.querySelector(".st-panel").classList.toggle("on", v); st.querySelector(".pb").classList.toggle("on", v); }
    if (what === "toast") st.querySelector(".st-toast").classList.toggle("on", v);
    if (what === "tab") {
      st.querySelectorAll(".t").forEach(function (t) { t.classList.toggle("on", +t.dataset.t === v); });
      st.querySelectorAll(".st-pg").forEach(function (p) { p.classList.toggle("on", +p.dataset.p === v); });
    }
  }
  var busy = {};
  function play(d) {
    var st = document.querySelector('.stage[data-dir="' + d + '"]');
    if (!st || busy[d]) return;
    busy[d] = true;
    steps.forEach(function (s) { setTimeout(function () { set(st, s[1], s[2]); }, s[0]); });
    setTimeout(function () { busy[d] = false; }, 4800);
  }
  document.querySelectorAll("[data-play]").forEach(function (b) {
    b.addEventListener("click", function () { (b.dataset.play === "all" ? ["a", "b", "c"] : [b.dataset.play]).forEach(play); });
  });
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.getElementById("rm").textContent = "Your system asks for reduced motion, so all three play still. That is the rule working.";
  }
})();
</script>
""")
(HERE / "motion.html").write_text("".join(out))
print(len("".join(out)), "bytes")
