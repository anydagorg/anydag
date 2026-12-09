import { CalendarPlus } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

import { dayWords } from "@/calendar/model";
import { readAs, readTyped, retimed, typedEvent, type TypedTime } from "@/calendar/typed";
import { refuseLocked } from "@/settings/lock";

import { useCommands, type RunCommand } from "./commands";
import { makeEvent, tellRefused, useCalendarHand, type EventHome } from "./eventMake";
import { useTabActive } from "./tabs/keep";
import { isTyping } from "./taskList";

/**
 * **An event is made as a row to type in** (#746, decision C5.2): `N`, a press on the empty part of
 * a day, a drag over empty hours or *New event* opens it in that day. A time typed first is its time
 * (`src/calendar/typed.ts`), Enter makes it, Escape leaves nothing, and a row left with no name
 * closes and makes no file. The event made is in hand: its item takes the focus once the list has it.
 * A create that did not land keeps the words in the row and is said by the shell's toast, *Not made*
 * with *Try again* (`tellRefused`, #983), which outlives the row when the range changed before the
 * answer (#984).
 *
 * One row at a time, the Calendar page's. Each drawing — a list's day, the hours' column and strip, a
 * month's week, a phone's list — asks {@link useEventRows} whether the row is in it and draws
 * {@link EventRow} there.
 */

export interface Row {
  /** A new number each time the row is opened or moved, which takes the caret to it. */
  seq: number;
  day: string;
  /** Its last day, when it was drawn over several. */
  last: string;
  words: string;
  /** The time it was drawn at in Hours, which puts it in that day's column. */
  at?: TypedTime;
  busy: boolean;
}

export interface EventRows {
  row: Row | null;
  /** A row on `day`, or through `last`; `at` is a time pressed or dragged over in Hours. A name already typed goes with it. */
  open(day: string, last?: string, at?: TypedTime): void;
  type(words: string): void;
  make(): void;
  /** The row lost the focus: one with no name closes. */
  leave(seq: number): void;
  /** Escape: nothing is left, and the focus goes back where it was. */
  cancel(): void;
}

const Context = createContext<EventRows | null>(null);
export const EventRowsProvider = Context.Provider;
export const useEventRows = (): EventRows | null => useContext(Context);

/** What the row reads of its page. */
interface Page {
  main: RefObject<HTMLElement | null>;
  locked: boolean;
  today: string;
  /** The day the range is around. */
  anchor: string;
  first: string;
  last: string;
  view: string;
  home: EventHome;
  /** Whether the list holds a file of this name as an event. */
  listed(name: string): boolean;
}

/** An event just made, waiting for the list: `seq` is the row that made it, none when it was made elsewhere. */
interface Coming {
  name: string;
  day: string;
  seq?: number;
}

/** How long a made event is waited for before the row gives up its place. */
const WAIT_MS = 5000;

/** Every attribute by which something on the calendar says which day it is of. */
const DAY_HOOKS = [
  "data-dag-cal-day",
  "data-dag-cal-hrs-column",
  "data-dag-cal-hrs-cell",
  "data-dag-cal-day-open",
  "data-dag-cal-hrs-pick",
  "data-dag-cal-hrs-more",
  "data-dag-cal-more",
  "data-dag-cal-first",
  "data-dag-cal-anchor",
];
const OF_A_DAY = DAY_HOOKS.map((a) => `[${a}]`).join(",");

function dayOfElement(root: HTMLElement, el: Element | null): string | undefined {
  const hit = el?.closest(OF_A_DAY);
  if (!hit || !root.contains(hit)) return undefined;
  return DAY_HOOKS.map((a) => hit.getAttribute(a)).find((d) => d !== null) ?? undefined;
}

const isDrawn = (root: HTMLElement, day: string): boolean =>
  root.querySelector(`[data-dag-cal-day="${day}"],[data-dag-cal-hrs-column="${day}"],[data-dag-cal-hrs-cell="${day}"]`) !== null;

/**
 * **The day in hand**: the day of what has the focus; else, on a phone's month, the day chosen; else
 * the day last pressed or focused; else today; else the day the range is around — always one that is
 * drawn.
 */
function inHand(page: Page, held: string | undefined): string {
  const root = page.main.current;
  if (!root) return page.anchor;
  const chosen = root.querySelector("[data-dag-cal-dots-list]")?.getAttribute("data-dag-cal-dots-list") ?? undefined;
  const asked = [dayOfElement(root, document.activeElement), chosen, held, page.today, page.anchor];
  return asked.find((d) => d !== undefined && d >= page.first && d <= page.last && isDrawn(root, d)) ?? page.anchor;
}

/** The made event's item; where its day holds too many to draw it, that day's *N more*; else the day's heading. */
function itemFor(root: HTMLElement, { name, day }: Coming): HTMLElement | null {
  return (
    root.querySelector<HTMLElement>(`[data-dag-cal-item="${CSS.escape(name)}"]`) ??
    root.querySelector<HTMLElement>(`[data-dag-cal-more="${day}"],[data-dag-cal-hrs-more="${day}"]`) ??
    root.querySelector<HTMLElement>(`[data-dag-cal-day-open="${day}"]`)
  );
}

