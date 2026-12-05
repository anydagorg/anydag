import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  Lock,
  Plus,
  Repeat,
  Sun,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type DragEvent as ReactDragEvent,
  type ReactNode,
  type RefObject,
  useSyncExternalStore,
} from "react";

import { assertNever, blankEventText, createNote, setEvent, setOccurrence, setTask, type BoardTree } from "@/board/useBoard";
import {
  CAL_KINDS,
  CAL_LABEL,
  DAY_MINUTES,
  MAX_DAYS,
  VIEWS,
  addMonths,
  blocks,
  calendarDate,
  clock,
  clockOf,
  dayWords,
  daysBetween,
  daysFrom,
  fieldsOf,
  lanes,
  minutesAt,
  momentAt,
  momentWords,
  monthDays,
  placeEvent,
  rangeOf,
  asAllDay,
  asTimed,
  placeTask,
  shiftEvent,
  shiftTask,
  snapMinute,
  startOfMonth,
  taskEdge,
  withEdge,
  withAllDay,
  withEnd,
  withStart,
  step,
  repeatWords,
  whenWords,
  type Bar,
  type CalItem,
  type CalKind,
  type CalView,
  type OutsideItem,
} from "@/calendar/model";
import { itemsOfDays } from "@/calendar/bridge";
import { calendarDays } from "@/calendar/range";
import { PROBLEM_WORDS, addCalendar, type OutsideCalendar } from "@/calendar/outside";
import { followOutside, keepOutside, useTies } from "@/calendar/useKept";
import { useOutside } from "@/calendar/useOutside";
import { menuKey, menuWithin } from "@/calendar/menu";
import { useZone } from "@/calendar/usePrefs";
import { dayOf, momentOf, timeOf, type NoteEvent } from "@/note/event";
import { seriesMoved } from "@/note/series";
import { currentZone, wallOf, zoneName } from "@/note/zone";
import { folderOf, memberOf, withJoin, type Project } from "@/note/project";
import { finished, titleStem, type Task, type TaskChange } from "@/note/task";
import { LOCK_HINT, refuseLocked, setLocked } from "@/settings/lock";
import { withVault } from "@/vault/current";

import { startDrag } from "./pointerDrag";
import { TaskGlyph } from "./TaskGlyph";
import { Button, IconButton, Switch } from "./controls";
import { DisplayPopover } from "./HeaderPopover";
import type { PageHeader } from "./Toolbar";
import { NO_PROJECT, type ProjectFilter } from "./projectFilter";
import { tagMatches, type TagFilter } from "./tagFilter";
import { TagSelect } from "./tags/TagFilter";
import { useProjects } from "./taskMenus";
import { middle, type NewTab } from "./tabs/intent";
import { Toast } from "./Toast";

/**
 * The Calendar page: tasks, events and notes on one timeline, as a
 * month, a week (down its columns, or as rows with the hours across), or a run of days — `?calendar=1`.
 *
 * Nothing here is a copy of anything. The items are `/__board/list`'s `tasks`, `events` and
 * `created`, kept current by the change feed, placed by `src/calendar/model.ts` in the viewer's zone;
 * a click on one opens its note; and the one thing the page writes is a new event, made the way the
 * Tasks page makes a task — a note named after what was typed, beside the project's note and with its
 * `project:` line when the page is showing one project (#719).
 *
 * **A drag on empty time makes an event**: in the hour grid a time, snapped to a quarter of an hour;
 * in the all-day row or a month's cell, days. The drag paints a ghost and nothing else, and a card
 * at the pointer then asks for its details — title, start and end, all day, description — with the
 * title ready to type, so Enter makes it.
 *
 * **A drag on an event or a task moves it**, keeping how long it is: by days in a month and
 * the all-day row, by quarter hours and days in the hour grid. A press that does not move is still a
 * click that opens it. A note does not move — its day is the store's, the day it was made, and no
 * line of its file says it. Escape during the drag puts it back; a finger scrolls, as it always did.
 *
 * **A week or a run of days keeps a small month beside it** (`MiniMonth`): the month the view is on,
 * today marked and the view's days tinted, a click that takes the view to a day, and arrows that move
 * the small month alone.
 */

/** How many lanes of bars a month's week shows before the rest are a count. */
const MONTH_LANES = 4;
/** How many lanes a week's all-day row shows before it says how many more. */
const ALLDAY_LANES = 3;
/** A drag in the hour grid lands on quarters of an hour; a click makes an hour on the half hour. */
const SNAP = 15;
const CLICK = 30;
/** Under this many minutes a block has room for one line, so its time and title share it. */
const SHORT_BLOCK = 45;
/** Where the hour grid opens, scrolled to: a working morning rather than midnight. */
const FIRST_HOUR = 7.5;

/** What each view is called in the switch. `Rows` is the week turned: a day to a row, its hours across. */
const VIEW_LABEL: Readonly<Record<CalView, string>> = { month: "Month", week: "Week", rows: "Rows", days: "Days" };

