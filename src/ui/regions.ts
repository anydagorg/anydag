import { sheetOpen } from "@/ui/escape";

/**
 * `F6` and `Shift+F6` walk the window's regions (#681, decision 6.0), in reading order.
 *
 * The third is **the page's controls**, wherever the page draws them (#1150, decision 6.4): the page
 * header on the Calendar and the Tasks pages, the corner floating over a document or the Graph, the
 * head of a listing page's column. Each is marked `data-dag-pageheader`, as the header was. A page
 * with none (Home) has the region closed, and it is skipped.
 *
 * Each region is found by what the window already marks it with; none is given an attribute for
 * this. The focus lands on the region's **current thing** — the open file's row, the tab in front,
 * the board, the note's text, the Assistant's field — or its first control when it has none, so
 * the ring shows where it landed. A region that is not open is skipped, and a sheet over the window
 * (the side panel under 720px, the sidebar on a phone) is the only region while it is up: what is
 * under it cannot be seen.
 *
 * The walk itself is pure ({@link nextRegion}), tested without a window (`test/app-keys.test.ts`).
 */
export const REGIONS = ["sidebar", "window", "controls", "page", "panel"] as const;

export type Region = (typeof REGIONS)[number];

/**
 * The region `F6` goes to from `from` (`back`: `Shift+F6`), among those open. From no region it is
 * the first one open (the last, going back); from one that has just closed it is the next one open
 * after where it was. `null` when none is open.
 */
export function nextRegion(open: readonly Region[], from: Region | null, back: boolean): Region | null {
  const here = REGIONS.filter((r) => open.includes(r));
  if (here.length === 0) return null;
  if (from === null) return back ? here[here.length - 1]! : here[0]!;
  const at = REGIONS.indexOf(from);
  const step = back ? -1 : 1;
  for (let i = 1; i <= REGIONS.length; i++) {
    const r = REGIONS[(at + step * i + REGIONS.length * 2) % REGIONS.length]!;
    if (here.includes(r)) return r;
  }
  return null;
}

/** Each region in the document, and where its current thing is, in the order to try. */
const FRONT = ".dag-docs__page:not([data-dag-docs-away])";
const SPOTS: Readonly<Record<Region, { at: string; current: readonly string[] }>> = {
  sidebar: { at: "[data-dag-sidebar]", current: ['[aria-current="page"]'] },
  window: { at: "[data-dag-windowrow]", current: ['[role="tab"][aria-selected="true"]', "[data-dag-doctabs-fold]"] },
  controls: { at: `${FRONT} [data-dag-pageheader]`, current: [] },
  page: {
    at: FRONT,
    /* The board; a note's text; a row picked on a listing page. */
    current: [".dag-viewport", '.bn-editor[contenteditable="true"]', '[aria-selected="true"]', '[aria-current="page"]'],
  },
  panel: { at: ".dag-sidepanel:not([hidden])", current: ["[data-dag-chat-input]"] },
};

/** What can take the focus from a key, and is drawn. */
const FOCUSABLE =
  'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[contenteditable="true"],[tabindex]';

function usable(el: Element): el is HTMLElement {
  return (
    el instanceof HTMLElement &&
    (el.tabIndex >= 0 || el.isContentEditable) &&
    !el.closest("[inert],[hidden]") &&
    !el.hasAttribute("data-dag-sidepanel-grip") &&
    el.getClientRects().length > 0
  );
}

/** The element of a region, open and drawn — the page's own body without its controls. */
function regionEl(region: Region, doc: Document): HTMLElement | null {
  const el = doc.querySelector<HTMLElement>(SPOTS[region].at);
  return el && el.getClientRects().length > 0 ? el : null;
}

/** Which regions are open now. A sheet over the window is the only one while it is up. */
function openRegions(doc: Document = document): Region[] {
  if (sheetOpen(doc)) return ["panel"];
  if (doc.querySelector("[data-dag-sidebar][data-sheet]")) return ["sidebar"];
  return REGIONS.filter((r) => regionEl(r, doc) !== null);
}

/** The region an element is in, or `null` (the sidebar's toggle, a dialog, the body). */
function regionOf(el: Element | null, doc: Document = document): Region | null {
  if (!el) return null;
  for (const r of ["panel", "sidebar", "window", "controls", "page"] as const) {
    const at = regionEl(r, doc);
    if (at?.contains(el)) return r;
  }
  return null;
}

/** Where the focus lands in a region: its current thing, or its first control. */
function landingIn(region: Region, doc: Document = document): HTMLElement | null {
  const at = regionEl(region, doc);
  if (!at) return null;
  const controls = region === "page" ? at.querySelector("[data-dag-pageheader]") : null;
  const mine = (el: Element) => !controls?.contains(el);
  for (const sel of SPOTS[region].current) {
    for (const el of Array.from(at.querySelectorAll(sel))) {
      if (!mine(el)) continue;
      if (usable(el)) return el;
      const inside = Array.from(el.querySelectorAll(FOCUSABLE)).find(usable);
      if (inside) return inside;
    }
  }
  return Array.from(at.querySelectorAll(FOCUSABLE)).find((el): el is HTMLElement => mine(el) && usable(el)) ?? null;
}

/** Move the focus to the next region (`back`: the one before). True when it moved. */
export function walkRegions(back: boolean, doc: Document = document): boolean {
  const open = openRegions(doc);
  let from = regionOf(doc.activeElement, doc);
  /* Each region in turn, so one with nothing to focus in it is passed over rather than ending the walk. */
  for (let i = 0; i < open.length; i++) {
    const to = nextRegion(open, from, back);
    if (to === null) return false;
    const el = landingIn(to, doc);
    if (el) {
      el.focus({ preventScroll: false });
      return true;
    }
    from = to;
  }
  return false;
}
