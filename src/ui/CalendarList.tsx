import { Repeat } from "lucide-react";
import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

import {
  dayList,
  emptyWords,
  notesWords,
  weekShape,
  type DayList,
  type Entry,
  type ListAsk,
  type WeekShape,
} from "@/calendar/list";
import { calendarDate } from "@/calendar/model";
import type { DayHolds } from "@/calendar/range";
import { STATE_LABEL } from "@/note/task";

import { itemHand, projectHand } from "./calendarHand";
import { cardButton, hrefOf, itemWords, menuAsked, openingClick, outsideWords, useDayRange, type AskMenu } from "./calendarItem";
import { useCardOpener, type CardTarget } from "./cardPress";
import { EventRow, useEventRows } from "./EventRow";
import { TaskGlyph } from "./TaskGlyph";

/**
 * A week and a day as lists (#742; decisions C3.1, C4.0 and C4.1): what each day holds, in its
 * order — marks, events by time, a hairline, tasks, the notes' count. What a row says is worked out
 * in `src/calendar/list.ts`; here it is drawn, in one of three shapes:
 *
 * - **columns** — a week side by side, a row taking the lines its name needs;
 * - **bands** — a week as its days down the page, where seven columns would be too narrow to read,
 *   opening at today with the earlier days above;
 * - **day** — one day in a reading column: time, name, and one fact at the right.
 *
 * A row is a link to what it names, pressed for its card (#745) — a note's for the note; an event
 * from another calendar is no link, only its card. A press on the empty
 * part of a day opens the event's row in it (#746, `EventRow.tsx`), and a drag across days one over
 * them, as over a month's cells; a finger scrolls, and a tap opens it.
 */

type Shape = WeekShape | "day";

interface RowProps {
  entry: Entry;
  onOpen(name: string): void;
  onMenu: AskMenu;
}

const LONG_WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" });
const SHORT_WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });
const LONG_MONTH = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" });

/** A day as its heading's button names it: *Monday 9 December*. */
const longDay = (day: string): string =>
  `${LONG_WEEKDAY.format(calendarDate(day))} ${Number(day.slice(8, 10))} ${LONG_MONTH.format(calendarDate(day))}`;

/** A press on a row or a button inside a day is never the start of a range, nor a tap on the day. */
const own = {
  onPointerDown: (e: ReactPointerEvent) => e.stopPropagation(),
};

/** What a row holds: what it leads with, its name, and its fact. */
function RowWords({ entry }: { entry: Entry }) {
  return (
    <>
      <span className="dag-cal-row__lead">
        {entry.word ? <span className="dag-cal-row__word">{entry.word}</span> : null}
        {entry.time ? <span className="dag-cal-row__time">{entry.time}</span> : null}
        {entry.state ? (
          /* The glyph is drawn without words; here the state is part of what the row is called. */
          <span
            className="dag-cal-row__state"
            role="img"
            aria-label={STATE_LABEL[entry.state]}
            data-dag-cal-finish={entry.item.task ? "" : undefined}
          >
            <TaskGlyph state={entry.state} size={14} />
          </span>
        ) : null}
      </span>{" "}
      <span className="dag-cal-row__name">
        {entry.number ? <span className="dag-cal-row__number">{entry.number} </span> : null}
        {entry.name}
        {entry.item.occurrence ? <Repeat className="dag-cal-row__repeat" size={12} strokeWidth={2} aria-hidden="true" /> : null}
      </span>{" "}
      {entry.fact ? (
        <span
          className="dag-cal-row__fact"
          data-overdue={entry.overdue ? "" : undefined}
          data-dag-cal-kept-said={entry.said ? "" : undefined}
          data-dag-cal-place={entry.fact === entry.item.event?.where ? "" : undefined}
        >
          {entry.fact}
        </span>
      ) : null}
    </>
  );
}

/** What a row's card is for (#745): its thing, or a project's mark. */
const targetOf = (entry: Entry): CardTarget =>
  entry.kind === "project"
    ? {
        kind: "project",
        name: entry.item.name,
        mark: entry.milestone === undefined ? "target" : "milestone",
        ...(entry.milestone === undefined ? {} : { milestone: entry.milestone }),
        day: entry.item.first,
      }
    : { kind: "item", item: entry.item };

/** What a row is on the page (#747): the word a drag and a key find it by. */
const handOf = (entry: Entry): string =>
  entry.kind === "project" ? projectHand(entry.item.name, entry.milestone) : itemHand(entry.item);

/** The attributes every row carries, whatever it opens. */
const rowHooks = (entry: Entry) => ({
  className: "dag-cal-row",
  "data-dag-cal-item": entry.item.name,
  "data-dag-cal-hand": handOf(entry),
  "data-dag-cal-first": entry.item.first,
  "data-dag-cal-last": entry.item.last,
  "data-dag-cal-occurrence": entry.item.occurrence,
  "data-dag-cal-as": entry.item.as,
  "data-dag-cal-kept": entry.item.kept?.state,
  "data-dag-cal-mark": entry.word ? "" : undefined,
  "data-kind": entry.kind,
  "data-done": entry.item.task && entry.state && entry.quiet ? "" : undefined,
  "data-quiet": entry.quiet ? "" : undefined,
});

