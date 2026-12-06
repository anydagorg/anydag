import { Check, ChevronsRightLeft, ListChecks, MoreHorizontal, Plus } from "lucide-react";
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react";

import { createNote } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { worked } from "@/note/handoff";
import { withJoin } from "@/note/project";
import { withTags } from "@/note/tags";
import { finished, numberText, overdue, PRIORITY_LABEL, STATE_LABEL, titleStem, withTask, type TaskState } from "@/note/task";
import { LOCK_HINT, refuseLocked } from "@/settings/lock";

import { IconButton } from "./controls";
import { holdStill, startDrag } from "./pointerDrag";
import { ProjectChip } from "./ProjectBar";
import { TagChips } from "./tags/TagFilter";
import { across, COLUMN_CAP, drawnCards, isFolded, limitFor, withFold, type ColumnFolds } from "./taskColumns";
import { pickOnClick, RelationWords } from "./taskFacts";
import { needsYou, waitingOn } from "./taskModel";
import { DueLabel, PriorityMark, TaskGlyph } from "./TaskGlyph";
import type { Row } from "./taskList";
import { PlanMark, usePlanNow } from "./TaskPlan";
import { under } from "./TasksMenu";
import { middle } from "./tabs/intent";

/**
 * The Tasks page's board (#732, decisions T4.4 and T5.0 of the design refresh): the list's other
 * layout. **A column for each of the seven states, a card for each task**, and a card dragged to a
 * column takes that state. It is the Tasks page's board, not a diagram's: nothing here knows the
 * `.board.md` format or the canvas. The rules with no drawing are `taskColumns.ts`; the keys a card
 * answers are the row's, heard by `Tasks.tsx`.
 */

/** Where a task typed into the page goes: the vault's tasks folder, with the project and the tag shown. */
export interface Into {
  folder: string;
  tag?: string;
  /** What the project the page is showing is called: the task's `project:` line. */
  project?: string;
}

const taskText = (title: string, state: TaskState, tag?: string, project?: string): string => {
  let text = withTask(`---\ntitle: ${JSON.stringify(title)}\n---\n`, { kind: "task", state });
  /* In the project the page is showing, by its name: a line, the file in the tasks folder (#719). */
  if (project) text = withJoin(text, { project });
  return tag ? withTags(text, { add: [tag] }) : text;
};

/** What the New task box asks for, in the placeholder and to a screen reader. */
const NEW_TASK_HINT = "New task — type a title and press Enter";

/** What the New task box holds after one Enter, and what it has to say about it. */
export interface QuickAddState {
  title: string;
  problem: string | null;
}

/** How one Enter ended: made, refused with a reason, or refused because the app is read only. */
export type QuickAddAnswer = { name: string } | { error: string } | { locked: true };

/**
 * One attempt's effect on the box: a success empties it, and a refusal keeps what was typed so it
 * can be tried again. The lock's refusal is answered by the top bar's *Read only* pill shaking, so
 * nothing is repeated here; a server's refusal is said in the box.
 */
export function afterQuickAdd(state: QuickAddState, answer: QuickAddAnswer): QuickAddState {
  if ("name" in answer) return { title: "", problem: null };
  if ("locked" in answer) return { title: state.title, problem: null };
  return { title: state.title, problem: answer.error };
}

/**
 * A title typed where the task belongs, and Enter makes it: a note named after the title, in that
 * status, in the vault's tasks folder — and in the project the page is showing, by its `project:`
 * line (#719). The page
 * stays where it is — typing five tasks in a row is the point.
 *
 * The whole row is a `<label>`, so the `+` and the space around the box focus it; the placeholder
 * says what Enter does. A create that did not land keeps the title and says why — the server's own
 * words, or the top bar's *Read only* pill shaking when the app is locked. On the board it is opened
 * by a column's `+` or `N`, and goes away again on Escape or on leaving it empty (`onClose`).
 */
