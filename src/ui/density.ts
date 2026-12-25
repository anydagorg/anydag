import { CHANGED, DENSITY, readPref, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

/**
 * How close together the rows of the sidebar, the file tree and the app's lists are (#1208).
 *
 * Two values and one attribute: `data-dag-density` on `<html>`, where `01-base.css` picks the row
 * tokens every list reads, so nothing here knows a height. A row of a menu follows, being the sidebar's
 * row on a card. **A board, a note's text and the size of the words are not in this**: the first two
 * read other tokens and the third is its own setting (`textSize.ts`).
 *
 * The person's, in every vault, and read through `readPref`, so `?snapshot=1` reads none of it.
 */
export type Density = "comfortable" | "compact";

/** Both values and the word the Appearance tab calls each, in the order the control lists them. */
export const DENSITIES: readonly { value: Density; label: string }[] = [
  { value: "comfortable", label: "Comfortable" },
  { value: "compact", label: "Compact" },
];

const densityOf = (raw: string | null): Density => (raw === "compact" ? "compact" : "comfortable");

/** The stored density, or *Comfortable* for an absent one and for anything that names neither. */
export function readDensity(): Density {
  return densityOf(readPref(DENSITY));
}

/** The density as React state: for a component that measures a row to place the ones it has not drawn. */
export function useDensity(): Density {
  return densityOf(usePref(DENSITY));
}

/** Remember one. *Comfortable* is written as no key, which is what an absent one already means. */
export function writeDensity(density: Density): void {
  writePref(DENSITY, density === "comfortable" ? null : density);
}

/** The density this browser holds, put on `<html>` for the stylesheet. */
export function applyDensity(root: Pick<HTMLElement, "dataset"> = document.documentElement): void {
  root.dataset.dagDensity = readDensity();
}

/**
 * Apply it now and whenever a preference changes, here or in another tab. Called once from `main.tsx`
 * before the first render, so these listeners are the first: whatever `useDensity` re-renders measures
 * a row that already has its new height.
 */
export function watchDensity(): void {
  const apply = () => applyDensity();
  apply();
  addEventListener(CHANGED, apply);
  addEventListener("storage", apply);
}
