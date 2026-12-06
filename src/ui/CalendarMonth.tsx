import {
  Fragment,
  useEffect,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
} from "react";

import { calendarDate, dayWords, rangeWords, type CalItem } from "@/calendar/model";
import {
  MONTH_LINES,
  dateWord,
  daySigns,
  isMark,
  isOver,
  placeWeek,
  projectWords,
  thingsOn,
  weekHolds,
  type MonthThing,
  type ProjectMark,
} from "@/calendar/month";
import { monthWeek, type WeekPlan } from "@/calendar/range";
import type { PlanNow } from "@/note/plan";
import { withVault } from "@/vault/current";

import { projectHand } from "./calendarHand";
import { GoingBar, forBrowser } from "./CalendarFrame";
import { useCardOpener } from "./cardPress";
import { EventRow, useEventRows, type Row } from "./EventRow";
import { middle } from "./tabs/intent";

/**
 * The Calendar's month (#744; decisions C3.3 and C4.0). What it holds and where each line goes is
 * `src/calendar/month.ts`'s; this draws it.
 *
 * - **A day holds its marks and its events**, three lines and then *N more*, which opens that day, as
 *   its number does. No task is drawn on the day it is picked for.
 * - **Each week's row begins with the week itself**: how many tasks are planned for it, or how it is
 *   going. That cell opens the week.
 * - **An event across days is one band**, going on in the next row where it crosses a week's end.
 * - **Today is a filled disc** on its number.
 * - **On a phone** (`DotMonth`) a dot is an event and a square is a mark; under the grid sits the
 *   chosen day's list, then its week in one line.
 *
 * An item's own link, its menu and its drags are the page's (`Calendar.tsx`), which hands them in as
 * `draw`; nothing here reads the pointer. The row an event is typed into (#746, `EventRow.tsx`)
 * stands in its day, or across the days of its week it was drawn over; on a phone, in the list under
 * the grid, whose empty part a press opens it on.
 */

/* Days are calendar squares (`calendarDate`), read in UTC whatever zone the page shows times in. */
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const DAY_TITLE = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** What the page is asked to draw for one of a month's items: its link, and how it is said here. */
export interface MonthItem {
  item: CalItem;
  style?: CSSProperties;
  before?: boolean;
  after?: boolean;
  /** An event that is over, drawn quiet (C4.1). */
  over?: boolean;
  /** A task's date: outlined, told from an event by its shape. */
  mark?: boolean;
  /** The word before a mark's title: *Due*, *Overdue*, *Starts*. */
  lead?: ReactNode;
}

/** What the grid and the phone's month are both handed. */
interface MonthProps {
  /** The whole weeks the month is in, day by day. */
  days: string[];
  /** The month, `YYYY-MM`: its days are told from the ones either side. */
  month: string;
  things: MonthThing[];
  /** The plan of each of those weeks, in order (`weekPlan`, the count *This week* in Tasks has). */
  weeks: WeekPlan[];
  now: PlanNow;
  draw(p: MonthItem): ReactNode;
  onOpen(name: string): void;
  onDay(day: string): void;
  /** Open the week that starts on `first`. */
  onWeek(first: string): void;
}

/** What a week is called in its cell: *This week*, or its days. */
const weekName = (week: WeekPlan, when: string, today: string): string =>
  when === "this" ? "This week" : rangeWords("week", week.first, week.first, week.last, today.slice(0, 4));

/** One thing of a month, drawn: the page's link for an item, and a project's mark here. */
function Thing({
  thing,
  place,
  today,
  draw,
  onOpen,
}: {
  thing: MonthThing;
  place?: Pick<MonthItem, "style" | "before" | "after">;
  today: string;
  draw(p: MonthItem): ReactNode;
  onOpen(name: string): void;
}) {
  if (thing.is === "project") return <ProjectLink mark={thing.mark} style={place?.style} onOpen={onOpen} />;
  const { item } = thing;
  const word = dateWord(item, today);
  return draw({
    item,
    ...place,
    over: isOver(item, today, Date.now()),
    mark: isMark(thing),
    lead: word ? (
      <span className="dag-cal-month__word" data-dag-cal-word={word.toLowerCase()}>
        {word}
      </span>
    ) : null,
  });
}