export function QuickAdd({
  status,
  into,
  locked,
  onClose,
}: {
  status: TaskState;
  into: Into;
  locked: boolean;
  /** Asked for, so it takes the caret as it comes; and this is how it goes. */
  onClose?(back: boolean): void;
}) {
  const [state, setState] = useState<QuickAddState>({ title: "", problem: null });
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const asked = !!onClose;
  useEffect(() => {
    if (asked && !busy) field.current?.focus();
  }, [asked, busy]);
  const make = async () => {
    const t = state.title.trim();
    if (!t || busy) return;
    if (locked) {
      refuseLocked();
      setState((had) => afterQuickAdd(had, { locked: true }));
      return;
    }
    setBusy(true);
    setState((had) => ({ ...had, problem: null }));
    const stem = titleStem(t) || "untitled";
    const made = await createNote(into.folder ? `${into.folder}/${stem}` : stem, taskText(t, status, into.tag, into.project));
    setBusy(false);
    setState((had) => afterQuickAdd(had, made));
  };
  return (
    <div className="dag-tasks__add">
      <label
        className="dag-tasks__add-row"
        data-dag-task-add-row={status}
        /* Read only: the row looks unavailable and says why on hover, but the box still takes a
           title, and Enter shakes the top bar's pill rather than doing nothing. */
        data-dag-readonly-blocked={locked ? "" : undefined}
        title={locked ? LOCK_HINT : undefined}
      >
        <Plus size={14} strokeWidth={2} aria-hidden="true" />
        <input
          ref={field}
          type="text"
          placeholder={NEW_TASK_HINT}
          aria-label={`New task in ${STATE_LABEL[status]} — type a title and press Enter`}
          value={state.title}
          disabled={busy}
          data-dag-task-add={status}
          onChange={(e) => setState((had) => ({ ...had, title: e.target.value }))}
          onBlur={() => {
            if (!state.title.trim() && !busy) onClose?.(false);
          }}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void make();
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              if (!state.title && onClose) onClose(true);
              else setState({ title: "", problem: null });
            }
          }}
        />
      </label>
      {state.problem ? (
        <p className="dag-tasks__add-problem" role="alert" data-dag-task-add-problem={status}>
          {state.problem}
        </p>
      ) : null}
    </div>
  );
}

/** What the page asks of the board: the keys are heard above it, and only the board knows what it draws. */
export interface TaskBoardHandle {
  /** Focus a card, drawn or not: its column opens and draws far enough, and the card comes into view. */
  focus(name: string): void;
  /** The names J and K walk: the open columns', in order. */
  walk(): string[];
  /** The card beside `at`, in the next open column that way that has one. */
  across(at: string, dir: 1 | -1): string | undefined;
  /** Open the box that types a new task into one column. */
  add(state: TaskState): void;
}

interface Column {
  state: TaskState;
  rows: readonly Row[];
}

/** How long a finger rests on a card before a move carries it; sooner, it scrolls (the sidebar's). */
const HOLD = 450;
/** How near the board's side a carried card scrolls it, and by how much a frame. */
const EDGE = 48;
const GLIDE = 12;

/**
 * The card in the hand: a copy that follows the pointer, on the body so a column's own scroll does
 * not clip it, with no `data-dag-*` of its own — a selector for a task must find one card.
 */
