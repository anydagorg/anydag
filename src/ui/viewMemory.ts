/**
 * What a Tasks place remembers of its Filter, Order and Display (#731, decision T4.3): All tasks,
 * This week and every kept view, each its own, in this browser and nowhere else (`TASKS_PLACES`,
 * `src/settings/prefs.ts`). **Nothing here writes a byte of the vault**; keeping a view does, through
 * `keptStore.ts`.
 *
 * - **A project is remembered by its note's id**, as the address says it, so a rename keeps the
 *   filter. On the page it is the note's name, and in a kept view the project's title
 *   (`src/note/keptview.ts`); the two turns are here.
 * - **A kept view's memory is what was changed over it**: it is stored beside the view it was made
 *   over, and passed over once that view reads differently — kept again here, or on another device.
 *   Putting a place back as it was kept forgets it.
 * - **All tasks' address says one project and one tag** (`project=`, `tag=`), as before. An address
 *   that says other than what the place remembers is somebody's link: it is drawn as that project's
 *   or tag's tasks and nothing else, and remembered only once the person changes something.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { BoardTree } from "@/board/useBoard";
import {
  projectNamesFor,
  projectTitlesFor,
  sameView,
  viewFields,
  viewSpecOf,
  type KeptView,
  type ViewLayout,
  type ViewSpec,
} from "@/note/keptview";
import { projectNames } from "@/note/project";
import { DEFAULT_DISPLAY, displayOf, NO_FILTERS, type TaskDisplay, type TaskFilters } from "@/note/taskview";
import { readPref, TASKS_DISPLAY, TASKS_PLACES, TASKS_VIEW, writeLocal } from "@/settings/prefs";

import { NO_PROJECT } from "./projectFilter";
import { NO_TAG, tagFilterOf, type TagFilter } from "./tagFilter";

/* ---- the store ---- */

interface Remembered {
  view: ViewSpec;
  /** The kept view this was made over, as {@link overOf} says it; `""` for a place that is not one. */
  over: string;
}

