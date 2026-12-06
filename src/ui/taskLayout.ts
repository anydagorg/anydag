import { useCallback, useEffect, useState } from "react";

import { STATES } from "@/note/task";
import { readPref, TASKS_VIEW, writeLocal } from "@/settings/prefs";

import type { ColumnFolds } from "./taskColumns";

/**
 * How each list of tasks was left (#732, T4.3 and T4.4): whether it is a list or a board, and which
 * of the board's columns were folded or opened by hand. **The lists that can be either** are All
 * tasks, a project's tasks and a kept view (#731, which hands its id here). Inbox and This week are
 * places of the module too (`taskPlaces.ts`) and are only ever lists: Inbox is one state, and This
 * week's bands are days.
 *
 * It is `dag:tasks-view`, this browser's and this vault's: view state, like which folders are open,
 * never written to a vault file and never read by a snapshot (`readPref`).
 */

export type TasksLayout = "list" | "board";

export type ListPlace = { kind: "all" } | { kind: "project"; id: string } | { kind: "view"; id: string };

export const placeKey = (place: ListPlace): string => (place.kind === "all" ? "all" : `${place.kind}:${place.id}`);

interface PlaceView {
  layout?: TasksLayout;
  folds?: ColumnFolds;
}

type PlaceViews = Readonly<Record<string, PlaceView>>;

const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function foldsOf(raw: unknown): ColumnFolds | undefined {
  const said = object(raw);
  const out: ColumnFolds = {};
  for (const state of STATES) if (typeof said[state] === "boolean") out[state] = said[state] as boolean;
  return Object.keys(out).length ? out : undefined;
}

/** The stored places, read leniently: a value nobody can read is a list with nothing folded by hand. */
export function placeViewsOf(raw: string | null | undefined): PlaceViews {
  let parsed: unknown;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    parsed = {};
  }
  const out: Record<string, PlaceView> = {};
  for (const [key, value] of Object.entries(object(parsed))) {
    const { layout, folds } = object(value);
    const view: PlaceView = {};
    if (layout === "board" || layout === "list") view.layout = layout;
    const said = foldsOf(folds);
    if (said) view.folds = said;
    if (view.layout || view.folds) out[key] = view;
  }
  return out;
}

const NO_FOLDS: ColumnFolds = {};

/* Every page on screen that remembers places holds the one map: a page kept behind another tab hears
   what this one chose, so its own next choice does not write over it. */
const holders = new Set<(views: PlaceViews) => void>();

export interface PlaceControl {
  layout: TasksLayout;
  folds: ColumnFolds;
  chooseLayout(next: TasksLayout): void;
  chooseFolds(next: ColumnFolds): void;
  /** The place is about to change by the page's own Filter: the layout goes with it. */
  carry(to: ListPlace): void;
}

/**
 * The place in front: what it remembers, and the two ways to change that. **A filter does not
 * change the layout**: narrowing All tasks to one project makes the address that project's, and
 * the board stays a board until the person leaves it for another place.
 */
export function useListPlace(place: ListPlace): PlaceControl {
  const key = placeKey(place);
  const [views, setViews] = useState<PlaceViews>(() => placeViewsOf(readPref(TASKS_VIEW)));
  const [carried, setCarried] = useState<{ to: string; layout: TasksLayout } | null>(null);
  const [at, setAt] = useState(key);
  /* Adjusted while drawing: what was carried is good for the place it was carried to, and no other. */
  if (at !== key) {
    setAt(key);
    if (carried && carried.to !== key) setCarried(null);
  }
  const layout = carried?.to === key ? carried.layout : (views[key]?.layout ?? "list");

  useEffect(() => {
    holders.add(setViews);
    return () => void holders.delete(setViews);
  }, []);

  const remember = useCallback(
    (patch: PlaceView) => {
      const next = { ...views, [key]: { ...views[key], ...patch } };
      writeLocal(TASKS_VIEW, JSON.stringify(next));
      for (const hold of holders) hold(next);
    },
    [key, views],
  );
  const chooseLayout = useCallback(
    (next: TasksLayout) => {
      setCarried(null);
      remember({ layout: next });
    },
    [remember],
  );
  const chooseFolds = useCallback((folds: ColumnFolds) => remember({ folds }), [remember]);
  const carry = useCallback(
    (to: ListPlace) => {
      const next = placeKey(to);
      if (next !== key) setCarried({ to: next, layout });
    },
    [key, layout],
  );
  return { layout, folds: views[key]?.folds ?? NO_FOLDS, chooseLayout, chooseFolds, carry };
}
