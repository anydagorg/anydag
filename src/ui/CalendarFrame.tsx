import { Check, ChevronLeft, ChevronRight, ListTodo, Plus, X } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import type { BoardTree } from "@/board/useBoard";
import {
  CAL_KINDS,
  CAL_LABEL,
  LAYOUTS,
  LAYOUT_LABEL,
  VIEWS,
  addMonths,
  calendarDate,
  dayWords,
  momentWords,
  monthDays,
  rangeWords,
  startOfMonth,
  step,
  type CalKind,
  type CalLayout,
  type CalView,
  type LayoutRange,
} from "@/calendar/model";
import { MARK_WORD, type Picked } from "@/calendar/hours";
import type { PlanTask, RangeAnswer } from "@/calendar/range";
import type { CalItem } from "@/calendar/model";
import type { OutsideCalendar } from "@/calendar/outside";
import type { PlanNow } from "@/note/plan";
import type { Project } from "@/note/project";
import { finished } from "@/note/task";
import { withVault } from "@/vault/current";

import { askPage } from "./chrome";
import { Button, IconButton } from "./controls";
import { Dialog } from "./Dialog";
import { NO_PROJECT, type ProjectFilter } from "./projectFilter";
import type { TagFilter } from "./tagFilter";
import { TagSelect } from "./tags/TagFilter";
import { TaskGlyph } from "./TaskGlyph";
import { PlanMark, weekWords } from "./TaskPlan";
import { pickHand, sideHand } from "./calendarHand";
import { menuAsked, type AskMenu } from "./calendarItem";
import { goingWords } from "./weekModel";

/**
 * The Calendar's frame (#741; decisions C3.0, C4.0 and C4.3): what stands around a range, whatever is
 * drawn inside it.
 *
 * - **The header's place is the range** (`RangePlace`): *Fri 4 Dec*, *30 Nov to 6 Dec*, *December
 *   2026*, a press that opens a month to jump to a date — the small month that was beside the week,
 *   moved to where a date is asked for — then the two arrows and Today.
 * - **Three ranges, Day, Week and Month** (`RangeSwitch`): a switch, and on a phone a menu.
 * - **How the week is going** (`WeekGoing`): *5 of 9 done* and its bar, the week's `weekPlan` —
 *   the one function *This week* in Tasks counts with, so the two never disagree.
 * - **The plan's side** (`PlanSide`): the week's tasks with no day yet, *Pull from Todo* with how
 *   many wait, and at its foot what next week already holds, which opens next week. On a phone it is
 *   a sheet opened from the header (`PlanSheet`).
 * - **Display** (`CalendarDisplay`): each range's layout, then what is shown — the kinds, each other
 *   calendar by its name and when it was last read, a project and a tag.
 *
 * Nothing here draws a day; the ranges' insides are `Calendar.tsx`'s.
 */

/** Whether the window is a phone's — under 720px, where the chrome folds. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = matchMedia("(max-width: 719px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => matchMedia("(max-width: 719px)").matches,
  );
}

/** What each range is called in the switch and the menu. */
const VIEW_LABEL: Readonly<Record<CalView, string>> = { day: "Day", week: "Week", month: "Month" };

/* Days are calendar squares (`calendarDate`), read in UTC whatever zone the page shows times in. */
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });

/** Where the arrows go: the model's `step`, with a month landing on its first rather than on a 31st that is not there. */
const stepTo = (view: CalView, day: string, by: number): string => step(view, view === "month" ? startOfMonth(day) : day, by);

/* -- the header's place ----------------------------------------------------------------------- */

/**
 * The range where the page's name would be, and what moves it: the words, which open a month to
 * jump to a date; the two arrows; Today. On a phone Today goes to the views' row, beside the menu.
 */
