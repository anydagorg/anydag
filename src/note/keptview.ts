/**
 * A kept view (#731, decision T4.3): a Filter, an Order and a Display under a name, which is a place
 * of the Tasks module. They are kept in `<vault>/.anydag/views.json`, beside the tag list, so they
 * sync and an agent can list them:
 *
 * ```json
 * { "3f0d9k2ab7": { "name": "Launch, high", "layout": "list", "group": "status",
 *                   "order": { "by": "due", "dir": "first" }, "priority": ["high"], "project": ["Launch"] } }
 * ```
 *
 * **The file is keyed by the view's id**, so sync merges it view by view, and a rename keeps what was
 * pinned. **A project is written by its title**, as a task's `project:` line says it (`""` for the
 * tasks in no project), so the file means the same on every device. A field a view does not narrow by
 * is left out. Read leniently — an entry with no name is passed over, a value nobody knows is
 * dropped — because the file is also written by hand and by sync; a key a later version wrote is kept
 * when the view is written again. `spec/vault.md` is the format's account and
 * `spec/conformance/vault/views.json` holds it.
 *
 * Reading a view's tasks is here too, with `taskview.ts`'s order and groups, so the page and
 * `GET /__board/views/tasks` cannot disagree.
 *
 * No browser, no React, no `@/` aliases: the server bundles this.
 */
import { collation } from "../locale";

import { nameKey } from "./project";
import { tagKey, tagOf } from "./tags";
import { PRIORITIES, STATE_LABEL, STATES, today } from "./task";
import {
  COLUMNS,
  compareRows,
  DUE_BUCKETS,
  GROUP_KEYS,
  groupRows,
  isIn,
  NO_FILTERS,
  passes,
  specOf,
  type GroupKey,
  type OrderSpec,
  type RowGroup,
  type TaskColumn,
  type TaskFilters,
  type ViewRow,
} from "./taskview";

export const VIEW_LAYOUTS = ["list", "board"] as const;
export type ViewLayout = (typeof VIEW_LAYOUTS)[number];

/**
 * How a place draws its tasks: all of its Filter, Order and Display. `filters.project` holds titles
 * in a view's file and note names on the page and while its tasks are read ({@link projectNamesFor}).
 */
export interface ViewSpec {
  layout: ViewLayout;
  group: GroupKey;
  order: OrderSpec;
  tie: OrderSpec | null;
  /** The words typed in the filter's field. */
  text: string;
  filters: TaskFilters;
  /** `null` is every tag, `""` the tasks with none. */
  tag: string | null;
  /** The columns switched off. */
  hide: TaskColumn[];
}

export interface KeptView {
  id: string;
  name: string;
  view: ViewSpec;
}

/** What a view that says nothing is: a list by status, by due date, narrowed by nothing. */
export const PLAIN_VIEW: ViewSpec = {
  layout: "list",
  group: "status",
  order: { by: "due", dir: "first" },
  tie: null,
  text: "",
  filters: NO_FILTERS,
  tag: null,
  hide: [],
};

/** The longest name a view is kept by. */
export const VIEW_NAME_LIMIT = 80;

/** An id as the file keys a view: a word, so it can be said in an address. */
const VIEW_ID = /^[0-9a-z][0-9a-z_-]{0,63}$/i;

export const isViewId = (id: unknown): id is string => typeof id === "string" && VIEW_ID.test(id);

/** A view's name as it is kept — one line, no blank ends — or `undefined` for none. */
export function viewNameOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  return raw.replace(/\s+/g, " ").trim() || undefined;
}

/** What two names are compared by: case is not a difference. */
const viewKey = (name: string): string => name.toLowerCase();

/* -- reading and writing a view ------------------------------------------------------------------ */

type Raw = Record<string, unknown>;

const isRaw = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);

/** The values of `all` that `raw` lists, in `all`'s order. */
const among = <T extends string>(all: readonly T[], raw: unknown): T[] =>
  Array.isArray(raw) ? all.filter((v) => raw.includes(v)) : [];

/** Project titles as kept: each once, in one order, so one filter is always written one way. */
const projectList = (raw: unknown): string[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((v): v is string => typeof v === "string").map((v) => v.trim()))].sort() : [];

