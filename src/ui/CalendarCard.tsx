import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { CalendarClock, FileDown } from "lucide-react";

import { planTask, projectCall, setEvent, setTask, type BoardTree } from "@/board/useBoard";
import { placeCard, startOfText, type Placed } from "@/calendar/card";
import { asksScope, editedFront, type EventEdit } from "@/calendar/eventEdit";
import { dayWords, momentWords, whenWords, type CalItem } from "@/calendar/model";
import { rememberOccurrence } from "@/calendar/openedOn";
import { useZone } from "@/calendar/usePrefs";
import { dayOf, eventOf, momentOf, type NoteEvent } from "@/note/event";
import { memberOf, type ProjectChange } from "@/note/project";
import { occurrences, untilProblem } from "@/note/series";
import { today as todayHere, type Task, type TaskChange } from "@/note/task";
import { currentZone } from "@/note/zone";
import { LOCK_HINT } from "@/settings/lock";

import { cardKey, type CardTarget } from "./cardPress";
import { keptWords } from "./calendarItem";
import { Button } from "./controls";
import { DatePick } from "./DateTime";
import { EventWords } from "./EventBar";
import { FileLine, LineItem } from "./FileLine";
import { ProjectWords } from "./ProjectBar";
import { changedTask } from "./taskList";
import type { useProjects } from "./taskMenus";
import { TaskWords } from "./TaskPanel";
import type { NewTab } from "./tabs/intent";
import { RefusedToast } from "./Toast";

/**
 * **The card a thing on the calendar opens as** (#745, decisions C4.0 and C5.1): where it was
 * pressed, **beside it and never over it** (`placeCard`), so the week keeps its seven columns. Its
 * title, the line of words that are each a control — the event's, the task's or the mark's — the
 * start of its text, and *Open*. The focus goes to *Open*, so `Enter` again opens it as a page in a
 * tab of its own; `Esc` shuts it and gives the focus back to what it was opened from. An event from
 * another calendar is no file: its card says which calendar, and offers *Keep in the vault* and
 * nothing that changes it.
 *
 * Every change is a write to the thing's file by the route that writes it, and the page draws it at
 * once (`settle`), so the row moves. A series asks *this one* or *all* (`ask`) when its time, place
 * or reminder changes. A non-modal `dialog` on the popover layer, so Escape closes it before
 * anything under it (`ui/escape.ts`).
 */

/** What this page has written and the list does not say yet. */
interface CardMoved {
  task?: Task;
  event?: NoteEvent;
}

/** What a series' question answers its card with. */
export interface Answered {
  /** *This one*: the file the occurrence became. */
  copy?: string;
}

export interface CardPage {
  /** The listing with what the page has written laid over it. */
  list: BoardTree;
  projects: ReturnType<typeof useProjects>;
  locked: boolean;
  onOpen(name: string, tab?: NewTab): void;
  onKeep(item: CalItem): void;
  onFollow(name: string): void;
  settle(name: string, got: CardMoved | null): void;
  /** Ask *this one* or *all* of a change to an occurrence, at a point on the glass. */
  ask(item: CalItem, change: EventEdit, at: { x: number; y: number }, how: { base?: string; done(got: Answered): void }): void;
  /** Whether that question is up. */
  asking: boolean;
}

interface Open {
  /* One per press, so a card retargeted by its own change is the same card. */
  seq: number;
  target: CardTarget;
  anchor: HTMLElement;
  /** The calendar it was opened in, where the thing is looked for again once it moves. */
  host: Element;
}

/** What a card was opened from, as it is drawn now: the thing pressed, or where it moved to. */
function anchorOf(open: Open): HTMLElement | null {
  const key = cardKey(open.target);
  if (open.anchor.isConnected && open.anchor.dataset.dagCardFor === key) return open.anchor;
  return open.host.querySelector<HTMLElement>(`[data-dag-card-for="${CSS.escape(key)}"]`);
}

/** The file a card is about, and the occurrence of a series it is one of. */
const fileOf = (target: CardTarget): { name: string; occurrence?: string } =>
  target.kind === "project" ? { name: target.name } : { name: target.item.name, occurrence: target.item.occurrence };