const objectOf = (raw: string | null): Record<string, unknown> => {
  try {
    const data: unknown = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** What `place` remembers in a stored value, read leniently; `null` for nothing. */
export function rememberedIn(raw: string | null, place: string): Remembered | null {
  const entry = objectOf(raw)[place];
  if (!entry || typeof entry !== "object") return null;
  const over = (entry as { over?: unknown }).over;
  return { view: viewSpecOf(entry), over: typeof over === "string" ? over : "" };
}

/** The stored value with `place` remembering `next`, or forgetting; `null` when nothing is left. */
export function rememberingIn(raw: string | null, place: string, next: Remembered | null): string | null {
  const all = objectOf(raw);
  if (next) all[place] = { ...viewFields(next.view), ...(next.over ? { over: next.over } : {}) };
  else delete all[place];
  return Object.keys(all).length ? JSON.stringify(all) : null;
}

const remembered = (place: string): Remembered | null => rememberedIn(readPref(TASKS_PLACES), place);
const remember = (place: string, next: Remembered | null) =>
  writeLocal(TASKS_PLACES, rememberingIn(readPref(TASKS_PLACES), place, next));

/** A place nobody left anything in: as the one view every place shared before each had its own. */
export function startingView(display: string | null, layout: string | null): ViewSpec {
  const d = displayOf(display);
  return viewSpecOf({
    layout: layout === "board" ? "board" : "list",
    group: d.group,
    order: d.order,
    tie: d.tie,
    hide: d.hidden,
  });
}

const unremembered = (place: string): ViewSpec =>
  startingView(readPref(TASKS_DISPLAY), place === "all" ? readPref(TASKS_VIEW) : null);

const displayIn = (v: ViewSpec): TaskDisplay => ({
  ...DEFAULT_DISPLAY,
  group: v.group,
  order: v.order,
  tie: v.tie,
  hidden: v.hide,
});
const withDisplay = (d: TaskDisplay): Partial<ViewSpec> => ({ group: d.group, order: d.order, tie: d.tie, hide: d.hidden });

/** A place that draws only an order and its columns — This week — and its memory of them. */
export function useRememberedDisplay(place: "week"): [TaskDisplay, (next: TaskDisplay) => void] {
  const [view, setView] = useState(() => remembered(place)?.view ?? unremembered(place));
  const set = useCallback(
    (next: TaskDisplay) => {
      const now = { ...(remembered(place)?.view ?? unremembered(place)), ...withDisplay(next) };
      remember(place, { view: now, over: "" });
      setView(now);
    },
    [place],
  );
  return [useMemo(() => displayIn(view), [view]), set];
}

/* ---- the turns between ids, names and titles ---- */

type Listing = Pick<BoardTree, "ids" | "titles" | "projects">;

const withProjects = (v: ViewSpec, project: string[]): ViewSpec => ({ ...v, filters: { ...v.filters, project } });

/** A view whose projects are ids, with their note names; one whose note is gone is let go. */
function namedBy(v: ViewSpec, ids: Listing["ids"]): ViewSpec {
  const names = new Map(Object.entries(ids).map(([name, id]) => [id, name]));
  return withProjects(
    v,
    v.filters.project.flatMap((p) => (p === "" || p.startsWith("?") ? [p] : (names.get(p) ?? []))),
  );
}

/** A view whose projects are note names, with their ids. */
const idedBy = (v: ViewSpec, ids: Listing["ids"]): ViewSpec =>
  withProjects(
    v,
    v.filters.project.flatMap((p) => (p === "" || p.startsWith("?") ? [p] : (ids[p] ?? []))),
  );

/** A kept view, whose projects are titles, with their ids. */
export const keptAsIds = (v: ViewSpec, list: Listing): ViewSpec =>
  idedBy(withProjects(v, projectNamesFor(v.filters.project, projectNames(list.projects, list.titles))), list.ids);

/** A view whose projects are ids, as a kept view says it. */
export const idsAsKept = (v: ViewSpec, list: Listing): ViewSpec => {
  const named = namedBy(v, list.ids);
  return withProjects(named, projectTitlesFor(named.filters.project, list.titles));
};

/** What a memory of a kept view is stored beside. */
const overOf = (kept: KeptView | null): string => (kept ? JSON.stringify(viewFields(kept.view)) : "");

/* ---- All tasks' address ---- */

interface Address {
  project: string | null;
  tag: string | null;
}

/** What All tasks' address says of a view: one project, one tag, or nothing. `v`'s projects are ids. */
export function addressOfView(v: ViewSpec): Address {
  const [one, ...more] = v.filters.project;
  const project = one === undefined || more.length || one.startsWith("?") ? null : one || NO_PROJECT;
  return { project, tag: v.tag === null ? null : v.tag || NO_TAG };
}

/** `v` as a link to a project's or a tag's tasks shows it: its Order and Display, narrowed by the link alone. */
export function linked(v: ViewSpec, at: Address): ViewSpec {
  const project = at.project === null ? [] : [at.project === NO_PROJECT ? "" : at.project];
  const tag = at.tag === null ? null : at.tag === NO_TAG ? "" : at.tag;
  return { ...v, text: "", filters: { ...NO_FILTERS, project }, tag };
}

const sameAddress = (a: Address, b: Address) => a.project === b.project && a.tag === b.tag;

/* ---- the place's view ---- */

/** A place's view as the page draws it, and what changes it. Its projects are note names. */
export interface PlaceView {
  words: string;
  setWords(next: string): void;
  filters: TaskFilters;
  setFilters(next: TaskFilters): void;
  display: TaskDisplay;
  setDisplay(next: TaskDisplay): void;
  layout: ViewLayout;
  setLayout(next: ViewLayout): void;
  tag: TagFilter;
  setTag(next: TagFilter): void;
}

type SetQuery = (pairs: Record<string, string | null>) => void;

/**
 * The view of All tasks, or of a kept view: what was left there, else — for a kept view — what was
 * kept. `kept` is `null` for All tasks, whose address follows its project and tag.
 */
export function usePlaceView(
  place: string,
  kept: KeptView | null,
  list: Listing,
  query: URLSearchParams,
  setQuery: SetQuery,
): PlaceView & { asKept: ViewSpec; changed: boolean; reset(): void } {
  const over = overOf(kept);
  const at: Address = { project: query.get("project"), tag: query.get("tag") };
  /* What was changed here, over which kept view; `null` while the place is as it opened. */
  const [own, setOwn] = useState<Remembered | null>(() => {
    const had = remembered(place);
    if (kept || (at.project === null && at.tag === null)) return had;
    const mine = had?.view ?? unremembered(place);
    return sameAddress(addressOfView(mine), at) ? had : { view: linked(mine, at), over: "" };
  });
  /* Read again when what it is made of moves, so a list is not narrowed anew on every render. */
  const base = useMemo(
    () => (kept ? keptAsIds(kept.view, list) : (remembered(place)?.view ?? unremembered(place))),
    [place, over, own, list.ids, list.projects, list.titles],
  );
  const view = own && own.over === over ? own.view : base;
  /* The view as the last change left it, so two changes in one press build on each other. */
  const now = useRef(view);
  now.current = view;

  const address = useRef(setQuery);
  address.current = setQuery;
  const say = useCallback(
    (v: ViewSpec) => {
      if (!kept) address.current({ ...addressOfView(v) });
    },
    [kept],
  );

  const change = (patch: Partial<ViewSpec>) => {
    const next = { ...now.current, ...patch };
    now.current = next;
    const back = !!kept && sameView(idsAsKept(next, list), kept.view);
    const stored = back ? null : { view: next, over };
    remember(place, stored);
    setOwn(stored);
    say(next);
  };

  /* The address moved under the page: a bare one is the place as it was left, any other is a link. */
  useEffect(() => {
    if (kept || sameAddress(addressOfView(now.current), at)) return;
    const mine = remembered(place);
    const bare = at.project === null && at.tag === null;
    const next = bare ? (mine?.view ?? unremembered(place)) : linked(mine?.view ?? unremembered(place), at);
    now.current = next;
    setOwn(bare ? mine : { view: next, over: "" });
    if (bare) say(next);
  }, [at.project, at.tag]);

  const filters = useMemo(() => namedBy(view, list.ids).filters, [view, list.ids]);
  const display = useMemo(() => displayIn(view), [view]);
  const tag = useMemo(() => tagFilterOf(view.tag === null ? null : view.tag || NO_TAG), [view.tag]);
  const asKept = useMemo(() => idsAsKept(view, list), [view, list.ids, list.titles]);
  return {
    words: view.text,
    setWords: (text) => change({ text }),
    filters,
    setFilters: (filters) => change({ filters: idedBy({ ...view, filters }, list.ids).filters }),
    display,
    setDisplay: (d) => change(withDisplay(d)),
    layout: view.layout,
    setLayout: (layout) => change({ layout }),
    tag,
    setTag: (t) => change({ tag: t.kind === "all" ? null : t.kind === "none" ? "" : t.name }),
    asKept,
    changed: !!kept && !sameView(asKept, kept.view),
    reset: () => {
      remember(place, null);
      setOwn(null);
    },
  };
}
