#!/usr/bin/env python3
"""Depth 7 of the design refresh (#652): writes colour.html beside itself.

Run with no arguments. The page's furniture comes from ../05-components/components.css; the frames
read roles from colour.css, whose values are copied from themes/<name>/theme.json. The three buttons
at the top repaint the first three frames in another theme."""

from pathlib import Path

HERE = Path(__file__).parent
CSS = (HERE.parent / "05-components" / "components.css").read_text().replace(
    "components are drawn at their real size, 1 px to 1 px", "the frames are drawn at about 0.72 of real size") + (HERE / "colour.css").read_text()
REC = '<span class="rec">Recommended</span>'
out = []
A = out.append


def frame(d, theme="th-paper", swap=True):
    """One window: sidebar, the two rows, Tasks with every state of a row, a toast."""
    sw = ' data-swap' if swap else ""
    return f"""<div class="scroll"><div class="cw {theme}" data-dir="{d}"{sw} role="img" aria-label="The Tasks page in colour: the sidebar with its current row, the window row and header, a list showing an overdue task, a selected task and a focused task, and a toast.">
<div class="sb"><div class="r"><b class="g">Studio</b></div><div class="fld"><span>Find or run</span><span class="kb">Ctrl K</span></div>
<div class="r"><span class="g">Home</span></div><div class="r cur"><span class="g">Tasks</span><span class="n">4</span></div><div class="r"><span class="g">Calendar</span></div><div class="r"><span class="g">Quizzes</span></div><div class="r"><span class="g">Graph</span></div>
<div class="lab">Files</div>
<div class="r"><span class="km"></span><span class="g">launch</span></div><div class="r"><span class="km"></span><span class="g">reference</span><span class="n">15</span></div>
<div class="r hov"><span class="km k1"></span><span class="g">Field notes</span></div><div class="r"><span class="km k2"></span><span class="g">Launch plan</span></div>
<div class="r"><span class="km k3"></span><span class="g">Pipeline</span></div><div class="r"><span class="km k4"></span><span class="g">Postgres basics</span></div></div>
<div class="rt"><div class="wr"><span class="tb">Field notes</span><span class="tb">Launch plan</span><span class="tb cur">Tasks</span><span class="end"><span>Details</span><span>Assistant</span></span></div>
<div class="hd"><b>Tasks</b><span class="sg"><span class="on">Open 4</span><span>Done 1</span><span>All</span></span><span class="g"></span><span class="q">Filter</span><span class="q">Display</span><span class="pb">New task</span><span class="q">More</span></div>
<div class="ls"><div class="bd">Overdue <span class="n">1</span></div>
<div class="tr over"><span class="mk"></span><span class="g">Fix the export</span><span class="w">Overdue, Tue 1 Dec</span></div>
<div class="bd">Today <span class="n">1</span></div>
<div class="tr sel"><span class="mk"></span><span class="g">Interview customers</span><span class="f">Launch</span><span class="f soon">due today</span></div>
<div class="bd">Later <span class="n">2</span></div>
<div class="tr foc"><span class="mk"></span><span class="g">Write the copy</span><span class="f">Launch · High</span><span class="f">Fri 4 Dec</span></div>
<div class="tr hov"><span class="mk"></span><span class="g">Renew the domain</span><span class="f">Sat 12 Dec</span></div>
<div class="tr done"><span class="mk"></span><span class="g">Book the room</span><span class="f">Launch</span><span class="f">Done</span></div>
<div class="tr"><span class="g q">From the note <span class="lk">Field notes</span></span></div></div></div>
<div class="ts"><span>Moved <b>Pipeline</b> to the trash</span><span class="sb2">Undo</span><span class="q">×</span></div>
</div></div>"""


def sw(bg, fg, label, name, note):
    return f'<div class="sw"><i style="background:{bg};color:{fg}">{label}</i><div><b>{name}</b><small>{note}</small></div></div>'


def dlg(theme, scrim):
    return (f'<div class="dl {theme}"><div class="pg"><b>Launch plan</b><div class="ln" style="width:70%"></div><div class="ln" style="width:52%"></div><div class="ln" style="width:64%"></div></div>'
            f'<div class="sc" style="background:{scrim}"><div class="dg"><b>Settings</b><div style="color:var(--slate)">Appearance · Theme</div></div></div></div>')


