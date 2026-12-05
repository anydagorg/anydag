#!/usr/bin/env python3
"""Depth 8 of the design refresh (#652): a monochrome theme. Writes mono.html beside itself.

Run with no arguments. The Tasks frame is depth 7's (../07-colour/build.py) and the window sketch is
the landing page's (../landing/03-first-screen/build.py); this file only holds the proposed values,
measures them the way DESIGN.md does, and paints the two drawings with them.
"""
import importlib.util
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


C7 = load("colour7", ROOT / "07-colour" / "build.py")
F = load("first", ROOT / "landing" / "03-first-screen" / "build.py")

# The proposed values. Status hues are Neutral's in light and Paper Dark's in dark, unchanged.
LIGHT = dict(
    paper="#FFFFFF", card="#FFFFFF", paper100="#F4F4F5", paper200="#EAEAEB", ink="#161618", slate="#5C5D61", muted="#9A9BA0",
    outline="#D9D9DC", outlineSoft="#E8E8EA", accent="#161618", accentSoft="#E6E6E8",
    danger="#C8384B", dangerText="#9B2436", dangerSoft="#FBE9EC", warningText="#8A5600", warningSoft="#FBF0DD",
    success="#1E9E63", successText="#0E6741", successSoft="#E3F5EC", shadow="#1616182E")
DARK = dict(
    paper="#141416", card="#1D1D20", paper100="#0E0E10", paper200="#08080A", ink="#EDEDEE", slate="#A6A7AC", muted="#6C6D73",
    outline="#36363B", outlineSoft="#27272B", accent="#EDEDEE", accentSoft="#2B2B30",
    danger="#F87171", dangerText="#FCA5A5", dangerSoft="#3A1F1F", warningText="#FCD34D", warningSoft="#382B12",
    success="#34D399", successText="#6EE7B7", successSoft="#12322A", shadow="#000000A6")
GREYS = {"light": ["#3F3F44", "#55555B", "#6B6B72", "#818188", "#97979E", "#ADADB3"],
         "dark": ["#F0F0F1", "#D2D2D6", "#B4B4BA", "#96969D", "#7C7C83", "#64646B"]}
# The two other answers to "what is the accent": a quiet indigo near Linear's, and Neutral's blue as it ships.
INDIGO = {"light": dict(accent="#4F5BC8", accentSoft="#ECEDFA"), "dark": dict(accent="#8E96F0", accentSoft="#23253F")}
BLUE = {"light": dict(accent="#3355FF", accentSoft="#E6EAFF"), "dark": dict(accent="#7C93FF", accentSoft="#1F2647")}