/* Days are calendar squares (`calendarDate`), read in UTC whatever zone the page shows times in. */
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const SHORT = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const SHORT_YEAR = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const DAY_TITLE = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** What a view is called at the top of the page: `October 2026`, or `Sep 28 – Oct 4, 2026`. */
function titleOf(view: CalView, day: string, first: string, last: string): string {
  if (view === "month") return MONTH.format(calendarDate(startOfMonth(day)));
  if (first === last) return SHORT_YEAR.format(calendarDate(first));
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${(sameYear ? SHORT : SHORT_YEAR).format(calendarDate(first))} – ${SHORT_YEAR.format(calendarDate(last))}`;
}

/** Where a click on an item goes: its note, in this tab's workspace, as a link a modifier can open in a tab. */
const hrefOf = (name: string) => withVault(`?note=${encodeURIComponent(name)}`);

/** What an item moved by this page is now, until the list says so too. */
interface Moved {
  task?: Task;
  event?: NoteEvent;
}
const sameTask = (a: Task | undefined, b: Task): boolean => !!a && a.state === b.state && a.due === b.due && a.start === b.start;
/** A task that is done or cancelled: drawn struck through. */
const isFinished = (task: Task | undefined): boolean => task !== undefined && finished(task.state);
const sameEvent = (a: NoteEvent | undefined, b: NoteEvent | undefined): boolean =>
  !!a && !!b && a.start === b.start && a.end === b.end;

/**
 * Whether an item moves when it is dragged: an event or a task's dates — never a note, whose day is
 * the store's, nor an event from another calendar, which is not this app's to change, nor a task's
 * pick for a day (#720), which is set where it is planned.
 */
const movable = (item: CalItem): boolean =>
  (item.kind === "event" && !item.outside && !tiedHere(item)) || (item.kind === "task" && item.as !== "day");

/**
 * Whether an item is a kept file whose outside event is there (#739): its time is that calendar's, so
 * it is not dragged here — when that event moves, the row offers to follow it instead.
 */
const tiedHere = (item: CalItem): boolean => item.kept !== undefined && item.kept.state !== "gone";

/** Which end of a bar or a block a press was on: its start (left, or top) or its end (right, or bottom). */
type Edge = "start" | "end";

/**
 * How a bar or a block is picked up: the press, what to call once it has become a drag — so the
 * click the release would send does not also open what was only being moved — and, when the press
 * was on one of its ends, which. `axis` says which way that end runs, so the cursor during a pull
 * follows the item rather than the cell it sits in.
 */
type Grab = (item: CalItem, e: ReactPointerEvent<HTMLElement>, dragged: () => void, edge?: Edge, axis?: "x" | "y") => void;

/** Open an item's menu at a point on the glass, having been asked by that item. */
type AskMenu = (item: CalItem, at: { x: number; y: number }, source: HTMLElement) => void;

/** What a right-click on a calendar item offers. */
type MenuAction = "open" | "new-tab" | "duplicate" | "trash" | "keep" | "follow";

/** An item's menu, open at the point it was asked for. */
interface OpenMenu {
  item: CalItem;
  at: { x: number; y: number };
}

/** What a drag writes: an event's two lines, or a task's dates. */
type Write = { event: { start: string; end: string | null } } | { task: Pick<TaskChange, "start" | "due"> };

/** A point on the glass. */
type At = { x: number; y: number };

/** What a drop hands the page: the item, what it becomes, and where it was let go. */
type OnWrite = (item: CalItem, next: Write, at?: At) => void;

/** The two answers a moved occurrence of a series is asked for (#736). */
type Scope = "this" | "all";

/** An occurrence dropped somewhere else, waiting for *this one* or *all*. */
interface Asking {
  item: CalItem;
  next: { start: string; end: string | null };
  at: At;
}

/**
 * What tells one occurrence of a series from another, where both are drawn: its date — and a task on
 * its day from the same task on its due date (#720).
 */
const itemKey = (item: CalItem): string =>
  `${item.kind}:${item.name}${item.occurrence ? `@${item.occurrence}` : ""}${item.as === "day" ? ":day" : ""}`;

/** A bar's or a block's item, and whether it is cut at either end of what is drawn. */
const cutOf = ({ item, before, after }: { item: CalItem; before: boolean; after: boolean }) => ({ item, before, after });

/** An event's lines as the list holds them: an absent end is no key. */
const asEvent = (e: { start: string; end: string | null }): NoteEvent => ({ start: e.start, ...(e.end ? { end: e.end } : {}) });

/** A task with a change applied, as the list will hold it: `null` takes a date away. */
function applied(task: Task, change: Pick<TaskChange, "start" | "due">): Task {
  const out: Task = { ...task };
  for (const k of ["start", "due"] as const) {
    if (!(k in change)) continue;
    const v = change[k];
    if (v) out[k] = v;
    else delete out[k];
  }
  return out;
}

/** Whether a write would change nothing — a drop back where it was picked up from. */
function idle(item: CalItem, next: Write): boolean {
  if ("event" in next)
    return !!item.event && next.event.start === item.event.start && (next.event.end ?? undefined) === item.event.end;
  return !!item.task && sameTask(applied(item.task, next.task), item.task);
}

/** A range somebody drew, waiting for its details. */
interface Making {
  start: string;
  end: string | null;
  /** Where the card goes, on the glass. */
  x: number;
  y: number;
}

/**
 * Where a new event goes while the page shows one project (#719): beside the project's note, and
 * the name its `project:` line says. Anywhere else, the top level and no project.
 */
function eventHome(
  scoped: string | null | undefined,
  titles: Readonly<Record<string, string>>,
): { into: string; called?: string } {
  if (!scoped) return { into: "" };
  return { into: folderOf(scoped), called: titles[scoped] ?? scoped.slice(scoped.lastIndexOf("/") + 1) };
}

/** The question a moved occurrence asks, while it is asked, and a refusal of its answer, while it is said. */
function ScopeAsk({ question }: { question: ReturnType<typeof useScope> }) {
  return (
    <>
      {question.asking ? (
        <ScopeMenu asking={question.asking} onPick={(answer) => void question.answer(answer)} onClose={question.cancel} />
      ) : null}
      {question.refused ? (
        <Toast
          icon={AlertCircle}
          tone="danger"
          role="alert"
          data-dag-calendar-refused=""
          title={question.refused}
          timeout={8000}
          onTimeout={question.unsay}
          onDismiss={question.unsay}
        >
          {question.refused}
        </Toast>
      ) : null}
    </>
  );
}

/**
 * The question a moved occurrence of a series asks (#736), and its answer. *All* moves the series'
 * one file as the occurrence was moved, and every occurrence follows — shown at once through
 * `settle`, as any move is; *this one* makes the occurrence a file of its own and skips its date in
 * the series: two writes the server makes, taking the first back if the second is refused. A refusal
 * is said in words (`refused`).
 */
function useScope(settle: (name: string, got: Moved | null) => void) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const ask = useCallback((item: CalItem, next: Asking["next"], at?: At) => {
    setAsking({ item, next, at: at ?? { x: innerWidth / 2, y: innerHeight / 2 } });
  }, []);
  const answer = useCallback(
    async (scope: Scope) => {
      const a = asking;
      setAsking(null);
      if (!a?.item.series || !a.item.occurrence) return;
      const { item, next } = a;
      if (scope === "this") {
        const got = await setOccurrence(item.name, a.item.occurrence, next);
        if ("error" in got) setRefused(got.error);
        return;
      }
      const lines = seriesMoved(a.item.series, a.item.occurrence, next, currentZone());
      const { end, ...rest } = { ...a.item.series, ...lines };
      settle(item.name, { event: end ? { ...rest, end } : rest });
      const got = await setEvent(item.name, lines);
      settle(item.name, got ? { event: got } : null);
      if (!got) setRefused(`${item.title} could not be moved. Try again.`);
    },
    [asking, settle],
  );
  const cancel = useCallback(() => setAsking(null), []);
  const unsay = useCallback(() => setRefused(null), []);
  return { asking, ask, answer, cancel, refused, unsay };
}

export function CalendarView({
  header,
  list,
  view,
  day,
  count,
  weekStart,
  hidden,
  onHidden,
  scope,
  onScope,
  tagFilter = { kind: "all" },
  onTagFilter,
  onGo,
  onOpen,
  onDuplicate,
  onTrash,
  locked = false,
}: {
  /** The page header, which this page hands its views, its range, Today, Display and New event (#668). */
  header: PageHeader;
  list: BoardTree;
  view: CalView;
  /** The day the view is around — the address's `date`, today when it has none. */
  day: string;
  /** How many days a run of days is. */
  count: number;
  /** The day a week starts on, `0` for Sunday — the account's (`WEEK_START`). */
  weekStart: number;
  /** The kinds switched off — the account's (`CALENDAR_HIDE`). */
  hidden: ReadonlySet<CalKind>;
  onHidden(kind: CalKind, hide: boolean): void;
  /** Which project's things to show — the address's `project=`, resolved to a name by the page. */
  scope: ProjectFilter;
  onScope(next: ProjectFilter): void;
  /** Which tag's things to show — the address's `tag=`, over tasks, events and notes alike. */
  tagFilter?: TagFilter;
  onTagFilter?(next: TagFilter): void;
  /** Go somewhere else: another view, another day, another count. `day: null` is today. */
  onGo(next: { view?: CalView; day?: string | null; count?: number }): void;
  /** Open a note — here, or in a new document tab (`tab`). */
  onOpen(name: string, tab?: NewTab): void;
  /** A copy of the item's file, beside it, opening nothing — `Shell`'s duplicate. */
  onDuplicate(name: string): void;
  /** Into the trash, with the notice whose Undo puts it back — `Shell`'s Delete. */
  onTrash(name: string): void;
  /** Read only: nothing is made by a drag or a click on empty time, and nothing is moved. */
  locked?: boolean;
}) {
  const today = useToday();
  const phone = usePhone();
  /* Every moment is placed in the account's zone, so a change of zone places them again. */
  const [zone] = useZone();
  const { first, last } = rangeOf(view, day, weekStart, count);
  const [making, setMaking] = useState<Making | null>(null);

  /* The project filter is the Tasks page's: everything, one project, or no project — what a note's
     `project:` line names, a task's, an event's or a plain note's, wherever its file is (#719). */
  const { owners, choices: projects } = useProjects(list.projects, list.titles);
  const scoped = scope.kind === "project" ? scope.name : scope.kind === "none" ? null : undefined;
  const inScope = useCallback(
    (name: string) =>
      (scoped === undefined ? true : (memberOf(list.joins[name], owners) ?? null) === scoped) &&
      tagMatches(tagFilter, list.tags[name]),
    [scoped, owners, tagFilter, list.tags, list.joins],
  );

  /* What this page has moved and the list does not say yet, by name — the Tasks page's
     `pending`: the change feed is a wait behind the write, and an item that sat where it was dragged
     from for most of a second would read as a drop that did not land. */
  const [pending, setPending] = useState<Readonly<Record<string, Moved>>>({});
  useEffect(() => {
    setPending((had) => {
      const left = Object.entries(had).filter(([name, m]) =>
        m.task ? !sameTask(list.tasks[name], m.task) : !sameEvent(list.events[name], m.event),
      );
      return left.length === Object.keys(had).length ? had : Object.fromEntries(left);
    });
  }, [list.tasks, list.events]);
  const listing = useMemo(() => {
    const names = Object.keys(pending);
    if (!names.length) return list;
    const tasks = { ...list.tasks };
    const events = { ...list.events };
    for (const name of names) {
      const m = pending[name]!;
      if (m.task) tasks[name] = m.task;
      if (m.event) events[name] = m.event;
    }
    return { ...list, tasks, events };
  }, [list, pending]);

  /* The other calendars' events over these days (#738): read when the calendar opens, drawn among
     the vault's, and never a file. */
  const outside = useOutside(first, last);
  const dropped = useCalendarDrop();
  const outsideItems = useMemo(() => {
    const byId = new Map(outside.calendars.map((c) => [c.id, c]));
    return outside.events.map(
      (e): OutsideItem => ({
        id: e.calendar,
        uid: e.uid,
        title: e.title,
        calendar: byId.get(e.calendar)?.name ?? "Another calendar",
        read: byId.get(e.calendar)?.read ?? null,
        ...(e.where ? { where: e.where } : {}),
        event: { start: e.start, ...(e.end ? { end: e.end } : {}) },
      }),
    );
  }, [outside]);
  /* How the outside events the kept files name stand (#739): with them, `calendarDays` draws a kept
     file and the outside event it was kept from as one row, not two. */
  const ties = useTies(list.events, outside);
  const withOutside = useMemo(() => ({ ...listing, outside: outsideItems, ties }), [listing, outsideItems, ties]);

  const shown = useMemo(() => new Set(CAL_KINDS.filter((k) => !hidden.has(k))), [hidden]);
  /* What these days hold is the range answer `GET /__board/calendar` gives (#740), worked out here by
     the same function over the listing this page already holds live — with what it has moved and not
     heard back about yet — and then drawn as these views have always drawn it (`itemsOfDays`). Every
     moment is placed in the zone the page shows, which is why `zone` is a dependency. */
  const answer = useMemo(
    () => calendarDays(withOutside, first, last, { today, weekStart, zone: currentZone() }),
    [withOutside, first, last, today, weekStart, zone],
  );
  const items = useMemo(() => itemsOfDays(answer, shown, first, last, inScope), [answer, shown, first, last, inScope]);

  /* What this page has moved, until the list says so too — or, `null`, what the list says. */
  const settle = useCallback(
    (name: string, got: Moved | null) =>
      setPending((had) => {
        const out = { ...had };
        if (got) out[name] = got;
        else delete out[name];
        return out;
      }),
    [],
  );
  /* An occurrence of a series dropped somewhere else, waiting for its answer, and a refusal to say. */
  const question = useScope(settle);
  const askScope = question.ask;

  /* An item dropped somewhere else, or with an edge pulled: what it becomes is shown at once, and
     what the server wrote — or what the list says, when it refused — once it answers. An occurrence
     of a series first asks *this one* or *all*, where it was let go. */
  const write = useCallback(
    async (item: CalItem, next: Write, at?: At) => {
      if ("event" in next && item.occurrence && item.series) return askScope(item, next.event, at);
      const settle1 = (got: Moved | null) => settle(item.name, got);
      if ("event" in next && item.event) {
        settle1({ event: asEvent(next.event) });
        const got = await setEvent(item.name, next.event);
        settle1(got ? { event: got } : null);
      } else if ("task" in next && item.task) {
        settle1({ task: applied(item.task, next.task) });
        const got = await setTask(item.name, next.task);
        settle1(got ? { task: got } : null);
      }
    },
    [settle, askScope],
  );

  /* The page hands the grid a handler that returns nothing: what a drop writes is the page's to
     settle, and a refused one is already told through `pending`. */
  const onWrite = useCallback(
    (item: CalItem, next: Write) => {
      void write(item, next);
    },
    [write],
  );

  /* A new event is made in the project the page is showing — its `project:` line (#719) — and its file
     beside the project's note, where the person was looking. The card hands over the event it settled
     on — its times already written in the viewer's zone — and the words typed under them. */
  const { into, called } = eventHome(scoped, list.titles);
  const make = useCallback(
    async (title: string, when: NoteEvent, description: string) => {
      if (locked) return void refuseLocked();
      const t = title.trim() || "Untitled";
      const stem = titleStem(t) || "untitled";
      const body = description.trim();
      const text = blankEventText(when.start, when.end, t, body ? `${body}\n` : "");
      await createNote(into ? `${into}/${stem}` : stem, called ? withJoin(text, { project: called }) : text);
    },
    [into, called, locked],
  );

  const ask = useCallback((start: string, end: string | null, x: number, y: number) => setMaking({ start, end, x, y }), []);
  const open = useCallback((name: string) => onOpen(name), [onOpen]);

  /* The item menu: where the pointer or the keyboard asked for it, and what it is about. The
     element that asked keeps the focus to come back to — a keyboard's menu that closed onto nothing
     would leave the page's next Tab starting from the top. */
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const askedBy = useRef<HTMLElement | null>(null);
  const openMenu = useCallback<AskMenu>((item, at, source) => {
    askedBy.current = source;
    setMenu({ item, at });
  }, []);
  const closeMenu = useCallback((back: boolean) => {
    setMenu(null);
    const source = askedBy.current;
    askedBy.current = null;
    if (back && source?.isConnected) source.focus();
  }, []);
  /* Keeping an outside event, and following one that moved (#739): what was refused is said, in the
     server's words; what landed is drawn when the list says so. */
  const [keptSaid, setKeptSaid] = useState<string | null>(null);
  const keep = useCallback(async (item: CalItem) => {
    const from = item.outside;
    if (!from?.id || !from.uid || !item.event) return;
    const got = await keepOutside(from.id, from.uid, item.event.start);
    if ("error" in got) setKeptSaid(got.error);
  }, []);
  const follow = useCallback(
    async (name: string) => {
      const was = list.events[name];
      const refused = was ? await followOutside(name, was) : "The note is not an event any more.";
      if (refused) setKeptSaid(refused);
    },
    [list.events],
  );
  const pick = useCallback(
    (what: MenuAction) => {
      if (!menu) return;
      const name = menu.item.name;
      /* The menu shuts before the action runs, as every menu here does — and only Duplicate leaves
         the item it was asked about on the glass to put the focus back on. */
      closeMenu(what === "duplicate");
      if (what === "open") onOpen(name);
      /* Behind this page, as a document tab (#264): the calendar stays where it was. */ else if (what === "new-tab")
        onOpen(name, "behind");
      else if (what === "duplicate") onDuplicate(name);
      else if (what === "keep") void keep(menu.item);
      else if (what === "follow") void follow(name);
      else onTrash(name);
    },
    [menu, closeMenu, onOpen, onDuplicate, onTrash, keep, follow],
  );

  const scopeValue = scope.kind === "project" ? scope.name : scope.kind === "none" ? NO_PROJECT : "";

  const held = heldBack(hidden, scope, tagFilter);
  /* *New event*: the card a click on an empty day opens, for today when it is in view, else the day the view is on. */
  const newEvent = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    ask(inRange(today, first, last) ? today : day, null, r.left, r.bottom);
  };

  return (
    <>
      {header({
        views: (
          <div className="dag-calendar__views" role="radiogroup" aria-label="View">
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
        ),
        others: daysCount(view, count, onGo),
        children: (
          /* The range and its two steps, then Today: moving a week and reading which week it is are
             one place. */
          <span className="dag-calendar__move">
            <h1 className="dag-calendar__title" data-dag-calendar-title="">
              {titleOf(view, day, first, last)}
            </h1>
            <span className="dag-calendar__step">
              <IconButton
                size="sm"
                aria-label="Earlier"
                data-dag-calendar-prev=""
                onClick={() => onGo({ day: stepTo(view, day, -1, count) })}
              >
                <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
              </IconButton>
              <IconButton
                size="sm"
                aria-label="Later"
                data-dag-calendar-next=""
                onClick={() => onGo({ day: stepTo(view, day, 1, count) })}
              >
                <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
              </IconButton>
            </span>
            <Button
              variant="quiet"
              size="sm"
              className="dag-calendar__today"
              data-dag-calendar-today=""
              onClick={() => onGo({ day: null })}
            >
              Today
            </Button>
          </span>
        ),
        display: (folded) => (
          <DisplayPopover
            folded={folded}
            held={held}
            hook={{ button: "data-dag-calendar-show", card: "data-dag-calendar-show-menu" }}
          >
            <DisplayOptions
              hidden={hidden}
              onHidden={onHidden}
              projects={projects}
              scope={scope}
              scopeValue={scopeValue}
              onScope={onScope}
              list={list}
              tagFilter={tagFilter}
              onTagFilter={(next) => onTagFilter?.(next)}
            />
          </DisplayPopover>
        ),
        action: {
          label: "New event",
          verb: "New",
          render: (words) => (
            <Button
              variant="primary"
              size="sm"
              className="dag-calendar__make"
              data-dag-calendar-make=""
              onClick={(e) => newEvent(e.currentTarget)}
            >
              <Plus size={14} strokeWidth={2} aria-hidden="true" />
              {words}
            </Button>
          ),
        },
      })}
      <main
        className="dag-calendar"
        data-dag-calendar={view}
        data-dag-calendar-first={first}
        data-dag-calendar-last={last}
        onDragOver={dropped.onDragOver}
        onDrop={dropped.onDrop}
      >
        <Stale calendars={outside.calendars} />
        <Dropped said={dropped.said} />
        {view === "month" && phone ? (
          <DotMonth
            first={first}
            last={last}
            month={day.slice(0, 7)}
            around={day}
            today={today}
            items={items}
            onOpen={open}
            onMenu={openMenu}
          />
        ) : view === "month" ? (
          <Month
            first={first}
            last={last}
            month={day.slice(0, 7)}
            today={today}
            items={items}
            onOpen={open}
            onMenu={openMenu}
            onAsk={ask}
            onWrite={locked ? undefined : onWrite}
            onDay={(d) => onGo({ view: "days", day: d, count: 1 })}
          />
        ) : (
          /* The week — down its columns, or across the rows view — or the run of days, with a small
           month beside it: the whole month is what a week does not say, and it stays while the grid
           scrolls. */
          <div className="dag-calendar__body">
            {view === "rows" ? (
              <Rows
                days={daysFrom(first, last)}
                today={today}
                items={items}
                onOpen={open}
                onMenu={openMenu}
                onAsk={ask}
                onWrite={locked ? undefined : onWrite}
              />
            ) : (
              <Columns
                days={daysFrom(first, last)}
                today={today}
                items={items}
                onOpen={open}
                onMenu={openMenu}
                onAsk={ask}
                onWrite={locked ? undefined : onWrite}
              />
            )}
            <MiniMonth day={day} first={first} last={last} today={today} weekStart={weekStart} onGo={(d) => onGo({ day: d })} />
          </div>
        )}
        {making ? <NewEvent making={making} locked={locked} onMake={make} onClose={() => setMaking(null)} /> : null}
        {menu ? <ItemMenu menu={menu} locked={locked} onPick={pick} onClose={() => closeMenu(true)} /> : null}
        <ScopeAsk question={question} />
        {keptSaid ? (
          <Toast
            icon={AlertCircle}
            tone="danger"
            role="alert"
            data-dag-calendar-kept-refused=""
            title={keptSaid}
            timeout={8000}
            onTimeout={() => setKeptSaid(null)}
            onDismiss={() => setKeptSaid(null)}
          >
            {keptSaid}
          </Toast>
        ) : null}
      </main>
    </>
  );
}

/** Held back from the calendar, said on Display: the kinds switched off, a project, a tag. */
const heldBack = (hidden: ReadonlySet<CalKind>, scope: ProjectFilter, tag: TagFilter): number =>
  hidden.size + (scope.kind === "all" ? 0 : 1) + (tag.kind === "all" ? 0 : 1);

const inRange = (day: string, first: string, last: string): boolean => day >= first && day <= last;

/**
 * How many days a run of days is, beside the views while the run is shown: the header's other view
 * control, which moves into Display when the header is short of room (#668). Nothing on another view.
 */
function daysCount(view: CalView, count: number, onGo: (next: { count: number }) => void): ReactNode | undefined {
  if (view !== "days") return undefined;
  return (
    <label className="dag-calendar__count">
      <input
        type="number"
        min={1}
        max={MAX_DAYS}
        value={count}
        aria-label="How many days"
        data-dag-calendar-count=""
        onChange={(e) => {
          const n = Math.round(Number(e.target.value));
          if (Number.isFinite(n) && n >= 1) onGo({ count: Math.min(MAX_DAYS, n) });
        }}
      />
      <span>days</span>
    </label>
  );
}

/** Whether a dropped file is a calendar file, by its type or its name. */
const isCalendarFile = (f: File): boolean => f.type === "text/calendar" || /\.ics$/i.test(f.name);

/**
 * A calendar file dropped on the calendar is read the same way an address is, once (#738, C2.0): it
 * becomes another calendar, named what it calls itself or after the file, listed in Settings. Any
 * other drop is left alone. What it says is a line under the header, the server's words on a refusal.
 */
/** What a calendar file dropped on the calendar came to: added, or the server's refusal. */
function Dropped({ said }: { said: string | null }) {
  if (!said) return null;
  return (
    <p className="dag-calendar__stale dag-voice-fact" data-dag-cal-dropped="" role="status">
      {said}
    </p>
  );
}

function useCalendarDrop() {
  const [said, setSaid] = useState<string | null>(null);
  const onDragOver = useCallback((e: ReactDragEvent<HTMLElement>) => {
    if (e.dataTransfer.types.includes("Files")) e.preventDefault();
  }, []);
  const onDrop = useCallback((e: ReactDragEvent<HTMLElement>) => {
    const files = Array.from(e.dataTransfer.files).filter(isCalendarFile);
    if (!files.length) return;
    e.preventDefault();
    void (async () => {
      for (const f of files) {
        const text = await f.text();
        const name = /^X-WR-CALNAME:/im.test(text) ? "" : f.name.replace(/\.ics$/i, "");
        const got = await addCalendar({ name, text }).then(
          (c) => `Added ${c.name}, read once from the file. Settings lists it under Other calendars.`,
          (err: Error) => `${err.message} Nothing was added.`,
        );
        setSaid(got);
      }
    })();
  }, []);
  return { said, onDragOver, onDrop };
}

/**
 * A line for each other calendar whose last read failed: its last copy is what is drawn, and it says
 * when that was read (#738). Nothing when every calendar read.
 */
function Stale({ calendars }: { calendars: readonly OutsideCalendar[] }) {
  const stale = calendars.filter((c) => c.problem && c.read);
  if (!stale.length) return null;
  return (
    <p className="dag-calendar__stale dag-voice-fact" data-dag-cal-stale="" role="status">
      {stale.map((c) => (
        <span key={c.id} data-dag-cal-stale-calendar={c.id}>
          {c.name} could not be read just now ({PROBLEM_WORDS[c.problem!]}): showing the copy read {momentWords(c.read!)}.
        </span>
      ))}
    </p>
  );
}

/** Whether the window is a phone's — under 720px, where the chrome folds. */
function usePhone(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = matchMedia("(max-width: 719px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => matchMedia("(max-width: 719px)").matches,
  );
}

/**
 * What the calendar shows, inside the header's Display (#668): the three kinds, the project and the
 * tag. They were five controls across the bar, switched rarely and read never; Display says when
 * anything is held back, so a calendar with notes switched off does not pass for an empty one. The
 * button was called *Show*; every page's view options are *Display* now.
 */
function DisplayOptions({
  hidden,
  onHidden,
  projects,
  scope,
  scopeValue,
  onScope,
  list,
  tagFilter,
  onTagFilter,
}: {
  hidden: ReadonlySet<CalKind>;
  onHidden(kind: CalKind, hide: boolean): void;
  projects: { name: string; project: Project; title: string }[];
  scope: ProjectFilter;
  scopeValue: string;
  onScope(next: ProjectFilter): void;
  list: BoardTree;
  tagFilter: TagFilter;
  onTagFilter(next: TagFilter): void;
}) {
  /* The tags of what the calendar can draw: tasks, events and notes, whichever are on. */
  const tagged = useMemo(() => list.notes.filter((n) => list.tags[n]?.length), [list.notes, list.tags]);
  return (
    <div className="dag-calendar__display">
      <p className="dag-calendar__show-head dag-voice-label">Kinds</p>
      {CAL_KINDS.map((k) => (
        <button
          key={k}
          type="button"
          role="checkbox"
          aria-checked={!hidden.has(k)}
          aria-pressed={!hidden.has(k)}
          className="dag-calendar__kind"
          data-dag-calendar-kind={k}
          onClick={() => onHidden(k, !hidden.has(k))}
        >
          <span className="dag-calendar__tick" aria-hidden="true">
            {hidden.has(k) ? null : <Check size={12} strokeWidth={2.5} />}
          </span>
          <KindMark kind={k} />
          <span>{CAL_LABEL[k]}</span>
        </button>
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
    </div>
  );
}

/** Where the arrows go — the model's `step`, with a month landing on its first rather than on a 31st that is not there. */
const stepTo = (view: CalView, day: string, by: number, count: number): string =>
  step(view, view === "month" ? startOfMonth(day) : day, by, count);

/** Today here, which moves at midnight while the page is open — and the minute, for the line that marks now. */
function useToday(): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return dayOf(now);
}

/**
 * A small month beside a week or a run of days: the month the view is on, today marked, the days the
 * view shows tinted, and a click on a day that takes the view to it. **Its arrows move the month on
 * its own** — the view and the address stay where they are until a day is picked, so looking three
 * weeks ahead costs the week being read nothing.
 *
 * It opens on the view's month and follows it when the view moves to another; a month its arrows
 * chose is kept while the view stays on the day it was asked from. It draws no events — out of the
 * issue's scope — and does no date arithmetic of its own: the weeks are `monthDays`, the month view's
 * own range, so *Weeks start on* reaches this grid as it reaches the one above, and today is the
 * page's `useToday`, which reads the viewer's zone. Under 720px it is not drawn: a week's seven
 * columns already have the phone's whole width.
 */
function MiniMonth({
  day,
  first,
  last,
  today,
  weekStart,
  onGo,
}: {
  /** The day the view is around: the month shown is its own, until the arrows say otherwise. */
  day: string;
  /** The days the view shows, which are tinted. */
  first: string;
  last: string;
  today: string;
  /** The day a week starts on, `0` for Sunday — the account's (`WEEK_START`). */
  weekStart: number;
  onGo(day: string): void;
}) {
  const here = startOfMonth(day);
  /* The month the arrows chose, and the day the view was on when they did: a view that moves to
     another day follows itself again. */
  const [moved, setMoved] = useState<{ month: string; from: string } | null>(null);
  const month = moved?.from === day ? moved.month : here;
  const days = monthDays(month, weekStart);
  const move = (by: number) => setMoved({ month: addMonths(month, by), from: day });
  return (
    <aside className="dag-cal-mini" data-dag-cal-mini={month.slice(0, 7)} aria-label="Month overview">
      <div className="dag-cal-mini__head">
        <h2 className="dag-cal-mini__title" data-dag-cal-mini-title="">
          {MONTH.format(calendarDate(month))}
        </h2>
        <span className="dag-cal-mini__step">
          <IconButton
            size="sm"
            aria-label="Previous month"
            title="Previous month"
            data-dag-cal-mini-prev=""
            onClick={() => move(-1)}
          >
            <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
          </IconButton>
          <IconButton size="sm" aria-label="Next month" title="Next month" data-dag-cal-mini-next="" onClick={() => move(1)}>
            <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        </span>
      </div>
      <div className="dag-cal-mini__grid">
        {days.slice(0, 7).map((d) => (
          <span key={`name-${d}`} className="dag-cal-mini__name" aria-hidden="true">
            {WEEKDAY.format(calendarDate(d)).slice(0, 2)}
          </span>
        ))}
        {days.map((d) => (
          <button
            key={d}
            type="button"
            className="dag-cal-mini__day"
            data-dag-cal-mini-day={d}
            data-out={d.slice(0, 7) === month.slice(0, 7) ? undefined : ""}
            data-today={d === today ? "" : undefined}
            data-in-view={d >= first && d <= last ? "" : undefined}
            aria-current={d === today ? "date" : undefined}
            aria-label={d === today ? `${dayWords(d)}, today` : dayWords(d)}
            onClick={() => onGo(d)}
          >
            {Number(d.slice(8, 10))}
          </button>
        ))}
      </div>
    </aside>
  );
}

/** Each kind's mark: a clock for an event, a page for a note, and a task's own status. */
function KindMark({ kind, item }: { kind: CalKind; item?: CalItem }) {
  if (kind === "task") return <TaskGlyph state={item?.task?.state ?? "todo"} size={12} />;
  const Icon = kind === "event" ? CalendarClock : FileText;
  return <Icon size={12} strokeWidth={2} aria-hidden="true" className="dag-calendar__mark" />;
}

/**
 * What an item's tooltip says after its title: when it is — a task's day it is picked for, or its
 * dates, *Due* for its deadline (#720) — and, an event, where (#735).
 */
function itemWords(item: CalItem): string {
  if (!item.event) {
    if (!item.task) return "Made that day";
    if (item.as === "day") return `Picked for ${item.first}`;
    const days = item.first === item.last ? item.last : `${item.first} – ${item.last}`;
    return item.as === "deadline" ? `Due ${days}` : days;
  }
  const words = whenWords(item.event);
  const placed = item.event.where ? `${words} · ${item.event.where}` : words;
  /* An occurrence says its series repeats, and how (#736). */
  const said = item.series?.repeat ? `${placed} · ${repeatWords(item.series)}` : placed;
  return item.kept ? `${said} · ${keptWords(item.kept)}` : said;
}

/** What a kept event's row says of the outside event it was kept from (#739), in words. */
function keptWords(kept: NonNullable<CalItem["kept"]>): string {
  switch (kept.state) {
    case "same":
      return `Kept from ${kept.calendar}`;
    case "moved":
      return `Moved in ${kept.calendar}: the note still holds its old time — its menu updates it`;
    case "gone":
      return `Gone from ${kept.calendar}: the note stays`;
    default:
      return assertNever(kept);
  }
}

/** A kept event's mark after its title (#739): said when its outside event moved or is gone, and nothing when they agree. */
function KeptMark({ item }: { item: CalItem }) {
  const kept = item.kept;
  if (!kept || kept.state === "same") return null;
  return (
    <span className="dag-calendar__kept" data-dag-cal-kept-said="">
      {kept.state === "moved" ? "Moved" : `Gone from ${kept.calendar}`}
    </span>
  );
}

/**
 * Where an event is (#735), as written, after its title. The item is a link to its note, so a place
 * that is a link opens from the event's own page; here it is its words.
 */
function ItemPlace({ item }: { item: CalItem }) {
  const where = item.event?.where;
  return where ? (
    <span className="dag-calendar__place" data-dag-cal-place="">
      {where}
    </span>
  ) : null;
}

/** What every item on the calendar is drawn with. */
interface ItemProps {
  item: CalItem;
  style?: CSSProperties;
  before?: boolean;
  after?: boolean;
  /** A block in the hour grid too short for its title under its time: both go on one line. */
  short?: boolean;
  /** Where it can be moved from: absent on a phone's list, and for a note. */
  grab?: Grab;
  /** Which way its ends run, so they can be pulled: across for a bar, down for a block in the grid. */
  axis?: "x" | "y";
  onOpen(name: string): void;
  /** The item's menu, at the pointer or under it. Absent where there is none to offer. */
  onMenu?: AskMenu;
}

/** One thing on the calendar: a file's, as a link to it, or another calendar's, which is no file. */
function ItemLink(props: ItemProps) {
  const { item } = props;
  if (item.outside) return <OutsideLink {...props} from={item.outside} />;
  return <FileLink {...props} />;
}

/**
 * One thing on the calendar that is a file, as a link to its note: its mark, a timed event's hour,
 * and its title. The press is stopped, so it is never the start of a range somebody meant to draw. A
 * right-click, and `shift+F10` or the context-menu key on its focus, ask the page for its menu.
 */
function FileLink({ item, style, before, after, short, grab, axis, onOpen, onMenu }: ItemProps) {
  /* Set when the press became a drag, and cleared when the next press starts — never in `onClick`,
     which a drop that ends somewhere else never sends (the sidebar's lesson). */
  const moved = useRef(false);
  const canMove = !!grab && movable(item);
  const time = item.at && !item.allDay ? clock(item.at.start) : null;
  const said = itemWords(item);
  return (
    <a
      href={hrefOf(item.name)}
      className="dag-calendar__item"
      data-dag-cal-item={item.name}
      data-dag-cal-occurrence={item.occurrence}
      data-kind={item.kind}
      data-dag-cal-as={item.as}
      data-dag-cal-kept={item.kept?.state}
      data-done={isFinished(item.task) ? "" : undefined}
      data-before={before ? "" : undefined}
      data-after={after ? "" : undefined}
      data-short={short ? "" : undefined}
      data-movable={canMove ? "" : undefined}
      style={style}
      title={canMove ? `${item.title} — ${said}. Drag to move it, or pull an end.` : `${item.title} — ${said}`}
      /* A link the browser would otherwise drag as a URL, which ends the pointer's gesture. */
      draggable={canMove ? false : undefined}
      onPointerDown={(e) => {
        e.stopPropagation();
        moved.current = false;
        /* A finger scrolls the calendar, as it did before anything here could move. */
        if (!canMove || e.button !== 0 || e.pointerType === "touch") return;
        const edge = (e.target as HTMLElement).closest<HTMLElement>("[data-dag-cal-edge]")?.dataset.dagCalEdge as
          | Edge
          | undefined;
        grab!(item, e, () => (moved.current = true), edge, axis);
      }}
      onClick={(e: ReactMouseEvent) => {
        if (moved.current) {
          e.preventDefault();
          moved.current = false;
          return;
        }
        /* Shift alone is the browser's new window; Ctrl/⌘ is a tab of this window, which `open`
           hears from the press itself (`tabs/intent.ts`). */
        if ((e.shiftKey && !(e.metaKey || e.ctrlKey)) || e.button !== 0) return;
        e.preventDefault();
        onOpen(item.name);
      }}
      onAuxClick={middle(() => onOpen(item.name))}
      {...menuAsked(item, onMenu)}
    >
      <KindMark kind={item.kind} item={item} />
      {time ? <span className="dag-calendar__time">{time}</span> : null}
      <span className="dag-calendar__name">{item.title}</span>
      {item.occurrence ? <Repeat className="dag-calendar__repeat" size={12} strokeWidth={2} aria-hidden="true" /> : null}
      <KeptMark item={item} />
      {short ? null : <ItemPlace item={item} />}
      {/* Its ends, to pull — not an end that is off the page or cut at midnight, which is
          not where it ends. */}
      {canMove && axis && !before ? (
        <span className="dag-calendar__edge" data-dag-cal-edge="start" data-axis={axis} aria-hidden="true" />
      ) : null}
      {canMove && axis && !after ? (
        <span className="dag-calendar__edge" data-dag-cal-edge="end" data-axis={axis} aria-hidden="true" />
      ) : null}
    </a>
  );
}

/**
 * How an item asks for its menu: the browser's own menu off it, and ours in its place, and `shift+F10`
 * or the context-menu key on its focus, under it. On empty time neither the calendar nor this answers
 * one, so a right-drag there is still nothing at all.
 */
function menuAsked(item: CalItem, onMenu: AskMenu | undefined) {
  return {
    onContextMenu: (e: ReactMouseEvent<HTMLElement>) => {
      if (!onMenu) return;
      e.preventDefault();
      e.stopPropagation();
      onMenu(item, { x: e.clientX, y: e.clientY }, e.currentTarget);
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (!onMenu || !menuKey(e.key, e.shiftKey)) return;
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      /* Under the item rather than at an imaginary pointer: the keyboard has none, and the item
         is where the person is looking. */
      onMenu(item, { x: r.left, y: r.bottom }, e.currentTarget);
    },
  };
}

/**
 * An event from another calendar (#738): drawn where a vault event would be, told apart by its shape —
 * a dashed outline, slate words, no fill (C6.0). It is not a link, because it is no file; it is not
 * picked up, because it is not this app's to move. Its menu has one row, *Keep in the vault* (#739),
 * which makes it a note of its own drawn in its place. Its words say which calendar it is from and
 * when that was read. **Everything it says is text**: the title and the place are a stranger's, and
 * React draws them as text, nothing more.
 */
function OutsideLink({ item, from, style, before, after, short, onMenu }: ItemProps & { from: NonNullable<CalItem["outside"]> }) {
  const time = item.at && !item.allDay ? clock(item.at.start) : null;
  const words = `${item.title} — ${itemWords(item)}. From ${from.calendar}${from.read ? `, read ${momentWords(from.read)}` : ""}`;
  return (
    <span
      className="dag-calendar__item"
      data-dag-cal-item={item.name}
      data-kind="event"
      data-outside=""
      data-before={before ? "" : undefined}
      data-after={after ? "" : undefined}
      data-short={short ? "" : undefined}
      style={style}
      title={words}
      aria-label={words}
      role="note"
      /* A keyboard reaches it, to hear what it is and which calendar it is from. */
      tabIndex={0}
      /* Never the start of a range somebody meant to draw, nor of a drag. */
      onPointerDown={(e) => e.stopPropagation()}
      {...menuAsked(item, onMenu)}
    >
      <KindMark kind="event" item={item} />
      {time ? <span className="dag-calendar__time">{time}</span> : null}
      <span className="dag-calendar__name">{item.title}</span>
      {short ? null : <ItemPlace item={item} />}
    </span>
  );
}

/** What right-clicking a calendar item offers: open it here or in a tab, copy it, or trash it. */
const MENU_ROWS: { what: MenuAction; label: string; icon: LucideIcon; changes?: boolean; danger?: boolean }[] = [
  { what: "open", label: "Open", icon: ArrowUpRight },
  { what: "new-tab", label: "Open in new tab", icon: ExternalLink },
  { what: "duplicate", label: "Duplicate", icon: Copy, changes: true },
  { what: "trash", label: "Move to trash", icon: Trash2, changes: true, danger: true },
];

/**
 * The rows an item's menu offers (#739): an outside event's one, *Keep in the vault*; a kept event's
 * offer to follow its outside event when that moved, before the rest; every other item's, the rest.
 */
function rowsFor(item: CalItem): typeof MENU_ROWS {
  if (item.outside) return [{ what: "keep", label: "Keep in the vault", icon: FileDown, changes: true }];
  if (item.kept?.state === "moved")
    return [{ what: "follow", label: "Move to its new time", icon: CalendarClock, changes: true }, ...MENU_ROWS];
  return MENU_ROWS;
}

const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** `onClose` on a press anywhere outside `ref`'s element — a menu's or a card's way of being left. */
function usePressOutside(ref: RefObject<HTMLElement | null>, onClose: () => void): void {
  useEffect(() => {
    const away = (e: PointerEvent) => void (ref.current?.contains(e.target as Node) || onClose());
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [ref, onClose]);
}

/**
 * A calendar menu at a point on the glass: **the sidebar's menu control** — `role="menu"`, rows of
 * `dag-more__item` walked by the arrow keys, a `card` surface on the popover layer, a press
 * elsewhere, Escape or Tab shutting it. An item's menu and the question a moved occurrence asks are
 * both this, with their own rows.
 */
function MenuCard({
  at,
  label,
  hook,
  onClose,
  children,
}: {
  at: At;
  label: string;
  /** The data attribute the card wears: what it is, for the suite. */
  hook: string;
  onClose(): void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  /* Kept inside the window (`menuWithin`), its first row taking the focus. */
  const [pos, setPos] = useState(at);
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (box) setPos(menuWithin(at, box, { width: innerWidth, height: innerHeight }));
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [at]);
  usePressOutside(ref, onClose);

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return onClose();
    }
    /* Tab leaves the menu, as it does the column's row menu: a menu is entered and left by Escape,
       and Tab would otherwise land nowhere once its row is gone. */
    if (e.key === "Tab") {
      e.preventDefault();
      return onClose();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = Array.from(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);
    const now = rows.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    rows[(now + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]?.focus();
  };

  return (
    <div
      ref={ref}
      className="dag-cal-menu"
      {...{ [hook]: "" }}
      role="menu"
      aria-label={label}
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={onKey}
    >
      {children}
    </div>
  );
}

/**
 * An item's menu — its right-click, the context-menu key or `shift+F10` — at the point that asked
 * for it, or under the item when the keyboard did. Read only, the two rows that change a file give
 * way to the lock's sentence, as a row's menu in the column does.
 */
function ItemMenu({
  menu,
  locked = false,
  onPick,
  onClose,
}: {
  menu: OpenMenu;
  /** Read only: what only reads a file is left, and the menu says why the rest is not. */
  locked?: boolean;
  onPick(what: MenuAction): void;
  onClose(): void;
}) {
  return (
    <MenuCard at={menu.at} label={`${menu.item.title}: actions`} hook="data-dag-cal-menu" onClose={onClose}>
      {rowsFor(menu.item).map(({ what, label, icon: Icon, changes, danger }) =>
        locked && changes ? null : (
          <button
            key={what}
            type="button"
            role="menuitem"
            className={danger ? "dag-more__item dag-cal-menu__danger" : "dag-more__item"}
            data-dag-cal-menu-item={what}
            onClick={() => onPick(what)}
          >
            <Icon {...ICON} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ),
      )}
      {locked ? <p className="dag-cal-menu__locked">Read only: unlock to change it.</p> : null}
    </MenuCard>
  );
}

/** The two answers, in the order a person reads them: the narrow one first. */
const SCOPE_ROWS: { what: Scope; label: string; icon: LucideIcon }[] = [
  { what: "this", label: "This one", icon: CalendarClock },
  { what: "all", label: "All", icon: Repeat },
];

/**
 * The question a moved occurrence of a series asks where it was let go (#736): *this one*, which
 * becomes a file of its own, or *all*, which moves the series. Escape, or a press elsewhere, puts it
 * back and writes nothing.
 */
function ScopeMenu({ asking, onPick, onClose }: { asking: Asking; onPick(scope: Scope): void; onClose(): void }) {
  return (
    <MenuCard
      at={asking.at}
      label={`${asking.item.title} repeats: change this one or all?`}
      hook="data-dag-cal-scope"
      onClose={onClose}
    >
      <p className="dag-cal-menu__locked">{asking.item.title} repeats. Change:</p>
      {SCOPE_ROWS.map(({ what, label, icon: Icon }) => (
        <button
          key={what}
          type="button"
          role="menuitem"
          className="dag-more__item"
          data-dag-cal-scope-item={what}
          onClick={() => onPick(what)}
        >
          <Icon {...ICON} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </MenuCard>
  );
}

/**
 * What every grid of days is handed: today, the items, and what a click, a menu, a drawn range and a
 * drop do there.
 */
interface Grid {
  today: string;
  items: CalItem[];
  onOpen(name: string): void;
  onMenu: AskMenu;
  /** Absent while the app is locked, and with them the drags that make and move. */
  onAsk?(start: string, end: string | null, x: number, y: number): void;
  onWrite?: OnWrite;
}

/* -- the month ------------------------------------------------------------------------------- */

function Month({
  first,
  last,
  month,
  today,
  items,
  onOpen,
  onMenu,
  onAsk,
  onWrite,
  onDay,
}: Grid & {
  first: string;
  last: string;
  month: string;
  onDay(day: string): void;
}) {
  const days = daysFrom(first, last);
  const weeks: string[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const grid = useRef<HTMLDivElement>(null);
  const drawRange = useDayRange(grid, (from, to, x, y) => onAsk?.(from, to === from ? null : to, x, y));
  const grab = useGrab(grid, (item, next, at) => onWrite?.(item, next, at));
  return (
    <div
      className="dag-cal-month"
      ref={grid}
      role="grid"
      aria-label="Month"
      style={{ "--weeks": weeks.length } as CSSProperties}
      onPointerDown={onAsk ? drawRange : undefined}
    >
      <div className="dag-cal-names" role="row">
        {weeks[0]!.map((d) => (
          <div key={d} role="columnheader" className="dag-cal-names__day">
            {WEEKDAY.format(calendarDate(d))}
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <MonthWeek
          key={week[0]}
          days={week}
          month={month}
          today={today}
          bars={lanes(items, week)}
          grab={onWrite ? grab : undefined}
          onOpen={onOpen}
          onMenu={onMenu}
          onDay={onDay}
        />
      ))}
    </div>
  );
}

/**
 * A month on a phone: a week is 390px, so the bars a desktop month draws are seven letters
 * wide. Each day is its number and a dot per kind it holds; a tap on a day lists what it holds under
 * the grid, where the titles have the whole width. The day starts as the one the view is around — the
 * address's `date`, which is today when it has none — or the month's first when that is another month.
 */
function DotMonth({
  first,
  last,
  month,
  around,
  today,
  items,
  onOpen,
  onMenu,
}: {
  first: string;
  last: string;
  month: string;
  around: string;
  today: string;
  items: CalItem[];
  onOpen(name: string): void;
  onMenu: AskMenu;
}) {
  const days = daysFrom(first, last);
  const [picked, setPicked] = useState<string | null>(null);
  const on = picked && picked >= first && picked <= last ? picked : around.startsWith(month) ? around : `${month}-01`;
  const held = (d: string) => items.filter((it) => it.first <= d && d <= it.last);
  const list = held(on);
  return (
    <div className="dag-cal-dots" data-dag-cal-dots="">
      <div className="dag-cal-dots__grid" role="grid" aria-label="Month">
        {days.slice(0, 7).map((d) => (
          <div key={`n-${d}`} role="columnheader" className="dag-cal-dots__name">
            {WEEKDAY.format(calendarDate(d)).slice(0, 1)}
          </div>
        ))}
        {days.map((d) => {
          const kinds = [...new Set(held(d).map((it) => it.kind))];
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              className="dag-cal-dots__day"
              data-dag-cal-day={d}
              data-out={d.startsWith(month) ? undefined : ""}
              data-today={d === today ? "" : undefined}
              aria-selected={d === on}
              aria-label={`${d}${kinds.length ? `, ${held(d).length} things` : ""}`}
              onClick={() => setPicked(d)}
            >
              <span className="dag-cal-dots__num">{Number(d.slice(8))}</span>
              <span className="dag-cal-dots__marks" aria-hidden="true">
                {kinds.map((k) => (
                  <i key={k} data-kind={k} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <section className="dag-cal-dots__list" aria-label={on} data-dag-cal-dots-list={on}>
        <h2>{DAY_TITLE.format(calendarDate(on))}</h2>
        {list.length ? (
          list.map((it) => <ItemLink key={itemKey(it)} item={it} onOpen={onOpen} onMenu={onMenu} />)
        ) : (
          <p className="dag-cal-dots__none">Nothing on this day.</p>
        )}
      </section>
    </div>
  );
}

function MonthWeek({
  days,
  month,
  today,
  bars,
  grab,
  onOpen,
  onMenu,
  onDay,
}: {
  days: string[];
  month: string;
  today: string;
  bars: Bar[];
  grab?: Grab;
  onOpen(name: string): void;
  onMenu: AskMenu;
  onDay(day: string): void;
}) {
  const kept = bars.filter((b) => b.lane < MONTH_LANES);
  /* What each day holds past the lanes shown: a count, which opens that day on its own. */
  const more = days.map((_, i) => bars.filter((b) => b.lane >= MONTH_LANES && b.col <= i && i < b.col + b.span).length);
  return (
    <div className="dag-cal-week" role="row" style={{ "--lanes": MONTH_LANES } as CSSProperties}>
      {days.map((d, i) => (
        <div
          key={d}
          role="gridcell"
          className="dag-cal-day"
          data-dag-cal-day={d}
          data-today={d === today ? "" : undefined}
          data-other={d.slice(0, 7) !== month ? "" : undefined}
          style={{ gridColumn: i + 1 }}
        >
          <button
            type="button"
            className="dag-cal-day__n"
            data-dag-cal-day-open={d}
            aria-label={`Open ${d} on its own`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onDay(d)}
          >
            {d.slice(8, 10) === "01" ? `${SHORT.format(calendarDate(d))}` : Number(d.slice(8, 10))}
          </button>
        </div>
      ))}
      {kept.map((b) => (
        <ItemLink
          key={itemKey(b.item)}
          {...cutOf(b)}
          style={{ gridColumn: `${b.col + 1} / span ${b.span}`, gridRow: b.lane + 2 }}
          grab={grab}
          axis="x"
          onOpen={onOpen}
          onMenu={onMenu}
        />
      ))}
      {more.map((n, i) =>
        n ? (
          <button
            key={days[i]}
            type="button"
            className="dag-cal-more"
            data-dag-cal-more={days[i]}
            style={{ gridColumn: i + 1, gridRow: MONTH_LANES + 2 }}
            onPointerDown={(e) => e.stopPropagation()}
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
 * A drag across days — a month's cells, or a week's all-day row — that asks for an all-day event
 * over them. The cells under the pointer are read out of the DOM (`data-dag-cal-day`), the way a
 * drop target is everywhere on this app, and marked while the drag lasts; a click is one day.
 */
function useDayRange(host: RefObject<HTMLElement | null>, ask: (from: string, to: string, x: number, y: number) => void) {
  return useCallback(
    (e: ReactPointerEvent) => {
      const at = (x: number, y: number) =>
        document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-dag-cal-day]")?.dataset.dagCalDay;
      const from = at(e.clientX, e.clientY);
      if (!from || e.button !== 0) return;
      e.preventDefault();
      let to = from;
      const paint = () => {
        const [a, b] = from <= to ? [from, to] : [to, from];
        for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-day]") ?? []) {
          const d = cell.dataset.dagCalDay!;
          if (d >= a && d <= b) cell.dataset.dagCalPicked = "";
          else delete cell.dataset.dagCalPicked;
        }
      };
      paint();
      let x = e.clientX;
      let y = e.clientY;
      const done = () => {
        const [a, b] = from <= to ? [from, to] : [to, from];
        ask(a, b, x, y);
      };
      startDrag(e, {
        onMove(ev) {
          x = ev.clientX;
          y = ev.clientY;
          const d = at(ev.clientX, ev.clientY);
          if (d && d !== to) {
            to = d;
            paint();
          }
        },
        onDrop: done,
        onClick: done,
        onEnd() {
          for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-picked]") ?? [])
            delete cell.dataset.dagCalPicked;
        },
      });
    },
    [host, ask],
  );
}

/** Where the pointer is on a calendar: a day's cell — a month's, or a row's all-day start — or a minute of a day in an hour track. */
interface Spot {
  day: string;
  minute?: number;
  /** Which way the hour track the minute was read from runs; absent on a day cell, whose ends run across. */
  axis?: "x" | "y";
}

/**
 * The spot under a point on the page, in `host` — read through whatever is drawn on top, a bar or a
 * block included, because the cells and the tracks are under them. A day's column in the week runs
 * its hours down, and a row's track runs them across; `minutesAt` is the one reading of either.
 */
function spotAt(host: HTMLElement | null, x: number, y: number): Spot | undefined {
  for (const el of document.elementsFromPoint(x, y)) {
    if (!(el instanceof HTMLElement) || !host?.contains(el)) continue;
    if (el.dataset.dagCalDay) return { day: el.dataset.dagCalDay };
    const column = el.dataset.dagCalColumn;
    if (column) return { day: column, minute: minutesAt(el.getBoundingClientRect(), { x, y }, "y"), axis: "y" };
    const row = el.dataset.dagCalRow;
    if (row) return { day: row, minute: minutesAt(el.getBoundingClientRect(), { x, y }, "x"), axis: "x" };
  }
  return undefined;
}

/** A grid minute as the clock says it, snapped to the quarter hour below. */
const quarter = (minute: number): string => clockOf(snapMinute(minute, SNAP));

/** Minutes since midnight of a `HH:MM`. */
const minutesOf = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + m;
};

/**
 * An event or a task picked up — the whole of what a drag on one can mean, with no pointer
 * arithmetic past where the pointer is:
 *
 * - **Moved** along the days in a month and the all-day row, and along the clock by quarter hours and
 *   across the columns in the hour grid, measured from where it was pressed, so it keeps its place
 *   under the pointer.
 * - **Across the two**, in a week or a run of days: a timed event let go on the all-day row is all day
 *   there, over the days it touched (`asAllDay`); an all-day event let go in the grid is an hour at
 *   that time (`asTimed`). A task is dates, and only follows the day.
 * - **An end pulled**: its start or its end, the other kept (`withEdge`, `taskEdge`).
 *
 * What it would become is drawn while it is held — the days marked, the way drawing a range marks
 * them, or a ghost in the hour grid — and that is exactly what is written when it is let go. The item
 * it was picked up from is dimmed. Escape puts it back.
 */
function useGrab(host: RefObject<HTMLElement | null>, onWrite: OnWrite, onGhost?: (g: Ghost | null) => void): Grab {
  return useCallback(
    (item, e, dragged, edge, axis) => {
      const from = spotAt(host.current, e.clientX, e.clientY);
      if (!from) return;
      const el = e.currentTarget;
      e.preventDefault();
      const inGrid = from.minute !== undefined;
      let next: Write | null = null;
      let off = false;
      /* Where it is let go: a series' occurrence asks its question there (#736). */
      let last: At = { x: e.clientX, y: e.clientY };

      const at = (s: Spot): Write | null => {
        const ev = item.event;
        const task = item.task;
        if (task) return { task: edge ? taskEdge(task, edge, s.day) : shiftTask(task, daysBetween(from.day, s.day)) };
        if (!ev) return null;
        if (edge) {
          /* A block's end follows the clock, and only while the pointer is in the grid; a bar's, the day. */
          if (!inGrid) return { event: withEdge(ev, edge, s.day) };
          return s.minute === undefined ? next : { event: withEdge(ev, edge, s.day, quarter(s.minute + SNAP / 2), SNAP) };
        }
        if (s.minute !== undefined)
          return {
            event: inGrid
              ? shiftEvent(ev, daysBetween(from.day, s.day), s.minute - from.minute!, SNAP)
              : asTimed(ev, s.day, quarter(s.minute)),
          };
        return { event: inGrid ? asAllDay(ev, s.day) : shiftEvent(ev, daysBetween(from.day, s.day)) };
      };

      const clearDays = () => {
        for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-picked]") ?? [])
          delete cell.dataset.dagCalPicked;
      };
      const paintDays = (a: string, b: string) => {
        for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-day]") ?? []) {
          const d = cell.dataset.dagCalDay!;
          if (d >= a && d <= b) cell.dataset.dagCalPicked = "";
          else delete cell.dataset.dagCalPicked;
        }
      };
      /* A timed event under a day long is drawn where the grid would draw it; everything else as the days it covers. */
      const show = (w: Write) => {
        if ("task" in w) {
          const span = item.task ? placeTask(applied(item.task, w.task)) : undefined;
          onGhost?.(null);
          return span ? paintDays(span.first, span.last) : clearDays();
        }
        const placed = placeEvent(asEvent(w.event));
        if (onGhost && !placed.allDay && placed.at) {
          clearDays();
          const f = fieldsOf(asEvent(w.event));
          const top = minutesOf(f.startTime);
          const long = (placed.at.end - placed.at.start) / 60_000;
          return onGhost({
            day: f.startDay,
            top,
            len: Math.max(SNAP, Math.min(long, DAY_MINUTES - top)),
            label: f.startTime,
            end: f.endTime,
            title: item.title,
          });
        }
        onGhost?.(null);
        paintDays(placed.first, placed.last);
      };
      const stop = () => {
        clearDays();
        onGhost?.(null);
        delete el.dataset.dagCalMoving;
        delete document.documentElement.dataset.dagCalPulling;
      };
      const esc = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape") return;
        ev.preventDefault();
        ev.stopPropagation();
        off = true;
        stop();
      };
      startDrag(e, {
        onMove(ev, first) {
          if (first) {
            dragged();
            el.dataset.dagCalMoving = edge ?? "";
            /* The resize cursor for as long as an end is held, wherever the pointer goes: the
               item's own axis, which is the days of a bar and the clock of a block on either grid. */
            if (edge) document.documentElement.dataset.dagCalPulling = (axis ?? from.axis) === "y" ? "y" : "x";
            addEventListener("keydown", esc, true);
          }
          if (off) return;
          last = { x: ev.clientX, y: ev.clientY };
          const s = spotAt(host.current, ev.clientX, ev.clientY);
          if (!s) return;
          next = at(s);
          if (next) show(next);
        },
        onDrop() {
          if (!off && next && !idle(item, next)) onWrite(item, next, last);
        },
        onEnd() {
          stop();
          removeEventListener("keydown", esc, true);
        },
      });
    },
    [host, onWrite, onGhost],
  );
}

/* -- a week, or a run of days --------------------------------------------------------------- */

function Columns({ days, today, items, onOpen, onMenu, onAsk, onWrite }: Grid & { days: string[] }) {
  const bars = lanes(
    items.filter((i) => i.allDay),
    days,
  );
  /* Three lanes, then how many more each day holds, which unfolds the row: a week with a
     trip, two tasks and four notes on a Monday pushed the hours below the fold, and a row that
     scrolled on its own hid them from anyone who did not think to scroll it. */
  const [unfolded, setUnfolded] = useState(false);
  const deep = Math.max(1, ...bars.map((b) => b.lane + 1));
  const folded = !unfolded && deep > ALLDAY_LANES;
  const kept = folded ? bars.filter((b) => b.lane < ALLDAY_LANES) : bars;
  const more = folded
    ? days.map((_, i) => bars.filter((b) => b.lane >= ALLDAY_LANES && b.col <= i && i < b.col + b.span).length)
    : [];
  const count = folded ? ALLDAY_LANES + 1 : deep;
  const top = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drawDays = useDayRange(top, (from, to, x, y) => onAsk?.(from, to === from ? null : to, x, y));
  /* Where a block being moved would land: the day, its top and length in the grid's minutes, and the
     time it would start — drawn as a ghost in that day's column while the pointer is held. One
     gesture for the all-day row and the grid, so a thing can be taken from one to the other. */
  const [moving, setMoving] = useState<Ghost | null>(null);
  const cols = useRef<HTMLDivElement>(null);
  const grab = useGrab(cols, (item, next, at) => onWrite?.(item, next, at), setMoving);

  /* Opened on the working day rather than on midnight — once, when the grid first has a height. */
  useLayoutEffect(() => {
    const el = scroller.current;
    const grid = el?.querySelector<HTMLElement>(".dag-cal-grid");
    if (el && grid) el.scrollTop = (grid.scrollHeight * FIRST_HOUR) / 24;
  }, []);

  return (
    <div className="dag-cal-cols" ref={cols} style={{ "--days": days.length } as CSSProperties}>
      <div className="dag-cal-cols__head" role="row">
        <span className="dag-cal-gutter" aria-hidden="true" />
        {days.map((d) => (
          <div key={d} role="columnheader" className="dag-cal-cols__day" data-today={d === today ? "" : undefined}>
            <span className="dag-cal-cols__weekday">{WEEKDAY.format(calendarDate(d))}</span>
            <span className="dag-cal-cols__n">{Number(d.slice(8, 10))}</span>
          </div>
        ))}
      </div>
      <div
        className="dag-cal-allday"
        ref={top}
        style={{ "--lanes": count } as CSSProperties}
        onPointerDown={onAsk ? drawDays : undefined}
        data-dag-cal-allday=""
      >
        <span className="dag-cal-gutter dag-cal-allday__label">
          All day
          {unfolded && deep > ALLDAY_LANES ? (
            <button
              type="button"
              className="dag-cal-more dag-cal-allday__less"
              data-dag-cal-allday-less=""
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setUnfolded(false)}
            >
              Less
            </button>
          ) : null}
        </span>
        {days.map((d, i) => (
          <div key={d} className="dag-cal-allday__cell" data-dag-cal-day={d} style={{ gridColumn: i + 2 }} />
        ))}
        {more.map((n, i) =>
          n ? (
            <button
              key={`more-${days[i]}`}
              type="button"
              className="dag-cal-more"
              data-dag-cal-allday-more={days[i]}
              style={{ gridColumn: i + 2, gridRow: ALLDAY_LANES + 1 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setUnfolded(true)}
            >
              {n} more
            </button>
          ) : null,
        )}
        {kept.map((b) => (
          <ItemLink
            key={itemKey(b.item)}
            {...cutOf(b)}
            style={{ gridColumn: `${b.col + 2} / span ${b.span}`, gridRow: b.lane + 1 }}
            grab={onWrite ? grab : undefined}
            axis="x"
            onOpen={onOpen}
            onMenu={onMenu}
          />
        ))}
      </div>
      <div className="dag-cal-scroll" ref={scroller}>
        <div className="dag-cal-grid">
          <div className="dag-cal-hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="dag-cal-hours__h" style={{ "--at": h * 60 } as CSSProperties}>
                {h === 0 ? "" : `${String(h).padStart(2, "0")}:00`}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <DayColumn
              key={d}
              day={d}
              today={d === today}
              items={items}
              moving={moving?.day === d ? moving : null}
              grab={onWrite ? grab : undefined}
              onOpen={onOpen}
              onMenu={onMenu}
              onAsk={onAsk}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Where a block being moved or pulled would land, in one day's column of the hour grid. */
interface Ghost {
  day: string;
  top: number;
  len: number;
  /** The time it would start, and end. */
  label: string;
  end: string;
  title: string;
}

/** A range a drag on empty time is drawing, in minutes from the day's midnight. */
interface Range {
  from: number;
  to: number;
}

/** What a drag on empty time paints on a day's hour track. */
function RangeGhost({ range }: { range: Range | null }) {
  return range ? (
    <div className="dag-cal-ghost" style={{ "--at": range.from, "--len": range.to - range.from } as CSSProperties} />
  ) : null;
}

/** The ghost of an item being moved or pulled, saying the time it would start and end. */
function MovingGhost({ moving }: { moving: Ghost | null }) {
  return moving ? (
    <div
      className="dag-cal-ghost dag-cal-ghost--move"
      data-dag-cal-moving-to={moving.label}
      data-dag-cal-moving-end={moving.end}
      style={{ "--at": moving.top, "--len": moving.len } as CSSProperties}
    >
      <span className="dag-calendar__time">
        {moving.label} – {moving.end}
      </span>{" "}
      <span className="dag-calendar__name">{moving.title}</span>
    </div>
  ) : null;
}

/**
 * The press that draws a new event on one day's hour track — down its column in the week, across
 * its row in the rows view. **The arithmetic is the model's** (`minutesAt`, `snapMinute`,
 * `clockOf`), so a drag lands on the same quarter hour whichever way the hours run, and a click
 * makes the same hour on the half hour in both.
 */
function useTimeDraw(day: string, axis: "x" | "y", onAsk?: (start: string, end: string | null, x: number, y: number) => void) {
  const [range, setRange] = useState<Range | null>(null);
  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !onAsk) return;
      const box = e.currentTarget.getBoundingClientRect();
      const minute = (x: number, y: number) => minutesAt(box, { x, y }, axis);
      const from = snapMinute(minute(e.clientX, e.clientY), SNAP);
      let span: Range = { from, to: from + SNAP };
      let x = e.clientX;
      let y = e.clientY;
      /* A grid minute is a wall-clock reading here, so the drag writes the time its label says. */
      const at = (m: number) => timeOf(momentAt(day, clockOf(m)));
      e.preventDefault();
      startDrag(e, {
        onMove(ev) {
          x = ev.clientX;
          y = ev.clientY;
          const m = snapMinute(minute(ev.clientX, ev.clientY), SNAP);
          span = { from: Math.min(from, m), to: Math.max(from, m) + SNAP };
          setRange(span);
        },
        onDrop() {
          onAsk(at(span.from), at(Math.min(DAY_MINUTES, span.to)), x, y);
        },
        onClick() {
          const start = snapMinute(minute(x, y), CLICK);
          const to = Math.min(DAY_MINUTES, start + 60);
          setRange({ from: start, to });
          onAsk(at(start), at(to), x, y);
        },
        onEnd() {
          /* Held for a moment after a click so the hour it made is seen, then let go. */
          setTimeout(() => setRange(null), 150);
        },
      });
    },
    [day, axis, onAsk],
  );
  return { range, onPointerDown: onAsk ? onPointerDown : undefined };
}

/**
 * One day's hour grid: its timed events side by side where they overlap, the line that marks now,
 * and the drag that draws a new one — snapped to a quarter of an hour, and an hour on the half hour
 * for a click.
 */

function DayColumn({
  day,
  today,
  items,
  moving,
  grab,
  onOpen,
  onMenu,
  onAsk,
}: {
  day: string;
  today: boolean;
  items: CalItem[];
  moving: Ghost | null;
  grab?: Grab;
  onOpen(name: string): void;
  onMenu: AskMenu;
  onAsk?(start: string, end: string | null, x: number, y: number): void;
}) {
  const placed = useMemo(() => blocks(items, day), [items, day]);
  const { range, onPointerDown } = useTimeDraw(day, "y", onAsk);
  const now = today
    ? (() => {
        const at = wallOf(Date.now());
        return at.hour * 60 + at.minute;
      })()
    : null;

  return (
    <div className="dag-cal-column" data-dag-cal-column={day} data-today={today ? "" : undefined} onPointerDown={onPointerDown}>
      <RangeGhost range={range} />
      {placed.map((b) => (
        <ItemLink
          key={itemKey(b.item)}
          {...cutOf(b)}
          style={{ "--at": b.top, "--len": b.length, "--col": b.col, "--of": b.of } as CSSProperties}
          short={b.length < SHORT_BLOCK}
          grab={grab}
          axis="y"
          onOpen={onOpen}
          onMenu={onMenu}
        />
      ))}
      <MovingGhost moving={moving} />
      {now !== null ? <div className="dag-cal-now" style={{ "--at": now } as CSSProperties} aria-hidden="true" /> : null}
    </div>
  );
}

/* -- a week as rows --------------------------------------------------------------------------- */

/**
 * The week turned on its side: **one row to a day**, the day and its all-day things at the start of
 * the row, and the hours of the day across it. It is the same seven days and the same items as
 * `Columns`; only the drawing turns. A timed event is `blocks`' `top` and `length` — minutes into the
 * day — read as a left edge and a width, and *side by side where they overlap* becomes lanes down the
 * row, so an event is never shorter than the 24px floor.
 *
 * The gestures are the page's, not this file's second copy: `useTimeDraw` draws a new event, `useGrab`
 * moves one and pulls its ends (the same `spotAt`, the same `minutesAt`), and `useDayRange` makes an
 * all-day event across the days at the start of the rows.
 */
function Rows({ days, today, items, onOpen, onMenu, onAsk, onWrite }: Grid & { days: string[] }) {
  const cols = useRef<HTMLDivElement>(null);
  const [moving, setMoving] = useState<Ghost | null>(null);
  const grab = useGrab(cols, (item, next, at) => onWrite?.(item, next, at), setMoving);
  return (
    <div className="dag-cal-rows" ref={cols} data-dag-cal-rows="">
      <div className="dag-cal-rows__head">
        <span className="dag-cal-rows__corner" aria-hidden="true" />
        <span className="dag-cal-rows__allday" aria-hidden="true">
          All day
        </span>
        <div className="dag-cal-rows__hours" aria-hidden="true">
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="dag-cal-rows__hour" style={{ "--at": h * 60 } as CSSProperties}>
              {h % 2 === 0 && h > 0 ? `${String(h).padStart(2, "0")}:00` : ""}
            </span>
          ))}
        </div>
      </div>
      {days.map((d) => (
        <DayRow
          key={d}
          day={d}
          today={d === today}
          items={items}
          host={cols}
          moving={moving?.day === d ? moving : null}
          grab={onWrite ? grab : undefined}
          onOpen={onOpen}
          onMenu={onMenu}
          onAsk={onAsk}
        />
      ))}
    </div>
  );
}

/**
 * One day of the rows: its date and every all-day thing it holds at the start, then the day's track
 * with the hours across. Overlapping timed events take a lane each, 26px apart, so each one is 24px
 * tall; the row grows to hold them — and any all-day things — and the track fills it.
 */
function DayRow({
  day,
  today,
  items,
  host,
  moving,
  grab,
  onOpen,
  onMenu,
  onAsk,
}: {
  day: string;
  today: boolean;
  items: CalItem[];
  /** The rows view, which holds every day's start cell: a drag across days paints them all. */
  host: RefObject<HTMLElement | null>;
  moving: Ghost | null;
  grab?: Grab;
  onOpen(name: string): void;
  onMenu: AskMenu;
  onAsk?(start: string, end: string | null, x: number, y: number): void;
}) {
  const placed = useMemo(() => blocks(items, day), [items, day]);
  /* Everything all day on this day — a trip shows on each day of it, as a day reads it. */
  const allDay = useMemo(() => items.filter((i) => i.allDay && i.first <= day && day <= i.last), [items, day]);
  const lanes = Math.max(1, ...placed.map((b) => b.col + 1));
  const drawDays = useDayRange(host, (from, to, x, y) => onAsk?.(from, to === from ? null : to, x, y));
  const { range, onPointerDown } = useTimeDraw(day, "x", onAsk);
  const now = today
    ? (() => {
        const at = wallOf(Date.now());
        return at.hour * 60 + at.minute;
      })()
    : null;
  return (
    <div className="dag-cal-row" data-today={today ? "" : undefined}>
      <div className="dag-cal-row__day">
        <span className="dag-cal-row__weekday">{WEEKDAY.format(calendarDate(day))}</span>
        <span className="dag-cal-row__n">{Number(day.slice(8, 10))}</span>
      </div>
      <div
        className="dag-cal-row__start"
        data-dag-cal-day={day}
        data-dag-cal-start={day}
        onPointerDown={onAsk ? drawDays : undefined}
      >
        {allDay.map((item) => (
          <ItemLink key={itemKey(item)} item={item} grab={grab} axis="y" onOpen={onOpen} onMenu={onMenu} />
        ))}
      </div>
      <div
        className="dag-cal-row__track"
        data-dag-cal-row={day}
        style={{ "--lanes": lanes } as CSSProperties}
        onPointerDown={onPointerDown}
      >
        <RangeGhost range={range} />
        {placed.map((b) => (
          <ItemLink
            key={itemKey(b.item)}
            {...cutOf(b)}
            style={{ "--at": b.top, "--len": b.length, "--lane": b.col } as CSSProperties}
            grab={grab}
            axis="x"
            onOpen={onOpen}
            onMenu={onMenu}
          />
        ))}
        <MovingGhost moving={moving} />
        {now !== null ? <div className="dag-cal-now" style={{ "--at": now } as CSSProperties} aria-hidden="true" /> : null}
      </div>
    </div>
  );
}

/* -- the card that sets up what was drawn ----------------------------------------------------- */

/**
 * What a drawn range becomes: a title, its start and end, whether it is all day, and an optional
 * description. Enter still makes the event at once, so the quick path is the one it was; Escape
 * leaves nothing.
 *
 * The fields are the event bar's (`EventBar`): the same writers, so a time is shown and written in
 * the viewer's zone, a start changed keeps how long it is (`withStart`), an end that would come
 * before the start is moved an hour on (`withEnd`), and the switch takes the event to the all-day
 * row and back (`withAllDay`). The title alone keeps its own field, focused, above them.
 *
 * Placed where the drag ended and nudged back inside the window. It owns its own Escape and stops
 * it, the settings card's rule, so the window's handlers never see a key meant for it.
 */
function NewEvent({
  making,
  locked = false,
  onMake,
  onClose,
}: {
  making: Making;
  /** The app is read-only: the card opens to say why, and nothing it offers can write. */
  locked?: boolean;
  onMake(title: string, when: NoteEvent, description: string): Promise<void>;
  onClose(): void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [draft, setDraft] = useState<NoteEvent>(() =>
    making.end ? { start: making.start, end: making.end } : { start: making.start },
  );
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState({ x: making.x, y: making.y });
  /* The zone is read below (`zoneName`), so a change of it draws the card again. */
  useZone();
  const f = fieldsOf(draft);
  const zone = f.allDay ? "" : zoneName(momentOf(draft.start));
  const id = useId();
  const allDayId = `${id}all-day`;
  const startDayId = `${id}start-day`;
  const startTimeId = `${id}start-time`;
  const endDayId = `${id}end-day`;
  const endTimeId = `${id}end-time`;
  const off = locked || busy;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(8, Math.min(making.x + 8, innerWidth - r.width - 8)),
      y: Math.max(8, Math.min(making.y + 8, innerHeight - r.height - 8)),
    });
    titleField.current?.focus();
  }, [making]);
  usePressOutside(ref, onClose);

  /* The event bar's writers: an end nobody has stays no line, not an empty one (`asEvent`). */
  const setAllDay = (on: boolean) => setDraft((d) => asEvent(withAllDay(d, on)));
  const setStart = (day: string, time?: string) => setDraft((d) => asEvent(withStart(d, day, time)));
  const setEnd = (day: string, time?: string) => setDraft((d) => asEvent(withEnd(d, day, time)));

  const submit = async () => {
    if (locked) return void refuseLocked();
    if (busy) return;
    setBusy(true);
    await onMake(title, draft, description);
    onClose();
  };
  return (
    <form
      ref={ref}
      className="dag-calendar__new"
      data-dag-calendar-new=""
      style={{ left: pos.x, top: pos.y }}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e: ReactKeyboardEvent) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <input
        ref={titleField}
        type="text"
        className="dag-calendar__new-field dag-calendar__new-title"
        placeholder="New event"
        aria-label="The event's title"
        value={title}
        disabled={busy}
        readOnly={locked}
        aria-disabled={locked || undefined}
        title={locked ? LOCK_HINT : undefined}
        data-dag-calendar-new-title=""
        data-dag-readonly-blocked={locked ? "" : undefined}
        onChange={(e) => setTitle(e.target.value)}
      />
      <p className="dag-calendar__new-when" data-dag-calendar-new-when="">
        <CalendarClock size={14} strokeWidth={2} aria-hidden="true" />
        <span>{whenWords(draft)}</span>
        {zone ? (
          <span
            className="dag-calendar__new-zone"
            title={`Shown in ${currentZone().replace(/_/g, " ")}, and written with its offset. Settings → Calendar changes the time zone.`}
          >
            {zone}
          </span>
        ) : null}
      </p>
      {locked ? (
        <p className="dag-calendar__new-locked" data-dag-calendar-new-locked="" title={LOCK_HINT}>
          <Lock size={14} strokeWidth={2} aria-hidden="true" />
          <span>Read only — unlock to make an event.</span>
          <button
            type="button"
            className="dag-calendar__new-cancel"
            data-dag-calendar-new-unlock=""
            onClick={() => setLocked(false)}
          >
            Unlock
          </button>
        </p>
      ) : null}
      <div className="dag-calendar__new-allday">
        <label htmlFor={allDayId} className="dag-calendar__new-label">
          <Sun size={14} strokeWidth={2} aria-hidden="true" />
          All day
        </label>
        <Switch
          id={allDayId}
          checked={f.allDay}
          disabled={off}
          data-dag-calendar-new-allday=""
          onChange={(e) => setAllDay(e.target.checked)}
        />
      </div>
      <div className="dag-calendar__new-times">
        <label htmlFor={startDayId}>Starts</label>
        <input
          id={startDayId}
          type="date"
          className="dag-calendar__new-field"
          value={f.startDay}
          disabled={off}
          data-dag-calendar-new-start-day=""
          onChange={(e) => e.target.value && setStart(e.target.value)}
        />
        {f.allDay ? (
          <span aria-hidden="true" />
        ) : (
          <input
            id={startTimeId}
            type="time"
            step={900}
            className="dag-calendar__new-field"
            value={f.startTime}
            disabled={off}
            aria-label="Start time"
            data-dag-calendar-new-start-time=""
            onChange={(e) => e.target.value && setStart(f.startDay, e.target.value)}
          />
        )}
        <label htmlFor={endDayId}>Ends</label>
        <input
          id={endDayId}
          type="date"
          className="dag-calendar__new-field"
          value={f.endDay}
          min={f.startDay}
          disabled={off}
          data-dag-calendar-new-end-day=""
          onChange={(e) => e.target.value && setEnd(e.target.value)}
        />
        {f.allDay ? (
          <span aria-hidden="true" />
        ) : (
          <input
            id={endTimeId}
            type="time"
            step={900}
            className="dag-calendar__new-field"
            value={f.endTime}
            disabled={off}
            aria-label="End time"
            data-dag-calendar-new-end-time=""
            onChange={(e) => e.target.value && setEnd(f.endDay, e.target.value)}
          />
        )}
      </div>
      <textarea
        className="dag-calendar__new-field dag-calendar__new-description"
        placeholder="Description (optional)"
        aria-label="The event's description"
        rows={2}
        value={description}
        disabled={off}
        data-dag-calendar-new-description=""
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="dag-calendar__new-acts">
        <button type="button" className="dag-calendar__new-cancel" onClick={onClose}>
          Cancel
        </button>
        <button
          type="submit"
          className="dag-calendar__new-make"
          data-dag-calendar-new-make=""
          aria-disabled={locked || undefined}
          title={locked ? LOCK_HINT : undefined}
          disabled={busy}
        >
          Make it
        </button>
      </div>
    </form>
  );
}