A(f"""<title>AnyDag Colour</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap">
<style>
{CSS}</style>
<div class="wrap">
<p class="meta">AnyDag design refresh, issue 652 · depth 7 of 7 · 3 December 2026</p>
<h1>Colour, last</h1>
<p class="lede">The agreed structure painted with the three themes as they ship. No hue is invented: every frame reads the roles <code>DESIGN.md</code> already names, with the values in each theme's <code>theme.json</code>. Three things need a decision.</p>
<p class="toc"><a href="#how">1 How much colour</a><a href="#themes">2 The recommendation in three themes</a><a href="#map">3 Grey to role</a><a href="#accent">4 Paper's accent</a><a href="#scrim">5 The scrim</a><a href="#ask">What is asked</a></p>

<h2 id="how">1. How much colour, and what the accent means</h2>
<p>The structure already tells current, selected, focused and overdue apart without hue (decision 5.0). The question is what colour adds on top. Each frame shows the same things: the current place in the sidebar, the current tab, the switch, the one primary action, an overdue task, a selected task, a focused task, a done task, a link and a toast.</p>
<div class="themebar"><span class="soft" style="font-size:13px">Paint these three frames in</span><button data-theme="th-paper" aria-pressed="true">Paper</button><button data-theme="th-dark" aria-pressed="false">Paper Dark</button><button data-theme="th-neutral" aria-pressed="false">Neutral</button></div>

<h3>A. The accent means act {REC}</h3>
{frame("a")}
<div class="note"><p>The accent has one job: what you can act on, and what the keyboard is on. The primary action, the focus ring, a selected row's outline and tick, a link. <b>Where you are is not accent</b>: the current sidebar row comes forward to the surface colour with the heavy weight, the current tab joins the page, the switch's choice is the deeper grey. Danger is words for what failed, what will destroy, and what is overdue. Warning and success stay on a toast and a status line.</p>
<p class="soft">Linear and Things. A page has one or two accent shapes, so the primary action is found at once, and the accent never means two things. The cost: the current row is quieter than today's blue tint, and is carried by weight and a small step of grey.</p></div>

<h3>B. The accent also says where you are</h3>
{frame("b")}
<div class="note"><p>As A, and the current sidebar row and the switch's choice are tinted with the accent's soft tone, and the current tab has an accent edge. The sidebar's current row is this tint today.</p>
<p class="soft">Obsidian's default and many editors. Where you are is the easiest to find. The accent then means three things on one screen (here, act on this, selected), and a selected row and the current row are the same tint, told apart only by an outline.</p></div>

<h3>C. Kinds and states have hues</h3>
{frame("c")}
<div class="note"><p>As A, and each kind of file has its own hue on its mark (a note, a board, a table, a quiz), <i>due today</i> is the warning colour and a done task's mark is the success colour.</p>
<p class="soft">Notion and Craft. A mixed list scans faster by kind. It brings four more hues into the chrome beside a canvas whose diagrams are already coloured, and <b>it cannot hold in Neutral</b>, whose hues are greys by design: press Neutral above and the kinds disappear. A design that only works with colour does not work yet.</p></div>

<h2 id="themes">2. The recommendation in the three themes</h2>
<p>Direction A in each theme as it ships, with no value changed. The same roles, three characters.</p>
<h4>Paper</h4>
{frame("a", "th-paper", False)}
<h4 style="margin-top:20px">Paper Dark</h4>
{frame("a", "th-dark", False)}
<h4 style="margin-top:20px">Neutral</h4>
{frame("a", "th-neutral", False)}

<h2 id="map">3. From grey to role</h2>
<p>Proposed as drawn. Every grey used through depth 6 maps onto one existing role, so no role is added for the structure.</p>
<div class="scroll"><table>
<tr><th>What it was in grey</th><th>Role</th><th>Where</th></tr>
<tr><td>The page</td><td><code>paper</code></td><td>behind a board, a list, a note's column, the page header</td></tr>
<tr><td>A strip</td><td><code>paper100</code></td><td>the sidebar, the window row, a list's section band, a row under the pointer on the page</td></tr>
<tr><td>One step deeper</td><td><code>paper200</code></td><td>a row under the pointer on a strip, the switch's choice, a pressed control</td></tr>
<tr><td>A raised surface</td><td><code>card</code></td><td>a menu, a dialog, a toast, a field, the side panel, and the current row on a strip</td></tr>
<tr><td>Text, and quiet text</td><td><code>ink</code>, <code>slate</code></td><td>a row and a title; a fact, a label, an icon at rest</td></tr>
<tr><td>A control's edge, a divider</td><td><code>outline</code>, <code>outlineSoft</code></td><td>a field, a secondary button; between rows and regions</td></tr>
<tr><td>The one strong shape</td><td><code>accent</code> with <code>card</code> text</td><td>the primary action</td></tr>
<tr><td>The ring and the selection</td><td><code>accent</code>; <code>accentSoft</code> under <code>ink</code></td><td>focus; a selected row's outline, tick and tint; a drop target</td></tr>
<tr><td>Needs you, failed, destroys</td><td><code>dangerText</code>, and <code>danger</code> for a fill</td><td>an overdue date, a failure's words, the button that empties the trash</td></tr>
<tr><td>Saved, synced; a caution</td><td><code>success…</code>, <code>warning…</code></td><td>a toast and the sidebar's status line only</td></tr>
</table></div>
<p class="cap">Two rules for the states. <b>Current is grey and weight; selected is accent.</b> And <b>a state keeps its means from depth 5</b>: the hue is added to the words, the weight, the outline and the tick, and replaces none of them, so the app reads the same in Neutral, in greyscale and to someone who cannot tell red from green.</p>

<h2 id="accent">4. Paper's accent on its deepest strip</h2>
<p><code>DESIGN.md</code> lists this as open: in Paper, accent text on <code>paper200</code> measures 4.3 to 1, under the 4.5 floor. With direction A a row under the pointer on the sidebar is <code>paper200</code>, so a link or an active word can land there.</p>
<div class="grid three">
<div><h4>A. Move the accent a step {REC}</h4><div class="swatches"><div class="sw"><i style="background:#EBE6DD;color:#2A63E0">Field notes</i><div><b>#2A63E0, now</b><small>4.27 on paper200 · 5.30 on card</small></div></div><div class="sw"><i style="background:#EBE6DD;color:#235EDF">Field notes</i><div><b>#235EDF</b><small>4.52 on paper200 · 5.62 on card</small></div></div></div>
<div class="note"><p>Paper's accent goes from <code>#2A63E0</code> to <code>#235EDF</code>: the same blue to the eye, and it passes on every ground (5.30 on paper, 4.95 on paper100, 4.52 on paper200, 4.83 on accentSoft). One value in one theme.</p></div></div>
<div><h4>B. Forbid the pair</h4><div class="note"><p>Keep the value and add a rule: accent text never sits on <code>paper200</code>, held by a check like the one that forbids accent on its own tint.</p><p class="soft">No theme changes. One more rule to remember, and a link in a row under the pointer has to change colour to obey it.</p></div></div>
<div><h4>C. Leave it</h4><div class="note"><p>4.3 against a floor of 4.5 is close, and the case is rare.</p><p class="soft">It stays an open line in <code>DESIGN.md</code>, and direction A makes the case less rare than it was.</p></div></div>
</div>

<h2 id="scrim">5. The scrim behind a dialog</h2>
<p>Also open in <code>DESIGN.md</code>: a dialog's scrim borrows <code>color.shadow</code>, the elevation colour, because no theme has a scrim of its own. Settings stays a dialog (decision 4.3), so this is the surface it applies to most.</p>
<div class="grid three">
<div><h4>A. Its own role, today's values {REC}</h4>{dlg("th-paper", "#2B21102E")}<div class="note"><p>Each theme gains <code>color.scrim</code>, set to what its shadow is now. Nothing changes on screen. A theme can then tune its shadows without moving its scrim, and the open line in <code>DESIGN.md</code> closes.</p></div></div>
<div><h4>B. Its own role, and deeper</h4>{dlg("th-paper", "#1E243052")}<div class="note"><p>As A, at about a third of the ink in the light themes and 60% black in Paper Dark. The page steps back further.</p><p class="soft">A visible change to every dialog, for a problem nobody has reported.</p></div></div>
<div><h4>C. Keep borrowing the shadow</h4>{dlg("th-paper", "#2B21102E")}<div class="note"><p>No change at all.</p><p class="soft">Two jobs stay on one token, and the line stays open.</p></div></div>
</div>
<p class="cap">The third open line in <code>DESIGN.md</code>, the tooltip's layer sitting above its token, is not a colour question. It is a small fix with its own issue.</p>

<div class="ask" id="ask"><h3 style="margin-top:0">What is asked</h3><ol>
<li><b>How much colour.</b> The accent means act; the accent also says where you are; or kinds and states have hues. Recommended: <b>the accent means act</b>.</li>
<li><b>Paper's accent.</b> Move it a step to #235EDF, forbid the pair, or leave it. Recommended: <b>move it a step</b>.</li>
<li><b>The scrim.</b> Its own role at today's values, its own role and deeper, or keep borrowing the shadow. Recommended: <b>its own role, today's values</b>.</li>
</ol><p class="soft" style="margin:12px 0 0">Section 3, the map from grey to role, is proposed as drawn.</p></div>
</div>
<script>
(function () {{
  var bs = document.querySelectorAll(".themebar button");
  bs.forEach(function (b) {{
    b.addEventListener("click", function () {{
      bs.forEach(function (x) {{ x.setAttribute("aria-pressed", String(x === b)); }});
      document.querySelectorAll(".cw[data-swap]").forEach(function (f) {{
        f.classList.remove("th-paper", "th-dark", "th-neutral");
        f.classList.add(b.dataset.theme);
      }});
    }});
  }});
}})();
</script>
""")
(HERE / "colour.html").write_text("".join(out))
print(len("".join(out)), "bytes")
