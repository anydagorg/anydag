import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";

import {
  hoursNeeded,
  isOver,
  type Kept,
  nowOn,
  stackDay,
  stripOf,
  stripRows,
  STRIP_LINES,
  type HourSpan,
  type StripEntry,
} from "@/calendar/hours";
import { calendarDate, dayWords, type CalItem } from "@/calendar/model";
import type { DayHolds } from "@/calendar/range";
import { withVault } from "@/vault/current";

import { useCardOpener } from "./cardPress";
import { projectHand } from "./calendarHand";
import { useHoursAdd } from "./CalendarHoursAdd";
import { EventRow, useEventRows } from "./EventRow";

/**
 * The Hours layout of a day and a week (#743; decisions C3.2, C4.0, C4.1 and C4.2). **The grid draws
 * the hours the range needs and fits them to the window: it does not scroll and has no setting.**
 * Above it, a week's headings — each opens its day — and a strip of each day's marks and picked
 * tasks; in a day the strip holds the marks alone, the tasks being at the side. The line of now is on
 * today's column only. On a phone a week in hours is one day in hours, with the week's days above it
 * to pick which.
 *
 * Every number is `src/calendar/hours.ts`'s: this file measures one thing, how tall the grid is, to
 * say how long one line of a name is in minutes. A press on an item opens it, and its menu is the
 * calendar's; empty time makes an event (#746, `CalendarHoursAdd.tsx`; the strip opens an all-day
 * row), and nothing is moved by a drag yet (#747).
 */

/** One line of a name in the grid, in pixels: the block's line height, with a hair between two blocks. */
const LINE_PX = 18;
/** The line height of a block's words, which the stylesheet sets. */
const TEXT_PX = 16;
/** What one line is in minutes before the grid has a height to measure: a window of about 600px over 09:00 to 18:00. */
const LINE_UNMEASURED = 20;

/* Days are calendar squares (`calendarDate`), read in UTC whatever zone the page shows times in. */
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });

/** What the page draws one item with: its own link or outside note, with its press, its menu and its tooltip. */
export interface HoursItem {
  item: CalItem;
  style?: CSSProperties;
  before?: boolean;
  after?: boolean;
  /** Leave its place out: a week's column has no room for it; a day shows it when it has. */
  short?: boolean;
  /** An event that is over, drawn quiet. */
  over?: boolean;
  /** A mark in the strip, drawn outlined. */
  mark?: boolean;
  /** The word before its title: what kind of mark it is. */
  lead?: ReactNode;
  /** A block in the grid: the lines of words nothing drawn over it covers, at least one. */
  lines?: number;
}

interface Drawing {
  today: string;
  /** The moment it is drawn at, for what is over and the line of now. */
  now: number;
  /** Whether a week is drawn, whose columns have no room for an event's place. */
  week: boolean;
  draw(item: HoursItem): ReactNode;
  onOpen(name: string): void;
}

/** The grid's height as it is drawn, which the window decides and the stylesheet gives it. */
function useHeight(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setHeight(el.clientHeight);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, height];
}

const hour = (h: number): string => `${String(h).padStart(2, "0")}:00`;

export function CalendarHours({
  days,
  pick,
  today,
  holds,
  items,
  kept,
  draw,
  onOpen,
  onDay,
}: {
  /** The days drawn: a day, a week's seven — or, on a phone, the one of them being looked at. */
  days: string[];
  /** A week on a phone: its seven days, a press showing one. */
  pick?: { days: string[]; onShow(day: string): void };
  today: string;
  /** What the range holds, day by day (`calendarDays`). */
  holds: readonly DayHolds[];
  /** The items Display shows, of which the grid takes the timed ones. */
  items: readonly CalItem[];
  kept: Kept;
  draw(item: HoursItem): ReactNode;
  onOpen(name: string): void;
  /** A heading opens its day (C3.0). */
  onDay(day: string): void;
}) {
  const span = hoursNeeded(items, days);
  const [body, height] = useHeight();
  const week = days.length > 1;
  const drawing: Drawing = { today, now: Date.now(), week, draw, onOpen };
  const entries = stripOf(
    holds.filter((d) => days.includes(d.day)),
    kept,
  );
  /* A day's picked tasks are at its side (C4.0), so its strip is its marks, and none is no strip. */
  const marks = entries.filter((e) => e.mark);
  const row = useEventRows()?.row;
  /* A day's strip holds its marks, and the row typed with no time drawn (#746). */
  const typing = !week && row?.day === days[0] && !row.at;
  const hours = Array.from({ length: span.to - span.from + 1 }, (_, i) => span.from + i);
  return (
    <div
      className="dag-cal-hrs"
      style={{ "--days": days.length } as CSSProperties}
      data-dag-cal-hrs=""
      data-dag-cal-hrs-from={span.from}
      data-dag-cal-hrs-to={span.to}
    >
      {pick ? <DayPick pick={pick} shown={days[0]!} today={today} /> : null}
      {week ? (
        <>
          <Headings days={days} today={today} onDay={onDay} />
          <WeekStrip days={days} entries={entries} drawing={drawing} onDay={onDay} />
        </>
      ) : marks.length || typing ? (
        <div className="dag-cal-hrs__marks" data-dag-cal-hrs-strip="">
          {marks.map((e) => (
            <Entry key={e.key} entry={e} drawing={drawing} />
          ))}
          {typing ? <EventRow place="strip" /> : null}
        </div>
      ) : null}
      <div className="dag-cal-hrs__body" ref={body} style={{ "--hours": span.to - span.from } as CSSProperties}>
        <div className="dag-cal-hrs__gutter" aria-hidden="true">
          {hours.map((h) => (
            <span
              key={h}
              className="dag-cal-hrs__hour"
              data-edge={h === span.from ? "first" : h === span.to ? "last" : undefined}
              style={{ "--top": ((h - span.from) / (span.to - span.from)) * 100 } as CSSProperties}
            >
              {hour(h)}
            </span>
          ))}
        </div>
        {days.map((d) => (
          <Column key={d} day={d} items={items} span={span} height={height} drawing={drawing} />
        ))}
      </div>
    </div>
  );
}