/** The page's one card: what presses open it, and the card itself. `range` is what the page shows: another shuts it. */
export function useCalendarCard(page: CardPage, range: string) {
  const [open, setOpen] = useState<Open | null>(null);
  const seq = useRef(0);
  const now = useRef({ open, page });
  now.current = { open, page };
  const openPage = useCallback((target: CardTarget, tab: NewTab) => {
    if (target.kind === "item" && target.item.outside) return;
    const { name, occurrence } = fileOf(target);
    rememberOccurrence(name, occurrence);
    setOpen(null);
    now.current.page.onOpen(name, tab);
  }, []);
  const press = useCallback(
    (target: CardTarget, anchor: Element, keyboard: boolean) => {
      const had = now.current.open;
      /* `Enter` again, on the row still in hand, is the page. */
      if (had && keyboard && cardKey(had.target) === cardKey(target)) return openPage(had.target, "front");
      setOpen({ seq: ++seq.current, target, anchor: anchor as HTMLElement, host: anchor.closest("main") ?? document.body });
    },
    [openPage],
  );
  const close = useCallback((back: boolean) => {
    const had = now.current.open;
    setOpen(null);
    if (back && had) anchorOf(had)?.focus();
  }, []);
  const retarget = useCallback((target: CardTarget) => setOpen((was) => (was ? { ...was, target } : was)), []);
  useEffect(() => setOpen(null), [range]);
  const element = open ? (
    <CalendarCard key={open.seq} open={open} page={page} onClose={close} onPage={openPage} onRetarget={retarget} />
  ) : null;
  return { press, element };
}

/** The room kept between the card and the thing, and the window's edge. */
const ROOM = { gap: 8, edge: 8 };

/** Where the card goes, worked out again whenever the page, the card's size or the window changes. */
function usePlaced(open: Open, card: React.RefObject<HTMLDivElement | null>): Placed | null {
  const [at, setAt] = useState<Placed | null>(null);
  const last = useRef<HTMLElement | null>(null);
  const place = useCallback(() => {
    const el = card.current;
    const anchor = anchorOf(open);
    /* Gone from the range — its day moved off the page: the card stays where it was. */
    if (!el || !anchor) return;
    if (last.current !== anchor) {
      delete last.current?.dataset.dagCardOpen;
      last.current = anchor;
    }
    anchor.dataset.dagCardOpen = "";
    const next = placeCard(
      anchor.getBoundingClientRect(),
      { width: el.offsetWidth, height: el.scrollHeight + 2 },
      { width: innerWidth, height: innerHeight },
      ROOM,
    );
    setAt((was) => (was && was.left === next.left && was.top === next.top && was.maxHeight === next.maxHeight ? was : next));
  }, [open, card]);
  useLayoutEffect(place);
  useEffect(() => {
    const watch = new ResizeObserver(place);
    if (card.current) watch.observe(card.current);
    addEventListener("resize", place);
    addEventListener("scroll", place, true);
    return () => {
      watch.disconnect();
      removeEventListener("resize", place);
      removeEventListener("scroll", place, true);
    };
  }, [place, card]);
  useEffect(() => () => void delete last.current?.dataset.dagCardOpen, []);
  return at;
}

/** What a menu, a month or a question over the card is: a press in one is the card's. */
const OVER = "[role='menu'], .dag-datepick";

/** A press elsewhere shuts the card; Escape from the thing it hangs from does, and gives it the focus. */
function useLeaving(card: React.RefObject<HTMLDivElement | null>, onClose: (back: boolean) => void) {
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || card.current?.contains(t) || t.closest?.(OVER)) return;
      onClose(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || card.current?.contains(e.target as Node)) return;
      if (document.querySelector(`${OVER}, [aria-modal="true"]`)) return;
      e.preventDefault();
      onClose(true);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key);
    };
  }, [card, onClose]);
}

/** What a card read of its note: its text and the sha1 a change is written over. */
interface Read {
  name: string;
  text: string;
  base: string;
}

/**
 * The note a card is about, read for the start of its text and the `base` a change is written over.
 * It is read again whenever the listing moves, and `reread()` reads it now and answers what it read —
 * a write that follows another of the card's waits for that (`EventLineOf`), so the second is made
 * over the file the first left and is not a 409.
 */
function useNoteRead(name: string | null, list: BoardTree) {
  const [read, setRead] = useState<Read | null>(null);
  const held = useRef<Read | null>(null);
  const load = useCallback(async (): Promise<Read | null> => {
    if (name === null) return null;
    try {
      const r = await fetch(`/__board/get?name=${encodeURIComponent(name)}&kind=note`);
      if (!r.ok) return null;
      const got = (await r.json()) as { text: string; base: string };
      const next = { name, text: got.text, base: got.base };
      held.current = next;
      setRead(next);
      return next;
    } catch {
      return null;
    }
  }, [name]);
  /* Read again whenever the listing moves: the file may be what moved it. */
  useEffect(() => void load(), [load, list]);
  return {
    note: read && read.name === name ? read : undefined,
    held,
    reread: load,
  };
}