/**
 * Whether the focus may be taken to a made event: nothing has it — the row that made it is gone — or,
 * for one made from find and run, nothing that is being typed into or is a menu or a dialog.
 */
function free(coming: Coming): boolean {
  const at = document.activeElement;
  if (at === null || at === document.body) return true;
  return coming.seq === undefined && !isTyping(at) && !at.closest("[role=dialog],[role=menu]");
}

/** `N`, bare: never typed into a field, nor aimed at a menu or a dialog. */
function isNewKey(e: KeyboardEvent): boolean {
  if (e.key.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return false;
  if (isTyping(e.target) || document.querySelector('[aria-modal="true"]')) return false;
  return !(e.target as Element | null)?.closest?.("[role=menu],[role=dialog],[role=listbox]");
}

/** The made event is taken in hand once the list has it, and the row that made it gives way to it then. */
function useComing(page: RefObject<Page>, listed: Page["listed"], row: Row | null, drop: (seq: number) => void) {
  const [coming, setComing] = useState<Coming | null>(null);
  const wanted = useRef<Coming | null>(null);
  useEffect(() => {
    if (!coming) return;
    const arrive = () => {
      if (coming.seq !== undefined) drop(coming.seq);
      wanted.current = coming;
      setComing(null);
    };
    if (listed(coming.name)) return arrive();
    const waited = setTimeout(arrive, WAIT_MS);
    return () => clearTimeout(waited);
  }, [coming, listed, drop]);
  useLayoutEffect(() => {
    const next = wanted.current;
    const root = page.current.main.current;
    if (!next || !root || (next.seq !== undefined && row?.seq === next.seq)) return;
    wanted.current = null;
    if (free(next)) itemFor(root, next)?.focus();
  });
  return setComing;
}

/** Escape's way back: to what had the focus when the row opened, or else the row's day's heading. */
function useWayBack(page: RefObject<Page>) {
  const opener = useRef<HTMLElement | null>(null);
  const owed = useRef<string | null>(null);
  useLayoutEffect(() => {
    const day = owed.current;
    if (day === null) return;
    owed.current = null;
    const was = opener.current;
    if (was?.isConnected) return was.focus();
    page.current.main.current?.querySelector<HTMLElement>(`[data-dag-cal-day-open="${day}"]`)?.focus();
  });
  return useMemo(
    () => ({
      /** The row is opening: remember where the focus is, unless it is in the row already. */
      note() {
        const at = document.activeElement;
        if (at instanceof HTMLElement && !at.closest(".dag-cal-add")) opener.current = at === document.body ? null : at;
      },
      owe(day: string) {
        owed.current = day;
      },
    }),
    [],
  );
}

/** Whether a pointer is down, which a row being left waits for: a press must land on what was under it. */
function usePointerDown(): RefObject<boolean> {
  const down = useRef(false);
  useEffect(() => {
    const on = () => (down.current = true);
    const off = () => (down.current = false);
    addEventListener("pointerdown", on, true);
    addEventListener("pointerup", off, true);
    addEventListener("pointercancel", off, true);
    return () => {
      removeEventListener("pointerdown", on, true);
      removeEventListener("pointerup", off, true);
      removeEventListener("pointercancel", off, true);
    };
  }, []);
  return down;
}

/** The row's own state: one, wherever it is drawn. */
function useRow(of: Page) {
  const page = useRef(of);
  page.current = of;
  const [row, setRow] = useState<Row | null>(null);
  const now = useRef(row);
  now.current = row;
  const count = useRef(0);
  const back = useWayBack(page);
  const down = usePointerDown();
  const drop = useCallback((seq: number) => setRow((was) => (was?.seq === seq ? null : was)), []);
  const setComing = useComing(page, of.listed, row, drop);
  /* Another range is another page of days: the row goes with the one it was in. A create still out
     is said by the toast whatever it answers, so the row need not wait for it (#984). */
  useEffect(() => setRow(null), [of.first, of.last, of.view]);
  /* A page taken down has no row to try again in: the toast makes it. */
  useEffect(
    () => () => {
      now.current = null;
    },
    [],
  );

  const open = useCallback(
    (day: string, last: string = day, at?: TypedTime) => {
      if (page.current.locked) return void refuseLocked();
      /* A create in flight keeps its row: its words are read only until the answer. */
      if (now.current?.busy) return;
      back.note();
      const seq = ++count.current;
      const had = now.current && readTyped(now.current.words).name ? now.current.words : "";
      const words = at ? retimed(had, at) : had;
      setRow({ seq, day, last: last > day ? last : day, at, words, busy: false });
    },
    [back],
  );
  const type = useCallback((words: string) => setRow((was) => was && { ...was, words }), []);
  /* The toast of the last refusal, taken back when the row tries again. */
  const told = useRef(() => {});
  const make = useCallback(async () => {
    const was = now.current;
    if (!was || was.busy) return;
    const event = typedEvent(was.words, was.day, was.last);
    if (!event) return;
    if (page.current.locked) return void refuseLocked();
    told.current();
    setRow({ ...was, busy: true });
    const home = page.current.home;
    const made = await makeEvent(event, home);
    if (!("error" in made)) return setComing({ name: made.name, day: was.day, seq: was.seq });
    setRow((r) => (r?.seq === was.seq ? { ...r, busy: false } : r));
    /* Try again is the row's Enter while the row stands, and the toast's own make once it is gone. */
    const again = () => now.current?.seq === was.seq && (void remake.current(), true);
    told.current = tellRefused({ event, home, day: was.day, why: made.error, again });
  }, [setComing]);
  const remake = useRef(make);
  remake.current = make;
  const leave = useCallback(
    (seq: number) => {
      const close = () => setRow((was) => (was?.seq === seq && !was.busy && !readTyped(was.words).name ? null : was));
      if (down.current) addEventListener("pointerup", () => setTimeout(close), { once: true });
      else close();
    },
    [down],
  );
  const cancel = useCallback(() => {
    const was = now.current;
    if (!was || was.busy) return;
    back.owe(was.day);
    setRow(null);
  }, [back]);

  const rows = useMemo<EventRows>(
    () => ({ row, open, type, make: () => void make(), leave, cancel }),
    [row, open, type, make, leave, cancel],
  );
  const arrived = useCallback((name: string, day: string) => setComing({ name, day }), [setComing]);
  return { rows, page, arrived };
}

/**
 * The Calendar page's row, and its ways in: `N`, *New event* in find and run while this page is in
 * front, and the hand the shell asks for the day an event made elsewhere goes on. `held` is what the
 * page wires on its own element to know which day was last pressed or focused.
 */
export function useEventRow(of: Page) {
  const { rows, page, arrived } = useRow(of);
  const active = useTabActive();
  const held = useRef<string | undefined>(undefined);
  const dayInHand = useCallback(() => inHand(page.current, held.current), [page]);
  const { open } = rows;
  const openInHand = useCallback(() => open(dayInHand()), [open, dayInHand]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isNewKey(e)) return;
      e.preventDefault();
      openInHand();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [active, openInHand]);

  const commands = useMemo<RunCommand[]>(
    () => [
      {
        id: "app:new-event",
        label: "New event",
        icon: CalendarPlus,
        keys: "N",
        refused: of.locked ? "Read only" : undefined,
        run: openInHand,
      },
    ],
    [of.locked, openInHand],
  );
  useCommands(commands, 0, active);
  useCalendarHand({ day: dayInHand, home: of.home, made: arrived }, active);

  const hold = useCallback(
    (e: { target: EventTarget }) => {
      const root = page.current.main.current;
      held.current = (root && dayOfElement(root, e.target as Element)) || held.current;
    },
    [page],
  );
  return { rows, openInHand, held: { onPointerDownCapture: hold, onFocusCapture: hold } };
}