def lum(hex_):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (int(hex_[i:i + 2], 16) for i in (1, 3, 5))
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def ratio(a, b):
    hi, lo = sorted((lum(a), lum(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


TEXT = [("ink", g) for g in ("paper", "card", "paper100", "paper200", "accentSoft")] + \
       [("slate", g) for g in ("paper", "card", "paper100", "paper200", "accentSoft")] + \
       [("muted", g) for g in ("paper", "card", "paper100", "paper200")] + \
       [("accent", g) for g in ("card", "paper", "paper100", "paper200", "accentSoft")] + \
       [("card", "accent"), ("card", "danger"), ("dangerText", "card"), ("dangerText", "paper"), ("dangerText", "dangerSoft"),
        ("warningText", "card"), ("warningText", "warningSoft"), ("successText", "card"), ("successText", "successSoft")]
NONTEXT = ["accent", "danger", "outline", "accentSoft", "paper100"]


def measured(*themes):
    """The same pairs DESIGN.md lists, for each theme given. The first two are the proposal: a failing pair of
    theirs that is not `muted` stops the build. The others are the alternatives, reported as they measure."""
    rows = []
    for fg, bg in TEXT:
        vals = [ratio(t[fg], t[bg]) for t in themes]
        assert fg == "muted" or min(vals[:2]) >= 4.5, (fg, bg, vals)
        rows.append((f"<code>{fg}</code> on <code>{bg}</code>", vals, 4.5))
    for role in NONTEXT:
        vals = [ratio(t[role], t["card"]) for t in themes]
        assert role not in ("accent", "danger") or min(vals[:2]) >= 3, (role, vals)
        rows.append((f"<code>{role}</code> beside <code>card</code>, not text", vals, 0))
    return rows


def table(heads, *themes):
    out = "<tr><th>Pair</th>" + "".join(f"<th>{h}</th>" for h in heads) + "</tr>"
    for name, vals, floor in measured(*themes):
        out += f"<tr><td>{name}</td>" + "".join(f"<td>{'<b>' if v < floor else ''}{v:.2f}{'</b>' if v < floor else ''}</td>" for v in vals) + "</tr>"
    return f'<div class="scroll"><table>{out}</table></div>'


def css_theme(cls, t, greys):
    roles = " ".join(f"--{k}: {v};" for k, v in t.items())
    hues = " ".join(f"--h{i}: {g}; --k{i + 1}: {g};" for i, g in enumerate(greys))
    return (f".{cls} {{ {roles} {hues} --bg: var(--paper); --surface: var(--card); --fg: var(--ink); --soft: var(--slate); --line: var(--outline);"
            f" --fill-1: var(--paper100); --fill-2: var(--paper200); --fill-3: color-mix(in srgb, var(--slate) 42%, var(--paper));"
            f" --strong: var(--ink); --on-strong: var(--paper); color: var(--ink); }}\n")


def css_accent(cls, a):
    return f".{cls} {{ --accent: {a['accent']}; --accentSoft: {a['accentSoft']}; }}\n"


def tasks(theme, extra=""):
    return C7.frame("a", f"{theme} {extra}".strip(), False)


def window(theme, page, cap):
    return F.frame(1200, 760, F.window(0, 0, 1200, 760, page), cap).replace('class="vp"', f'class="vp {theme}"', 1)


def values():
    keys = ["paper", "card", "paper100", "paper200", "ink", "slate", "muted", "outline", "outlineSoft", "accent", "accentSoft"]
    sw = lambda v: f'<span class="chip" style="background:{v}"></span>{v}'
    rows = "".join(f"<tr><td><code>{k}</code></td><td>{sw(LIGHT[k])}</td><td>{sw(DARK[k])}</td></tr>" for k in keys)
    return f'<div class="scroll"><table><tr><th>Role</th><th>Light</th><th>Dark</th></tr>{rows}</table></div>'


def picker(*names):
    return '<p class="pick">' + "".join(f'<span{" class=new" if n.endswith("*") else ""}>{n.rstrip("*")}</span>' for n in names) + "</p>"


def cut(path, start, end):
    text = path.read_text()
    return text[text.index(start):text.index(end)]


L = ROOT / "landing"
CSS = ((L / "03-first-screen" / "first-screen.css").read_text()
       + cut(L / "04-sections" / "sections.css", ".vp {", ".whole {")
       + cut(L / "05-colour" / "colour.css", '[class*="th-"] .btn.on', ".gband {")
       + cut(ROOT / "07-colour" / "colour.css", "/* Depth 7", ".swatches {")
       + css_theme("th-mono", LIGHT, GREYS["light"]) + css_theme("th-mono-dark", DARK, GREYS["dark"])
       + css_accent("th-mono.ac-indigo", INDIGO["light"]) + css_accent("th-mono-dark.ac-indigo", INDIGO["dark"])
       + css_accent("th-mono.ac-blue", BLUE["light"]) + css_accent("th-mono-dark.ac-blue", BLUE["dark"])
       + (HERE / "mono.css").read_text())
REC = '<span class="tag">Recommended</span>'
ind = lambda scheme, base: {**base, **INDIGO[scheme]}
blu = lambda scheme, base: {**base, **BLUE[scheme]}

PAGE = f"""<title>AnyDag Monochrome Theme</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">
<style>
{CSS}</style>

<div class="wrap">
  <p class="soft" style="font-size:13px">AnyDag design refresh, issue 652 · depth 8, added on 4 December 2026</p>
  <h1>A monochrome theme</h1>
  <p class="lede">The maintainer, on seeing the grey drawings: a note-taking app should sometimes get out of the way with its colours, so make this a theme, near Linear's palette. This is the grey of depths 1 to 6 as a theme: black, white and the greys between, with hue left only where something needs you.</p>
  <p class="lede"><b>Agreed on 4 December 2026:</b> Neutral becomes it and gains a dark twin (1 A), and its accent is ink (2 A).</p>

  <h2>The app in it</h2>
  <p>The Tasks page from depth 7, with the same things in it: the current place, the one primary action, an overdue task, a selected task, a focused task, a link and a toast.</p>
  <h3>Light</h3>
  {tasks("th-mono")}
  <h3 style="margin-top:20px">Dark</h3>
  {tasks("th-mono-dark")}
  <div class="grid two">
    {window("th-mono", "board", "<b>A board, light.</b> A sketch. Diagrams are drawn in greys, as they are in Neutral today.")}
    {window("th-mono-dark", "graph", "<b>The Graph, dark.</b> A sketch. Kinds are told by shade and size.")}
  </div>

  <h2>Settled with no fork</h2>
  <div class="grid three">
    <div class="box"><h3>No role is added</h3><p>The theme is a folder: the same roles as the others, read by the same chrome. Decisions 7.0 to 7.3 hold in it, the scrim's own role included.</p></div>
    <div class="box"><h3>Hue is kept for what needs you</h3><p>An overdue date, a failure and the button that destroys keep the danger colour; a saved or synced line keeps success, a caution keeps warning. They are the only hues in the window, which is the rule of depth 7 at its plainest.</p></div>
    <div class="box"><h3>Diagrams are greys</h3><p>The ten hues are greys, as Neutral's are by design. A kind is told by its shade, its size and its label. A chart with seven series is harder to read than in Paper; that is the theme's known price.</p></div>
    <div class="box"><h3>Every pair is measured</h3><p>The values below pass each pair <code>DESIGN.md</code> lists, on every ground, in both schemes. <code>muted</code> fails as it does in every theme, and stays out of text.</p></div>
    <div class="box"><h3>A dark one comes with it</h3><p>Getting out of the way matters most at night. The dark scheme is nearer black than Paper Dark, which keeps its warmth.</p></div>
    <div class="box"><h3>Paper stays the default</h3><p>The app opens in Paper and the landing page wears Paper and Paper Dark (L5.0). This is a choice in Settings, not a new identity.</p></div>
  </div>

  <h2>Decision 1: how it joins the themes</h2>
  <p>Today's Neutral beside it, for the comparison: white, greys with a blue cast, grey diagrams, the system's own typeface, and the most vivid accent of the three themes.</p>
  {tasks("th-neutral")}
  <p class="cap">Neutral as it ships. The frame is drawn in Inter like the others; in the app Neutral uses the system's face.</p>
  <div class="dir" style="margin-top:16px">
    <div class="box rec"><h3>A. Neutral becomes it, and gains a dark twin {REC}</h3>{picker("Light", "Dark", "Neutral", "Neutral Dark*")}
      <p>Neutral's reason is to be the plain one, and its bright blue works against that. Its colours move to these values and <code>neutral-dark</code> is added. It keeps the system's face. Four themes.</p>
      <p class="soft">The fewest themes, each with a reason. Someone using Neutral today loses the blue, and its screenshots are redrawn.</p></div>
    <div class="box"><h3>B. A new pair beside the three</h3>{picker("Light", "Dark", "Mono*", "Mono Dark*", "Neutral")}
      <p><code>mono</code> and <code>mono-dark</code>, in Inter like Paper. Nothing that ships changes. Five themes.</p>
      <p class="soft">Exactly the drawings, typeface included. Two plain light themes that differ by an accent and a face, and five columns to keep measured.</p></div>
    <div class="box"><h3>C. Neutral becomes it, in Inter</h3>{picker("Light", "Dark", "Neutral", "Neutral Dark*")}
      <p>As A, and Neutral moves to Inter and Fira Code. Four themes, and the look of the drawings.</p>
      <p class="soft">No theme is left that sets its own typeface, which is what proves a theme can; every Neutral layout changes size, not only its colours.</p></div>
  </div>

  <h2>Decision 2: what the accent is</h2>
  <p>Decision 7.1 gives the accent one job: what can be acted on, and what the keyboard is on.</p>
  <h3>A. Ink {REC}</h3>
  {tasks("th-mono")}
  <div class="note"><p>The primary action is the darkest shape on the page (the lightest, in dark). The focus ring, a selected row's outline and tick, and a link's underline are ink. No hue at all until something is overdue or fails.</p>
    <p class="soft">The drawings you liked, unchanged. A link is told by its underline alone, and selected differs from current by its outline and tick, not by a tint of colour.</p></div>
  <h3 style="margin-top:20px">B. One quiet indigo</h3>
  {tasks("th-mono", "ac-indigo")}
  <div class="note"><p>Near Linear's own accent, darkened a step so it passes on every ground. Greys everywhere else.</p>
    <p class="soft">Closest to Linear's app, and a link and a selection read at once. It is one hue always on screen, which is less out of the way than A.</p></div>
  <h3 style="margin-top:20px">C. Neutral's blue, as it ships</h3>
  {tasks("th-mono", "ac-blue")}
  <div class="note"><p>Only the grounds and greys change; the accent stays <code>#3355FF</code>.</p>
    <p class="soft">The least change to Neutral. The most vivid accent in the app stays in its plainest theme, and on the deepest grey here it measures 4.497, a hair under the floor, so it would have to move a step as Paper's did.</p></div>

  <h2>The values, measured</h2>
  {values()}
  <p class="cap">With the ink accent. Status roles are Neutral's in light and Paper Dark's in dark, unchanged, and are measured below on the new grounds.</p>
  {table(["Light, ink", "Dark, ink", "Light, indigo", "Dark, indigo", "Light, blue"], LIGHT, DARK, ind("light", LIGHT), ind("dark", DARK), blu("light", LIGHT))}
  <p class="cap">WCAG 2 ratios computed by <code>build.py</code> from the values above, the same pairs as <code>DESIGN.md</code>. 4.5 is the floor for text; bold is under it. With the ink accent, accent on its own tint is ink on a grey, so the pair <code>DESIGN.md</code> forbids is no longer a risk in this theme.</p>

  <h2>What is asked</h2>
  <ol>
    <li><b>How it joins the themes.</b> Neutral becomes it and gains a dark twin; a new pair beside the three; or Neutral becomes it in Inter. Recommended: <b>Neutral becomes it, with a dark twin</b>.</li>
    <li><b>What the accent is.</b> Ink; one quiet indigo; or Neutral's blue as it ships. Recommended: <b>ink</b>.</li>
  </ol>
</div>
"""

(HERE / "mono.html").write_text(PAGE)
print("wrote", HERE / "mono.html", len(PAGE) // 1024, "KB")