const REFUSED = "Not written: the file changed since the card read it, or the server refused it. Try again.";

interface BodyProps {
  open: Open;
  page: CardPage;
  note: { text: string; base: string } | undefined;
  reread(): Promise<Read | null>;
  /** What was read last, even before a render has shown it. */
  held: { current: Read | null };
  say(refused: string): void;
  onRetarget(target: CardTarget): void;
}

function CalendarCard({
  open,
  page,
  onClose,
  onPage,
  onRetarget,
}: {
  open: Open;
  page: CardPage;
  onClose(back: boolean): void;
  onPage(target: CardTarget, tab: NewTab): void;
  onRetarget(target: CardTarget): void;
}) {
  useZone();
  const card = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const { target } = open;
  const outside = target.kind === "item" ? target.item.outside : undefined;
  const { name } = fileOf(target);
  const { note, reread, held } = useNoteRead(outside ? null : name, page.list);
  const at = usePlaced(open, card);
  useLeaving(card, onClose);
  /* The focus starts on *Open* — *Keep in the vault* on another calendar's — once the card is placed. */
  const placed = at !== null;
  useEffect(() => {
    if (placed) first.current?.focus();
  }, [placed]);
  /* A question answered or put back leaves the focus on nothing: it comes back to the card. */
  const asked = useRef(false);
  useEffect(() => {
    if (page.asking) return void (asked.current = true);
    if (!asked.current) return;
    asked.current = false;
    requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) first.current?.focus();
    });
  }, [page.asking]);

  const title = titleOf(target, page.list);
  const gone = useGone(target, page.list);
  useEffect(() => {
    if (gone) onClose(false);
  }, [gone, onClose]);

  const body: BodyProps = { open, page, note, reread, held, say: setRefused, onRetarget };
  const style: CSSProperties = at
    ? { left: at.left, top: at.top, maxHeight: at.maxHeight }
    : { left: 0, top: 0, visibility: "hidden" };
  const text = note ? startOfText(note.text) : "";
  return (
    <>
      <div
        ref={card}
        className="dag-calcard"
        role="dialog"
        aria-label={title}
        data-dag-calcard={outside ? "outside" : target.kind === "project" ? "project" : target.item.kind}
        data-dag-calcard-side={at?.side}
        style={style}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || e.defaultPrevented) return;
          e.preventDefault();
          e.stopPropagation();
          onClose(true);
        }}
      >
        <h2 className="dag-calcard__title" data-dag-calcard-title="">
          {title}
        </h2>
        {target.kind === "item" && outside ? (
          <OutsideCard
            item={target.item}
            from={outside}
            locked={page.locked}
            focus={first}
            onKeep={() => {
              onClose(false);
              page.onKeep(target.item);
            }}
          />
        ) : (
          <>
            <CardLine {...body} />
            <KeptLine {...body} />
            {text ? (
              <p className="dag-calcard__text" data-dag-calcard-text="">
                {text}
              </p>
            ) : null}
            <div className="dag-calcard__acts">
              <Button
                ref={first}
                variant="secondary"
                size="sm"
                data-dag-calcard-open=""
                title="Open it as a page in a tab (Enter)"
                onClick={(e) => onPage(target, e.ctrlKey || e.metaKey ? "behind" : "front")}
              >
                Open
              </Button>
            </div>
          </>
        )}
      </div>
      <RefusedToast said={refused} icon={CalendarClock} onDone={() => setRefused(null)} />
    </>
  );
}

/** What a card is called: the thing's own title, as the listing says it now. */
function titleOf(target: CardTarget, list: BoardTree): string {
  const leaf = (name: string) => list.titles[name] ?? name.slice(name.lastIndexOf("/") + 1);
  if (target.kind === "project") return target.milestone ?? leaf(target.name);
  return target.item.outside ? target.item.title : leaf(target.item.name);
}

/** Whether the listing still holds what a card is about, as that kind of thing. */
function holds(target: CardTarget, list: BoardTree): boolean {
  if (target.kind === "project") return !!list.projects[target.name];
  const { item } = target;
  if (item.outside) return true;
  return item.kind === "task" ? !!list.tasks[item.name] : !!list.events[item.name];
}

/**
 * Whether a card's thing is gone — trashed, or made another kind — after the listing held it. A file
 * a card was just sent on to, which the list has not named yet, is not gone.
 */
function useGone(target: CardTarget, list: BoardTree): boolean {
  const held = useRef<string | null>(null);
  const key = cardKey(target);
  if (holds(target, list)) {
    held.current = key;
    return false;
  }
  return held.current === key;
}

