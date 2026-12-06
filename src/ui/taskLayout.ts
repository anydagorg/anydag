import { useCallback, useEffect, useState } from "react";

import { STATES } from "@/note/task";
import { readPref, TASKS_BOARDS, writeLocal } from "@/settings/prefs";

import type { ColumnFolds } from "./taskColumns";

/**
 * How each board of tasks was left (#732, T4.3 and T4.4): which of its columns were folded or opened
 * by hand, and — for a project's page, which is no filter of All tasks — whether it is a list or a
 * board. **The layout of All tasks and of a kept view is its view's own** (`viewMemory.ts`, #731),
 * which is why only a project's page asks this module for one. Inbox and This week are only ever
 * lists: Inbox is one state, and This week's bands are days.
 *
 * It is `dag:tasks-boards`, this browser's and this vault's: view state, like which folders are open,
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
}

/** The place in front: what it remembers, and the two ways to change that. */
export function useListPlace(place: ListPlace): PlaceControl {
  const key = placeKey(place);
  const [views, setViews] = useState<PlaceViews>(() => placeViewsOf(readPref(TASKS_BOARDS)));

  useEffect(() => {
    holders.add(setViews);
    return () => void holders.delete(setViews);
  }, []);

  const remember = useCallback(
    (patch: PlaceView) => {
      const next = { ...views, [key]: { ...views[key], ...patch } };
      writeLocal(TASKS_BOARDS, JSON.stringify(next));
      for (const hold of holders) hold(next);
    },
    [key, views],
  );
  const chooseLayout = useCallback((next: TasksLayout) => remember({ layout: next }), [remember]);
  const chooseFolds = useCallback((folds: ColumnFolds) => remember({ folds }), [remember]);
  return { layout: views[key]?.layout ?? "list", folds: views[key]?.folds ?? NO_FOLDS, chooseLayout, chooseFolds };
}
