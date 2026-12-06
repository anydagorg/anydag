/**
 * The month and the hours, drawn from the range answer (#740) until wave 2 redraws them. A week and
 * a day as lists read the answer's days directly (`list.ts`, #742).
 *
 * The month's grid and a week's or a day's hours are drawn from `CalItem`s (`model.ts`); since #740
 * those items are read off `calendarDays` (`range.ts`) — the answer `GET /__board/calendar` gives —
 * rather than off the listing directly, so the page and the route say one thing. **This changes the
 * data, not the drawing**: what the answer holds that those drawings have no place for (a project's
 * milestone or target, a week's side, next week) is left for wave 2, and what they show that the
 * answer keeps elsewhere is put back where it was drawn —
 *
 * - a deadline is one bar from the task's `start:` to its `due:`, as it was;
 * - a task picked for a day already past and not finished, which the answer moves to its week's side,
 *   is still among that day's items, though no view draws it there: a week's and a day's lists read
 *   the answer, where it is on the side, and a month draws no pick (`month.ts`);
 * - each note made on a day is still a row on it, from the day's list behind its count.
 *
 * No browser, no React: plain arithmetic, held by `test/calendar-range.test.ts`.
 */
import { type CalItem, type CalKind, calOrder } from "./model";
import type { DayHolds, DaysAnswer, Mark, PlanTask, RangeEvent } from "./range";

function assertNever(x: never): never {
  throw new Error(`not a mark: ${JSON.stringify(x)}`);
}

export function eventItem(e: RangeEvent): CalItem {
  return {
    kind: "event",
    name: e.name,
    title: e.title,
    first: e.first,
    last: e.last,
    allDay: e.allDay,
    ...(e.at ? { at: e.at } : {}),
    event: e.event,
    ...(e.occurrence ? { occurrence: e.occurrence, series: e.series } : {}),
    ...(e.outside ? { outside: e.outside } : {}),
    ...(e.kept ? { kept: e.kept } : {}),
  };
}

export const dayItem = (t: PlanTask, day: string): CalItem => ({
  kind: "task",
  name: t.name,
  title: t.title,
  first: day,
  last: day,
  allDay: true,
  task: t.task,
  as: "day",
});

/** A mark as today's calendar drew it, with the key it is drawn once under; none for a project's. */
export function markItem(m: Mark): [string, CalItem] | undefined {
  switch (m.kind) {
    case "deadline":
    case "start":
      return [
        `task\u0000${m.name}\u0000span`,
        {
          kind: "task",
          name: m.name,
          title: m.title,
          first: m.first,
          last: m.last,
          allDay: true,
          task: m.task,
          ...(m.kind === "deadline" ? { as: "deadline" as const } : {}),
        },
      ];
    case "event":
      return [`event\u0000${m.name}\u0000${m.item.event.start}`, eventItem(m.item)];
    case "milestone":
    case "target":
      /* Wave 2 draws a project's marks; today's calendar never did. */
      return undefined;
    default:
      return assertNever(m);
  }
}

/** Every item one day of the answer gives, each with the key it is drawn once under. */
function dayItems(d: DayHolds): [string, CalItem][] {
  const out: [string, CalItem][] = [];
  for (const m of d.marks) {
    const one = markItem(m);
    if (one) out.push(one);
  }
  for (const e of d.events) out.push([`event\u0000${e.name}\u0000${e.event.start}`, eventItem(e)]);
  for (const t of d.tasks) out.push([`task\u0000${t.name}\u0000day`, dayItem(t, d.day)]);
  for (const n of d.notes.list)
    out.push([`note\u0000${n.name}`, { kind: "note", name: n.name, title: n.title, first: d.day, last: d.day, allDay: true }]);
  return out;
}

/**
 * The items today's calendar draws over `first` to `last` from `answer`, of the kinds `show` names and
 * that `keep` keeps (the project and the tag filters), in a day's order (`calOrder`) — what `itemsOf`
 * gave from the listing.
 */
export function itemsOfDays(
  answer: DaysAnswer,
  show: ReadonlySet<CalKind>,
  first: string,
  last: string,
  keep: (name: string) => boolean = () => true,
): CalItem[] {
  const out = new Map<string, CalItem>();
  const put = ([key, item]: [string, CalItem]) => {
    if (show.has(item.kind) && !out.has(key) && keep(item.name)) out.set(key, item);
  };
  for (const d of answer.days) for (const one of dayItems(d)) put(one);
  /* A pick gone back to its week's side — its day past, not finished — is still among its day's items. */
  for (const w of answer.weeks)
    for (const t of w.noDay)
      if (t.task.day && t.task.day >= first && t.task.day <= last) put([`task\u0000${t.name}\u0000day`, dayItem(t, t.task.day)]);
  return [...out.values()].sort(calOrder);
}
