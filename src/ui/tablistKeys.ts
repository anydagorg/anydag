import type { KeyboardEvent } from "react";

/**
 * The keys a tablist answers, once, for both of the app's: the window's document tabs and the
 * page foot (#264, #672).
 *
 * The WAI tabs pattern, as far as a list of buttons goes: plain arrows rove the list, Shift and an
 * arrow moves the one in focus (where the list can be reordered), Shift+F10 or the context-menu key
 * opens its menu. Delete closes the focused one where a tab can be closed; F2 starts its name
 * where a tab has one. Everything that touches the app — the menu's place, the move, the rename,
 * the focus — is a callback, so the shape is one piece of behaviour and each list supplies only its
 * own state.
 */
export interface TablistKeys {
  /** The ids in order, which is what a move and the roving arrow are worked out from. */
  ids: readonly string[];
  focus(id: string): void;
  openMenu(id: string, from: HTMLElement): void;
  /** Move `id` so it lands at `to` in the list. Absent where the list cannot be reordered. */
  move?(id: string, to: number): void;
  /** Start the tab's name in place. Absent where a tab has no name to edit. */
  rename?(id: string): void;
  /** Close `id`, which a tablist with closeable tabs answers to Delete. */
  close?(id: string): void;
}

type Key = KeyboardEvent<HTMLButtonElement>;

/** Shift+F10 and the context-menu key open the focused tab's menu. */
function openMenuIfAsked(e: Key, keys: TablistKeys, id: string): boolean {
  if (e.key !== "ContextMenu" && !(e.key === "F10" && e.shiftKey)) return false;
  e.preventDefault();
  keys.openMenu(id, e.currentTarget);
  return true;
}

function renameIfAsked(e: Key, keys: TablistKeys, id: string): boolean {
  if (e.key !== "F2" || !keys.rename) return false;
  e.preventDefault();
  keys.rename(id);
  return true;
}

/** Delete with no modifier: the WAI pattern's key for a tab that can be closed. */
function closeIfAsked(e: Key, keys: TablistKeys, id: string, at: number): boolean {
  if (!keys.close || e.key !== "Delete" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false;
  e.preventDefault();
  e.stopPropagation();
  const after = keys.ids[at + 1] ?? keys.ids[at - 1];
  keys.close(id);
  if (after) requestAnimationFrame(() => keys.focus(after));
  return true;
}

/** Which way an arrow points, if the key was one. */
function arrow(e: Key): -1 | 0 | 1 {
  if (e.key === "ArrowRight") return 1;
  if (e.key === "ArrowLeft") return -1;
  return 0;
}

/** Plain arrows rove the list; Shift and an arrow moves the tab, which is the reorder no pointer. */
function moveByArrow(e: Key, keys: TablistKeys, id: string, at: number): void {
  const dir = arrow(e);
  if (!dir) return;
  e.preventDefault();
  if (!e.shiftKey) {
    const next = keys.ids[at + dir];
    if (next) keys.focus(next);
    return;
  }
  if (!keys.move) return;
  keys.move(id, at + dir);
  /* The same button, moved: it keeps the focus, which a drawn-again list would lose. */
  requestAnimationFrame(() => keys.focus(id));
}

export function tablistKeyDown(keys: TablistKeys) {
  return (id: string, at: number) => (e: Key) => {
    if (openMenuIfAsked(e, keys, id)) return;
    if (renameIfAsked(e, keys, id)) return;
    if (closeIfAsked(e, keys, id, at)) return;
    moveByArrow(e, keys, id, at);
  };
}