function Row({ entry, onOpen, onMenu }: RowProps) {
  const { item } = entry;
  const card = useCardOpener(targetOf(entry));
  if (item.outside) {
    /* Another calendar's event is no file: its words say which calendar and when that was read. */
    const words = outsideWords(item, item.outside);
    return (
      <li>
        <span
          {...rowHooks(entry)}
          {...card.hooks}
          data-outside=""
          role="button"
          tabIndex={0}
          title={words}
          aria-label={words}
          {...own}
          {...cardButton(card.open, menuAsked(item, onMenu))}
        >
          <RowWords entry={entry} />
        </span>
      </li>
    );
  }
  /* A project's date opens a card for the project, and offers no menu: its rows would trash the whole project. */
  const said = entry.kind === "project" ? `${entry.word} ${item.first}` : itemWords(item);
  const asked = entry.menu ? menuAsked(item, onMenu) : {};
  return (
    <li>
      <a
        {...rowHooks(entry)}
        {...card.hooks}
        href={hrefOf(item.name)}
        title={`${entry.name} — ${said}`}
        draggable={false}
        {...own}
        {...openingClick(item.name, onOpen, card.open)}
        {...asked}
      >
        <RowWords entry={entry} />
      </a>
    </li>
  );
}

function Rows({ rows, ...props }: { rows: readonly Entry[] } & Omit<RowProps, "entry">) {
  if (!rows.length) return null;
  return (
    <ul className="dag-cal-list__group">
      {rows.map((entry) => (
        <Row key={entry.key} entry={entry} {...props} />
      ))}
    </ul>
  );
}

