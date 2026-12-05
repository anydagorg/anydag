import { CalendarDays, GraduationCap, Home, ListTodo, Waypoints } from "lucide-react";
import { useCallback, useMemo } from "react";

import { PLACES_AWAY, readPref, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

/**
 * The five places of the sidebar, in the order it draws them (decisions 2.0 and 2.1 of the design
 * refresh, #674): a view over the whole vault rather than a file, opened in a tab as a file is.
 *
 * **The list is the app's, not a vault's**, and so is putting one away: `PLACES_AWAY` is a
 * preference of the person's, shared by every vault and synced with the other preferences. It is
 * stored as what is away rather than what is shown, so a place added later is drawn by default —
 * `SIDEBAR_HIDDEN`'s rule for a kind in the tree.
 *
 * The icons live here rather than in the sidebar because two surfaces draw the list: the column and
 * find and run, which still reaches a place that has been put away.
 */
export const PLACES = [
  { id: "home", label: "Home", icon: Home },
  { id: "tasks", label: "Tasks", icon: ListTodo },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "quizzes", label: "Quizzes", icon: GraduationCap },
  { id: "graph", label: "Graph", icon: Waypoints },
] as const;

export type Place = (typeof PLACES)[number];
export type PlaceId = Place["id"];

const IDS = new Set<string>(PLACES.map((p) => p.id));

/** Whether a string names one of the five places: a stored list is a hand-editable file. */
const isPlaceId = (value: string): value is PlaceId => IDS.has(value);

/**
 * The places a stored value says are away, in the order of {@link PLACES} — read from a comma list,
 * which is the one string a preference keeps. A name the app does not know is dropped rather than
 * carried, so a value written by a later version cannot make this one draw nothing.
 */
export function awayOf(raw: string | null): ReadonlySet<PlaceId> {
  const said = (raw ?? "").split(",").filter(isPlaceId);
  return new Set(PLACES.filter((p) => said.includes(p.id)).map((p) => p.id));
}

/** What to store for a set of away places: the comma list, or `null` when none is away. */
export function awayValue(away: ReadonlySet<PlaceId>): string | null {
  const ids = PLACES.filter((p) => away.has(p.id)).map((p) => p.id);
  return ids.length ? ids.join(",") : null;
}

/**
 * Which places are away, and the switch that moves one — for the column's own menu and for
 * Settings → Appearance, so the two cannot disagree. Both go through `usePref`, so a place put away
 * in one is gone from the other under it.
 */
export function useAwayPlaces(): [ReadonlySet<PlaceId>, (id: PlaceId, away: boolean) => void] {
  const raw = usePref(PLACES_AWAY, "");
  const away = useMemo(() => awayOf(raw), [raw]);
  const set = useCallback((id: PlaceId, hide: boolean) => {
    /* The list at the moment of the click, not from the render that made this callback: Settings'
       reset clears several in one gesture, and a captured set would put each earlier one back. */
    const now = new Set(awayOf(readPref(PLACES_AWAY)));
    if (hide) now.add(id);
    else now.delete(id);
    /* One list, several rows: the tick names the switch that was touched rather than all of them. */
    writePref(PLACES_AWAY, awayValue(now), `${PLACES_AWAY}:${id}`);
  }, []);
  return [away, set];
}