/**
 * A project's milestone or target on its day (C2.0): a mark, saying the project's name, pressed for
 * its card (#745). It is a date in that file: it has no menu, and what a drag or a key does to it
 * is the project's file's alone (`calendarMoves.ts`, #747) — its hand says which date it is.
 */
function ProjectLink({ mark, style, onOpen }: { mark: ProjectMark; style?: CSSProperties; onOpen(name: string): void }) {
  const words = projectWords(mark);
  const said = `${words} — ${mark.kind === "milestone" ? "Milestone" : "Target"}, ${dayWords(mark.first)}`;
  const card = useCardOpener({
    kind: "project",
    name: mark.name,
    mark: mark.kind,
    ...(mark.kind === "milestone" ? { milestone: mark.milestone } : {}),
    day: mark.first,
  });
  return (
    <a
      {...card.hooks}
      href={withVault(`?note=${encodeURIComponent(mark.name)}`)}
      className="dag-calendar__item"
      data-kind="project"
      data-mark=""
      data-dag-cal-item={mark.name}
      data-dag-cal-hand={projectHand(mark.name, mark.kind === "milestone" ? mark.milestone : undefined)}
      data-dag-cal-first={mark.first}
      data-dag-cal-last={mark.last}
      data-dag-cal-project-mark={mark.kind}
      draggable={false}
      style={style}
      title={said}
      aria-label={said}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e: ReactMouseEvent) => {
        /* Ctrl or ⌘ is a tab of this window, which `onOpen` hears from the press itself. */
        if (forBrowser(e) && !(e.metaKey || e.ctrlKey)) return;
        e.preventDefault();
        if (card.open && !forBrowser(e)) return card.open(e.currentTarget, e.detail === 0);
        onOpen(mark.name);
      }}
      onAuxClick={middle(() => onOpen(mark.name))}
    >
      <span className="dag-calendar__name">{words}</span>
    </a>
  );
}

/** A week's cell, at the start of its row: what it holds (C3.3). A press opens the week. */
function WeekCell({ plan, now, onWeek }: { plan: WeekPlan; now: PlanNow; onWeek(first: string): void }) {
  const week = monthWeek(plan, now);
  const name = weekName(plan, week.when, now.today);
  const holds = weekHolds(week);
  return (
    <div role="rowheader" className="dag-cal-week__cell">
      <button
        type="button"
        className="dag-cal-weekof"
        data-dag-cal-week={week.first}
        data-when={week.when}
        aria-label={`${name}: ${holds}. Open the week`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onWeek(week.first)}
      >
        <span className="dag-cal-weekof__name">{name}</span>
        {week.done !== undefined && week.planned ? <GoingBar done={week.done} planned={week.planned} /> : null}
        <span className="dag-cal-weekof__holds dag-voice-fact">{holds}</span>
      </button>
    </div>
  );
}