const stop = (e: ReactPointerEvent) => {
  e.stopPropagation();
  /* A press beside the words, on the line that reads them back, keeps the caret where it is. */
  if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
};

/** The row itself: its words, and under them what Enter would make. */
export function EventRow({
  place,
  style,
}: {
  /** What draws it: a list's day, the hours' column or strip, or a month's week. */
  place: "list" | "hours" | "strip" | "month";
  style?: CSSProperties;
}) {
  const rows = useEventRows();
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const row = rows?.row;
  const seq = row?.seq;
  useLayoutEffect(() => {
    const el = field.current;
    if (!el || seq === undefined) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [seq]);
  if (!rows || !row) return null;
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Enter") rows.make();
    else rows.cancel();
  };
  return (
    <div
      className="dag-cal-add"
      data-dag-cal-add={row.day}
      data-dag-cal-add-at={place}
      style={style}
      onPointerDown={stop}
      onClick={(e) => e.stopPropagation()}
    >
      <input
        ref={field}
        type="text"
        className="dag-cal-add__words"
        placeholder="New event"
        aria-label={`New event on ${dayWords(row.day)}: a time first, then its name`}
        aria-describedby={id}
        aria-busy={row.busy || undefined}
        readOnly={row.busy}
        autoComplete="off"
        value={row.words}
        data-dag-cal-add-words=""
        onChange={(e) => rows.type(e.target.value)}
        onKeyDown={onKey}
        onBlur={(e) => {
          /* The window lost the focus, not the row: it is still where the caret is. */
          if (document.activeElement !== e.target) rows.leave(row.seq);
        }}
      />
      <p id={id} className="dag-cal-add__reads dag-voice-fact" data-dag-cal-add-reads="">
        {readAs(row.words, row.last > row.day ? dayWords(row.last) : undefined)}
      </p>
    </div>
  );
}
