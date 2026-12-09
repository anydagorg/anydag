import { useCallback, useMemo } from "react";

import { TASKS_PINS, readPref, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

import type { KeptView } from "@/note/keptview";
import type { Project } from "@/note/project";

/**
 * What a person pinned under Tasks (#724, decision T4.1): a project, or a kept view (#731).
 *
 * **A project is pinned by its note's id as the listing reports it, not its name**, so a rename or
 * a move keeps the row: the listing still resolves the id to whatever the project is called now. A
 * kept view is pinned by its id in the vault's views, for the same reason. It is the person's, in
 * every vault, in `PREF_KEYS`; a snapshot reads none of it.
 */
export interface TaskPin {
  kind: "project" | "view";
  id: string;
}

/** The pins a stored value names: a JSON list, read leniently. A value a later version wrote is dropped, not guessed at. */
export function pinsOf(raw: string | null): TaskPin[] {
  if (!raw) return [];
  try {
    const saved: unknown = JSON.parse(raw);
    if (!Array.isArray(saved)) return [];
    const out: TaskPin[] = [];
    for (const value of saved) {
      if (!value || typeof value !== "object") continue;
      const pin = value as { kind?: unknown; id?: unknown };
      if ((pin.kind === "project" || pin.kind === "view") && typeof pin.id === "string" && pin.id)
        out.push({ kind: pin.kind, id: pin.id });
    }
    return out;
  } catch {
    return [];
  }
}

/** What to store for a list of pins: the JSON list, or `null` when nothing is pinned. */
export const pinValue = (pins: readonly TaskPin[]): string | null => (pins.length ? JSON.stringify(pins) : null);

/** Whether `pin` is in `pins`. */
export const isPinned = (pins: readonly TaskPin[], pin: TaskPin): boolean =>
  pins.some((p) => p.kind === pin.kind && p.id === pin.id);

/** `pins` with `pin` added or taken out, in the order they were pinned. */
export function withPin(pins: readonly TaskPin[], pin: TaskPin, pinned: boolean): TaskPin[] {
  const rest = pins.filter((p) => p.kind !== pin.kind || p.id !== pin.id);
  return pinned ? [...rest, pin] : rest;
}

/** A row a pin draws under Tasks: a project's note, or a kept view. */
export type PinnedPlace = { kind: "project"; name: string } | { kind: "view"; view: KeptView };

/** What a list of pins draws, in pin order: the listing's names for projects' ids, the vault's views, and nothing for a pin that names nothing. */
export function pinnedPlaces(
  pins: readonly TaskPin[],
  ids: Readonly<Record<string, string>>,
  projects: Readonly<Record<string, Project>>,
  views: readonly KeptView[],
): PinnedPlace[] {
  const byId = new Map<string, string>();
  for (const name of Object.keys(projects)) {
    const id = ids[name];
    if (id) byId.set(id, name);
  }
  return pins.flatMap((pin): PinnedPlace[] => {
    if (pin.kind === "view") {
      const view = views.find((v) => v.id === pin.id);
      return view ? [{ kind: "view", view }] : [];
    }
    const name = byId.get(pin.id);
    return name ? [{ kind: "project", name }] : [];
  });
}

/**
 * The pins, and a switch that adds or takes one out — for a project's row menu and for the row
 * under Tasks, so the two cannot disagree. The list is read again at the press rather than from the
 * render that made the callback, as `useAwayPlaces` does.
 */
export function useTaskPins(): [readonly TaskPin[], (pin: TaskPin, pinned: boolean) => void] {
  const raw = usePref(TASKS_PINS, "");
  const pins = useMemo(() => pinsOf(raw), [raw]);
  const set = useCallback((pin: TaskPin, pinned: boolean) => {
    writePref(TASKS_PINS, pinValue(withPin(pinsOf(readPref(TASKS_PINS)), pin, pinned)));
  }, []);
  return [pins, set];
}