function lift(card: HTMLElement): HTMLElement {
  const box = card.getBoundingClientRect();
  const ghost = card.cloneNode(true) as HTMLElement;
  for (const el of [ghost, ...ghost.querySelectorAll("*")])
    for (const { name } of [...el.attributes]) if (name.startsWith("data-dag-") || name === "id") el.removeAttribute(name);
  ghost.classList.add("dag-tasks__card--lifted");
  ghost.setAttribute("data-dag-task-lifted", "");
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` });
  document.body.append(ghost);
  return ghost;
}

/**
 * A press on a card that may become a drag. The column under the pointer says it would take the
 * card, the board scrolls when the pointer nears its side — columns off a narrow page are reached —
 * and `onDrop` is called with a column that is not the card's own.
 */
function carry(
  e: ReactPointerEvent<HTMLElement>,
  board: HTMLElement,
  from: TaskState,
  h: { onBegin(): void; onDrop(to: TaskState): void; onEnd(): void },
): void {
  const card = e.currentTarget;
  const sx = e.clientX;
  const sy = e.clientY;
  let at = { x: sx, y: sy };
  let ghost: HTMLElement | null = null;
  let to: TaskState | null = null;
  let frame = 0;
  const clear = () => {
    for (const el of board.querySelectorAll<HTMLElement>("[data-dag-tasks-over]")) delete el.dataset.dagTasksOver;
  };
  const aim = () => {
    clear();
    const column = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>("[data-dag-tasks-column]");
    const state = column && board.contains(column) ? (column.dataset.dagTasksColumn as TaskState) : undefined;
    to = state && state !== from ? state : null;
    if (to) column!.dataset.dagTasksOver = "";
  };
  const glide = () => {
    const r = board.getBoundingClientRect();
    const by = at.x < r.left + EDGE ? -GLIDE : at.x > r.right - EDGE ? GLIDE : 0;
    const was = board.scrollLeft;
    if (by) board.scrollLeft += by;
    if (board.scrollLeft !== was) aim();
    frame = requestAnimationFrame(glide);
  };
  startDrag(
    e,
    {
      onMove(ev, first) {
        at = { x: ev.clientX, y: ev.clientY };
        if (first) {
          h.onBegin();
          ghost = lift(card);
          card.dataset.dagTaskDragging = "";
          board.dataset.dagTasksCarrying = "";
          frame = requestAnimationFrame(glide);
        }
        ghost!.style.translate = `${at.x - sx}px ${at.y - sy}px`;
        aim();
      },
      onDrop() {
        if (to) h.onDrop(to);
      },
      onHold() {
        h.onBegin();
        card.dataset.dagTaskHeld = "";
        navigator.vibrate?.(10);
      },
      onEnd() {
        cancelAnimationFrame(frame);
        clear();
        ghost?.remove();
        delete card.dataset.dagTaskDragging;
        delete card.dataset.dagTaskHeld;
        delete board.dataset.dagTasksCarrying;
        h.onEnd();
      },
    },
    HOLD,
  );
}

export function TaskBoard({
  ref,
  columns,
  folds,
  onFolds,
  selected,
  fresh,
  focused,
  onFocusTask,
  onKeyDown,
  onOpen,
  onMove,
  onMenu,
  onPick,
  chip,
  into,
  locked,
}: {
  ref: Ref<TaskBoardHandle>;
  columns: readonly Column[];
  /** What was folded or opened by hand in this place. */
  folds: ColumnFolds;
  onFolds(next: ColumnFolds): void;
  selected: ReadonlySet<string>;
  /** Just made here: tinted for a moment, and drawn wherever it landed. */
  fresh: string | null;
  /** The card the focus is on, kept drawn however long its column is. */
  focused: string | null;
  onFocusTask(name: string | null): void;
  onKeyDown(e: KeyboardEvent<HTMLDivElement>): void;
  onOpen(name: string): void;
  /** A card dropped on a column. Absent while the app is locked, as are the two below. */
  onMove?(row: Row, to: TaskState): void;
  onMenu?(row: Row, at: Spot, of?: "status" | "priority"): void;
  onPick?(name: string, range: boolean): void;
  chip(row: Row): Row["project"];
  into: Into;
  locked: boolean;
}) {
  const board = useRef<HTMLDivElement>(null);
  /* How far each long column has been drawn, past the cap. */
  const [limits, setLimits] = useState<Partial<Record<TaskState, number>>>({});
  /* A folded column opened because it holds the card the keys are on; the column a task is being
     typed into; the card asked for and not focused yet; and the column whose heading is. */
  const [reveal, setReveal] = useState<TaskState | null>(null);
  const [adding, setAdding] = useState<TaskState | null>(null);
  const [want, setWant] = useState<string | null>(null);
  const [head, setHead] = useState<TaskState | null>(null);
  /* A press that became a drag, or a hold, is not the click that follows it. */
  const carried = useRef(false);

  const limitOf = (state: TaskState) => limits[state] ?? COLUMN_CAP;
  const folded = (c: Column) => reveal !== c.state && adding !== c.state && isFolded(c.state, c.rows.length, folds);
  const open = () => columns.filter((c) => !folded(c)).map((c) => c.rows.map((r) => r.name));
  const fold = (c: Column, to: boolean) => {
    if (reveal === c.state) setReveal(null);
    if (adding === c.state) setAdding(null);
    onFolds(withFold(folds, c.state, to, c.rows.length));
    setHead(c.state);
  };

  useImperativeHandle(ref, () => ({
    focus: setWant,
    walk: () => open().flat(),
    across: (at, dir) => across(open(), at, dir),
    add: setAdding,
  }));

  /* The card asked for: its column opened, then drawn far enough, then focused — one step a draw. */
  useLayoutEffect(() => {
    if (!want) return;
    const column = columns.find((c) => c.rows.some((r) => r.name === want));
    if (!column) return setWant(null);
    if (folded(column)) return setReveal(column.state);
    const index = column.rows.findIndex((r) => r.name === want);
    if (index >= limitOf(column.state)) return setLimits((had) => ({ ...had, [column.state]: limitFor(index) }));
    const el = board.current?.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(want)}"]`);
    el?.focus({ preventScroll: true });
    el?.closest("[data-dag-task-card]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    setWant(null);
  });
  /* A card that changes column is drawn anew, and the focus falls out of the old one with no blur
     React hears — a list read a moment late can send a card back and forth. The card that had it has
     it again, wherever it now is. */
  useLayoutEffect(() => {
    if (!focused || want || document.activeElement !== document.body) return;
    if (columns.some((c) => c.rows.some((r) => r.name === focused))) setWant(focused);
  });
  /* Folded or opened by hand: the focus goes to the same column's heading, in its new shape. */
  useLayoutEffect(() => {
    if (!head) return;
    board.current?.querySelector<HTMLElement>(`[data-dag-tasks-fold="${head}"]`)?.focus();
    setHead(null);
  }, [head]);
  /* A card held under a finger is dragged, not scrolled past. */
  useEffect(() => (board.current ? holdStill(board.current) : undefined), []);

  const press = (row: Row) => (e: ReactPointerEvent<HTMLElement>) => {
    if (!onMove || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if ((e.target as Element).closest("button:not([data-dag-task-open])")) return;
    carry(e, board.current!, row.task.state, {
      onBegin: () => {
        carried.current = true;
      },
      onDrop: (to) => {
        onMove(row, to);
        setWant(row.name);
      },
      /* The click a release makes comes before this runs. */
      onEnd: () =>
        void setTimeout(() => {
          carried.current = false;
        }),
    });
  };

  return (
    <div
      className="dag-tasks__columns"
      ref={board}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        const card = (e.target as Element).closest("[data-dag-task-card]");
        const column = (e.target as Element).closest<HTMLElement>("[data-dag-tasks-column]")?.dataset.dagTasksColumn;
        if (reveal && column !== reveal) setReveal(null);
        onFocusTask(card?.getAttribute("data-dag-task-card") ?? null);
      }}
      onBlur={() => onFocusTask(null)}
    >
      {columns.map((c) => {
        const label = STATE_LABEL[c.state];
        if (folded(c))
          return (
            <section
              key={c.state}
              className="dag-tasks__column"
              data-folded=""
              data-dag-tasks-column={c.state}
              aria-label={label}
            >
              <h2 className="dag-tasks__strip-head">
                <button
                  type="button"
                  className="dag-tasks__strip"
                  aria-expanded="false"
                  aria-label={`${label}, ${c.rows.length} ${c.rows.length === 1 ? "task" : "tasks"}`}
                  title={`Open ${label}`}
                  data-dag-tasks-fold={c.state}
                  onClick={() => fold(c, false)}
                >
                  <TaskGlyph state={c.state} />
                  <span className="dag-tasks__n">{c.rows.length}</span>
                  <span className="dag-tasks__strip-name">{label}</span>
                </button>
              </h2>
              <Check className="dag-tasks__over-tick" size={14} strokeWidth={3} aria-hidden="true" />
            </section>
          );
        const keep = new Set([focused, fresh, want].filter((n): n is string => !!n));
        const { cards, more } = drawnCards(c.rows, limitOf(c.state), keep);
        return (
          <section key={c.state} className="dag-tasks__column" data-dag-tasks-column={c.state} aria-label={label}>
            <h2 className="dag-tasks__head">
              <button
                type="button"
                className="dag-tasks__fold"
                aria-expanded="true"
                title={`Fold ${label}`}
                data-dag-tasks-fold={c.state}
                onClick={() => fold(c, true)}
              >
                <TaskGlyph state={c.state} />
                <span className="dag-tasks__fold-name">{label}</span>
                <span className="dag-tasks__n">{c.rows.length}</span>
                <ChevronsRightLeft className="dag-tasks__fold-mark" size={14} strokeWidth={2} aria-hidden="true" />
              </button>
              <Check className="dag-tasks__over-tick" size={14} strokeWidth={3} aria-hidden="true" />
              {locked ? null : (
                <IconButton
                  size="sm"
                  aria-label={`New task in ${label}`}
                  data-dag-tasks-column-add={c.state}
                  onClick={() => setAdding(c.state)}
                >
                  <Plus size={14} strokeWidth={2} aria-hidden="true" />
                </IconButton>
              )}
            </h2>
            <div className="dag-tasks__cards">
              {adding === c.state ? (
                <QuickAdd
                  status={c.state}
                  into={into}
                  locked={locked}
                  onClose={(back) => {
                    setAdding(null);
                    if (back) setHead(c.state);
                  }}
                />
              ) : null}
              {cards.length ? (
                <div className="dag-tasks__card-list" role="list">
                  {cards.map((r) => (
                    <Card
                      key={r.name}
                      row={r}
                      chip={chip(r)}
                      selected={selected.has(r.name)}
                      fresh={fresh === r.name}
                      onPress={press(r)}
                      onOpen={() => {
                        if (!carried.current) onOpen(r.name);
                      }}
                      onMenu={onMenu}
                      onPick={onPick}
                    />
                  ))}
                </div>
              ) : null}
              {more ? (
                <button
                  type="button"
                  className="dag-tasks__more-cards"
                  data-dag-tasks-column-more={c.state}
                  onClick={() => {
                    const next = c.rows.find((r) => !cards.includes(r));
                    setLimits((had) => ({ ...had, [c.state]: limitOf(c.state) + COLUMN_CAP }));
                    if (next) setWant(next.name);
                  }}
                >
                  {more} more
                </button>
              ) : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * One card: **a task's number, its title and one line of facts** (T5.0), in the row's words — the
 * project, *Waiting for you* or *Overdue, Tue 1 Dec* (heavy: they need the person), the priority, the
 * date, the sub-tasks' count, *Blocked by #29*, the check items and what its week says, then a tag
 * and *+n*. Its column says its state, so it wears no mark. Its title is a button, as a row's is: it
 * opens the task, and the row's keys are answered while it has the focus.
 */
function Card({
  row: r,
  chip,
  selected,
  fresh,
  onPress,
  onOpen,
  onMenu,
  onPick,
}: {
  row: Row;
  chip: Row["project"];
  selected: boolean;
  fresh: boolean;
  onPress(e: ReactPointerEvent<HTMLElement>): void;
  onOpen(): void;
  onMenu?(row: Row, at: Spot, of?: "status" | "priority"): void;
  onPick?(name: string, range: boolean): void;
}) {
  return (
    <div
      className="dag-tasks__card"
      role="listitem"
      data-dag-task-card={r.name}
      data-selected={selected ? "" : undefined}
      data-needs={needsYou(r.task) ? "" : undefined}
      data-done={finished(r.task.state) ? "" : undefined}
      data-fresh={fresh ? "" : undefined}
      onPointerDown={onPress}
      onClickCapture={pickOnClick(r.name, onPick)}
      onClick={(e) => {
        /* A press anywhere on the card opens it, the title's own included; its other buttons are theirs. */
        if (!(e.target as Element).closest("button:not([data-dag-task-open])")) onOpen();
      }}
      onContextMenu={(e) => {
        if (!onMenu) return;
        e.preventDefault();
        /* A finger held still is the card picked up, never its menu: the `⋯` is that. */
        if ((e.nativeEvent as PointerEvent).pointerType !== "touch") onMenu(r, { x: e.clientX, y: e.clientY });
      }}
    >
      {selected ? (
        <span className="dag-tasks__card-tick" data-dag-listrow-tick="" aria-hidden="true">
          <Check size={12} strokeWidth={3} />
        </span>
      ) : null}
      <span className="dag-tasks__card-num" data-dag-task-number={r.task.number ?? ""}>
        {r.task.number ? numberText(r.task.number) : null}
        {worked(r.task) ? (
          /* No state mark on a card — its column says the state — but one an agent is working turns (#733). */
          <span className="dag-tasks__card-turn" role="img" aria-label="With an agent">
            <TaskGlyph state={r.task.state} size={12} turning={worked(r.task)} />
          </span>
        ) : null}
      </span>
      <button type="button" className="dag-tasks__card-title" data-dag-task-open={r.name} onAuxClick={middle(onOpen)}>
        {r.title}
      </button>
      <CardFacts row={r} chip={chip} />
      {onMenu ? (
        /* The wrapper is the card's corner: the button sits in its tooltip's span. */
        <span className="dag-tasks__card-more">
          <IconButton
            size="sm"
            aria-label={`${r.title}: more`}
            tip="Status"
            data-dag-task-more={r.name}
            onClick={(e) => onMenu(r, under(e.currentTarget))}
          >
            <MoreHorizontal size={14} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        </span>
      ) : null}
    </div>
  );
}

/** The card's one line of facts, what needs the person first: a fact with no room is left out whole. */
function CardFacts({ row: r, chip }: { row: Row; chip: Row["project"] }) {
  const now = usePlanNow();
  const task = r.task;
  const late = overdue(task);
  const waiting = waitingOn(task);
  return (
    <span className="dag-tasks__card-facts dag-voice-fact">
      {waiting ? (
        <span className="dag-tasks__waiting" data-dag-task-waiting="">
          Waiting for you
        </span>
      ) : late ? (
        <span className="dag-tasks__card-due">
          <DueLabel task={task} said />
        </span>
      ) : null}
      {chip ? <ProjectChip project={chip.project} title={chip.title} /> : null}
      {task.priority ? (
        <span className="dag-tasks__card-pri" data-dag-task-priority={task.priority}>
          <PriorityMark priority={task.priority} size={12} />
          {PRIORITY_LABEL[task.priority]}
        </span>
      ) : null}
      {task.due && !late && !waiting ? (
        <span className="dag-tasks__card-due">
          <DueLabel task={task} lead />
        </span>
      ) : null}
      <RelationWords related={r.related} />
      {task.items ? (
        <span
          className="dag-tasks__items"
          data-dag-task-items={`${task.items.done}/${task.items.total}`}
          title={`${task.items.done} of ${task.items.total} check items ticked`}
        >
          <ListChecks size={12} strokeWidth={2} aria-hidden="true" />
          {task.items.done}/{task.items.total}
        </span>
      ) : null}
      <PlanMark task={task} now={now} />
      <TagChips tags={r.tags} max={1} />
    </span>
  );
}