/** A view out of an object, the plain one for whatever part of it is missing or unreadable. */
export function viewSpecOf(raw: unknown): ViewSpec {
  const v = isRaw(raw) ? raw : {};
  return {
    layout: isIn(VIEW_LAYOUTS, v.layout) ? v.layout : PLAIN_VIEW.layout,
    group: isIn(GROUP_KEYS, v.group) ? v.group : PLAIN_VIEW.group,
    order: specOf(v.order) ?? PLAIN_VIEW.order,
    tie: specOf(v.tie) ?? null,
    text: typeof v.text === "string" ? v.text : "",
    filters: {
      status: among(STATES, v.status),
      priority: among([...PRIORITIES, "none"] as const, v.priority),
      project: projectList(v.project),
      due: among(DUE_BUCKETS, v.due),
    },
    tag: v.tag === "" ? "" : (tagOf(v.tag) ?? null),
    hide: among(COLUMNS, v.hide),
  };
}

/** The keys of an entry this version writes; every other one is a later version's, and kept. */
const KNOWN = ["name", "layout", "group", "order", "tie", "text", "status", "priority", "project", "due", "tag", "hide"];

/** A view as the file says it: always the same keys in the same order, nothing it does not narrow by. */
export function viewFields(view: ViewSpec): Raw {
  /* Through the reader, so what is written is what would be read. */
  const v = viewSpecOf({ ...view, ...view.filters, tie: view.tie });
  const out: Raw = { layout: v.layout, group: v.group, order: v.order };
  if (v.tie) out.tie = v.tie;
  if (v.text.trim()) out.text = v.text.trim();
  for (const field of ["status", "priority", "project", "due"] as const)
    if (v.filters[field].length) out[field] = v.filters[field];
  if (v.tag !== null) out.tag = v.tag;
  if (v.hide.length) out.hide = v.hide;
  return out;
}

/** Whether two views draw the same: what says a place has been changed from the view kept. */
export const sameView = (a: ViewSpec, b: ViewSpec): boolean => JSON.stringify(viewFields(a)) === JSON.stringify(viewFields(b));

/** The views a file's object holds, by name. */
function viewsIn(raw: Raw): KeptView[] {
  const out: KeptView[] = [];
  for (const [id, entry] of Object.entries(raw)) {
    const name = isRaw(entry) ? viewNameOf(entry.name) : undefined;
    if (isViewId(id) && name) out.push({ id, name, view: viewSpecOf(entry) });
  }
  const words = collation({ numeric: true });
  return out.sort((a, b) => words.compare(a.name, b.name) || (a.id < b.id ? -1 : 1));
}

/** The views a file's text holds. Anything that is not an object of views holds none. */
export function keptViewsOf(text: string | null | undefined): KeptView[] {
  if (!text) return [];
  try {
    const data: unknown = JSON.parse(text);
    return isRaw(data) ? viewsIn(data) : [];
  } catch {
    return [];
  }
}

/** The view `ref` names: an id, else a name, case aside. */
export function findView<V extends { id: string; name: string }>(views: readonly V[], ref: string): V | undefined {
  const name = viewKey(viewNameOf(ref) ?? "");
  return views.find((v) => v.id === ref) ?? views.find((v) => viewKey(v.name) === name);
}

/** The view other than `except` that is already called `name`. */
export function viewCalled(raw: Raw, name: string, except?: string): KeptView | undefined {
  return viewsIn(raw).find((v) => v.id !== except && viewKey(v.name) === viewKey(name));
}

/** The view `id` in a file's object. */
export const viewAt = (raw: Raw, id: string): KeptView | undefined => viewsIn(raw).find((v) => v.id === id);

/** Keep `view` under `id` and `name` in `raw`, a later version's keys left where they are. Answers whether it changed. */
export function putView(raw: Raw, id: string, name: string, view: ViewSpec): boolean {
  const was = Object.hasOwn(raw, id) && isRaw(raw[id]) ? (raw[id] as Raw) : undefined;
  const later = Object.fromEntries(Object.entries(was ?? {}).filter(([k]) => !KNOWN.includes(k)));
  const next = { name, ...viewFields(view), ...later };
  if (was && JSON.stringify(was) === JSON.stringify(next)) return false;
  raw[id] = next;
  return true;
}

