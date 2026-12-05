import { CalendarCheck, CalendarRange, X } from "lucide-react";
import { useEffect, useState } from "react";

import { useWeekStart, useZone } from "@/calendar/usePrefs";
import { dayOf } from "@/note/event";
import { planOf, planWords, type PlanChange, type PlanNow } from "@/note/plan";
import type { Task } from "@/note/task";
import { plusWeeks, weekDays, weekHolding } from "@/note/week";
import { locale } from "@/locale";

import type { MenuRow } from "./TasksMenu";

/**
 * A task's week and day on the page (#720): what its plan says today, and the two menus that set
 * them. The rules are `src/note/plan.ts`'s — carried over, left this week and overdue are worked out
 * here from the lines and today, never written — and `src/note/week.ts`'s for which days a week holds.
 */

/** How often an open page looks whether the day has turned. */
const DAY_LOOK_MS = 30_000;

/**
 * Today in the person's zone and the day their weeks start on: what a plan is read against. Redraws
 * when either preference changes, and when the day turns: a page left open from Sunday night reads
 * Monday's week without being touched (#726). The day is looked at again rather than timed to
 * midnight, which a machine that slept through it, or a change of clocks, would miss.
 */
export function usePlanNow(): PlanNow {
  const [weekStart] = useWeekStart();
  /* For the redraw: `dayOf` reads the zone through `src/note/zone.ts`. */
  useZone();
  /* The same day again redraws nothing. */
  const [, look] = useState(() => dayOf(Date.now()));
  useEffect(() => {
    const t = setInterval(() => look(dayOf(Date.now())), DAY_LOOK_MS);
    return () => clearInterval(t);
  }, []);
  return { today: dayOf(Date.now()), weekStart };
}

const short = new Map<string, Intl.DateTimeFormat>();
function shortDay(day: string): string {
  const key = locale() ?? "";
  let f = short.get(key);
  if (!f) short.set(key, (f = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", timeZone: "UTC" })));
  return f.format(new Date(`${day}T12:00:00Z`));
}

/** The days a week holds, in words: *30 Nov – 6 Dec*, or with `between` *30 Nov to 6 Dec*. */
export function weekSpan(week: string, weekStart: number, between = " – "): string {
  const { first, last } = weekDays(week, weekStart);
  return `${shortDay(first)}${between}${shortDay(last)}`;
}

/** A week as a person reads it: *This week*, *Next week*, *Last week*, or its days. */
export function weekWords(week: string, now: PlanNow): string {
  const thisWeek = weekHolding(now.today, now.weekStart);
  if (week === thisWeek) return "This week";
  if (week === plusWeeks(thisWeek, 1)) return "Next week";
  if (week === plusWeeks(thisWeek, -1)) return "Last week";
  return weekSpan(week, now.weekStart);
}

/**
 * What a task's plan says today, in words, on a row or a card: *Carried 2 weeks*, *Left this week*,
 * *Today*. Nothing for a task with nothing to say. Overdue is the due date's own label.
 */
export function PlanMark({ task, now, hook = "data-dag-task-plan" }: { task: Task; now: PlanNow; hook?: string }) {
  const plan = planOf(task, now);
  const words = planWords(plan);
  if (!words) return null;
  const which = plan.carried ? "carried" : plan.left ? "left" : "today";
  return (
    <span
      className="dag-task-plan dag-voice-fact"
      {...{ [hook]: which }}
      data-carried={plan.carried ?? undefined}
      title={task.week ? `Planned for ${task.week}${task.day ? `, picked for ${task.day}` : ""}` : undefined}
    >
      {words}
    </span>
  );
}

/** The week's menu: this week, next week, and — once there is one — no week. */
export function weekRows(task: Task, now: PlanNow, pick: (change: PlanChange) => void): MenuRow[] {
  const thisWeek = weekHolding(now.today, now.weekStart);
  const row = (key: string, label: string, week: string): MenuRow => ({
    key,
    label,
    icon: <CalendarRange size={14} strokeWidth={2} aria-hidden="true" />,
    hint: weekSpan(week, now.weekStart),
    checked: task.week === week,
    data: { "data-dag-task-menu-week": key },
    onPick: () => pick({ week }),
  });
  return [
    row("this", "This week", thisWeek),
    row("next", "Next week", plusWeeks(thisWeek, 1)),
    ...(task.week
      ? [
          {
            key: "none",
            label: "No week",
            icon: <X size={14} strokeWidth={2} aria-hidden="true" />,
            data: { "data-dag-task-menu-week": "none" },
            onPick: () => pick({ week: null }),
          },
        ]
      : []),
  ];
}

/** The day's menu: today — a pick is for today (T3.1) — and, once there is one, no pick. */
export function dayRows(task: Task, now: PlanNow, pick: (change: PlanChange) => void): MenuRow[] {
  return [
    {
      key: "today",
      label: "Today",
      icon: <CalendarCheck size={14} strokeWidth={2} aria-hidden="true" />,
      checked: task.day === now.today,
      data: { "data-dag-task-menu-day": "today" },
      onPick: () => pick({ day: now.today }),
    },
    ...(task.day
      ? [
          {
            key: "none",
            label: "No day",
            icon: <X size={14} strokeWidth={2} aria-hidden="true" />,
            data: { "data-dag-task-menu-day": "none" },
            onPick: () => pick({ day: null }),
          },
        ]
      : []),
  ];
}
