import type { CalItem } from "@/calendar/model";
import type { DayHolds, WeekPlan } from "@/calendar/range";

import type { CalHeld } from "./calendarMoves";

/**
 * Which thing each drawing of the calendar is (#747): the word every row, block, bar and mark wears
 * in `data-dag-cal-hand`, and the things those words name. A drag and a key read the word off the
 * element and the thing out of the answer being drawn, never a date off the page.
 */

export const sideHand = (name: string): string => `side:${name}`;

/** A task picked for a day, as the side lists it: the same word the page draws it with. */
export const pickHand = (name: string): string => `pick:${name}`;

export const projectHand = (name: string, milestone?: string): string => `project:${name}:${milestone ?? ""}`;

/** An item's word: an event by its start, a task by which of its two entries this is. */
export function itemHand(item: CalItem): string {
  switch (item.kind) {
    case "event":
      return `event:${item.name}:${item.occurrence ?? item.event?.start ?? ""}`;
    case "task":
      return item.as === "day" ? pickHand(item.name) : `dates:${item.name}`;
    case "note":
      return `note:${item.name}`;
  }
}

function ofItem(item: CalItem): CalHeld {
  switch (item.kind) {
    case "event":
      return { is: "event", item };
    case "task":
      return item.as === "day"
        ? { is: "pick", name: item.name, title: item.title, task: item.task!, day: item.first }
        : { is: "dates", item };
    case "note":
      return { is: "note", name: item.name, title: item.title };
  }
}

/** Every thing the page can have in hand, by its word: its items, the projects' dates and the side's tasks. */
export function heldBy(
  items: readonly CalItem[],
  days: readonly DayHolds[],
  side: WeekPlan | Pick<WeekPlan, "week" | "noDay"> | undefined,
): ReadonlyMap<string, CalHeld> {
  const out = new Map<string, CalHeld>();
  for (const item of items) out.set(itemHand(item), ofItem(item));
  for (const day of days)
    for (const m of day.marks) {
      if (m.kind !== "milestone" && m.kind !== "target") continue;
      const milestone = m.kind === "milestone" ? m.milestone : undefined;
      const key = projectHand(m.name, milestone);
      out.set(key, { is: "project", name: m.name, title: m.title, milestone, day: m.first });
    }
  for (const t of side?.noDay ?? [])
    out.set(sideHand(t.name), { is: "side", name: t.name, title: t.title, task: t.task, week: side!.week });
  return out;
}
