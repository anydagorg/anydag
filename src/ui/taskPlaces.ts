import { CalendarRange, FolderKanban, Inbox, ListChecks, type LucideIcon } from "lucide-react";

import { isViewId, type KeptView } from "@/note/keptview";
import { finished, type Task } from "@/note/task";
import { weekTasks, type PlanNow } from "@/note/plan";
import { weekHolding } from "@/note/week";

/**
 * The places of the Tasks module, in the order the sidebar draws them (#724, decision T4.1): Inbox,
 * This week, All tasks and Projects, then whatever the person pinned under them.
 *
 * **A place is its own page and its own tab.** `page` is the `tasks=` value that opens it, and a
 * place with none is not drawn, so the sidebar never has a row that goes nowhere — `places.ts`'s
 * rule for a place with no page. All four have theirs (#725, #726, #723 and #728). `TASK_HOME` is
 * where the Tasks row opens, and where the module opens: This week.
 *
 * **The counts are read off the task index the column already has**, so catching or making a task
 * updates the number without a reload. Inbox counts the tasks in that state; This week counts what
 * the week holds and is not finished — its `week:` tasks and, for this week, those carried into it
 * (`weekTasks`).
 */
export type TaskPlaceId = "inbox" | "week" | "all" | "projects";

/** A kept view's place (#731): `kept-` and its id, which is the `tasks=` value that opens it. */
export type KeptPlace = `kept-${string}`;

const KEPT = "kept-";

export const keptPlace = (id: string): KeptPlace => `${KEPT}${id}`;

/** The kept view a `tasks=` value or a place names, or `null` for a place that is none. */
export function keptIdOf(place: string | null): string | null {
  /* A press handed straight to `openTasks` brings an event where a place goes: that is no place. */
  const id = typeof place === "string" && place.startsWith(KEPT) ? place.slice(KEPT.length) : null;
  return isViewId(id) ? id : null;
}

/** The places the address can name: the ones of the module with a page, and each kept view. */
export type TasksPlace = "inbox" | "week" | "all" | "projects" | KeptPlace;

/** The value of `tasks=` that names each place with a page. */
export const TASKS_QUERY: Readonly<Record<Exclude<TasksPlace, KeptPlace>, string>> = {
  inbox: "inbox",
  week: "week",
  all: "1",
  projects: "projects",
};

export interface TaskPlace {
  id: TaskPlaceId;
  label: string;
  /** The `tasks=` value of its own page, or `null` while the page does not exist yet. */
  page: Exclude<TasksPlace, KeptPlace> | null;
  /** What the number beside the row counts, said after it; absent for a place that says none. */
  count?: string;
  /** Its mark in the sidebar: every row there has one (#995), these four as the drawing gave them. */
  icon: LucideIcon;
}

export const TASK_PLACES: readonly TaskPlace[] = [
  { id: "inbox", label: "Inbox", page: "inbox", count: "to decide", icon: Inbox },
  { id: "week", label: "This week", page: "week", count: "in This week", icon: CalendarRange },
  { id: "all", label: "All tasks", page: "all", icon: ListChecks },
  { id: "projects", label: "Projects", page: "projects", icon: FolderKanban },
];

/** Where the Tasks row opens, and where the module opens: This week (#726). */
export const TASK_HOME: TaskPlaceId = "week";

/** The places with a page, which are the rows the sidebar draws. */
export const TASK_PLACES_SHOWN: readonly TaskPlace[] = TASK_PLACES.filter((p) => p.page !== null);

/**
 * The place an address draws, or `null` when it names no Tasks page. `tasks=1` is All tasks,
 * `tasks=week` is This week, `tasks=inbox` is Inbox, `tasks=projects` is Projects and
 * `tasks=kept-<id>` a kept view; anything else
 * names no place of the module.
 */
export function tasksPlaceOf(query: string | URLSearchParams): TasksPlace | null {
  const q = typeof query === "string" ? new URLSearchParams(query) : query;
  const asked = q.get("tasks");
  const kept = keptIdOf(asked);
  if (kept) return keptPlace(kept);
  const places = Object.keys(TASKS_QUERY) as (keyof typeof TASKS_QUERY)[];
  return places.find((place) => TASKS_QUERY[place] === asked) ?? null;
}

/** The `tasks=` value that opens a place with a page; This week if the place has none yet. */
export function taskPageOf(place: TaskPlaceId | KeptPlace = TASK_HOME): string {
  if (keptIdOf(place)) return place;
  const found = TASK_PLACES.find((p) => p.id === place && p.page !== null);
  return found ? TASKS_QUERY[found.page!] : TASKS_QUERY.week;
}

/** What a place is called, for its row and its tab — a kept view by its name, once the views are read; All tasks for anything else. */
export function taskPlaceLabel(place: TaskPlaceId | KeptPlace | null, views: readonly KeptView[] = []): string {
  const kept = keptIdOf(place);
  if (kept) return views.find((v) => v.id === kept)?.name ?? "Kept view";
  return TASK_PLACES.find((p) => p.id === place)?.label ?? "All tasks";
}

/**
 * How many tasks a place holds, from the listing and now: Inbox's state, or the week's open work.
 * `null` for a place that says no number. The answer is a number even at zero; the row draws no
 * badge then, so a place is not crowded by a nought.
 */
export function taskPlaceCount(place: TaskPlaceId, tasks: Readonly<Record<string, Task>>, now: PlanNow): number | null {
  switch (place) {
    case "inbox":
      return Object.values(tasks).filter((task) => task.state === "inbox").length;
    case "week": {
      const week = weekHolding(now.today, now.weekStart);
      return weekTasks(tasks, week, now).filter(({ task }) => !finished(task.state)).length;
    }
    case "all":
    case "projects":
      return null;
  }
}
