import { useEffect, useRef } from "react";

import { closeAssistant, toggleAssistant } from "@/assistant/panelState";
import { appChordOf, type AppChord } from "@/ui/appKeys";
import { askPage } from "@/ui/chrome";
import { detailsNow } from "@/ui/details";
import { escapeFor, sheetOpen } from "@/ui/escape";
import { walkRegions } from "@/ui/regions";

/**
 * The keys every page shares (#681), heard by the window: `Ctrl/⌘+K` find and run, `Ctrl/⌘+Shift+\`
 * Details, `Ctrl/⌘+J` the Assistant, `F6` and `Shift+F6` the regions, and Escape on the side panel
 * when it is a drawer. The chords are `ui/appKeys.ts`'s; the sidebar's `Ctrl/⌘+\` and Settings'
 * `Ctrl/⌘+,` keep the handlers they had.
 *
 * **In the capture phase, on the window**, so the page under the focus — a note's editor, a board,
 * a field — never takes one of these first, and a browser's own meaning (`Ctrl+K` its search bar in
 * Firefox, `Ctrl+J` its downloads in Chrome, `F6` its address bar) is refused where the page has
 * the focus. One exception is left to the page: **`Ctrl/⌘+K` with text selected in a note's text
 * makes the selection a link**, as it always has (BlockNote's link button hears it on the editor);
 * with nothing selected it opens the field (decision 6.2).
 *
 * While a dialog is up the chords do nothing: the dialog owns the keys aimed at it, and a panel
 * opening under its scrim would be a change nobody can see. `F6` is then the browser's again.
 */
export function useAppKeys(on: Shared): void {
  const ref = useRef(on);
  ref.current = on;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        /* The drawer over the page's edge closes itself, after its own controls (`SidePanel`). */
        if (escapeFor(e, "drawer") && sheetOpen()) closeDrawer(e);
        return;
      }
      const chord = appChordOf(e);
      if (chord === null || leftAlone(chord, ref.current)) return;
      const modal = document.querySelector('[aria-modal="true"]') !== null;
      if (modal && (chord === "nextRegion" || chord === "previousRegion")) return;
      e.preventDefault();
      e.stopPropagation();
      if (!modal) run(chord, ref.current);
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, []);
}

interface Shared {
  /** Whether the Assistant is switched on (Settings → AI): off, `Ctrl/⌘+J` is the browser's. */
  assistant: boolean;
  /** Whether the page in front is the Assistant's own. */
  assistantPage: boolean;
}

/** A chord this page leaves to someone else: the note's link, or an Assistant that is off. */
function leftAlone(chord: AppChord, on: Shared): boolean {
  if (chord === "find") return selectedInNote();
  if (chord === "assistant") return !on.assistant;
  return false;
}

/** What a chord does. */
function run(chord: AppChord, on: Shared): void {
  switch (chord) {
    case "find":
      openFind();
      return;
    case "details":
      togglePanel("details", () => detailsNow()?.toggle?.());
      return;
    case "assistant":
      /* On the Assistant's own page the chat is the page, and the panel is never drawn there. */
      if (!on.assistantPage) togglePanel("assistant", toggleAssistant);
      return;
    case "nextRegion":
    case "previousRegion":
      walkRegions(chord === "previousRegion");
      return;
    case "sidebar":
    case "settings":
      return;
  }
}

/** What had the focus when a chord opened the side panel: where Escape out of its drawer goes back to. */
let opener: HTMLElement | null = null;

/** The element with the focus, or `null` when nothing has it. */
const focused = (): HTMLElement | null =>
  document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;

/**
 * A chord that shows or hides a tenant of the side panel. Opening it remembers where the chord was
 * pressed; closing it from inside gives the focus back there, as Escape out of a drawer does.
 */
function togglePanel(tenant: "details" | "assistant", toggle: () => void): void {
  const panel = document.querySelector<HTMLElement>(".dag-sidepanel:not([hidden])");
  if (panel?.dataset.dagSidepanel === tenant) {
    const inside = panel.contains(document.activeElement);
    toggle();
    if (inside) giveBack(panel, tenant);
    return;
  }
  opener = focused();
  toggle();
}

/** The focus, out of a side panel that closed: back where the chord that opened it was pressed, or to its button. */
function giveBack(panel: HTMLElement, tenant: string | undefined): void {
  const back = opener?.isConnected && !panel.contains(opener) ? opener : null;
  opener = null;
  const button = tenant === "assistant" ? "[data-dag-assistant-toggle]" : "[data-dag-details-toggle]";
  requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body && !panel.contains(document.activeElement)) return;
    (back ?? document.querySelector<HTMLElement>(button))?.focus();
  });
}

/**
 * Open find and run, and give the focus back to where it was once the field has gone: the chord was
 * pressed from somewhere, and Escape out of the field goes back there (decision 6.0, *the focus goes
 * back to what opened the thing that closed*). A row run from the field moves the focus itself, and
 * is left where it put it.
 */
function openFind(): void {
  const from = focused();
  askPage("search");
  if (!from) return;
  let seen = false;
  const watch = new MutationObserver(() => {
    const up = document.querySelector("[data-dag-find]") !== null;
    if (up) seen = true;
    else if (seen) {
      watch.disconnect();
      const at = document.activeElement;
      if ((at === null || at === document.body) && from.isConnected) from.focus({ preventScroll: true });
    }
  });
  watch.observe(document.body, { childList: true });
  /* A field that never opened — a page with no field to open — is not waited on. */
  setTimeout(() => {
    if (!seen) watch.disconnect();
  }, 2000);
}

/** Whether the focus is in a note's text with some of it selected: `Ctrl/⌘+K` is then the link's. */
function selectedInNote(): boolean {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
  const node = sel.anchorNode;
  const el = node instanceof Element ? node : (node?.parentElement ?? null);
  return el?.closest('.bn-editor[contenteditable="true"]') != null;
}

/**
 * Escape on the side panel while it is a sheet over the window, under 720px, closes it:
 * the Assistant, or the page's Details as its own close would. A docked panel never comes here
 * (`ui/escape.ts`). The focus goes back to where the chord that opened it was pressed, or else to
 * the button that opens it, when it was inside.
 */
function closeDrawer(e: KeyboardEvent): void {
  const panel = document.querySelector<HTMLElement>(".dag-sidepanel:not([hidden])");
  if (!panel) return;
  e.preventDefault();
  e.stopPropagation();
  const tenant = panel.dataset.dagSidepanel;
  const inside = panel.contains(document.activeElement);
  if (tenant === "assistant") closeAssistant();
  else {
    const details = detailsNow();
    if (details?.close) details.close();
    else details?.toggle?.();
  }
  if (inside) giveBack(panel, tenant);
}
