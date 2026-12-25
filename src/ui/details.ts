import {
  createElement,
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { useTabActive } from "@/ui/tabs/keep";

/**
 * What the window row's *Details* opens on the page in front (#667, decision 3.1), and where it is
 * drawn: the side panel's Details half (#669).
 *
 * Details is the window's button and the page's panel: the button never moves, at the end of the
 * window row, while what it opens is whatever the page in front has — a board's panel on the
 * selected item, a task's properties. **The page owns what Details says and whether it is open; the
 * window owns where it is drawn.** The side panel (`ui/SidePanel.tsx`) is one region of the window,
 * under the window row, and each page draws its Details into it through {@link DetailsSlot}, a
 * portal, so the page keeps its own state and its own React tree while the panel stays one column
 * shared with the Assistant.
 *
 * A tiny store, as `assistant/panelState.ts` is, because the button is drawn above the pages
 * (`WindowRow`), the panel beside them (`Shell`) and the content inside one of them. Only the page in
 * front says anything: a note kept mounted behind it (`ui/tabs/keep.ts`) is silent, and draws nothing
 * into the panel.
 */
export interface DetailsPanel {
  /** Whether the page's Details is showing in the side panel. */
  open: boolean;
  /** Whether More's *Details* row is ticked, where Details is not the side panel: a task's sheet showing every line (#1167). */
  ticked?: boolean;
  /** Open it, or shut it. Absent when there is nothing to open it on — the button is drawn, refused. */
  toggle?: () => void;
  /**
   * Give the side panel up to the Assistant (`ui/sidePanelRule.ts`): close what is open, as the page's
   * own close would. Absent on a page whose Details gives way by itself (a task's properties fold
   * while the Assistant holds the panel).
   */
  close?: () => void;
  /** Why the button is refused, said as its tooltip. */
  why?: string;
  /** The attributes the control the button replaced had, so a check that pressed it presses this. */
  hook?: Readonly<Record<string, string>>;
}

let current: DetailsPanel | null = null;
/** Which page said `current` — one object per mounted page, so the side panel can tell a page
    arriving with its Details open from the same page opening it. */
let owner: object | null = null;
/** The side panel's Details half, which every page's {@link DetailsSlot} draws into. */
let host: HTMLElement | null = null;
const changed = new EventTarget();

const subscribe = (cb: () => void) => {
  changed.addEventListener("change", cb);
  return () => changed.removeEventListener("change", cb);
};

/** The page in front's panel, or `null` on a page that has none. */
export const useDetails = (): DetailsPanel | null => useSyncExternalStore(subscribe, () => current);

/** The page in front's panel as it is now, for a key handler that reads it at the press (`ui/useAppKeys.ts`). */
export const detailsNow = (): DetailsPanel | null => current;

/** The page that said what Details is now — read beside {@link useDetails}, never alone. */
export const detailsOwner = (): object | null => owner;

/** Where the side panel draws Details, once it is mounted; `null` with no window round the page (a snapshot). */
const useDetailsHost = (): HTMLElement | null => useSyncExternalStore(subscribe, () => host);

/** The side panel's Details half, set by the panel itself (a `ref`). */
export function setDetailsHost(el: HTMLElement | null): void {
  if (el === host) return;
  host = el;
  changed.dispatchEvent(new Event("change"));
}

function show(panel: DetailsPanel | null, from: object | null): void {
  if (panel === current && from === owner) return;
  current = panel;
  owner = from;
  changed.dispatchEvent(new Event("change"));
}

/**
 * Say what Details opens on this page, while it is in front. `panel` is a new object on every change
 * that matters, and the same one otherwise (a `useMemo`), so the button is drawn again only then.
 */
export function useDetailsPanel(panel: DetailsPanel | null): void {
  const front = useTabActive();
  const me = useRef<object>({});
  useEffect(() => {
    if (!front || !panel) return;
    show(panel, me.current);
    return () => {
      if (current === panel) show(null, null);
    };
  }, [front, panel]);
}

/**
 * Draw a page's Details in the side panel: a portal into its Details half, from the page in front
 * only. With no side panel — a snapshot renders no window round the page — it draws nothing, which
 * is what a picture of a document should hold.
 */
export function DetailsSlot({ children }: { children: ReactNode }): ReactNode {
  const front = useTabActive();
  const at = useDetailsHost();
  return front && at ? createPortal(createElement(Fragment, null, children), at) : null;
}

/**
 * What a board's Details draws (#1217): **one thing at a time**. The item selected, or, with nothing
 * selected, the board — never the board's own properties under an item's, where *Row width* read as
 * the box's.
 */
export type BoardSubject =
  | { on: "item"; id: string }
  | { on: "board" }
  /** Something is selected and there is no one item to change: several, or the board is locked. */
  | { on: "none"; count: number; locked: boolean };

/** Which of them, or `null` with Details shut. It follows the selection however it was opened. */
export function boardSubject({
  open,
  editing,
  selected,
  link,
  locked,
}: {
  /** Details was asked for on the page, from its row, its chord or *Layout*. */
  open: boolean;
  /** The item its panel was opened on, by Enter, a double-click or *Edit*. */
  editing: string | null;
  selected: ReadonlySet<string>;
  /** A link is picked on the canvas, which empties the selection: its controls are its fence's panel. */
  link: boolean;
  locked: boolean;
}): BoardSubject | null {
  const edited = locked ? null : editing;
  if (!open && edited === null) return null;
  if (selected.size === 0) return link && edited !== null ? { on: "item", id: edited } : { on: "board" };
  const [first] = selected;
  if (locked || selected.size > 1 || first === undefined) return { on: "none", count: selected.size, locked };
  return { on: "item", id: first };
}

/**
 * The subject to draw, once the field with the caret has been left. A press on another item moves the
 * selection before the browser moves the focus, and a property line writes on its blur: drawn at once,
 * the new subject took the field away with what was typed in it, or had it written on itself. So the
 * field is left first, while its panel is still the one it was typed in.
 */
export function useSettledSubject(next: BoardSubject | null): BoardSubject | null {
  const [drawn, setDrawn] = useState(next);
  const settled = subjectKey(drawn) === subjectKey(next);
  useLayoutEffect(() => {
    if (settled) return;
    const at = document.activeElement;
    if (at instanceof HTMLElement && at.closest('[data-dag-details="board"]')) at.blur();
    setDrawn(next);
  }, [settled, next]);
  return drawn;
}

const subjectKey = (s: BoardSubject | null): string => JSON.stringify(s);