/** A week's headings: each its weekday and number, today's in a filled disc, a past one quiet; a press opens the day. */
function Headings({ days, today, onDay }: { days: string[]; today: string; onDay(day: string): void }) {
  return (
    <div className="dag-cal-hrs__head">
      <span aria-hidden="true" />
      {days.map((d) => (
        <DayButton key={d} day={d} today={today} label="Open" onPress={onDay} hook={{ "data-dag-cal-day-open": d }} />
      ))}
    </div>
  );
}

/** A week on a phone is one day in hours: its seven days stand above, the one shown marked, a press showing another. */
function DayPick({ pick, shown, today }: { pick: { days: string[]; onShow(day: string): void }; shown: string; today: string }) {
  return (
    <div className="dag-cal-hrs__pick" role="group" aria-label="The day shown">
      {pick.days.map((d) => (
        <DayButton
          key={d}
          day={d}
          today={today}
          label="Show"
          pressed={d === shown}
          onPress={pick.onShow}
          hook={{ "data-dag-cal-hrs-pick": d }}
        />
      ))}
    </div>
  );
}

function DayButton({
  day,
  today,
  label,
  pressed,
  onPress,
  hook,
}: {
  day: string;
  today: string;
  label: string;
  pressed?: boolean;
  onPress(day: string): void;
  hook: Record<`data-${string}`, string>;
}) {
  return (
    <button
      type="button"
      className="dag-cal-hrs__day"
      {...hook}
      data-today={day === today ? "" : undefined}
      data-past={day < today ? "" : undefined}
      aria-current={day === today ? "date" : undefined}
      aria-pressed={pressed}
      aria-label={`${label} ${dayWords(day)}${day === today ? ", today" : ""}`}
      onClick={() => onPress(day)}
    >
      <span>{WEEKDAY.format(calendarDate(day))}</span>
      <span className="dag-cal-hrs__n">{Number(day.slice(8, 10))}</span>
    </button>
  );
}

/** A week's strip: marks and picked tasks in lines across the days, and past the last line how many more. */
function WeekStrip({
  days,
  entries,
  drawing,
  onDay,
}: {
  days: string[];
  entries: StripEntry[];
  drawing: Drawing;
  onDay(day: string): void;
}) {
  const { bars, more, lines } = stripRows(entries, days);
  const rows = useEventRows();
  const row = rows?.row;
  /* The row typed with no time drawn stands under the strip's lines, in its day (#746). */
  const typing = row && !row.at ? days.indexOf(row.day) : -1;
  const taken = Math.max(1, lines);
  return (
    <div
      className="dag-cal-hrs__strip"
      data-dag-cal-hrs-strip=""
      style={{ "--lines": typing < 0 ? taken : taken + 2 } as CSSProperties}
    >
      <span className="dag-cal-hrs__corner" aria-hidden="true" />
      {days.map((d, i) => (
        <span
          key={d}
          className="dag-cal-hrs__cell"
          data-dag-cal-hrs-cell={d}
          style={{ gridColumn: i + 2 }}
          onClick={() => rows?.open(d)}
        />
      ))}
      {/* By day, then by line, so Tab reads the strip a day at a time. */}
      {[...bars]
        .sort((a, b) => a.col - b.col || a.lane - b.lane)
        .map((b) => (
          <Entry
            key={b.item.key}
            entry={b.item}
            drawing={drawing}
            before={b.before}
            after={b.after}
            style={{ gridColumn: `${b.col + 2} / span ${b.span}`, gridRow: b.lane + 1 }}
          />
        ))}
      {typing < 0 ? null : <EventRow place="strip" style={{ gridColumn: typing + 2, gridRow: `${taken + 1} / span 2` }} />}
      {more.map((n, i) =>
        n ? (
          <button
            key={days[i]}
            type="button"
            className="dag-cal-more"
            data-dag-cal-hrs-more={days[i]}
            aria-label={`${n} more on ${dayWords(days[i]!)}: open the day`}
            style={{ gridColumn: i + 2, gridRow: STRIP_LINES }}
            onClick={() => onDay(days[i]!)}
          >
            {n} more
          </button>
        ) : null,
      )}
    </div>
  );
}