/** A day's number, a button that opens the day: today's in a filled disc. */
function DayNumber({ day, today, onDay }: { day: string; today: string; onDay(day: string): void }) {
  const n = Number(day.slice(8, 10));
  return (
    <button
      type="button"
      className="dag-cal-day__n"
      data-dag-cal-day-open={day}
      aria-current={day === today ? "date" : undefined}
      aria-label={`${n}${n === 1 ? ` ${MONTH.format(calendarDate(day))}` : ""}: open ${dayWords(day)}${day === today ? ", today" : ""}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => onDay(day)}
    >
      <span className="dag-cal-day__num">{n}</span>
      {n === 1 ? <span className="dag-cal-day__month">{MONTH.format(calendarDate(day))}</span> : null}
    </button>
  );
}

/** Where the typed row stands in a week: over the days it was drawn on, on the first line free in them. */
function typedAt(
  row: Row | null | undefined,
  week: string[],
  drawn: ReturnType<typeof placeWeek>["drawn"],
): CSSProperties | null {
  const col = row ? week.indexOf(row.day) : -1;
  if (!row || col < 0) return null;
  const span = week.filter((d) => d >= row.day && d <= row.last).length;
  const taken = new Set(drawn.filter((b) => b.col < col + span && col < b.col + b.span).map((b) => b.lane));
  const free = Array.from({ length: MONTH_LINES }, (_, i) => i).find((i) => !taken.has(i)) ?? MONTH_LINES - 1;
  return { gridColumn: `${col + 2} / span ${span}`, gridRow: `${free + 2} / span 2` };
}

/**
 * One week's row. **Its parts are in the order a keyboard reads them**: the week, then day by day its
 * number, what starts on it and how many more; the grid places each, so the order is free.
 */
function WeekRow({ week, plan, ...p }: Omit<MonthProps, "days" | "weeks"> & { week: string[]; plan: WeekPlan }) {
  const row = placeWeek(p.things, week);
  const typing = typedAt(useEventRows()?.row, week, row.drawn);
  return (
    <div className="dag-cal-week" role="row" style={{ "--lines": MONTH_LINES } as CSSProperties}>
      <WeekCell plan={plan} now={p.now} onWeek={p.onWeek} />
      {typing ? <EventRow place="month" style={typing} /> : null}
      {week.map((day, i) => (
        <Fragment key={day}>
          <div
            role="gridcell"
            className="dag-cal-day"
            data-dag-cal-day={day}
            data-today={day === p.now.today ? "" : undefined}
            data-other={day.slice(0, 7) !== p.month ? "" : undefined}
            style={{ gridColumn: i + 2 }}
          >
            <DayNumber day={day} today={p.now.today} onDay={p.onDay} />
          </div>
          {row.drawn
            .filter((b) => b.col === i)
            .map((b) => (
              <Thing
                key={b.item.key}
                thing={b.item}
                place={{
                  style: { gridColumn: `${b.col + 2} / span ${b.span}`, gridRow: b.lane + 2 },
                  before: b.before,
                  after: b.after,
                }}
                today={p.now.today}
                draw={p.draw}
                onOpen={p.onOpen}
              />
            ))}
          {row.more[i] ? (
            <button
              type="button"
              className="dag-cal-more"
              data-dag-cal-more={day}
              aria-label={`${row.more[i]} more: open ${dayWords(day)}`}
              style={{ gridColumn: i + 2, gridRow: MONTH_LINES + 2 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => p.onDay(day)}
            >
              {row.more[i]} more
            </button>
          ) : null}
        </Fragment>
      ))}
    </div>
  );
}

/** The month's grid: the days' names, then a row for each week, the week itself first. */
export function MonthGrid({
  gridRef,
  onPointerDown,
  days,
  weeks,
  ...p
}: MonthProps & {
  gridRef: Ref<HTMLDivElement>;
  /** The drag across days that draws a new event; absent while the app is locked. */
  onPointerDown?: React.PointerEventHandler<HTMLDivElement>;
}) {
  return (
    <div
      className="dag-cal-month"
      ref={gridRef}
      role="grid"
      aria-label="Month"
      style={{ "--weeks": weeks.length } as CSSProperties}
      onPointerDown={onPointerDown}
    >
      <div className="dag-cal-names" role="row">
        <div role="columnheader" aria-label="Week" />
        {days.slice(0, 7).map((d) => (
          <div key={d} role="columnheader" className="dag-cal-names__day">
            {WEEKDAY.format(calendarDate(d))}
          </div>
        ))}
      </div>
      {weeks.map((plan, i) => (
        <WeekRow key={plan.week} week={days.slice(i * 7, i * 7 + 7)} plan={plan} {...p} />
      ))}
    </div>
  );
}

/** What a phone's day says to a screen reader: how many events and marks its signs stand for. */
function signWords(things: readonly MonthThing[]): string {
  const marks = things.filter(isMark).length;
  const events = things.length - marks;
  const some = (n: number, word: string) => (n ? `, ${n} ${word}${n === 1 ? "" : "s"}` : "");
  return `${some(events, "event")}${some(marks, "mark")}` || ", nothing fixed";
}

/**
 * A month on a phone: a week is 390px, so a name has no room in a day. Each day is its number and a
 * sign for each thing it holds — **a dot an event, a square a mark** — and a tap lists the day under
 * the grid, where every name has the whole width and wraps; then how many notes were made that day,
 * which opens their list, and **the day's week in one line**, which opens it. The day starts as the
 * one the page is around — the address's `date`, which is today when it has none — or the month's
 * first when that is another month.
 */
export function DotMonth({
  days,
  weeks,
  around,
  notes,
  ...p
}: MonthProps & {
  around: string;
  /** The notes of the days, as Display shows them. */
  notes: CalItem[];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const rows = useEventRows();
  const typing = rows?.row?.day;
  /* A row opened on a day is that day chosen, and stays chosen once the row is gone. */
  useEffect(() => {
    if (typing) setPicked(typing);
  }, [typing]);
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const on = picked && picked >= first && picked <= last ? picked : around.startsWith(p.month) ? around : `${p.month}-01`;
  const list = thingsOn(p.things, on);
  const made = notes.filter((n) => n.first === on);
  const plan = weeks.find((w) => w.first <= on && on <= w.last)!;
  const week = monthWeek(plan, p.now);
  const title = DAY_TITLE.format(calendarDate(on));
  return (
    <div className="dag-cal-dots" data-dag-cal-dots="">
      <div className="dag-cal-dots__grid" role="grid" aria-label="Month">
        {days.slice(0, 7).map((d) => (
          <div key={`n-${d}`} role="columnheader" className="dag-cal-dots__name">
            {WEEKDAY.format(calendarDate(d)).slice(0, 1)}
          </div>
        ))}
        {days.map((d) => (
          <button
            key={d}
            type="button"
            role="gridcell"
            className="dag-cal-dots__day"
            data-dag-cal-day={d}
            data-out={d.startsWith(p.month) ? undefined : ""}
            data-today={d === p.now.today ? "" : undefined}
            aria-current={d === p.now.today ? "date" : undefined}
            aria-selected={d === on}
            aria-label={`${dayWords(d)}${d === p.now.today ? ", today" : ""}${signWords(thingsOn(p.things, d))}`}
            onClick={() => setPicked(d)}
          >
            <span className="dag-cal-dots__num">{Number(d.slice(8))}</span>
            <span className="dag-cal-dots__marks" aria-hidden="true">
              {daySigns(p.things, d).map((sign, i) => (
                <i key={i} data-sign={sign} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <section
        className="dag-cal-dots__list"
        aria-label={title}
        data-dag-cal-dots-list={on}
        onClick={(e) => {
          if (!(e.target as Element).closest("a, button, summary, [role=note], .dag-cal-add")) rows?.open(on);
        }}
      >
        <h2 className="dag-cal-dots__head">
          <button type="button" className="dag-cal-dots__open" data-dag-cal-day-open={on} onClick={() => p.onDay(on)}>
            {title}
          </button>
          {on === p.now.today ? <span className="dag-voice-fact">Today</span> : null}
        </h2>
        {list.map((thing) => (
          <Thing key={thing.key} thing={thing} today={p.now.today} draw={p.draw} onOpen={p.onOpen} />
        ))}
        {typing === on ? <EventRow place="list" /> : null}
        {made.length ? (
          <details key={on} className="dag-cal-dots__notes" data-dag-cal-dots-notes={made.length}>
            <summary>
              {made.length} {made.length === 1 ? "note" : "notes"} made
            </summary>
            {made.map((item) => (
              <Fragment key={item.name}>{p.draw({ item })}</Fragment>
            ))}
          </details>
        ) : null}
        {!list.length && !made.length && typing !== on ? <p className="dag-cal-dots__none">Nothing on this day.</p> : null}
        <button
          type="button"
          className="dag-cal-dots__week"
          data-dag-cal-week={week.first}
          data-when={week.when}
          onClick={() => p.onWeek(week.first)}
        >
          <span>{weekName(plan, week.when, p.now.today)}</span>
          <span className="dag-voice-fact">
            {weekHolds(week)}
            {week.when !== "past" && plan.noDay.length ? `, ${plan.noDay.length} with no day` : ""}
          </span>
        </button>
      </section>
    </div>
  );
}
