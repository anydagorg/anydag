import { SIDEBAR_SPLIT, readPref, writeLocal } from "@/settings/prefs";

/**
 * Where the line above *Files* is, and where that number is kept (#1209).
 *
 * The line divides what the column has left between two sides: **above** it the places and the
 * favourites, **below** it the file tree. The position is the height of the side above, in px, and
 * `null` until somebody moves the line: then the column is laid out by its own rules, the places at
 * their height and the tree with the rest. Set, the line stays where it was put and the tree still
 * takes what a taller window adds.
 *
 * **Neither side goes under three rows.** How tall that is belongs to the stylesheet
 * (`--sidebar-least`, off the row's own height), so it follows the Text size and any change to the
 * row; this file is handed it as `least`. The stylesheet also holds the same floors on a window
 * shorter than the one the line was put in, so nothing here is asked when the window changes.
 *
 * It is this computer's, not the person's: a height chosen for one screen says nothing about
 * another. So it is written with `writeLocal`, out of `PREF_KEYS`, and a snapshot reads none of it.
 */
export interface Room {
  /** What the two sides have between them, in px. */
  total: number;
  /** The least either side may be, in px: three rows. */
  least: number;
}

/** A height for the side above, settled to whole px with both sides at three rows or more. */
export function clampAbove(above: number, { total, least }: Room): number {
  const most = Math.max(least, Math.floor(total - least));
  if (!Number.isFinite(above)) return Math.ceil(least);
  return Math.round(Math.min(most, Math.max(least, above)));
}

/** How many rows Shift and an arrow move the line. */
const BIG_STEP = 4;

/** Where an arrow key puts the line: one row of the column, four with Shift. `null` for any other key. */
export function stepAbove(above: number, key: string, big: boolean, row: number, room: Room): number | null {
  if (key !== "ArrowUp" && key !== "ArrowDown") return null;
  const by = row * (big ? BIG_STEP : 1);
  return clampAbove(above + (key === "ArrowUp" ? -by : by), room);
}

/** What this computer remembers, or `null` for a line nobody has moved and for a value that is not a height. */
export function storedAbove(): number | null {
  const n = Number(readPref(SIDEBAR_SPLIT));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Remember where the line was put; `null` puts it back to the column's own layout. */
export function rememberAbove(above: number | null): void {
  writeLocal(SIDEBAR_SPLIT, above === null ? null : String(above));
}