/**
 * One thing in the strip. A mark is outlined and says its kind in a word, *Overdue* — the one heavy
 * word — in the place of *Due* once a deadline has passed; a picked task carries its state mark.
 */
function Entry({
  entry,
  drawing,
  style,
  before,
  after,
}: {
  entry: StripEntry;
  drawing: Drawing;
  style?: CSSProperties;
  before?: boolean;
  after?: boolean;
}) {
  const word = entry.overdue ? "Overdue" : entry.word;
  const lead = word ? (
    <span className="dag-cal-hrs__word" data-overdue={entry.overdue ? "" : undefined}>
      {word}
    </span>
  ) : null;
  const card = useCardOpener(
    entry.project
      ? {
          kind: "project",
          name: entry.project.name,
          mark: entry.word === "Milestone" ? "milestone" : "target",
          ...(entry.project.milestone ? { milestone: entry.project.milestone } : {}),
          day: entry.first,
        }
      : null,
  );
  if (entry.project) {
    const { name, title, milestone } = entry.project;
    return (
      <a
        className="dag-calendar__item"
        href={withVault(`?note=${encodeURIComponent(name)}`)}
        data-dag-cal-project-mark={name}
        {...card.hooks}
        data-dag-cal-hand={projectHand(name, milestone)}
        data-dag-cal-first={entry.first}
        data-dag-cal-last={entry.last}
        draggable={false}
        data-mark=""
        data-before={before ? "" : undefined}
        data-after={after ? "" : undefined}
        style={style}
        title={`${word} ${title}`}
        onClick={(e: ReactMouseEvent) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          if (card.open) return card.open(e.currentTarget, e.detail === 0);
          drawing.onOpen(name);
        }}
      >
        {lead}
        <span className="dag-calendar__name">{title}</span>
      </a>
    );
  }
  return drawing.draw({
    item: entry.item,
    style,
    before,
    after,
    short: drawing.week,
    over: isOver(entry.item, drawing.today, drawing.now),
    mark: entry.mark,
    lead,
  });
}

/** One day's hours: its timed events, stacked where they overlap, and on today the line of now. */
function Column({
  day,
  items,
  span,
  height,
  drawing,
}: {
  day: string;
  items: readonly CalItem[];
  span: HourSpan;
  height: number;
  drawing: Drawing;
}) {
  const minutes = (span.to - span.from) * 60;
  const px = height / minutes;
  const line = height ? Math.ceil(LINE_PX / px) : LINE_UNMEASURED;
  const now = nowOn(day, drawing.today, drawing.now, span);
  const adding = useHoursAdd(day, span);
  return (
    <div
      className="dag-cal-hrs__column"
      role="group"
      aria-label={dayWords(day)}
      data-dag-cal-hrs-column={day}
      /* One day has no heading to hold the focus: its column does, for the keys' sake (#747). */
      data-dag-cal-anchor={drawing.week ? undefined : day}
      tabIndex={drawing.week ? undefined : -1}
      {...adding.press}
    >
      {stackDay(items, day, span, line).map((p) => {
        /* As many lines of words as are left uncovered above the next block, at least one. */
        const lines = Math.max(1, Math.floor((p.room * (height ? px : 1)) / TEXT_PX));
        return (
          <Fragment key={`${p.item.name}@${p.item.occurrence ?? p.item.at!.start}`}>
            {drawing.draw({
              item: p.item,
              before: p.before,
              after: p.after,
              short: drawing.week,
              over: isOver(p.item, drawing.today, drawing.now),
              lines,
              style: {
                "--top": (p.top / minutes) * 100,
                "--len": (p.length / minutes) * 100,
                "--depth": p.depth,
                "--col": p.col,
                "--of": p.of,
                "--lines": lines,
              } as CSSProperties,
            })}
          </Fragment>
        );
      })}
      {now === null ? null : (
        <div
          className="dag-cal-hrs__now"
          data-dag-cal-hrs-now={day}
          style={{ "--top": (now / minutes) * 100 } as CSSProperties}
          aria-hidden="true"
        />
      )}
      {adding.drawn}
    </div>
  );
}
