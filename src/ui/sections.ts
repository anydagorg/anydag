import { useCallback, useMemo } from "react";

import { readPref, SECTIONS_FOLDED, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

/**
 * The sidebar's sections that have a label, in the order it draws them (#995, decision 9.1): the
 * favourites, then the files. The places above them have none (#1206). Each opens with its label, and **the label is also the button that
 * folds the section** to that one line, which keeps how many it holds.
 *
 * Folded is the person's preference (`SECTIONS_FOLDED`), the same in every vault and synced with
 * the rest, as Tasks' own fold (`TASKS_OPEN`) is. It is stored as what is folded, so a section added
 * later is open by default — `places.ts`'s rule for a place put away.
 */
export const SECTIONS = ["favourites", "files"] as const;

export type SectionId = (typeof SECTIONS)[number];

const IDS = new Set<string>(SECTIONS);

const isSection = (value: string): value is SectionId => IDS.has(value);

/**
 * The sections a stored value says are folded, in the order of {@link SECTIONS}. A name this version
 * does not know is dropped, so a value written by a later one cannot fold what it does not mean, and
 * `places`, which could be folded until #1206, is not left hidden with no label to open it.
 */
export function foldedOf(raw: string | null): ReadonlySet<SectionId> {
  const said = (raw ?? "").split(",").filter(isSection);
  return new Set(SECTIONS.filter((id) => said.includes(id)));
}

/** What to store for a set of folded sections: the comma list, or `null` when every one is open. */
export function foldedValue(folded: ReadonlySet<SectionId>): string | null {
  const ids = SECTIONS.filter((id) => folded.has(id));
  return ids.length ? ids.join(",") : null;
}

/** Which sections are folded, and the switch that folds or opens one. */
export function useFoldedSections(): [ReadonlySet<SectionId>, (id: SectionId, fold: boolean) => void] {
  const raw = usePref(SECTIONS_FOLDED, "");
  const folded = useMemo(() => foldedOf(raw), [raw]);
  const set = useCallback((id: SectionId, fold: boolean) => {
    /* The list as it is now, not as the render that made this callback saw it: another tab or a
       synced browser may have folded another section since. */
    const now = new Set(foldedOf(readPref(SECTIONS_FOLDED)));
    if (fold) now.add(id);
    else now.delete(id);
    writePref(SECTIONS_FOLDED, foldedValue(now));
  }, []);
  return [folded, set];
}