/** Call the view `id` by `name`: only its name line changes. */
export function renameViewIn(raw: Raw, id: string, name: string): boolean {
  const was = raw[id] as Raw;
  if (was.name === name) return false;
  raw[id] = { ...was, name };
  return true;
}

/** Rewrite one list or word in every view: what a project's or a tag's new name is to the views. */
function across(raw: Raw, change: (entry: Raw) => Raw | undefined): boolean {
  let changed = false;
  for (const { id } of viewsIn(raw)) {
    const next = change(raw[id] as Raw);
    if (next) {
      raw[id] = next;
      changed = true;
    }
  }
  return changed;
}

/** A project that was called `from` is called `to`: the views that narrow to it follow. */
export function retitleViewProjects(raw: Raw, from: string, to: string): boolean {
  return across(raw, (entry) => {
    const had = projectList(entry.project);
    if (!had.some((p) => p !== "" && nameKey(p) === nameKey(from))) return undefined;
    return { ...entry, project: projectList(had.map((p) => (p !== "" && nameKey(p) === nameKey(from) ? to : p))) };
  });
}

/** A tag that was `from` is `to`: the views that narrow to it follow. */
export function retagViews(raw: Raw, from: string, to: string): boolean {
  return across(raw, (entry) =>
    typeof entry.tag === "string" && entry.tag !== "" && entry.tag !== to && tagKey(entry.tag) === tagKey(from)
      ? { ...entry, tag: to }
      : undefined,
  );
}

/* -- reading a view's tasks ----------------------------------------------------------------------- */

/** What marks a project of a view that no project is called: no note's name may hold it. */
const NO_SUCH = "?";

/** A view's project titles as the note names a row is filtered by; a title nobody has stays, marked. */
export const projectNamesFor = (titles: readonly string[], owners: ReadonlyMap<string, readonly string[]>): string[] =>
  titles.map((t) => (t === "" ? "" : (owners.get(nameKey(t))?.[0] ?? `${NO_SUCH}${t}`)));

/** The title a marked name stands for, or `undefined` for a real note's name. */
export const missingProject = (name: string): string | undefined => (name.startsWith(NO_SUCH) ? name.slice(1) : undefined);

/** Note names as the titles a view's file says. */
export const projectTitlesFor = (names: readonly string[], titles: Readonly<Record<string, string>>): string[] =>
  names.map((n) => (n === "" ? "" : (missingProject(n) ?? titles[n] ?? n.slice(n.lastIndexOf("/") + 1))));

/** A row as a view reads it: also the folder the words search, and the tags. */
export interface ViewTaskRow extends ViewRow {
  folder: string;
  tags?: readonly string[];
}

export const wordsOf = (text: string): string[] => text.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** Whether every word is somewhere in what a row says: its title, its folder or its project. */
export function hasWords(words: readonly string[], r: { title: string; folder: string; project?: { title: string } }): boolean {
  const said = `${r.title} ${r.folder} ${r.project?.title ?? ""}`.toLowerCase();
  return words.every((w) => said.includes(w));
}

function tagged(tag: string | null, tags: readonly string[] | undefined): boolean {
  if (tag === null) return true;
  if (tag === "") return !tags?.length;
  return !!tags?.some((t) => tagKey(t) === tagKey(tag));
}

/**
 * The groups a view draws, in the order it draws them, the empty ones left out: a board's are its
 * columns. `view.filters.project` holds note names ({@link projectNamesFor}).
 */
export function drawnGroups<R extends ViewTaskRow>(view: ViewSpec, rows: readonly R[], now: string = today()): RowGroup<R>[] {
  const words = wordsOf(view.text);
  const kept = rows.filter((r) => tagged(view.tag, r.tags) && hasWords(words, r) && passes(view.filters, r, now));
  const compare = compareRows(view.order, view.tie);
  const groups: RowGroup<R>[] =
    view.layout === "board"
      ? STATES.map((s) => ({
          key: s,
          label: STATE_LABEL[s],
          by: "status",
          rows: kept.filter((r) => r.task.state === s).sort(compare),
        }))
      : groupRows(kept, view.group, compare, now);
  return groups.filter((g) => g.rows.length > 0);
}
