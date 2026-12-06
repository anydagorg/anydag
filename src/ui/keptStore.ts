/**
 * The vault's kept views from the page (#731): the list `GET /__board/views` answers and the calls
 * that change it. See *Kept views* in `docs/architecture/tasks-projects-calendar.md`.
 *
 * **One list for the page**, as the tags' is (`tags/tagStore.ts`): asked for when the first reader
 * mounts, again when the feed says the file changed (`dag:views`), let go with the last one. Reading
 * it writes nothing.
 *
 * **Every change is sent under the `base` the list was read with.** A refused one — the file changed:
 * a sync, another window, an agent — reads the list again and is sent once more when the view it
 * changes reads as it did, so two changes to two views compose and neither takes the other's.
 *
 * Renaming and removing are asked for from a sidebar row and from the view's own page, so the
 * question and the toast are kept here and drawn once (`KeptViewLayers`).
 */

import { useSyncExternalStore } from "react";

import { onViews } from "@/board/events";
import { viewFields, viewSpecOf, type KeptView, type ViewSpec } from "@/note/keptview";
import { isLocked, refuseLocked } from "@/settings/lock";

import { keptIdOf, tasksPlaceOf } from "./taskPlaces";

export interface KeptList {
  views: readonly KeptView[];
  base: string;
  /** Why a file that is there holds no view. */
  problem?: string;
}

interface Sent {
  views: { id: string; name: string; view: unknown }[];
  base: string;
  problem?: string;
}

const listOf = ({ views, base, problem }: Sent): KeptList => ({
  views: views.map(({ id, name, view }) => ({ id, name, view: viewSpecOf(view) })),
  base,
  ...(problem ? { problem } : {}),
});

/** A value the page draws from, and who is listening. */
function cell<T>(first: T) {
  let value = first;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const s of [...subs]) s();
    },
    subscribe(listen: () => void) {
      subs.add(listen);
      return () => {
        subs.delete(listen);
      };
    },
    get watched() {
      return subs.size > 0;
    },
  };
}

const list = cell<KeptList | null>(null);
let off: (() => void) | null = null;
let asked = 0;

async function reload(): Promise<KeptList | null> {
  const n = ++asked;
  try {
    const r = await fetch("/__board/views");
    if (!r.ok) return list.get();
    const got = listOf((await r.json()) as Sent);
    /* A later ask answered first holds the newer list. */
    if (n === asked) list.set(got);
    return got;
  } catch {
    return list.get();
  }
}

function subscribe(listen: () => void): () => void {
  const leave = list.subscribe(listen);
  if (!off) {
    void reload();
    off = onViews(() => void reload());
  }
  return () => {
    leave();
    if (list.watched || !off) return;
    off();
    off = null;
  };
}

const idle = () => () => {};

/** The vault's kept views, `null` until the first answer; `want: false` asks for nothing. */
export function useKeptList(want = true): KeptList | null {
  return useSyncExternalStore(
    want ? subscribe : idle,
    () => (want ? list.get() : null),
    () => null,
  );
}

const NONE: readonly KeptView[] = [];

/** The views the tabs on `places` are named by: asked for only when one of them is a kept view. */
export const useViewsOfPlaces = (places: readonly string[]): readonly KeptView[] =>
  useKeptList(places.some((p) => keptIdOf(tasksPlaceOf(p)) !== null))?.views ?? NONE;

/* ---- changes ---- */

export type Changed = { ok: true; view: KeptView } | { ok: false; error: string; taken: boolean };

const refused = (error: string, taken = false): Changed => ({ ok: false, error, taken });

const asItWas = (at: KeptList | null, id: string) => {
  const v = at?.views.find((x) => x.id === id);
  return v ? JSON.stringify([v.name, viewFields(v.view)]) : "";
};

/** One change, under the list's base; `target` is the view it changes, which a retry must find unmoved. */
async function send(route: string, body: object, target?: string): Promise<Changed> {
  /* The floor under the page, which does not offer these while locked. */
  if (isLocked()) {
    refuseLocked();
    return refused("Read only: unlock to change a view.");
  }
  let at = list.get() ?? (await reload());
  try {
    for (let tries = 0; at && tries < 2; tries++) {
      const r = await fetch(`/__board/views/${route}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ base: at.base, ...body }),
      });
      const got = (await r.json().catch(() => ({}))) as Sent & { view: Sent["views"][number]; error?: string; code?: string };
      if (r.ok) {
        list.set(listOf(got));
        return { ok: true, view: { ...got.view, view: viewSpecOf(got.view.view) } };
      }
      const taken = got.code === "view-name-taken";
      if (r.status !== 409 || taken)
        return refused(taken ? "Another view has that name." : (got.error ?? "The view could not be changed. Try again."), taken);
      const fresh = await reload();
      if (target && asItWas(at, target) !== asItWas(fresh, target))
        return refused("That view changed in the meantime. Look at it and try again.");
      if (fresh?.base === at.base) return refused(got.error ?? "The view could not be changed. Try again.");
      at = fresh;
    }
    return refused("The views kept changing underneath. Try again.");
  } catch {
    return refused("The server did not answer. Try again.");
  }
}

/** Keep `view` — whose projects are titles — as a new view, or over the one `id` names. */
export const keepView = (view: ViewSpec, as: { name?: string; id?: string }) =>
  send("keep", { ...as, view: viewFields(view) }, as.id);

export const renameKeptView = (id: string, name: string) => send("rename", { id, name }, id);

const restoreKeptView = (v: KeptView) => send("keep", { id: v.id, name: v.name, view: viewFields(v.view), restore: true });

/* ---- the question and the toast ---- */

export interface ViewAsk {
  /** The view being renamed. */
  renaming: KeptView | null;
  /** The view just removed, which *Undo* keeps again. */
  removed: KeptView | null;
  /** Why a remove or its undo did not land. */
  failed: string | null;
}

const NOTHING: ViewAsk = { renaming: null, removed: null, failed: null };
const ask = cell<ViewAsk>(NOTHING);

export const useViewAsk = (): ViewAsk => useSyncExternalStore(ask.subscribe, ask.get, () => NOTHING);

export const settleViewAsk = (patch: Partial<ViewAsk>) => ask.set({ ...ask.get(), ...patch });

export function askRename(view: KeptView): void {
  if (isLocked()) return void refuseLocked();
  settleViewAsk({ renaming: view });
}

/** Remove a view at once, with *Undo*: no task is touched. Answers whether it went. */
export async function removeKeptView(view: KeptView): Promise<boolean> {
  const done = await send("remove", { id: view.id }, view.id);
  settleViewAsk(done.ok ? { removed: done.view, failed: null } : { removed: null, failed: done.error });
  return done.ok;
}

export async function undoRemove(view: KeptView): Promise<void> {
  settleViewAsk({ removed: null });
  const done = await restoreKeptView(view);
  if (!done.ok) settleViewAsk({ failed: done.error });
}
