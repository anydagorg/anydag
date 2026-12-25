import { BINDINGS, bindingOn, LEADER_LABEL } from "@/edit/bindings";
import { useAi } from "@/settings/useAi";
import { APP_CHORDS, sheetKey } from "@/ui/appKeys";
import { CAL_KEYS } from "@/ui/calendarKeys";
import { TASK_KEYS } from "@/ui/taskKeys";

/**
 * Every key the app answers to, in one list with **one home**: Settings → App → Keyboard shortcuts
 * (#678). The board's `<leader> ?`, the dock's `⋯` → Shortcuts, find and run's *Keyboard shortcuts*
 * and About's link all open Settings there; none of them draws a list of its own.
 *
 * **The Commands section is generated from `BINDINGS`, and the rest is written here.** That split
 * is the honest one: a leader binding is a row in a table three readers share, so printing it from
 * anywhere else would be a fourth copy waiting to drift. A mouse gesture is not a binding — there
 * is no table for "drag a round handle" to be missing from — and a person reads those in the order
 * things are done, not in the order the code tests for them.
 */
const SECTIONS: { title: string; rows: [string, string[]][] }[] = [
  {
    title: "Commands",
    rows: [
      ["Hold or tap it, then a letter; the whole set is below", [LEADER_LABEL]],
      ...BINDINGS.map((b): [string, string[]] => [b.label, [LEADER_LABEL, b.key]]),
    ],
  },
  {
    title: "Select",
    rows: [
      ["Select an item, or its group", ["click"]],
      ["Add to or remove from the selection", ["shift", "click"]],
      ["Select what a rectangle crosses", ["drag the paper"]],
      ["Select everything", ["⌃A"]],
      ["The menu of an item, or of the canvas", ["right-click", "⇧F10"]],
      ["Clear the selection", ["Esc"]],
    ],
  },
  {
    title: "Inside a diagram",
    rows: [
      ["Pick a card, once its diagram is selected", ["click again"]],
      ["Pick one of its edges", ["click the line"]],
      ["Its properties, in the panel (on a mindmap topic, the toolbar's Edit)", ["Enter"]],
      ["Rename it where it is drawn", ["double-click"]],
      ["Add a card beside it", ["the + on a picked card"]],
      ["Mindmap topic: a child · a sibling", ["Tab", "Enter"]],
      ["Mindmap topic: out one level", ["shift", "Tab"]],
      ["Mindmap topic: past its siblings", ["alt", "arrows"]],
      ["Move it: into a group, a band, or past a card", ["drag a picked card"]],
      ["Move the whole diagram instead", ["alt", "drag"]],
      ["Draw an edge to another card", ["drag a round handle"]],
      ["Delete it, and every edge that named it", ["Del"]],
      ["Copy the statement under a fresh id", ["⌃D"]],
      ["Let go of the pick, keeping the diagram", ["Esc"]],
    ],
  },
  {
    title: "Edit",
    rows: [
      ["Edit the selected item", ["Enter"]],
      ["Rename a card, a group, a band or a label", ["double-click"]],
      ["Copy · cut · paste", ["⌃C", "⌃X", "⌃V"]],
      ["Duplicate", ["⌃D"]],
      ["Delete", ["Del"]],
      ["Group · ungroup", ["⌃G", "⌃⇧G"]],
      ["Bring to front · send to back", ["]", "["]],
      ["Hide the selection", ["⌃⇧H"]],
      ["Nudge, or by ten", ["arrows", "shift"]],
      ["Link this to something", ["drag a round handle"]],
      ["Pick a link · its properties · delete it", ["click", "Enter", "Delete"]],
      ["Write on a link", ["double-click"]],
      ["Bend a picked link", ["drag its middle"]],
      ["Keep the selection as a component", ["⌃⇧K"]],
      ["Undo · redo", ["⌃Z", "⌃⇧Z"]],
      ["Drag without the guides", ["alt", "drag"]],
    ],
  },
  {
    title: "Add",
    rows: [
      ["A note where you double-click", ["double-click"]],
      ["An image or text from the clipboard", ["⌃V"]],
    ],
  },
  {
    title: "Pages and boards",
    rows: [
      ["Open a page", ["click a tab"]],
      ["Add a page · rename one", ["the +", "double-click"]],
      ["Reorder the pages", ["drag a tab", "⇧← ⇧→"]],
      ["Move between tabs", ["← →"]],
      ["Put a board in a folder", ["drag it onto one"]],
    ],
  },
  {
    /* The window's documents (`src/ui/tabs/keys.ts`). The chords are the desktop app's: a browser
       keeps them for its own tabs. */
    title: "Document tabs",
    rows: [
      ["Open in a new tab · in front", ["middle-click", "⌃⇧ click"]],
      ["New tab · close it", ["⌃T", "⌃W"]],
      ["Open the last closed again", ["⌃⇧T"]],
      ["Next tab · the one before", ["⌃Tab", "⌃⇧Tab"]],
      ["Tab 1 to 8 · the last", ["⌃1…8", "⌃9"]],
      ["Reorder the tabs", ["drag a tab", "⇧← ⇧→"]],
      ["Close the focused tab", ["Delete"]],
    ],
  },
  {
    title: "Move around",
    rows: [
      ["Move the paper", ["wheel"]],
      ["Zoom about the pointer", ["⌃", "wheel"]],
      ["Drag the paper, over anything", ["space", "drag"]],
      ["Fit · 100% · zoom", ["F", "0", "+ −"]],
    ],
  },
  {
    /* A task's row in hand (#729): written from `ui/taskKeys.ts`, the table the tooltips and find and
       run read, and the drags that do what some of those keys do. */
    title: "Tasks",
    rows: [
      ...Object.values(TASK_KEYS).map((k): [string, string[]] => [k.label, k.cap.replace("Ctrl+", "⌃").split(" ")]),
      ["Into this week, into a project, or under another task as a sub-task", ["drag a row"]],
      ["Picked for today, or back to Left this week", ["drag a row between them"]],
      ["Make a note a task in Inbox or in this week", ["drag it from the files"]],
    ],
  },
  {
    /* The calendar's (#747): written from `ui/calendarKeys.ts`, the table its handler and find and run
       read. On a task, every key of Tasks above means what it means there. */
    title: "Calendar",
    rows: [
      ...Object.values(CAL_KEYS).map((k): [string, string[]] => [k.label, k.cap.replace("Ctrl+", "⌃").split(" ")]),
      ["An event to another day or hour, or its lower edge to change its end", ["drag it"]],
      ["A task to a day, between days, back to the side, or onto next week", ["drag it"]],
      ["A deadline, a milestone or a target to another day", ["drag its mark"]],
    ],
  },
  {
    /* The keys every page shares (#681): written from `ui/appKeys.ts`, the table the window's
       handler reads, so the sheet cannot name a chord the app does not answer. */
    title: "Anywhere",
    rows: [
      [APP_CHORDS.find.label, [sheetKey("find")]],
      [APP_CHORDS.newTask.label, [sheetKey("newTask")]],
      [APP_CHORDS.details.label, [sheetKey("details")]],
      [APP_CHORDS.assistant.label, [sheetKey("assistant")]],
      [APP_CHORDS.sidebar.label, [sheetKey("sidebar")]],
      [APP_CHORDS.settings.label, [sheetKey("settings")]],
      ["The next region of the window · the one before", [sheetKey("nextRegion"), sheetKey("previousRegion")]],
      ["Close what is open, one thing at a time: a menu, a dialog, the tray, a drawer, then the selection", ["Esc"]],
      ["Lock: read only, so nothing changes by accident", ["⌃⇧L"]],
    ],
  },
];