export function RangePlace({
  view,
  day,
  first,
  last,
  today,
  weekStart,
  phone,
  onGo,
}: {
  view: CalView;
  day: string;
  first: string;
  last: string;
  today: string;
  weekStart: number;
  phone: boolean;
  onGo(next: { day: string | null }): void;
}) {
  const words = rangeWords(view, day, first, last, today.slice(0, 4));
  return (
    <span className="dag-calendar__move">
      <JumpTitle words={words} day={day} first={first} last={last} today={today} weekStart={weekStart} onGo={onGo} />
      <span className="dag-calendar__step">
        <IconButton size="sm" aria-label="Earlier" data-dag-calendar-prev="" onClick={() => onGo({ day: stepTo(view, day, -1) })}>
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" aria-label="Later" data-dag-calendar-next="" onClick={() => onGo({ day: stepTo(view, day, 1) })}>
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </span>
      {phone ? null : <TodayButton onGo={onGo} />}
    </span>
  );
}

export function TodayButton({ onGo }: { onGo(next: { day: null }): void }) {
  return (
    <Button
      variant="quiet"
      size="sm"
      className="dag-calendar__today"
      data-dag-calendar-today=""
      onClick={() => onGo({ day: null })}
    >
      Today
    </Button>
  );
}

/**
 * The range's words, a press that opens a month to jump to a date: a non-modal dialog under the
 * words, as the header's popovers are (`HeaderPopover`). Opening it puts the focus on the day the
 * page is on; Escape shuts it and gives the focus back; a press outside shuts it.
 */