/** The card's line of words, each a control: the event's, the task's, or the mark's project's. */
function CardLine(props: BodyProps) {
  const { target } = props.open;
  if (target.kind === "project") return <ProjectLine {...props} target={target} />;
  return target.item.kind === "task" ? <TaskLine {...props} item={target.item} /> : <EventLineOf {...props} item={target.item} />;
}

/** The event a card shows: the file's, or — one occurrence of a series — that occurrence's times on it. */
function shownEvent(series: NoteEvent, item: CalItem): NoteEvent {
  if (!item.occurrence || !series.repeat) return series;
  const one = occurrences(series, item.occurrence, item.occurrence, currentZone()).find((o) => o.date === item.occurrence);
  if (!one) return { ...series, ...item.event };
  const { end: _, ...rest } = series;
  return { ...rest, start: one.start, ...(one.end ? { end: one.end } : {}) };
}

/** Where the series' question goes: under the card's title. */
const questionAt = (el: Element | null): { x: number; y: number } => {
  const r = el?.getBoundingClientRect();
  return r ? { x: r.left + 12, y: r.bottom + 4 } : { x: innerWidth / 2, y: innerHeight / 2 };
};

/** The card's item once an occurrence's change is answered: the file it became, or its day moved. */
function answeredTarget(item: CalItem, change: EventEdit, got: Answered): CardTarget {
  if (got.copy) {
    const { occurrence: _, series: __, ...alone } = item;
    return { kind: "item", item: { ...alone, name: got.copy } };
  }
  if (typeof change.start !== "string" || !item.occurrence || !item.event) return { kind: "item", item };
  const at = new Date(`${item.occurrence}T12:00:00Z`);
  const days = Math.round(
    (Date.parse(`${dayOf(momentOf(change.start))}T00:00:00Z`) - Date.parse(`${dayOf(momentOf(item.event.start))}T00:00:00Z`)) /
      86_400_000,
  );
  at.setUTCDate(at.getUTCDate() + days);
  return { kind: "item", item: { ...item, occurrence: at.toISOString().slice(0, 10) } };
}

function EventLineOf({ item, page, note, reread, held, say, onRetarget }: BodyProps & { item: CalItem }) {
  const file = page.list.events[item.name];
  const line = useRef<HTMLDivElement>(null);
  /* One write at a time: the next is made over the file the last left. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  if (!file) return null;
  const shown = shownEvent(file, item);
  const change = (asked: EventEdit) => {
    if (!note) return;
    if (item.occurrence && asksScope(file, asked)) {
      const one: CalItem = { ...item, event: shown, series: file };
      return page.ask(one, asked, questionAt(line.current), {
        base: (held.current ?? note).base,
        done: (got) => {
          void reread();
          onRetarget(answeredTarget(one, asked, got));
        },
      });
    }
    /* A series made one event again is that file, and no occurrence of it. */
    if (asked.repeat === null) {
      const { occurrence: _, series: __, ...alone } = item;
      onRetarget({ kind: "item", item: alone });
    }
    queue.current = queue.current.then(async () => {
      const read = held.current ?? note;
      const optimistic = eventOf(editedFront(read.text, asked));
      /* A series stops on its first day or after (#818): refused here in the server's own words, and
         nothing is written, so the card keeps the day it shows. */
      const problem = optimistic ? untilProblem(optimistic, currentZone()) : undefined;
      if (problem) return say(problem);
      page.settle(item.name, optimistic ? { event: optimistic } : null);
      const got = await setEvent(item.name, { ...asked, base: read.base });
      page.settle(item.name, got ? { event: got } : null);
      if (got === undefined) say(REFUSED);
      await reread();
    });
  };
  return (
    <div ref={line}>
      <FileLine hook="card-event">
        <EventWords event={shown} onChange={change} editable={!page.locked && !!note} />
      </FileLine>
    </div>
  );
}

function TaskLine({ item, page, note, reread, say }: BodyProps & { item: CalItem }) {
  const task = page.list.tasks[item.name];
  if (!task) return null;
  const { owners, choices } = page.projects;
  const join = page.list.joins[item.name];
  const project = memberOf(join, owners) ?? null;
  const written = (got: unknown) => {
    if (got === undefined) say(REFUSED);
    void reread();
  };
  const change = (asked: TaskChange) => {
    const planned = "week" in asked || "day" in asked;
    page.settle(item.name, { task: changedTask(task, asked, todayHere()) });
    const plan = { week: asked.week, day: asked.day, ...(asked.state ? { state: asked.state } : {}) };
    void (planned ? planTask(item.name, plan) : setTask(item.name, asked)).then((got) => {
      page.settle(item.name, got ? { task: got } : null);
      written(got);
    });
  };
  return (
    <FileLine hook="card-task">
      <TaskWords
        task={task}
        editable={!page.locked && !!note}
        appDates
        onChange={change}
        projects={choices}
        project={project}
        onProject={(to) => {
          const called = to ? (choices.find((p) => p.name === to)?.title ?? null) : null;
          void setTask(item.name, { project: called, milestone: null }).then(written);
        }}
        milestone={join?.milestone}
        milestones={project ? page.list.projects[project]?.milestones : undefined}
        onMilestone={(milestone) => void setTask(item.name, { milestone }).then(written)}
      />
    </FileLine>
  );
}

