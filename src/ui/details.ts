import { useEffect, useSyncExternalStore } from "react";

import { useTabActive } from "@/ui/tabs/keep";

/**
 * What the window row's *Details* opens on the page in front (#667, decision 3.1).
 *
 * Details is the window's button and the page's panel: the button never moves, at the end of the
 * window row, while what it opens is whatever the page in front has today — a board's panel on the
 * selected item, a task's properties beside its text. One side panel holding either is #669; until
 * then each page says here what its panel is, and the button opens and shuts it.
 *
 * A tiny store, as `assistant/panelState.ts` is, because the button is drawn above the pages
 * (`WindowRow`) and the panel inside one of them. Only the page in front says anything: a note
 * kept mounted behind it (`ui/tabs/keep.ts`) is silent.
 */
export interface DetailsPanel {
  /** Whether the panel is showing. */
  open: boolean;
  /** Open it, or shut it. Absent when there is nothing to open it on — the button is drawn, refused. */
  toggle?: () => void;
  /** Why the button is refused, said as its tooltip. */
  why?: string;
  /** The attributes the control the button replaced had, so a check that pressed it presses this. */
  hook?: Readonly<Record<string, string>>;
}

let current: DetailsPanel | null = null;
const changed = new EventTarget();

/** The page in front's panel, or `null` on a page that has none. */
export const useDetails = (): DetailsPanel | null =>
  useSyncExternalStore(
    (cb) => {
      changed.addEventListener("change", cb);
      return () => changed.removeEventListener("change", cb);
    },
    () => current,
  );

function show(panel: DetailsPanel | null): void {
  if (panel === current) return;
  current = panel;
  changed.dispatchEvent(new Event("change"));
}

/**
 * Say what Details opens on this page, while it is in front. `panel` is a new object on every change
 * that matters, and the same one otherwise (a `useMemo`), so the button is drawn again only then.
 */
export function useDetailsPanel(panel: DetailsPanel | null): void {
  const front = useTabActive();
  useEffect(() => {
    if (!front || !panel) return;
    show(panel);
    return () => {
      if (current === panel) show(null);
    };
  }, [front, panel]);
}
