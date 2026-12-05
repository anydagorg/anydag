import { narrow } from "@/settings/narrow";

/**
 * **Escape closes one thing at a time, innermost first** (#681, decision 6.0), and this is the order,
 * in one place.
 *
 * Each thing that closes on Escape still closes itself, where it is: a menu takes the key in the
 * capture phase and stops it, a dialog's frame closes on the key aimed at it, the board's chain lets
 * go of what is selected. What used to go wrong is the things further out answering the same press
 * — a tooltip and the selection under it, a drawer and the task list behind it — because each only
 * knew about the one or two things its own author thought of. Now every handler for a layer further
 * out than a menu asks {@link escapeLayer} which layer this press is for, and lets it go by unless
 * the answer is its own. The answer is worked out once per press, from the document as it was when
 * the key went down, so a handler that closes something cannot change what the next one is told.
 *
 * A docked side panel is not in the order: Escape never closes it. Its button, or
 * `Ctrl/⌘+Shift+\` and `Ctrl/⌘+J`, does.
 */
export const ESCAPE_ORDER = ["menu", "dialog", "tray", "drawer", "selection"] as const;

export type EscapeLayer = (typeof ESCAPE_ORDER)[number];

/** What each layer is, in `DESIGN.md`'s words, and how the document says one is open. */
export const ESCAPE_LAYERS: Readonly<Record<EscapeLayer, { what: string; open: string | null }>> = {
  /* A popover is a non-modal `dialog` that is not the library's tray or the problems list; the
     shortcut sheet is a modal that predates the frame. Every listbox in the app is a popup, drawn
     only while it lists something. */
  menu: {
    what: "a menu, popover or tooltip",
    open: [
      '[role="menu"]',
      '[role="tooltip"]',
      '[role="listbox"]',
      '[role="dialog"]:not([aria-modal="true"]):not([data-dag-library]):not([data-dag-problems-tray]):not(.dag-shortcuts)',
    ].join(","),
  },
  dialog: { what: "find and run or a dialog", open: '[aria-modal="true"],[role="alertdialog"],[data-dag-shortcuts]' },
  tray: { what: "the dock's tray", open: "[data-dag-library],[data-dag-problems-tray]" },
  drawer: { what: "the side panel, when it is a drawer", open: null },
  selection: { what: "what is selected", open: null },
};

/** The innermost layer open, given which are: `selection` when nothing over the page is — the page decides whether anything is selected. */
export function escapeStep(isOpen: (layer: EscapeLayer) => boolean): EscapeLayer {
  return ESCAPE_ORDER.find((layer) => layer === "selection" || isOpen(layer)) ?? "selection";
}

/** Whether an element is drawn: in the document, not hidden, not under a page kept behind the one in front. */
function drawn(el: Element): boolean {
  if (el.closest("[hidden],[inert]")) return false;
  return el.getClientRects().length > 0;
}

/** Where the open side panel is drawn (`ui/giveWay.ts`): docked, a drawer, a sheet; `null` when it is shut. */
function panelAt(doc: Document): string | null {
  const panel = doc.querySelector(".dag-sidepanel:not([hidden])");
  if (!panel) return null;
  return panel.getAttribute("data-dag-sidepanel-at") ?? (narrow() ? "sheet" : "docked");
}

/** Whether the side panel is a sheet over the whole window: under 720px, where nothing under it can be seen. */
export function sheetOpen(doc: Document = document): boolean {
  return panelAt(doc) === "sheet";
}

/**
 * Whether this press is for the side panel as a drawer: a sheet over the whole window, from wherever
 * the focus is, or the drawer over the page's edge (#671), from inside it only — the page beside it
 * is in view, and a press there is the page's.
 */
function drawerOpen(doc: Document): boolean {
  const at = panelAt(doc);
  if (at === "sheet") return true;
  return at === "drawer" && doc.querySelector(".dag-sidepanel:not([hidden])")?.contains(doc.activeElement) === true;
}

/** The innermost layer open in the document now. */
function layerNow(doc: Document = document): EscapeLayer {
  return escapeStep((layer) => {
    if (layer === "drawer") return drawerOpen(doc);
    const sel = ESCAPE_LAYERS[layer].open;
    return sel !== null && Array.from(doc.querySelectorAll(sel)).some(drawn);
  });
}

/* The answer for each press, worked out the first time anybody asks. */
const answered = new WeakMap<Event, EscapeLayer>();

/**
 * The layer this Escape press is for. Every handler further out than a menu asks before it closes
 * anything, and closes only when the answer is its own layer.
 */
export function escapeLayer(e: Event | { nativeEvent: Event }): EscapeLayer {
  const ev = "nativeEvent" in e ? e.nativeEvent : e;
  let layer = answered.get(ev);
  if (layer === undefined) {
    layer = layerNow();
    answered.set(ev, layer);
  }
  return layer;
}

/** Whether this Escape press is for `layer`: the one question a handler further out asks. */
export const escapeFor = (e: Event | { nativeEvent: Event }, layer: EscapeLayer): boolean => escapeLayer(e) === layer;

let tooltipClose: (() => void) | null = null;

/** The drawn tooltip says it is up (`ui/Tooltip.tsx`), with what puts it away; the function it returns says it went. */
export function setTooltipClose(close: () => void): () => void {
  tooltipClose = close;
  return () => {
    if (tooltipClose === close) tooltipClose = null;
  };
}

let installed = false;

/**
 * The first key handler on the window, installed before the app renders (`main.tsx`), so it hears
 * every Escape before anything else does. It reads the layer while the document is still as the
 * press found it, and puts a tooltip away itself: a tooltip is the innermost thing there is, it
 * stands over a control that may have a menu or a page under it, and no other handler would hear it
 * first. That press goes no further.
 */
export function installEscape(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      escapeLayer(e);
      if (!tooltipClose) return;
      tooltipClose();
      tooltipClose = null;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
}