/** A project's mark: for a milestone its own date, then the project's state and target, as its page says them. */
function ProjectLine({ target, page, say, onRetarget, note }: BodyProps & { target: Extract<CardTarget, { kind: "project" }> }) {
  const project = page.list.projects[target.name];
  if (!project) return null;
  const editable = !page.locked && !!note;
  const change = (asked: ProjectChange) => void projectCall(target.name, asked).then((refused) => refused && say(refused));
  const milestone = target.milestone ? project.milestones?.find((m) => m.name === target.milestone) : undefined;
  const dated = (date: string | undefined) => {
    change({
      milestones: (project.milestones ?? []).map((m) =>
        m.name === target.milestone ? (date ? { name: m.name, date } : { name: m.name }) : m,
      ),
    });
    if (date) onRetarget({ ...target, day: date });
  };
  const called = page.list.titles[target.name] ?? target.name.slice(target.name.lastIndexOf("/") + 1);
  return (
    <>
      <p className="dag-calcard__fact dag-voice-fact" data-dag-calcard-mark={target.mark}>
        {target.mark === "milestone" ? `Milestone of ${called}` : "A project's target"}
      </p>
      <FileLine hook="card-project">
        {milestone ? (
          <LineItem hook="milestone-date">
            <DatePick
              value={milestone.date ?? null}
              words={milestone.date ? dayWords(milestone.date) : "Date"}
              label="Milestone date"
              disabled={!editable}
              data-dag-calcard-milestone=""
              onPick={dated}
              none={() => dated(undefined)}
            />
          </LineItem>
        ) : null}
        <ProjectWords project={project} onChange={change} editable={editable} appDates />
      </FileLine>
    </>
  );
}

/** A kept event that moved in its calendar (#739): said on its card, with the offer to follow it. */
function KeptLine({ open, page }: BodyProps) {
  const { target } = open;
  if (target.kind !== "item" || !target.item.kept || target.item.kept.state === "same") return null;
  const { item } = target;
  return (
    <p className="dag-calcard__fact dag-voice-fact" data-dag-calcard-kept={item.kept!.state}>
      {keptWords(item.kept!)}
      {item.kept!.state === "moved" && !page.locked ? (
        <Button variant="quiet" size="sm" data-dag-calcard-follow="" onClick={() => page.onFollow(item.name)}>
          Move to its new time
        </Button>
      ) : null}
    </p>
  );
}

/** Another calendar's event: when, where, which calendar and when it was read, and *Keep in the vault*. */
function OutsideCard({
  item,
  from,
  locked,
  focus,
  onKeep,
}: {
  item: CalItem;
  from: NonNullable<CalItem["outside"]>;
  locked: boolean;
  focus: React.RefObject<HTMLButtonElement | null>;
  onKeep(): void;
}) {
  const words: ReactNode[] = [item.event ? whenWords(item.event) : null, item.event?.where ?? null];
  return (
    <>
      <p className="dag-calcard__fact dag-voice-fact" data-dag-calcard-when="">
        {words.filter(Boolean).join(" · ")}
      </p>
      <p className="dag-calcard__fact dag-voice-fact" data-dag-calcard-calendar="">
        {from.calendar}
        {from.read ? ` · read ${momentWords(from.read)}` : ""}
      </p>
      <p className="dag-calcard__text">
        From another calendar. It cannot be moved or renamed here.
        {locked ? " Read only: unlock to keep it." : ""}
      </p>
      <div className="dag-calcard__acts">
        <Button
          ref={focus}
          variant="secondary"
          size="sm"
          data-dag-calcard-keep=""
          aria-disabled={locked || undefined}
          title={locked ? LOCK_HINT : undefined}
          onClick={() => !locked && onKeep()}
        >
          <FileDown size={14} strokeWidth={2} aria-hidden="true" />
          Keep in the vault
        </Button>
      </div>
    </>
  );
}