function JumpTitle({
  words,
  day,
  first,
  last,
  today,
  weekStart,
  onGo,
}: {
  words: string;
  day: string;
  first: string;
  last: string;
  today: string;
  weekStart: number;
  onGo(next: { day: string }): void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);
  const shut = (back: boolean) => {
    setOpen(false);
    if (back) button.current?.focus();
  };
  const onKey = (e: ReactKeyboardEvent<HTMLSpanElement>) => {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    e.stopPropagation();
    shut(true);
  };
  return (
    <span className="dag-cal-jump" ref={box} onKeyDown={onKey}>
      {/* A plain button for the header's title's reason (DESIGN.md): words that go somewhere. */}
      <button
        ref={button}
        type="button"
        className="dag-toolbar__board dag-calendar__title"
        data-dag-calendar-title=""
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${words}: jump to a date`}
        title="Jump to a date"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="dag-toolbar__title">{words}</span>
      </button>
      {open ? (
        <JumpMonth
          id={id}
          day={day}
          first={first}
          last={last}
          today={today}
          weekStart={weekStart}
          onPick={(d) => {
            shut(true);
            onGo({ day: d });
          }}
        />
      ) : null}
    </span>
  );
}

/**
 * The month a date is jumped to from: the month the page is on, today marked, the days the range
 * shows marked, its own arrows that move it and nothing else, and a day that takes the page there.
 * The arrow keys move between its days. The weeks are `monthDays`, the month range's own, so *Weeks
 * start on* reaches it as it reaches the month.
 */
function JumpMonth({
  id,
  day,
  first,
  last,
  today,
  weekStart,
  onPick,
}: {
  id: string;
  day: string;
  first: string;
  last: string;
  today: string;
  weekStart: number;
  onPick(day: string): void;
}) {
  const [month, setMonth] = useState(() => startOfMonth(day));
  const grid = useRef<HTMLDivElement>(null);
  const days = monthDays(month, weekStart);
  const focusDay = (d: string) => grid.current?.querySelector<HTMLElement>(`[data-dag-cal-jump-day="${d}"]`)?.focus();
  /* The focus starts on the day the page is on: once, when the card opens. */
  const opened = useRef(day);
  useEffect(() => {
    grid.current?.querySelector<HTMLElement>(`[data-dag-cal-jump-day="${opened.current}"]`)?.focus();
  }, []);
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const at = (e.target as HTMLElement).dataset.dagCalJumpDay;
    if (!by || !at) return;
    e.preventDefault();
    const i = days.indexOf(at) + by;
    if (i >= 0 && i < days.length) focusDay(days[i]!);
  };
  return (
    <div id={id} className="dag-cal-jump__card" role="dialog" aria-label="Jump to a date" data-dag-cal-jump={month.slice(0, 7)}>
      <div className="dag-cal-jump__head">
        <h2 className="dag-cal-jump__title" data-dag-cal-jump-title="">
          {MONTH.format(calendarDate(month))}
        </h2>
        <IconButton
          size="sm"
          aria-label="Previous month"
          title="Previous month"
          data-dag-cal-jump-prev=""
          onClick={() => setMonth(addMonths(month, -1))}
        >
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
        <IconButton
          size="sm"
          aria-label="Next month"
          title="Next month"
          data-dag-cal-jump-next=""
          onClick={() => setMonth(addMonths(month, 1))}
        >
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </div>
      <div className="dag-cal-jump__grid" ref={grid} onKeyDown={onKey}>
        {days.slice(0, 7).map((d) => (
          <span key={`name-${d}`} className="dag-cal-jump__name" aria-hidden="true">
            {WEEKDAY.format(calendarDate(d)).slice(0, 2)}
          </span>
        ))}
        {days.map((d) => (
          <button
            key={d}
            type="button"
            className="dag-cal-jump__day"
            data-dag-cal-jump-day={d}
            data-out={d.slice(0, 7) === month.slice(0, 7) ? undefined : ""}
            data-today={d === today ? "" : undefined}
            data-in-view={d >= first && d <= last ? "" : undefined}
            aria-current={d === today ? "date" : undefined}
            aria-label={d === today ? `${dayWords(d)}, today` : dayWords(d)}
            onClick={() => onPick(d)}
          >
            {Number(d.slice(8, 10))}
          </button>
        ))}
      </div>
    </div>
  );
}

/* -- the switch, and how the week is going ---------------------------------------------------- */

/** Day, Week and Month: a switch, and on a phone a menu (C4.0). */
export function RangeSwitch({ view, phone, onGo }: { view: CalView; phone: boolean; onGo(next: { view: CalView }): void }) {
  if (phone)
    return (
      <select
        className="dag-select dag-calendar__range"
        aria-label="Range"
        data-dag-calendar-range=""
        value={view}
        onChange={(e) => onGo({ view: e.target.value as CalView })}
      >
        {VIEWS.map((v) => (
          <option key={v} value={v}>
            {VIEW_LABEL[v]}
          </option>
        ))}
      </select>
    );
  return (
    <div className="dag-calendar__views" role="radiogroup" aria-label="Range">
      {VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={view === v}
          className="dag-tasks__layout-choice"
          data-dag-calendar-view={v}
          onClick={() => onGo({ view: v })}
        >
          {VIEW_LABEL[v]}
        </button>
      ))}
    </div>
  );
}

/** One week's side, as the range answer holds it. */
type Side = NonNullable<RangeAnswer["week"]>;
type Next = NonNullable<RangeAnswer["next"]>;

/**
 * How the week is going (T5.4): *5 of 9 done* and its bar, the week's `planned` and `done` — what
 * `weekPlan` counts, which *This week* in Tasks counts with too. The bar is for the eye; the words
 * say it to a screen reader. A week with nothing planned says so.
 */
export function WeekGoing({ side, now }: { side: Side; now: PlanNow }) {
  const week = weekWords(side.week, now);
  const words = goingWords(side);
  return (
    <span
      className="dag-cal-going"
      data-dag-cal-going={`${side.done}/${side.planned}`}
      title={`${week}: ${side.done} of ${side.planned} planned tasks done`}
    >
      {side.planned ? <GoingBar done={side.done} planned={side.planned} /> : null}
      <span className="dag-cal-going__words dag-voice-fact">{words.count + words.done}</span>
    </span>
  );
}

/** The bar that repeats a week's *done of planned* for the eye: the header's, and a month's week's (#744). */
export function GoingBar({ done, planned }: { done: number; planned: number }) {
  return (
    <span className="dag-cal-going__bar" aria-hidden="true">
      <span className="dag-cal-going__fill" style={{ width: `${Math.round((done / planned) * 100)}%` }} />
    </span>
  );
}

/* -- the plan's side -------------------------------------------------------------------------- */

/** A day in next week, short: *Wed 9*. */
const shortDay = (day: string): string => `${WEEKDAY.format(calendarDate(day))} ${Number(day.slice(8, 10))}`;

/** A mark's day or days in next week: *Wed 9*, *Wed 9 to Fri 11*. */
const markDays = (first: string, last: string): string =>
  first === last ? shortDay(first) : `${shortDay(first)} to ${shortDay(last)}`;

interface PlanProps {
  side: Side;
  next: Next;
  now: PlanNow;
  /** Whether a task is in what Display shows: its project and its tag. */
  inScope(name: string): boolean;
  onOpen(name: string): void;
  /** A task's menu, at the pointer or under it (#747): its moves are the page's. */
  onMenu?: AskMenu;
  onGo(next: { view: CalView; day: string }): void;
  /** *Pull from Todo*: the Tasks module, on This week, where Todo is pulled. */
  onTasks(): void;
  /** A day's side in Hours (#743): what was picked for the day, above the week's, so the page is only time. */
  picked?: Picked;
}

/** A press on a link that a modifier or a middle button means for the browser: a new tab, a new window. */
export const forBrowser = (e: ReactMouseEvent): boolean => e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;

/**
 * The plan, beside a day or a week (C3.0, C4.3): the week's tasks with no day yet, each opening its
 * note; *Pull from Todo*, with how many wait there, which opens Tasks on This week; and at the foot
 * what next week already holds — its count of tasks and its marks — which opens next week. The tasks
 * listed are the ones Display's project and tag let through; the counts in the header are the week's.
 */
function PlanParts({ side, next, now, inScope, onOpen, onMenu, onGo, onTasks, picked }: PlanProps) {
  const rows = side.noDay.filter((t) => inScope(t.name));
  const thisWeek = weekWords(side.week, now);
  const open = (name: string) => (e: ReactMouseEvent) => {
    if (forBrowser(e)) return;
    e.preventDefault();
    onOpen(name);
  };
  return (
    <>
      {picked ? <PickedPart picked={picked} now={now} open={open} onMenu={onMenu} /> : null}
      <section className="dag-calside__part" data-dag-cal-side-noday={rows.length} aria-labelledby={`${side.week}-noday`}>
        <h2 id={`${side.week}-noday`} className="dag-calside__head dag-voice-label">
          {thisWeek}, no day yet
          <span className="dag-calside__count">{rows.length}</span>
        </h2>
        {rows.length ? (
          <ul className="dag-calside__list">
            {rows.map((t) => (
              <li key={t.name}>
                <a
                  className="dag-calside__task"
                  href={noteHref(t.name)}
                  data-dag-cal-side-task={t.name}
                  data-dag-cal-hand={sideHand(t.name)}
                  data-done={finished(t.task.state) ? "" : undefined}
                  draggable={false}
                  onClick={open(t.name)}
                  {...menuAsked(taskItem(t, side.first, side.last), onMenu)}
                >
                  <Finish state={t.task.state} />
                  <span className="dag-calside__name">{t.title}</span>
                  <PlanMark task={t.task} now={now} hook="data-dag-cal-side-plan" />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="dag-calside__none dag-voice-fact">Every task planned for it has a day.</p>
        )}
      </section>
      <button type="button" className="dag-calside__row" data-dag-cal-side-pull={side.waiting} onClick={() => onTasks()}>
        <ListTodo size={14} strokeWidth={2} aria-hidden="true" />
        <span className="dag-calside__name">Pull from Todo</span>
        <span className="dag-voice-fact">{side.waiting} waiting</span>
      </button>
      <button
        type="button"
        className="dag-calside__next"
        data-dag-cal-side-next={next.first}
        aria-label={`${weekWords(next.week, now)}: ${next.tasks} ${next.tasks === 1 ? "task" : "tasks"}, ${next.marks.length} fixed. Open it`}
        onClick={() => onGo({ view: "week", day: next.first })}
      >
        <span className="dag-calside__head dag-voice-label">{weekWords(next.week, now)}</span>
        <span className="dag-calside__fact dag-voice-fact" data-dag-cal-side-next-tasks={next.tasks}>
          {next.tasks} {next.tasks === 1 ? "task" : "tasks"}
        </span>
        {next.marks.map((m) => (
          <span key={`${m.kind}:${m.name}:${m.first}`} className="dag-calside__mark" data-dag-cal-side-mark={m.kind}>
            <span className="dag-calside__when dag-voice-fact">{markDays(m.first, m.last)}</span>
            <span className="dag-calside__name">
              {MARK_WORD[m.kind] ? <b>{MARK_WORD[m.kind]} </b> : null}
              {m.title}
            </span>
          </span>
        ))}
      </button>
    </>
  );
}

/** A task of the side as an item of the calendar, for its menu: the file and what it is called. */
const taskItem = (t: PlanTask, first: string, last: string, as?: "day"): CalItem => ({
  kind: "task",
  name: t.name,
  title: t.title,
  first,
  last,
  allDay: true,
  task: t.task,
  ...(as ? { as } : {}),
});

/** A task's state mark in the side: a press finishes it, as it does wherever the calendar draws one (#747). */
function Finish({ state }: { state: PlanTask["task"]["state"] }) {
  return (
    <span className="dag-calendar__finish" data-dag-cal-finish="" title={finished(state) ? "Reopen" : "Finish"}>
      <TaskGlyph state={state} size={12} />
    </span>
  );
}

/** How a note's link is pressed: here, unless a modifier or the middle button means the browser's own. */
type OpenOf = (name: string) => (e: ReactMouseEvent) => void;

const noteHref = (name: string) => withVault(`?note=${encodeURIComponent(name)}`);

/**
 * A day's side in Hours (#743; C4.0): the tasks picked for the day, a finished one keeping its row and
 * losing its weight (T5.0), and how many notes were made on it, a press that lists them (C2.3).
 */
function PickedPart({ picked, now, open, onMenu }: { picked: Picked; now: PlanNow; open: OpenOf; onMenu?: AskMenu }) {
  const [listed, setListed] = useState(false);
  const id = useId();
  const title = picked.day === now.today ? "Picked for today" : `Picked for ${dayWords(picked.day, now.today.slice(0, 4))}`;
  const count = picked.notes.length;
  return (
    <section className="dag-calside__part" data-dag-cal-side-day={picked.day} aria-labelledby={id}>
      <h2 id={id} className="dag-calside__head dag-voice-label">
        {title}
        <span className="dag-calside__count">{picked.tasks.length}</span>
      </h2>
      {picked.tasks.length ? (
        <ul className="dag-calside__list">
          {picked.tasks.map((t) => (
            <li key={t.name}>
              <a
                className="dag-calside__task"
                href={noteHref(t.name)}
                data-dag-cal-side-picked={t.name}
                data-dag-cal-hand={pickHand(t.name)}
                data-done={finished(t.task.state) ? "" : undefined}
                draggable={false}
                onClick={open(t.name)}
                {...menuAsked(taskItem(t, picked.day, picked.day, "day"), onMenu)}
              >
                <Finish state={t.task.state} />
                <span className="dag-calside__name">{t.title}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dag-calside__none dag-voice-fact">Nothing picked for it.</p>
      )}
      {count ? (
        <>
          <button
            type="button"
            className="dag-calside__row dag-calside__notes"
            data-dag-cal-side-notes={count}
            aria-expanded={listed}
            onClick={() => setListed((v) => !v)}
          >
            <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />
            <span className="dag-calside__name">
              {count} {count === 1 ? "note" : "notes"} made
            </span>
          </button>
          {listed ? (
            <ul className="dag-calside__list">
              {picked.notes.map((n) => (
                <li key={n.name}>
                  <a className="dag-calside__task" href={noteHref(n.name)} data-dag-cal-side-note={n.name} onClick={open(n.name)}>
                    <span className="dag-calside__name">{n.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** The plan's side beside a day or a week: a column at the start of the page. */
export function PlanSide(props: PlanProps) {
  return (
    <aside className="dag-calside" data-dag-cal-side="" aria-label="The plan">
      <PlanParts {...props} />
    </aside>
  );
}

/**
 * On a phone the plan is a sheet, opened from the header (C4.0): the button says how many tasks have
 * no day yet, and the sheet is the app's dialog frame, held at the foot of the window.
 */
export function PlanSheet(props: PlanProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const waiting = props.side.noDay.filter((t) => props.inScope(t.name)).length;
  /* The page behind a dialog is inert while it is open, so the focus goes back once it is gone. */
  const back = useRef(false);
  useEffect(() => {
    if (open || !back.current) return;
    back.current = false;
    button.current?.focus();
  }, [open]);
  const shut = () => {
    back.current = true;
    setOpen(false);
  };
  const go: PlanProps["onGo"] = (next) => {
    setOpen(false);
    props.onGo(next);
  };
  return (
    <>
      <Button
        ref={button}
        variant="quiet"
        size="sm"
        className="dag-calendar__plan"
        data-dag-cal-plan={waiting}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`The plan: ${waiting} with no day yet`}
        onClick={() => setOpen(true)}
      >
        Plan {waiting}
      </Button>
      {open ? (
        <Dialog
          onClose={shut}
          scrim={{ "data-dag-cal-sheet": "" }}
          className="dag-calside dag-calside--sheet"
          aria-label="The plan"
        >
          <div className="dag-calside__top">
            <h2 className="dag-calside__title">The plan</h2>
            <IconButton aria-label="Close the plan" data-dag-cal-sheet-close="" onClick={shut}>
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </IconButton>
          </div>
          <PlanParts
            {...props}
            onGo={go}
            onOpen={(name) => {
              setOpen(false);
              props.onOpen(name);
            }}
            onTasks={() => {
              setOpen(false);
              props.onTasks();
            }}
          />
        </Dialog>
      ) : null}
    </>
  );
}

/* -- Display ---------------------------------------------------------------------------------- */

/** The kinds' and the other calendars' row: a tick, a mark, its name and what it says beside it. */
function ShowRow({
  on,
  hook,
  mark,
  label,
  fact,
  onToggle,
}: {
  on: boolean;
  hook: Record<`data-${string}`, string>;
  mark?: ReactNode;
  label: string;
  fact?: string;
  onToggle(): void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-pressed={on}
      className="dag-calendar__kind"
      {...hook}
      onClick={onToggle}
    >
      <span className="dag-calendar__tick" aria-hidden="true">
        {on ? <Check size={12} strokeWidth={2.5} /> : null}
      </span>
      {mark}
      <span>{label}</span>
      {fact ? <span className="dag-calendar__kind-fact dag-voice-fact">{fact}</span> : null}
    </button>
  );
}

/** When another calendar was last read, as Display says it beside its name. */
const readWords = (c: OutsideCalendar): string =>
  c.read ? `${c.problem ? "Could not read; copy from" : "Read"} ${momentWords(c.read)}` : "Not read yet";

/**
 * What the calendar's Display holds (C4.0): **each range's layout**, *List* or *Hours*, the week's
 * and the day's each its own (C3.2); **what is shown** — the kinds, then each other calendar by its name and when it was last read,
 * whose switch hides its events and nothing else; a project; a tag; and *Add a calendar*, which opens
 * Settings where the other calendars are kept. The button was called *Show*; every page's view
 * options are *Display*.
 */
export function CalendarDisplay({
  layouts,
  onLayout,
  hidden,
  onHidden,
  calendars,
  outsideOff,
  onOutside,
  projects,
  scope,
  onScope,
  list,
  tagFilter,
  onTagFilter,
  kindMark,
}: {
  layouts: Readonly<Record<LayoutRange, CalLayout>>;
  onLayout(range: LayoutRange, layout: CalLayout): void;
  hidden: ReadonlySet<CalKind>;
  onHidden(kind: CalKind, hide: boolean): void;
  calendars: readonly OutsideCalendar[];
  outsideOff: ReadonlySet<string>;
  onOutside(id: string, off: boolean): void;
  projects: { name: string; project: Project; title: string }[];
  scope: ProjectFilter;
  onScope(next: ProjectFilter): void;
  list: BoardTree;
  tagFilter: TagFilter;
  onTagFilter(next: TagFilter): void;
  /** Each kind's mark, as the calendar draws it. */
  kindMark(kind: CalKind): ReactNode;
}) {
  /* The tags of what the calendar can draw: tasks, events and notes, whichever are on. */
  const tagged = useMemo(() => list.notes.filter((n) => list.tags[n]?.length), [list.notes, list.tags]);
  const scopeValue = scope.kind === "project" ? scope.name : scope.kind === "none" ? NO_PROJECT : "";
  return (
    <div className="dag-calendar__display">
      <p className="dag-calendar__show-head dag-voice-label">Layout</p>
      {(["week", "day"] as const).map((v) => (
        <div key={v} className="dag-calendar__layout" data-dag-calendar-layout={v}>
          <span>A {v}</span>
          <div className="dag-calendar__views" role="radiogroup" aria-label={`A ${v}'s layout`}>
            {LAYOUTS[v].map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={layouts[v] === l}
                className="dag-tasks__layout-choice"
                data-dag-calendar-layout-choice={l}
                onClick={() => onLayout(v, l)}
              >
                {LAYOUT_LABEL[l]}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="dag-calendar__show-head dag-voice-label">Shown</p>
      {CAL_KINDS.map((k) => (
        <ShowRow
          key={k}
          on={!hidden.has(k)}
          hook={{ "data-dag-calendar-kind": k }}
          mark={kindMark(k)}
          label={CAL_LABEL[k]}
          onToggle={() => onHidden(k, !hidden.has(k))}
        />
      ))}
      {calendars.map((c) => (
        <ShowRow
          key={c.id}
          on={!outsideOff.has(c.id)}
          hook={{ "data-dag-calendar-outside": c.id }}
          label={c.name}
          fact={readWords(c)}
          onToggle={() => onOutside(c.id, !outsideOff.has(c.id))}
        />
      ))}
      {projects.length || scope.kind !== "all" ? (
        <>
          <p className="dag-calendar__show-head dag-voice-label">Project</p>
          <select
            className="dag-select dag-tasks__project"
            aria-label="Show the calendar of"
            value={scopeValue}
            data-dag-calendar-project=""
            onChange={(e) => {
              const v = e.target.value;
              onScope(v === "" ? { kind: "all" } : v === NO_PROJECT ? { kind: "none" } : { kind: "project", name: v });
            }}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.name} value={p.name}>
                {p.project.state === "active" ? p.title : `${p.title} (${p.project.state})`}
              </option>
            ))}
            <option value={NO_PROJECT}>No project</option>
          </select>
        </>
      ) : null}
      {tagged.length || tagFilter.kind !== "all" ? (
        <>
          <p className="dag-calendar__show-head dag-voice-label">Tag</p>
          <TagSelect
            list={list}
            names={tagged}
            filter={tagFilter}
            onFilter={onTagFilter}
            label="Show the calendar tagged"
            hook={{ "data-dag-calendar-tag": "" }}
          />
        </>
      ) : null}
      <button
        type="button"
        className="dag-calendar__kind dag-calendar__add"
        data-dag-calendar-add=""
        onClick={() => askPage("settings", "calendars")}
      >
        <Plus size={14} strokeWidth={2} aria-hidden="true" />
        <span>Add a calendar…</span>
      </button>
    </div>
  );
}

/** What Display holds back, said on its button: the kinds off, the other calendars off, a project, a tag. */
export const heldBack = (hidden: ReadonlySet<CalKind>, outsideOff: number, scope: ProjectFilter, tag: TagFilter): number =>
  hidden.size + outsideOff + (scope.kind === "all" ? 0 : 1) + (tag.kind === "all" ? 0 : 1);