/** The list the Keyboard shortcuts pane draws. */
export function ShortcutList() {
  const ai = useAi();
  /* A row is a binding's when its label is one: an AI feature that is off takes its row with it. */
  const hidden = new Set(BINDINGS.filter((b) => !bindingOn(b, (f) => ai[f])).map((b) => b.label));
  /* `Ctrl/⌘+J` goes with the Assistant, as `space A` does. */
  if (!ai.assistant) hidden.add(APP_CHORDS.assistant.label);
  const sections = hidden.size ? SECTIONS.map((s) => ({ ...s, rows: s.rows.filter(([what]) => !hidden.has(what)) })) : SECTIONS;
  return (
    <div className="dag-shortcuts__grid">
      {sections.map((s) => (
        <section key={s.title} className="dag-shortcuts__group">
          <h3 className="dag-shortcuts__section">{s.title}</h3>
          <div className="dag-shortcuts__list">
            {s.rows.map(([what, keys]) => (
              <div key={what} className="dag-shortcuts__row">
                <span>{what}</span>
                <span className="dag-shortcuts__keys">
                  {keys.map((k) =>
                    gesture(k) ? (
                      <span key={k} className="dag-shortcuts__gesture">
                        {k}
                      </span>
                    ) : (
                      <kbd key={k}>{keyName(k)}</kbd>
                    ),
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** The keys written as words in `SECTIONS`, and how a keyboard labels them. */
const NAMED: Record<string, string> = { shift: "Shift", alt: "Alt", space: "Space", arrows: "Arrows" };

/**
 * A gesture — "click", "drag the paper", "the + on a picked card" — is something done with the
 * pointer, not a key, so it is written as words rather than drawn as a keycap.
 */
function gesture(k: string): boolean {
  return !(k in NAMED) && /^[a-z][a-z+ -]*[a-z]$/.test(k) && k.length > 1;
}

function keyName(k: string): string {
  return NAMED[k] ?? k;
}