/** The notes made on a day, behind their count (C2.3): a press unfolds them, and again folds them. */
function Notes({ rows, ...props }: { rows: readonly Entry[] } & Omit<RowProps, "entry">) {
  const [unfolded, setUnfolded] = useState(false);
  const id = useId();
  if (!rows.length) return null;
  return (
    <div className="dag-cal-list__notes">
      <button
        type="button"
        className="dag-cal-list__count dag-voice-fact"
        aria-expanded={unfolded}
        aria-controls={unfolded ? id : undefined}
        data-dag-cal-notes=""
        {...own}
        onClick={(e) => {
          e.stopPropagation();
          setUnfolded((v) => !v);
        }}
      >
        {notesWords(rows.length)}
      </button>
      {unfolded ? (
        <ul className="dag-cal-list__group" id={id}>
          {rows.map((entry) => (
            <Row key={entry.key} entry={entry} {...props} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** A day's heading, which opens the day: its weekday and its number, today's on a filled disc. */
function DayHead({ day, today, shape, onDay }: { day: string; today: string; shape: WeekShape; onDay(day: string): void }) {
  const isToday = day === today;
  return (
    <h2 className="dag-cal-list__head">
      <button
        type="button"
        className="dag-cal-list__open"
        data-dag-cal-day-open={day}
        aria-label={`Open ${longDay(day)}${isToday ? ", today" : ""}`}
        {...own}
        onClick={(e) => {
          e.stopPropagation();
          onDay(day);
        }}
      >
        <span className="dag-cal-list__weekday">{SHORT_WEEKDAY.format(calendarDate(day))}</span>
        <span className="dag-cal-list__n">{Number(day.slice(8, 10))}</span>
        {isToday && shape === "bands" ? <span className="dag-cal-list__today">Today</span> : null}
      </button>
    </h2>
  );
}

function Day({
  d,
  today,
  shape,
  onDay,
  onPress,
  onTap,
  ...props
}: Omit<RowProps, "entry"> & {
  d: DayList;
  today: string;
  shape: Shape;
  onDay(day: string): void;
  onPress(e: ReactPointerEvent): void;
  onTap(day: string, e: ReactMouseEvent): void;
}) {
  const typing = useEventRows()?.row?.day === d.day;
  const empty = !typing && !d.marks.length && !d.events.length && !d.tasks.length && !d.notes.length;
  return (
    <section
      className="dag-cal-list__day"
      data-dag-cal-day={d.day}
      /* One day has no heading to hold the focus: the day itself does, for the keys' sake (#747). */
      data-dag-cal-anchor={shape === "day" ? d.day : undefined}
      tabIndex={shape === "day" ? -1 : undefined}
      data-today={d.day === today ? "" : undefined}
      data-past={d.day < today ? "" : undefined}
      aria-label={longDay(d.day)}
      onPointerDown={onPress}
      onClick={(e) => onTap(d.day, e)}
    >
      {shape === "day" ? null : <DayHead day={d.day} today={today} shape={shape} onDay={onDay} />}
      <div className="dag-cal-list__rows">
        <Rows rows={d.marks} {...props} />
        <Rows rows={d.events} {...props} />
        {typing ? <EventRow place="list" /> : null}
        {d.events.length && d.tasks.length ? <hr className="dag-cal-list__rule" /> : null}
        <Rows rows={d.tasks} {...props} />
        {empty ? <p className="dag-cal-list__empty dag-voice-fact">{emptyWords(d.day, today)}</p> : null}
        <Notes rows={d.notes} {...props} />
      </div>
    </section>
  );
}

/** The shape a week takes in the room it has, measured before it is painted and again as it changes. */
function useShape(host: RefObject<HTMLElement | null>, view: "week" | "day"): Shape | null {
  const [week, setWeek] = useState<WeekShape | null>(null);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || view === "day") return;
    const measure = () => setWeek(weekShape(el.clientWidth));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [host, view]);
  return view === "day" ? "day" : week;
}

/**
 * A week down the page **opens at today**, the earlier days above it (C3.1). The room under the last
 * day is made up so that today reaches the top even when it is the week's last; it is held there as
 * the list arrives and the window changes, until the person scrolls or moves into it — from then on
 * the page is theirs. A week that does not hold today opens at its first day.
 */
function useOpensAtToday(
  host: RefObject<HTMLElement | null>,
  days: RefObject<HTMLElement | null>,
  tail: RefObject<HTMLElement | null>,
  shape: Shape | null,
  range: string,
) {
  const taken = useRef(false);
  const put = useRef(0);
  /* The height it was last put in: a scroll that comes with another is the window's, not the person's. */
  const room = useRef(0);
  const align = useCallback(() => {
    const el = host.current;
    const content = days.current;
    if (!el || !content) return;
    const today = shape === "bands" ? content.querySelector<HTMLElement>("[data-today]") : null;
    const top = today ? today.getBoundingClientRect().top - content.getBoundingClientRect().top : 0;
    if (tail.current)
      tail.current.style.height = today ? `${Math.max(0, el.clientHeight - (content.offsetHeight - top))}px` : "0";
    if (taken.current) return;
    el.scrollTop = top;
    put.current = el.scrollTop;
    room.current = el.clientHeight;
  }, [host, days, tail, shape]);
  /* Another week, another shape, or midnight: it opens afresh. */
  useLayoutEffect(() => {
    taken.current = false;
  }, [range, shape]);
  useLayoutEffect(align);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(align);
    for (const el of [host.current, days.current]) if (el) watch.observe(el);
    return () => watch.disconnect();
  }, [host, days, align]);
  return {
    onScroll: () => {
      const el = host.current;
      if (el && el.clientHeight === room.current && Math.abs(el.scrollTop - put.current) > 1) taken.current = true;
    },
    take: () => {
      taken.current = true;
    },
  };
}

export function CalendarList({
  view,
  days,
  ask,
  onOpen,
  onMenu,
  onAsk,
  onDay,
}: {
  view: "week" | "day";
  /** The days drawn, as the range answer holds them (`calendarDays`). */
  days: readonly DayHolds[];
  ask: ListAsk;
  onOpen(name: string): void;
  onMenu: AskMenu;
  /** An event asked for over days of the list. */
  onAsk(start: string, end: string | null): void;
  /** A day's heading was pressed. */
  onDay(day: string): void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const shape = useShape(host, view);
  const opened = useOpensAtToday(host, content, tail, shape, `${days[0]?.day}:${ask.today}`);
  const draw = useDayRange(host, (from, to) => onAsk(from, to === from ? null : to));
  /* A finger's press is left to scroll; what it was is remembered for the click that may follow. */
  const finger = useRef(false);
  const press = (e: ReactPointerEvent) => {
    finger.current = e.pointerType === "touch";
    if (!finger.current) draw(e);
  };
  const tap = (day: string, e: ReactMouseEvent) => {
    const empty = !(e.target as Element).closest("a, button, [role=button], [role=note]");
    if (finger.current && empty) onAsk(day, null);
    finger.current = false;
  };
  return (
    <div
      className="dag-cal-list"
      ref={host}
      data-dag-cal-list={shape ?? undefined}
      onScroll={opened.onScroll}
      onPointerDownCapture={opened.take}
      onFocus={opened.take}
    >
      <div className="dag-cal-list__days" ref={content}>
        {shape
          ? days.map((d) => (
              <Day
                key={d.day}
                d={dayList(d, ask)}
                today={ask.today}
                shape={shape}
                onOpen={onOpen}
                onMenu={onMenu}
                onDay={onDay}
                onPress={press}
                onTap={tap}
              />
            ))
          : null}
      </div>
      <div className="dag-cal-list__tail" ref={tail} aria-hidden="true" />
    </div>
  );
}
