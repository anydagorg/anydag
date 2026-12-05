import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Circle,
  CornerDownRight,
  FileText,
  List,
  ListChecks,
  MoreHorizontal,
  Plus,
  Search,
  SquareKanban,
  Trash2,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type HTMLAttributes,
  type KeyboardEvent,
  type MutableRefObject,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";

import { createNote, deleteBoard, planTask, setTask, setTaskRelation, type BoardTree, type TrashEntry } from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { folderOf, memberOf, withJoin, type Project } from "@/note/project";
import {
  numberText,
  overdue,
  PRIORITY_LABEL,
  STATE_LABEL,
  STATES,
  TASKS_FOLDER_DEFAULT,
  withTask,
  titleStem,
  today,
  toggledState,
  finished,
  type Priority,
  type Task,
  type TaskChange,
  type TaskState,
} from "@/note/task";
import { relationFacts, type Relation, type RelationFacts } from "@/note/relations";
import { withTags } from "@/note/tags";
import { weekHolding } from "@/note/week";
import { LOCK_HINT, refuseLocked } from "@/settings/lock";
import { TASKS_DISPLAY, writePref } from "@/settings/prefs";
import { usePref } from "@/settings/usePref";

import { Button, IconButton } from "./controls";
import { FilterPopover } from "./HeaderPopover";
import { ListRow } from "./ListRow";
import { startDrag } from "./pointerDrag";
import { PageLoading, StateForm } from "./StateForm";
import type { ProjectFilter } from "./projectFilter";
import { ProjectChip } from "./ProjectBar";
import { tagMatches, type TagFilter } from "./tagFilter";
import { TagChips, TagSelect } from "./tags/TagFilter";
import {
  dueRows,
  priorityRows,
  projectRows,
  relationRows,
  showDatePicker,
  statusRows,
  turnRows,
  useProjects,
  type ProjectChoice,
} from "./taskMenus";
import { turnFile } from "./turn";
import {
  BulkBar,
  displayRows,
  filterFieldRows,
  filterValueRows,
  FilterChip,
  LineButton,
  orderRow,
  orderRows,
  filterValue,
} from "./TasksBar";
import { DueLabel, PriorityMark, StatusButton, TaskGlyph } from "./TaskGlyph";
import { PlanMark, usePlanNow } from "./TaskPlan";
import { countLine, compareRecent, onTab, rememberOrder, TAB_LABEL, TABS, type Counted, type TaskTab } from "./taskModel";
import { TaskPicker } from "./TaskPicker";
import { restoreFromTrash } from "./trashApi";
import {
  compareRows,
  displayOf,
  displayText,
  FILTER_LABEL,
  FOLDED_STATES,
  filtersInUse,
  groupRows,
  NO_FILTERS,
  passes,
  toggleFilter,
  valueCounts,
  type FilterField,
  type OrderSpec,
  type RowGroup,
  type TaskColumn,
  type TaskDisplay,
  type TaskFilters,
  type ViewRow,
} from "./taskView";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";
import type { PageHeader } from "./Toolbar";
import { blankDraft, NewTaskDialog, NewTaskRow, type NewTaskDraft } from "./NewTask";
import { Toast, ToastName, ToastWords } from "./Toast";
import { middle } from "./tabs/intent";
import { drawn, offsetsOf, windowFor, type Window } from "./virtual";

/**
 * The Tasks page: every note that is a task, as a list or as a board.
 *
 * A task is a note whose frontmatter has a `status:`, so nothing here is a copy of anything: the
 * rows are `/__board/list`'s `tasks` and `titles`, kept current by the change feed, and every change
 * made here is one `POST /__board/task` — the status and due lines of that file and nothing else.
 * A change shows at once and is let go of when the list agrees, or put back if the write was
 * refused; the file is the truth and this page is one round trip behind it, like the sidebar.
 *
 * **The status mark is the row's checkbox** (#311): one click marks a task done, or a done one to do
 * again, and the row stays where it was — done, its name quiet — until the toast that says so goes, so a
 * mis-click is undone where it happened. The three statuses are in the row's menu.
 */

export type TasksLayout = "list" | "board";

/** How long a row that was just checked stays where it was, and its toast with it. */
const SETTLE_MS = 5000;
/** How long a task just made is tinted where it landed. */
const FRESH_MS = 1600;

/** A key the Tasks page answers, `N` or `C`: bare, not typed into a field, and not the leader's next key. */
const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

interface Row {
  name: string;
  task: Task;
  /** Where the row is placed: the task as it was before a check whose toast is still up. */
  place: Task;
  title: string;
  /** The folder it is in, which is what tells two tasks with one title apart. */
  folder: string;
  /** The project it is in, innermost first: its note's name, status and title. */
  project?: { name: string; project: Project; title: string };
  /** Its frontmatter's tags, drawn as chips. */
  tags: readonly string[];
  /** What the other tasks say of it (#718): its sub-tasks' count, the task it waits on. Never in its file. */
  related: RelationFacts;
}

const NO_RELATIONS: RelationFacts = {};

/** Inbox's four answers, in the order the row offers them (T5.0): this week, Todo, Backlog, Cancel. */
export type InboxAnswer = "this-week" | "todo" | "backlog" | "cancel";
const INBOX_ANSWERS: readonly { key: InboxAnswer; label: string }[] = [
  { key: "this-week", label: "This week" },
  { key: "todo", label: "Todo" },
  { key: "backlog", label: "Backlog" },
  { key: "cancel", label: "Cancel" },
];

/** The listing's tasks with what this page has asked for and the list does not say yet. */
function withPending(tasks: Readonly<Record<string, Task>>, pending: Readonly<Record<string, Task>>): Record<string, Task> {
  const now: Record<string, Task> = { ...tasks };
  for (const [name, task] of Object.entries(pending)) if (now[name]) now[name] = { ...now[name], ...task };
  return now;
}

/** Let go of a pending write when the list says the same thing: the file is the truth. */
function usePendingSync(tasks: Readonly<Record<string, Task>>, setPending: Dispatch<SetStateAction<Record<string, Task>>>): void {
  useEffect(() => {
    setPending((had) => {
      const left = Object.entries(had).filter(([name, task]) => !same(tasks[name], task));
      return left.length === Object.keys(had).length ? had : Object.fromEntries(left);
    });
  }, [tasks, setPending]);
}

/** The New task row's folder — the vault's tasks folder — and the moment a just-made row stays tinted. */
function useNewTaskRow(
  folder: string | undefined,
  setDraft: Dispatch<SetStateAction<NewTaskDraft>>,
  fresh: string | null,
  setFresh: Dispatch<SetStateAction<string | null>>,
): void {
  useEffect(() => setDraft((d) => ({ ...d, folder })), [folder, setDraft]);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), FRESH_MS);
    return () => clearTimeout(t);
  }, [fresh, setFresh]);
}

/** What a write says until the list agrees: the server's task, or nothing when it was refused. */
function settlePending(
  setPending: Dispatch<SetStateAction<Record<string, Task>>>,
  name: string,
  got: Task | null | undefined,
): void {
  setPending((had) => {
    const out = { ...had };
    if (got) out[name] = got;
    else delete out[name];
    return out;
  });
}

/** The two relation rows (#718), under the states of one task's menu — and none for several. */
function relationRowsFor(rows: readonly Row[], open: (r: { relation: Relation; row: Row }) => void): MenuRow[] {
  const row = rows[0];
  return row && rows.length === 1 ? relationRows((relation) => open({ relation, row })) : [];
}

/** *Turn into* (#721), under the relations of one task's menu — and none for several. */
function turnRowsFor(rows: readonly Row[]): MenuRow[] {
  const row = rows[0];
  return row && rows.length === 1 ? turnRows((to) => void turnFile(row.name, to)) : [];
}

/** *Make a sub-task of…* or *Blocked by…* for one row: the picker, and its write (#718). */
function RelationPicker({
  relating: { relation, row },
  list,
  onTask,
  onClose,
}: {
  relating: { relation: Relation; row: Row };
  list: BoardTree;
  onTask(name: string, task: Task): void;
  onClose(): void;
}) {
  const choices = useMemo(
    () => Object.entries(list.tasks).map(([name, task]) => ({ name, task, title: list.titles[name] ?? leaf(name) })),
    [list.tasks, list.titles],
  );
  return (
    <TaskPicker
      relation={relation}
      of={row}
      now={row.task[relation] ?? null}
      choices={choices}
      onPick={async (other) => {
        const got = await setTaskRelation(row.name, relation, other);
        if ("error" in got) return got.error;
        onTask(row.name, got.task);
        return null;
      }}
      onClose={onClose}
    />
  );
}

const leaf = (name: string) => name.slice(name.lastIndexOf("/") + 1);
const NO_TAGS: readonly string[] = [];
const ALL_TAGS: TagFilter = { kind: "all" };

/** Where a task typed into the page goes: the vault's tasks folder, with the project and the tag shown. */
interface Into {
  folder: string;
  tag?: string;
  /** What the project the page is showing is called: the task's `project:` line. */
  project?: string;
}
const same = (a: Task | undefined, b: Task | undefined) =>
  a?.state === b?.state &&
  a?.due === b?.due &&
  a?.priority === b?.priority &&
  a?.parent === b?.parent &&
  a?.blockedBy === b?.blockedBy &&
  a?.week === b?.week &&
  a?.day === b?.day;

/**
 * List or Board, at the top of the Display menu (#668): one choice of two, so two radio rows. It was a
 * switch at the end of the header, which is the place of the page's views (Open, Done, All).
 */
const layoutRows = (layout: TasksLayout, onLayout: (next: TasksLayout) => void): MenuRow[] => [
  { kind: "heading", key: "h-layout", label: "Layout" },
  ...[
    { value: "list" as const, label: "List", Icon: List },
    { value: "board" as const, label: "Board", Icon: SquareKanban },
  ].map(
    ({ value, label, Icon }): MenuRow => ({
      key: `layout-${value}`,
      label,
      icon: <Icon size={14} strokeWidth={2} aria-hidden="true" />,
      checked: layout === value,
      data: { "data-dag-tasks-layout": value },
      onPick: () => onLayout(value),
      stay: true,
    }),
  ),
];

/**
 * The Display menu (#668): List or Board, the order, and on the list the groups and the columns. The
 * board has no grouping: its columns are its grouping.
 */
function displayMenuRows(
  layout: TasksLayout,
  onLayout: (next: TasksLayout) => void,
  order: OrderSpec,
  openOrder: () => void,
  display: TaskDisplay,
  setDisplay: (next: TaskDisplay) => void,
): MenuRow[] {
  const head: MenuRow[] = [...layoutRows(layout, onLayout), { kind: "rule", key: "r-order" }, orderRow(order, openOrder)];
  if (layout !== "list") return head;
  const column = (c: TaskColumn) =>
    setDisplay({
      ...display,
      hidden: display.hidden.includes(c) ? display.hidden.filter((h) => h !== c) : [...display.hidden, c],
    });
  return [
    ...head,
    { kind: "rule", key: "r-display" },
    ...displayRows(display, (group) => setDisplay({ ...display, group }), column),
  ];
}

/**
 * How many tasks each tab holds, off every task the vault lists — the tabs say how many there are,
 * whatever the filter line narrows the list to, so a filter never makes the tabs look emptier.
 */
function tabCounts(list: BoardTree): Record<TaskTab, number> {
  const listed = new Set(list.notes);
  const out: Record<TaskTab, number> = { open: 0, done: 0, all: 0 };
  for (const [name, task] of Object.entries(list.tasks)) {
    if (!listed.has(name)) continue;
    out.all++;
    out[finished(task.state) ? "done" : "open"]++;
  }
  return out;
}

/**
 * Open, Done and All, in the top bar after the page's title, each with how many it holds. The board
 * shows every status in its columns, so there none is pressed and a press goes back to the list on
 * that tab.
 */
function TaskTabs({
  tab,
  list,
  board,
  onTab: choose,
}: {
  tab: TaskTab;
  list: BoardTree;
  board: boolean;
  onTab(next: TaskTab): void;
}) {
  const counts = useMemo(() => tabCounts(list), [list]);
  return (
    <div className="dag-tasks__tabs" role="tablist" aria-label="Which tasks">
      {TABS.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          aria-selected={!board && tab === t}
          className="dag-tasks__tab"
          data-dag-tasks-tab={t}
          onClick={() => choose(t)}
        >
          <span>{TAB_LABEL[t]}</span>
          {t === "all" ? null : <span className="dag-tasks__tab-n">{counts[t]}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * A task's text when it is typed into the Tasks page: its title, the column it was typed into, and
 * the tag the page is showing, if it shows one — a task typed in there stays in view.
 */
/** Where a task typed in goes (#719): the vault's tasks folder, with the tag and the project the page shows. */
function intoOf(project: string | null | undefined, list: BoardTree, tag: string | undefined): Into {
  const called = project ? (list.titles[project] ?? leaf(project)) : undefined;
  return { folder: list.taskFolder ?? TASKS_FOLDER_DEFAULT, tag, project: called };
}

const taskText = (title: string, state: TaskState, tag?: string, project?: string): string => {
  let text = withTask(`---\ntitle: ${JSON.stringify(title)}\n---\n`, { kind: "task", state });
  /* In the project the page is showing, by its name: a line, the file in the tasks folder (#719). */
  if (project) text = withJoin(text, { project });
  return tag ? withTags(text, { add: [tag] }) : text;
};

/** A row that was just changed out of the list it was on: where it was, until its toast goes. */
interface Settling {
  name: string;
  title: string;
  was: Task;
  to: TaskState;
  /** What the toast says it became: *This week* for a task sent there, else the state's name. */
  said?: string;
  /** The answer wrote the state and the week in one plan write, so its Undo puts both back in one. */
  planned?: true;
}

/** What a menu on the page is for: one property of some tasks, the filter, or how the list is drawn. */
type MenuFor =
  | { of: "status" | "priority" | "due" | "project"; rows: Row[]; at: Spot }
  | { of: "filter"; at: Spot }
  | { of: "filter-values"; field: FilterField; at: Spot }
  | { of: "order" | "display"; at: Spot; from?: HTMLElement };

/** A message at the foot of the window: what a change to several tasks did, and its Undo. */
interface Notice {
  text: string;
  undo?: () => void;
}

/** The project filter a URL's `project=` asks for, and the URL a project filter is. */
const projectsOf = (scope: ProjectFilter): string[] =>
  scope.kind === "project" ? [scope.name] : scope.kind === "none" ? [""] : [];
const scopeOf = (projects: readonly string[]): ProjectFilter =>
  projects.length !== 1 ? { kind: "all" } : projects[0] ? { kind: "project", name: projects[0] } : { kind: "none" };
const sameScope = (a: ProjectFilter, b: ProjectFilter) =>
  a.kind === b.kind && (a.kind !== "project" || (b.kind === "project" && a.name === b.name));

/** A row as the order, the groups and the filter read it: where it is placed, not where it is going. */
type Placed = ViewRow & { row: Row };
const placed = (r: Row): Placed => ({ name: r.name, title: r.title, project: r.project, task: r.place, row: r });

/** What the Tasks page, and its Inbox place, are handed (#668, T4.0). */
export interface TasksViewProps {
  /** The page header, which this page hands its tabs, its Filter, its Display and New task (#668). */
  header: PageHeader;
  list: BoardTree;
  layout: TasksLayout;
  onLayout(next: TasksLayout): void;
  onOpen(name: string): void;
  /** Read only: a status is shown and not pressed, a card is opened and not dragged, and no task is made here. */
  locked?: boolean;
  /** Which project's tasks to show — the URL's `project=`, resolved to a name by the page. */
  scope?: ProjectFilter;
  onScope?(next: ProjectFilter): void;
  /** Which tab of the top bar is pressed: the list's statuses. */
  tab?: TaskTab;
  onTab?(next: TaskTab): void;
  /** Whether the New task dialog is up — the top bar's button opens it, and `C` here. */
  asking?: boolean;
  onAsk?(open: boolean): void;
  /** Which tag's tasks to show — the URL's `tag=`. */
  tagFilter?: TagFilter;
  onTagFilter?(next: TagFilter): void;
  /** The place of its own (T4.0): the tasks in Inbox, with the four answers on the row in hand. */
  inbox?: boolean;
}

/**
 * The Tasks page, or — `inbox` — the place of its own (T4.0): a page each, drawn by one component
 * each, because Inbox has no tabs, filter, display or board, and the tracker has all of them.
 */
export function TasksView(props: TasksViewProps) {
  return props.inbox ? <InboxView {...props} /> : <TaskListView {...props} />;
}

function TaskListView({
  header,
  list,
  layout,
  onLayout,
  onOpen,
  scope = { kind: "all" },
  onScope,
  tagFilter = ALL_TAGS,
  onTagFilter,
  locked = false,
  tab = "open",
  onTab: chooseTab,
  asking = false,
  onAsk,
}: TasksViewProps) {
  /* What this page has asked for and the list does not say yet, by name. */
  const [pending, setPending] = useState<Record<string, Task>>({});
  const [words_, setWords] = useState("");
  const [filters, setFilters] = useState<TaskFilters>(() => ({ ...NO_FILTERS, project: projectsOf(scope) }));
  const [settling, setSettling] = useState<Settling | null>(null);
  const [menu, setMenu] = useState<MenuFor | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  /* The selected tasks, by name, and the one a Shift-click runs from. */
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  /* Which groups are folded against their default: Done and Cancelled start shut, the rest open. */
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set());
  /* The task the New task row is making, and the one just made, tinted where it landed. */
  const [draft, setDraft] = useState<NewTaskDraft>(() => blankDraft(scope.kind === "project" ? scope.name : null));
  const [fresh, setFresh] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  /* The page's scroller, which a long list draws the rows in view of (`TaskRows`); the row the focus
     is on, kept drawn wherever the list is scrolled; one asked for before it was drawn; and a row's
     height, measured off one that is. */
  const page = useRef<HTMLElement>(null);
  const [focusedRow, setFocusedRow] = useState<string | null>(null);
  const wantRow = useRef<string | null>(null);
  const [rowHeight, setRowHeight] = useState(36);
  /* *Pick a date…* for several tasks: the browser's own picker, and the tasks it is for. */
  const picker = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState<Row[]>([]);
  /* *Make a sub-task of…* or *Blocked by…*, and the row it is for (#718). */
  const [relating, setRelating] = useState<{ relation: Relation; row: Row } | null>(null);
  const display = displayOf(usePref(TASKS_DISPLAY));
  const setDisplay = useCallback((next: TaskDisplay) => writePref(TASKS_DISPLAY, displayText(next)), []);

  /* A link to one project's tasks is a project filter; a filter on one project is a link to it. */
  useEffect(() => {
    setFilters((f) => (scope.kind === "all" || sameScope(scopeOf(f.project), scope) ? f : { ...f, project: projectsOf(scope) }));
  }, [scope]);
  const changeFilters = useCallback(
    (next: TaskFilters) => {
      setFilters(next);
      const s = scopeOf(next.project);
      if (!sameScope(s, scope)) onScope?.(s);
    },
    [scope, onScope],
  );
  /* A project filter on one project is where a new task goes, until the person picks another. Its
     landing is that project's Backlog (T4.0); leaving it puts the row back to the page's Inbox. */
  const scopedProject = filters.project.length === 1 && filters.project[0] ? filters.project[0] : null;
  useEffect(
    () =>
      setDraft((d) => ({
        ...d,
        project: scopedProject,
        state: d.state === "inbox" || d.state === "backlog" ? (scopedProject ? "backlog" : "inbox") : d.state,
      })),
    [scopedProject],
  );
  /* So is a tag filter: a task made while one tag is showing carries it, and stays in view. */
  const shownTag = tagFilter.kind === "tag" ? tagFilter.name : null;
  useEffect(() => setDraft((d) => ({ ...d, tags: shownTag ? [shownTag] : undefined })), [shownTag]);
  /* Made in the vault's tasks folder when it is in no project (#716). */
  useNewTaskRow(list.taskFolder, setDraft, fresh, setFresh);
  usePendingSync(list.tasks, setPending);

  /* Every project, and what each is called — the filter's values and the rows' chips. A task is in the
     one its `project:` line names, wherever its file is (#719). */
  const { owners, choices: projects } = useProjects(list.projects, list.titles);
  const taskNames = useMemo(() => Object.keys(list.tasks), [list.tasks]);

  const words = useMemo(() => words_.trim().toLowerCase().split(/\s+/).filter(Boolean), [words_]);
  /* The parents' counts and the blocked rows, from every task as this page has it — what it asked
     for included — whatever the filters show. */
  const related = useMemo(() => relationFacts(withPending(list.tasks, pending)), [list.tasks, pending]);
  /* Every task the tag filter keeps, before the tab, the filter and the words: what the counts count from. */
  const allRows = useMemo(() => {
    const listed = new Set(list.notes);
    return Object.entries({ ...list.tasks, ...pending })
      .filter(([name]) => listed.has(name) && tagMatches(tagFilter, list.tags[name]))
      .map(([name, mine]): Row => {
        /* A pending write knows the status the page asked for; the list knows the rest. */
        const task: Task = { ...list.tasks[name], ...mine };
        const owner = memberOf(list.joins[name], owners);
        const project =
          owner && list.projects[owner]
            ? { name: owner, project: list.projects[owner]!, title: list.titles[owner] ?? leaf(owner) }
            : undefined;
        const place = settling?.name === name ? settling.was : task;
        const tags = list.tags[name] ?? NO_TAGS;
        const title = list.titles[name] ?? leaf(name);
        return { name, task, place, title, folder: folderOf(name), project, tags, related: related.get(name) ?? NO_RELATIONS };
      });
  }, [list.notes, list.tasks, list.titles, list.projects, list.joins, list.tags, owners, tagFilter, pending, settling, related]);
  const matches = useCallback(
    (r: Row) => words.every((w) => `${r.title} ${r.folder} ${r.project?.title ?? ""}`.toLowerCase().includes(w)),
    [words],
  );
  /* The board shows every status; the list, the tab's. A row just checked keeps the tab it was on. */
  const tabbed = useMemo(
    () => (layout === "board" ? allRows : allRows.filter((r) => onTab(r.place.state, tab))),
    [allRows, layout, tab],
  );
  const now = today();
  const rows = useMemo(
    () => tabbed.filter((r) => matches(r) && passes(filters, placed(r), now)),
    [tabbed, matches, filters, now],
  );
  const inUse = filtersInUse(filters);
  const filtered = words.length > 0 || inUse.length > 0;

  /* The list's order and its headings: the Done tab keeps its own order, most recently finished first. */
  const doneOrder = layout === "list" && tab === "done";
  const order = doneOrder ? display.done : display.order;
  const then = doneOrder ? display.doneTie : display.tie;
  const groups = useMemo(() => {
    const all = groupRows(rows.map(placed), display.group, compareRows(order, then), now);
    const onIt = display.group === "status" ? all.filter((g) => onTab(g.key as TaskState, tab)) : all;
    /* An empty group is where its `+` is, so it stays — unless the filter on the same field leaves it out. */
    const field = display.group === "status" || display.group === "priority" ? display.group : null;
    const kept = field ? (filters[field] as string[]) : [];
    return kept.length ? onIt.filter((g) => kept.includes(g.key)) : onIt;
  }, [rows, display.group, order, then, now, tab, filters]);
  /* One group with nothing to tell it from another — no grouping, or the Done tab by status — has no heading. */
  const flat = display.group === "none" || (display.group === "status" && tab === "done");
  const groupId = (key: string) => `${display.group}:${key}`;
  /* All tasks folds the finished two to a heading that says how many they hold (#723, T5.0). */
  const foldsFirst = (key: string) => display.group === "status" && !flat && FOLDED_STATES.includes(key as TaskState);
  const isOpen = (key: string) => foldsFirst(key) === flipped.has(groupId(key));
  /* The rows the keys walk: the open groups', in the order they are drawn. */
  const walk = useMemo(
    () => groups.filter((g) => flat || isOpen(g.key)).flatMap((g) => g.rows.map((p) => p.row.name)),
    [groups, flat, flipped, display.group],
  );
  const byName = useMemo(() => new Map(allRows.map((r) => [r.name, r])), [allRows]);
  /* A task that left the list leaves the selection. */
  useEffect(() => {
    setSelected((had) => {
      const left = [...had].filter((n) => rows.some((r) => r.name === n));
      return left.length === had.size ? had : new Set(left);
    });
  }, [rows]);

  const change = useCallback(async (row: Row, next: TaskChange) => {
    /* Built rather than spread: a `due: null` in the change is a task with no date, and an object
         holding `null` would never compare equal to the list's and never be let go of. */
    const state = next.state ?? row.task.state;
    const due = next.due === undefined ? row.task.due : (next.due ?? undefined);
    const priority = next.priority === undefined ? row.task.priority : (next.priority ?? undefined);
    /* And a start date, which nothing here changes and nothing here may drop. */
    const want: Task = {
      state,
      ...(row.task.number ? { number: row.task.number } : {}),
      ...(row.task.who ? { who: row.task.who } : {}),
      ...(due ? { due } : {}),
      ...(row.task.start ? { start: row.task.start } : {}),
      ...(priority ? { priority } : {}),
    };
    setPending((had) => ({ ...had, [row.name]: want }));
    const got = await setTask(row.name, next);
    settlePending(setPending, row.name, got);
    return got;
  }, []);
  /* The columns and the groups take a handler that returns nothing; the answer arrives through `pending`. */
  const onChange = useCallback(
    (row: Row, next: TaskChange) => {
      void change(row, next);
    },
    [change],
  );
  /* A click on the mark: done, or to do again — and the row stays put until the toast goes. */
  const onCheck = useCallback(
    (row: Row, to: TaskState) => {
      setSettling((had) => ({ name: row.name, title: row.title, was: had?.name === row.name ? had.was : row.task, to }));
      void change(row, { state: to }).then((got) => {
        /* Refused: there is nothing to undo, and the row goes back by itself. */
        if (got === undefined) setSettling((had) => (had?.name === row.name ? null : had));
      });
    },
    [change],
  );
  const undo = useCallback(() => {
    if (!settling) return;
    const row = allRows.find((r) => r.name === settling.name);
    setSettling(null);
    if (row) onChange(row, { state: settling.was.state });
  }, [settling, allRows, onChange]);

  /* One change to several tasks: a write each, and a word at the foot for the ones refused. */
  const changeAll = useCallback(
    async (targets: Row[], next: TaskChange) => {
      if (targets.length === 1) return void change(targets[0]!, next);
      const got = await Promise.all(targets.map((r) => change(r, next)));
      const refused = got.filter((g) => !g).length;
      if (refused) setNotice({ text: `${refused} of ${targets.length} tasks could not be changed. Try again.` });
    },
    [change],
  );
  /* A project is a line (#719): putting tasks in one writes each one's `project:` line, and no file moves. */
  const moveAll = useCallback(
    async (targets: Row[], project: string | null) => {
      const called = project ? (list.titles[project] ?? leaf(project)) : null;
      const moving = targets.filter((r) => (r.project?.name ?? null) !== project);
      const got = await Promise.all(moving.map((r) => setTask(r.name, { project: called, milestone: null })));
      const refused = got.filter((g) => g === undefined).length;
      if (refused) setNotice({ text: `${refused} of ${moving.length} tasks could not be changed. Try again.` });
    },
    [list.titles],
  );
  const trashAll = useCallback(async (targets: Row[]) => {
    const got = await Promise.all(targets.map((r) => deleteBoard(r.name, "note")));
    const gone = got.filter((g): g is TrashEntry => !!g);
    setSelected(new Set());
    setNotice({
      text:
        gone.length === targets.length
          ? `Moved ${gone.length === 1 ? "1 task" : `${gone.length} tasks`} to the trash`
          : `Moved ${gone.length} of ${targets.length} tasks to the trash; the rest were refused`,
      undo: gone.length ? () => void Promise.all(gone.map((e) => restoreFromTrash(e.id))) : undefined,
    });
  }, []);

  /* What a key or the bar acts on: the selection, or else the row that has the focus. */
  const targetsFor = useCallback(
    (at: string | null): Row[] =>
      selected.size
        ? [...selected].map((n) => byName.get(n)).filter((r): r is Row => !!r)
        : at && byName.get(at)
          ? [byName.get(at)!]
          : [],
    [selected, byName],
  );
  const openMenu = useCallback(
    (row: Row, at: Spot, of: "status" | "priority" = "status") => {
      if (!locked) setMenu({ of, rows: [row], at });
    },
    [locked],
  );
  const menuFor = (of: "status" | "priority" | "due" | "project", targets: Row[], el: Element | null) => {
    if (locked) return void refuseLocked();
    if (targets.length && el) setMenu({ of, rows: targets, at: under(el) });
  };

  const counted = useMemo(() => {
    const shown = rows;
    return { all: tabbed.length, shown: shown.length, late: shown.filter((r) => overdue(r.task)).length };
  }, [rows, tabbed]);
  const total = Object.keys(list.tasks).length;
  /* A board column is in the Order button's order, as a group of the list is (#311). */
  const boardOrder = compareRows(order, then);
  const by = (state: TaskState) =>
    rows
      .filter((r) => r.place.state === state)
      .map(placed)
      .sort(boardOrder)
      .map((p) => p.row);
  /* The order the rows are drawn in, which a task's page steps through ("2 of 13"). */
  useEffect(() => {
    const drawn =
      layout === "board" ? STATES.flatMap((s) => by(s).map((r) => r.name)) : groups.flatMap((g) => g.rows.map((p) => p.row.name));
    rememberOrder(drawn);
  }, [rows, groups, layout]);
  const into = intoOf(scopedProject, list, shownTag ?? undefined);
  /* A row names its project, unless the page is already showing only that project's. */
  const chip = (r: Row) => (r.project && scopedProject !== r.project.name ? r.project : undefined);
  const live = locked ? undefined : onCheck;

  const onMade = useCallback(
    (name: string, open: boolean) => {
      if (open) return onOpen(name);
      setFresh(name);
    },
    [onOpen],
  );
  /* The New task row is the list's, on the tabs a new task lands on. */
  const newRow = layout === "list" && tab !== "done";
  /* A group's `+`: the New task row, with that group's value already chosen. */
  const addTo = useCallback((preset: Partial<NewTaskDraft>) => {
    setDraft((d) => ({ ...d, ...preset }));
    requestAnimationFrame(() => field.current?.focus());
  }, []);
  const ask = useCallback(() => {
    if (locked) return void refuseLocked();
    onAsk?.(true);
  }, [locked, onAsk]);

  /** Focus a row, drawn or not: one a long list has not drawn is scrolled to, and focused once it is. */
  const focusRow = (name: string | undefined) => {
    if (!name) return;
    const el = document.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(name)}"]`);
    if (el) return el.focus();
    const scroller = page.current;
    const group = groups.find((g) => g.rows.some((p) => p.row.name === name));
    if (!scroller || !group) return;
    const box = scroller.querySelector(`[data-dag-tasks-rows="${CSS.escape(flat ? "all" : group.key || "none")}"]`);
    if (!box) return;
    const all = flat ? groups.flatMap((g) => g.rows) : group.rows;
    const i = all.findIndex((p) => p.row.name === name);
    wantRow.current = name;
    scroller.scrollTop +=
      box.getBoundingClientRect().top - scroller.getBoundingClientRect().top + i * rowHeight - scroller.clientHeight / 2;
  };
  /* Escape: the selection first, then the filter and the words. */
  const letGo = useCallback((): boolean => {
    if (selected.size) {
      setSelected(new Set());
      return true;
    }
    if (filtered) {
      setWords("");
      changeFilters(NO_FILTERS);
      return true;
    }
    return false;
  }, [selected, filtered, changeFilters]);
  /* Ctrl/Cmd-click adds a row to the selection or takes it out; Shift-click selects the run from the last one. */
  const pick = useCallback(
    (name: string, range: boolean) => {
      if (locked) return;
      setSelected((had) => {
        const next = new Set(had);
        const from = anchor.current ? walk.indexOf(anchor.current) : -1;
        const to = walk.indexOf(name);
        if (range && from >= 0 && to >= 0) {
          for (const n of walk.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(n);
        } else if (next.has(name)) next.delete(name);
        else next.add(name);
        return next;
      });
      if (!range) anchor.current = name;
    },
    [locked, walk],
  );

  /*
   * The list's keys, while one of its rows holds the focus: J/K or the arrows walk it (with Shift,
   * selecting as they go), X selects, Ctrl+Enter checks, S, P, D and M open the row's status,
   * priority, date and project menus — whose own keys (`1`–`3`, `1`–`4` and `0`) pick — and Escape
   * lets go of the selection, then of the filter. Enter is the title's own: it opens. Space is the
   * leader's, and nothing here hears it or the key after it.
   */
  const leader = useRef(false);
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.altKey || e.metaKey || isTyping(e.target)) return;
    if (e.key === " ") {
      leader.current = !leader.current;
      return;
    }
    const was = leader.current;
    leader.current = false;
    if (was) return;
    const at = (e.target as Element).closest?.("[data-dag-task-row]")?.getAttribute("data-dag-task-row") ?? null;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const step = key === "ArrowDown" || key === "j" ? 1 : key === "ArrowUp" || key === "k" ? -1 : 0;
    if (step && !e.ctrlKey) {
      e.preventDefault();
      const i = at ? walk.indexOf(at) : -1;
      const next = walk[i < 0 ? (step > 0 ? 0 : walk.length - 1) : Math.max(0, Math.min(walk.length - 1, i + step))];
      if (e.shiftKey && next && !locked)
        setSelected((had) => {
          const out = new Set(had);
          if (at) out.add(at);
          out.add(next);
          return out;
        });
      if (!e.shiftKey) anchor.current = next ?? null;
      focusRow(next);
      return;
    }
    if (key === "Enter" && e.ctrlKey) {
      e.preventDefault();
      if (locked) return void refuseLocked();
      const targets = targetsFor(at);
      if (targets.length === 1) onCheck(targets[0]!, toggledState(targets[0]!.task.state));
      else if (targets.length) void changeAll(targets, { state: targets.every((r) => finished(r.task.state)) ? "todo" : "done" });
      return;
    }
    if (e.ctrlKey || e.shiftKey || e.repeat) return;
    if (key === "Escape") {
      if (letGo()) e.preventDefault();
      return;
    }
    const row = at ? document.querySelector(`[data-dag-task-row="${CSS.escape(at)}"]`) : null;
    const of = ({ s: "status", p: "priority", d: "due", m: "project" } as const)[key as "s" | "p" | "d" | "m"];
    if (of) {
      e.preventDefault();
      menuFor(
        of,
        targetsFor(at),
        row?.querySelector(of === "priority" ? "[data-dag-task-priority]" : "[data-dag-task-open]") ?? row,
      );
    } else if (key === "x" && at) {
      e.preventDefault();
      pick(at, false);
    }
  };

  /* `N` puts the caret in the New task row, `C` opens the dialog, and J or K from nowhere in
     particular goes to the first row: bare keys, never one typed into a field, aimed at a menu
     or a dialog, or after the leader. */
  useEffect(() => {
    let leaderOn = false;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target) || (e.target as Element | null)?.closest?.("[role=menu], [data-dag-dialog]")) {
        leaderOn = false;
        return;
      }
      if (e.key === " ") {
        leaderOn = !leaderOn;
        return;
      }
      const was = leaderOn;
      leaderOn = false;
      if (was || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const key = e.key.toLowerCase();
      const loose = e.target === document.body || e.target === document.documentElement;
      if (key === "n" && newRow) {
        e.preventDefault();
        field.current?.focus();
      } else if (key === "c" || (key === "n" && !newRow)) {
        e.preventDefault();
        ask();
      } else if (loose && (key === "j" || key === "k") && layout === "list") {
        e.preventDefault();
        focusRow(walk[0]);
      } else if (loose && key === "escape" && letGo()) {
        e.preventDefault();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [newRow, ask, walk, layout, letGo]);
  /* A vault with no task yet: the caret is where the first one is typed. */
  useEffect(() => {
    if (total === 0 && newRow && !locked) field.current?.focus();
  }, [total === 0, newRow, locked]);

  const at = (el: HTMLElement): Spot => under(el);
  const menuRows = (m: MenuFor): MenuRow[] => {
    switch (m.of) {
      case "status": {
        const one = m.rows.length === 1 ? m.rows[0]!.task.state : null;
        const states = statusRows(one, (state) => {
          const targets = m.rows.filter((r) => r.task.state !== state);
          if (targets.length) void changeAll(targets, { state });
        });
        /* One task's menu also says how it stands to the others (#718). */
        return [...states, ...relationRowsFor(m.rows, setRelating), ...turnRowsFor(m.rows)];
      }
      case "priority": {
        const one = m.rows.length === 1 ? (m.rows[0]!.task.priority ?? null) : undefined;
        return priorityRows(one === undefined ? ("\u0000" as Priority) : one, (priority) => {
          const targets = m.rows.filter((r) => (r.task.priority ?? null) !== priority);
          if (targets.length) void changeAll(targets, { priority });
        });
      }
      case "due": {
        const one = m.rows.length === 1 ? (m.rows[0]!.task.due ?? null) : null;
        return dueRows(
          one,
          (due) => void changeAll(m.rows, { due }),
          () => {
            setPicking(m.rows);
            showDatePicker(picker.current);
          },
        );
      }
      case "project": {
        const one = m.rows.length === 1 ? (m.rows[0]!.project?.name ?? null) : undefined;
        return projectRows(projects, one === undefined ? "\u0000" : one, (name) => void moveAll(m.rows, name));
      }
      case "filter":
        return filterFieldRows(filters, (f) => setMenu({ of: "filter-values", field: f, at: { ...m.at } }));
      case "filter-values":
        return filterValueRows(
          m.field,
          filters,
          valueCounts(tabbed.filter(matches).map(placed), filters, m.field, now),
          projects,
          (v) => changeFilters(toggleFilter(filters, m.field, v)),
        );
      case "order":
        return orderRows(order, then, (o, t) =>
          setDisplay(doneOrder ? { ...display, done: o, doneTie: t } : { ...display, order: o, tie: t }),
        );
      case "display":
        return displayMenuRows(
          layout,
          onLayout,
          order,
          () => setMenu({ of: "order", at: { ...m.at }, from: m.from }),
          display,
          setDisplay,
        );
    }
  };
  const menuLabel = (m: MenuFor): string => {
    switch (m.of) {
      case "status":
      case "priority":
      case "due":
      case "project": {
        const what = { status: "status", priority: "priority", due: "due date", project: "project" }[m.of];
        return m.rows.length === 1 ? `${m.rows[0]!.title}: ${what}` : `${m.rows.length} tasks: ${what}`;
      }
      case "filter":
        return "Filter by";
      case "filter-values":
        return `Filter: ${FILTER_LABEL[m.field]}`;
      case "order":
        return "Order";
      case "display":
        return "Display";
    }
  };
  /* What a group's `+` makes: a task with that group's value. A group with no single value has none. */
  const preset = (g: RowGroup<Placed>): Partial<NewTaskDraft> | null => {
    switch (g.by) {
      case "status":
        return { state: g.key as TaskState };
      case "priority":
        return { priority: g.key === "none" ? null : (g.key as Priority) };
      case "project":
        return { project: g.key || null };
      case "due":
        return g.key === "today" ? { due: now } : null;
      case "none":
        return null;
    }
  };
  const drawRow = (r: Row, style?: CSSProperties) => (
    <TaskRow
      key={r.name}
      style={style}
      row={r}
      chip={chip(r)}
      onOpen={onOpen}
      onCheck={live}
      onMenu={openMenu}
      onPick={locked ? undefined : pick}
      selected={selected.has(r.name)}
      fresh={fresh === r.name}
    />
  );
  const hidden = Object.fromEntries(display.hidden.map((c) => [`data-hide-${c}`, ""]));
  /* The rows a long list draws wherever it is scrolled: the focused one, and one just made, which is scrolled to. */
  const keep = useMemo(() => new Set([focusedRow, fresh].filter((n): n is string => !!n)), [focusedRow, fresh]);
  const rowsOf = (
    key: string,
    rows: readonly Row[],
    attrs: HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string>,
  ) => (
    <TaskRows
      rows={rows}
      draw={drawRow}
      scroller={page}
      height={rowHeight}
      onHeight={setRowHeight}
      keep={keep}
      want={wantRow}
      data-dag-tasks-rows={key}
      {...attrs}
    />
  );

  /* Filters in force, said on the Filter button: the field, the chips and the tag are inside it. */
  const held = inUse.length + (words.length ? 1 : 0) + (tagFilter.kind === "all" ? 0 : 1);
  return (
    <>
      {header({
        views: <TaskTabs tab={tab} list={list} board={layout === "board"} onTab={(t) => chooseTab?.(t)} />,
        children: (
          <>
            <span className="dag-tasks__count" data-dag-tasks-count="" aria-live="polite">
              {tasksCount(list.loaded, total, layout, tab, counted, filtered)}
            </span>
            <FilterPopover held={held} hook={{ button: "data-dag-tasks-filters", card: "data-dag-tasks-filters-card" }}>
              <label className="dag-tasks__find">
                <Search size={14} strokeWidth={2} aria-hidden="true" />
                <input
                  className="dag-tasks__filter"
                  type="search"
                  placeholder="Filter tasks"
                  aria-label="Filter tasks"
                  value={words_}
                  data-dag-tasks-filter=""
                  onChange={(e) => setWords(e.target.value)}
                  onKeyDown={(e) => {
                    /* Words first: Escape empties the field, and the next one shuts the card. */
                    if (e.key === "Escape" && words_) {
                      e.preventDefault();
                      e.stopPropagation();
                      setWords("");
                    }
                  }}
                />
              </label>
              {inUse.length ? (
                <div className="dag-tasks__chips">
                  {inUse.map((f) => (
                    <FilterChip
                      key={f}
                      field={f}
                      filters={filters}
                      projects={projects}
                      onOpen={(el) => setMenu({ of: "filter-values", field: f, at: at(el) })}
                      onClear={() => changeFilters({ ...filters, [f]: [] })}
                    />
                  ))}
                </div>
              ) : null}
              <div className="dag-tasks__filter-acts">
                <LineButton
                  kind="filter"
                  label="Add a filter"
                  expanded={menu?.of === "filter"}
                  onOpen={(el) => setMenu({ of: "filter", at: at(el) })}
                />
                {inUse.length >= 2 ? (
                  <Button variant="quiet" size="sm" data-dag-tasks-clear-all="" onClick={() => changeFilters(NO_FILTERS)}>
                    Clear all
                  </Button>
                ) : null}
              </div>
              <TagSelect
                list={list}
                names={taskNames}
                filter={tagFilter}
                onFilter={(next) => onTagFilter?.(next)}
                label="Show the tasks tagged"
                hook={{ "data-dag-tasks-tag": "" }}
              />
            </FilterPopover>
          </>
        ),
        display: () => (
          <LineButton
            kind="display"
            label="Display"
            expanded={menu?.of === "display" || menu?.of === "order"}
            onOpen={(el) => setMenu({ of: "display", at: at(el), from: el })}
          />
        ),
        action: {
          label: "New task",
          verb: "New",
          render: (words) => <NewTaskButton words={words} locked={locked} onAsk={onAsk} />,
        },
      })}
      <main
        ref={page}
        className="dag-tasks"
        data-dag-tasks={layout}
        data-dag-tasks-showing={layout === "list" ? tab : undefined}
        data-dag-tasks-grouped={layout === "list" ? display.group : undefined}
        {...hidden}
      >
        {newRow ? (
          <NewTaskRow draft={draft} onDraft={setDraft} projects={projects} locked={locked} field={field} onMade={onMade} />
        ) : null}
        <TasksEmpty loaded={list.loaded} total={total} />
        {layout === "board" ? (
          <Columns
            by={by}
            onOpen={onOpen}
            onChange={locked ? undefined : onChange}
            onCheck={live}
            chip={chip}
            into={into}
            locked={locked}
          />
        ) : total > 0 && rows.length === 0 && tabbed.length > 0 ? (
          <NoMatch
            words={words_}
            tab={tab}
            onClear={() => {
              setWords("");
              changeFilters(NO_FILTERS);
            }}
            onAll={tab === "open" ? () => chooseTab?.("all") : undefined}
          />
        ) : (
          <div
            className="dag-tasks__groups"
            onKeyDown={onListKey}
            onFocus={(e) =>
              setFocusedRow((e.target as Element).closest("[data-dag-task-row]")?.getAttribute("data-dag-task-row") ?? null)
            }
            onBlur={() => setFocusedRow(null)}
          >
            {flat
              ? rowsOf(
                  "all",
                  groups.flatMap((g) => g.rows.map((p) => p.row)),
                  { "aria-label": groups[0]?.label ?? "Tasks", "data-dag-tasks-group": groups[0]?.key || "none" },
                )
              : groups.map((g) => {
                  const p = locked ? null : preset(g);
                  const { mark } = g.by === "none" ? { mark: null } : filterValue(g.by, g.key, projects);
                  return (
                    <Group
                      key={g.key || "none"}
                      id={g.key || "none"}
                      label={g.label}
                      mark={mark}
                      count={g.rows.length}
                      open={isOpen(g.key)}
                      onToggle={() =>
                        setFlipped((had) => {
                          const out = new Set(had);
                          if (out.has(groupId(g.key))) out.delete(groupId(g.key));
                          else out.add(groupId(g.key));
                          return out;
                        })
                      }
                      onAdd={p ? () => addTo(p) : undefined}
                    >
                      {rowsOf(
                        g.key || "none",
                        g.rows.map((x) => x.row),
                        {},
                      )}
                    </Group>
                  );
                })}
          </div>
        )}
        {selected.size && layout === "list" && !locked ? (
          <BulkBar
            count={selected.size}
            onClear={() => setSelected(new Set())}
            onAction={(a, el) => {
              const targets = targetsFor(null);
              if (a === "trash") void trashAll(targets);
              else menuFor(a, targets, el);
            }}
          />
        ) : null}
        {menu ? (
          <TasksMenu
            at={menu.at}
            label={menuLabel(menu)}
            data={{ "data-dag-task-menu": "rows" in menu && menu.rows.length === 1 ? menu.rows[0]!.name : menu.of }}
            onClose={() => setMenu(null)}
            opener={"from" in menu ? menu.from : undefined}
            rows={menuRows(menu)}
          />
        ) : null}
        {relating ? (
          <RelationPicker
            relating={relating}
            list={list}
            onTask={(name, task) => setPending((had) => ({ ...had, [name]: task }))}
            onClose={() => setRelating(null)}
          />
        ) : null}
        <input
          ref={picker}
          type="date"
          className="dag-tasks-pills__date"
          tabIndex={-1}
          aria-hidden="true"
          value=""
          onChange={(e) => {
            if (e.target.value && picking.length) void changeAll(picking, { due: e.target.value });
            setPicking([]);
          }}
        />
        {asking ? (
          <NewTaskDialog initial={{ ...draft, title: "" }} projects={projects} onClose={() => onAsk?.(false)} onMade={onMade} />
        ) : null}
        {settling ? (
          <SettledToast settling={settling} undo={undo} onTimeout={() => setSettling(null)} onDismiss={() => setSettling(null)} />
        ) : notice ? (
          <Toast
            icon={notice.undo ? Trash2 : CircleAlert}
            timeout={SETTLE_MS}
            renew={notice}
            onTimeout={() => setNotice(null)}
            onDismiss={() => setNotice(null)}
            title={notice.text}
            data-dag-tasks-notice=""
            actions={
              notice.undo ? (
                <Button
                  size="sm"
                  data-dag-tasks-notice-undo=""
                  onClick={() => {
                    notice.undo?.();
                    setNotice(null);
                  }}
                >
                  Undo
                </Button>
              ) : undefined
            }
          >
            <ToastWords>{notice.text}</ToastWords>
          </Toast>
        ) : null}
      </main>
    </>
  );
}

/**
 * **Inbox, the place of its own** (T4.0 and T5.0): the tasks in state Inbox, newest capture first,
 * with no tabs, filter, display or board. The row in hand offers its four answers — this week, Todo,
 * Backlog, Cancel — and an empty place is the one form for an empty state (#665). A task made here
 * lands here; the page header says *Inbox*, how many there are, and *New task*.
 */
function InboxView({ header, list, onOpen, locked = false, asking = false, onAsk }: TasksViewProps) {
  const [draft, setDraft] = useState<NewTaskDraft>(() => blankDraft());
  const [fresh, setFresh] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ row: Row; at: Spot } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const planNow = usePlanNow();
  const { choices: projects } = useProjects(list.projects, list.titles);
  const { setPending, settling, setSettling, rows, byName } = useInboxRows(list);
  const { change, leave, answer } = useInboxWrite({ setPending, setSettling, now: planNow });

  /* The mark's click: done, or to do again, and the row stays until the toast goes. */
  const check = useCallback(
    (row: Row, to: TaskState) => {
      setSettling({ name: row.name, title: row.title, was: row.task, to });
      void change(row, to).then((got) => {
        if (!got) setSettling((had) => (had?.name === row.name ? null : had));
      });
    },
    [change, setSettling],
  );
  const undo = useCallback(async () => {
    if (!settling) return;
    const row = rows.find((r) => r.name === settling.name);
    const was = settling.was;
    const planned = settling.planned === true;
    setSettling(null);
    if (row) await undoInbox(row, was, planned, planNow.weekStart, change, setPending);
  }, [settling, rows, change, planNow.weekStart, setPending, setSettling]);
  /* A state from the row's menu: the three that unplan take the week off; the others keep it. */
  const answerState = useCallback(
    (row: Row, state: TaskState) => {
      if (state === "todo" || state === "backlog" || state === "cancelled") void leave(row, state, { week: null });
      else check(row, state);
    },
    [leave, check],
  );
  const ask = useCallback(() => {
    if (locked) return void refuseLocked();
    onAsk?.(true);
  }, [locked, onAsk]);
  const onMade = useCallback(
    (name: string, open: boolean) => {
      if (open) return onOpen(name);
      setFresh(name);
    },
    [onOpen],
  );
  const onListKey = useInboxKeys({ rows, byName, answer, check, field, ask, setMenu });

  useNewTaskRow(list.taskFolder, setDraft, fresh, setFresh);

  const live = locked ? undefined : check;
  const answerLive = locked ? undefined : answer;
  /* A row that was just answered keeps its place for its Undo, but it is no longer to decide. */
  const toDecide = rows.filter((r) => r.task.state === "inbox").length;
  const count =
    list.loaded && toDecide ? (
      <span className="dag-tasks__count dag-tasks__count--inbox" data-dag-tasks-count="" aria-live="polite">
        {`${toDecide} to decide`}
      </span>
    ) : null;
  const openStatus = (row: Row, at: Spot) => {
    if (!locked) setMenu({ row, at });
  };
  return (
    <>
      {header({
        children: count,
        action: {
          label: "New task",
          verb: "New",
          render: (words) => <NewTaskButton words={words} locked={locked} onAsk={onAsk} />,
        },
      })}
      <InboxMain
        list={list}
        rows={rows}
        draft={draft}
        setDraft={setDraft}
        projects={projects}
        locked={locked}
        field={field}
        onMade={onMade}
        fresh={fresh}
        onOpen={onOpen}
        live={live}
        openStatus={openStatus}
        answerLive={answerLive}
        asking={asking}
        onAsk={onAsk}
        menu={menu}
        setMenu={setMenu}
        answerState={answerState}
        settling={settling}
        setSettling={setSettling}
        undo={() => void undo()}
        onListKey={onListKey}
        ask={ask}
      />
    </>
  );
}

/** Inbox's rows and the writes that have not reached the listing yet, kept as its list keeps them. */
function useInboxRows(list: BoardTree) {
  const [pending, setPending] = useState<Record<string, Task>>({});
  const [settling, setSettling] = useState<Settling | null>(null);
  /* Every captured task, newest first, including what this page has asked for and the row whose
     answer is still saying what it became. */
  const rows = useMemo(() => {
    const listed = new Set(list.notes);
    return Object.entries({ ...list.tasks, ...pending })
      .filter(([name]) => listed.has(name))
      .map(([name, task]): Row => {
        const place = settling?.name === name ? settling.was : task;
        return {
          name,
          task,
          place,
          title: list.titles[name] ?? leaf(name),
          folder: folderOf(name),
          project: undefined,
          tags: list.tags[name] ?? NO_TAGS,
          related: NO_RELATIONS,
        };
      })
      .filter((r) => r.place.state === "inbox")
      .sort(compareRecent);
  }, [list.notes, list.tasks, list.titles, list.tags, pending, settling]);
  const byName = useMemo(() => new Map(rows.map((r) => [r.name, r])), [rows]);
  usePendingSync(list.tasks, setPending);
  return { setPending, settling, setSettling, rows, byName };
}

/** Where each answer sends a captured task: its state, and the week it is planned for (T5.0). */
function answerParams(
  which: InboxAnswer,
  today: string,
  weekStart: number,
): { state: TaskState; plan: { week: string | null }; said?: string } {
  if (which === "cancel") return { state: "cancelled", plan: { week: null } };
  if (which === "backlog") return { state: "backlog", plan: { week: null } };
  if (which === "this-week") return { state: "todo", plan: { week: weekHolding(today, weekStart) }, said: "This week" };
  return { state: "todo", plan: { week: null } };
}

/** Inbox's four answers, each one state write and — This week and the three that unplan — one week write. */
function useInboxWrite({
  setPending,
  setSettling,
  now,
}: {
  setPending: Dispatch<SetStateAction<Record<string, Task>>>;
  setSettling: Dispatch<SetStateAction<Settling | null>>;
  now: { today: string; weekStart: number };
}) {
  /* One state write, shown at once and taken from the server when it answers, as the list's is. */
  const change = useCallback(
    async (row: Row, state: TaskState): Promise<Task | null | undefined> => {
      setPending((had) => ({ ...had, [row.name]: { ...row.task, state } }));
      const got = await setTask(row.name, { state });
      settlePending(setPending, row.name, got);
      return got;
    },
    [setPending],
  );
  const leave = useCallback(
    async (row: Row, to: TaskState, plan: { week: string | null }, said?: string) => {
      setSettling({ name: row.name, title: row.title, was: row.task, to, planned: true, ...(said ? { said } : {}) });
      /* One write: the state and the week, one log line, and one Undo that puts both back. */
      const want: Task = { ...row.task, state: to };
      if (plan.week === null) {
        delete want.week;
        delete want.day;
      } else {
        want.week = plan.week;
        delete want.day;
      }
      setPending((had) => ({ ...had, [row.name]: want }));
      const got = await planTask(row.name, { state: to, week: plan.week });
      settlePending(setPending, row.name, got);
      if (!got) setSettling((had) => (had?.name === row.name ? null : had));
      return got;
    },
    [setPending, setSettling],
  );
  const answer = useCallback(
    (row: Row, which: InboxAnswer) => {
      const { state, plan, said } = answerParams(which, now.today, now.weekStart);
      void leave(row, state, plan, said);
    },
    [leave, now.today, now.weekStart],
  );
  return { change, leave, answer };
}

/** Inbox's keys, the row's own and the page's: J/K walk, W is This week, S the status menu, Ctrl+Enter checks. */
function useInboxKeys({
  rows,
  byName,
  answer,
  check,
  field,
  ask,
  setMenu,
}: {
  rows: readonly Row[];
  byName: ReadonlyMap<string, Row>;
  answer(row: Row, which: InboxAnswer): void;
  check(row: Row, to: TaskState): void;
  field: RefObject<HTMLInputElement | null>;
  ask(): void;
  setMenu: Dispatch<SetStateAction<{ row: Row; at: Spot } | null>>;
}) {
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (inboxKeySkip(e)) return;
    const at = (e.target as Element).closest?.("[data-dag-task-row]")?.getAttribute("data-dag-task-row") ?? null;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (inboxWalk(e, key, at, rows)) return;
    if (inboxCheckKey(e, key, at, byName, check)) return;
    if (e.ctrlKey || e.shiftKey || e.repeat) return;
    const row = at ? byName.get(at) : undefined;
    if (row) inboxRowKey(e, key, row, answer, setMenu);
  };
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const what = inboxPageKey(e);
      if (!what) return;
      e.preventDefault();
      if (what === "new") field.current?.focus();
      else if (what === "create") ask();
      else inboxWalk(e, "j", null, rows);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [ask, field, rows]);
  return onListKey;
}

/** Inbox's own answers on a row: W is This week, S opens its status menu. */
function inboxRowKey(
  e: { preventDefault(): void; target: EventTarget | null },
  key: string,
  row: Row,
  answer: (row: Row, which: InboxAnswer) => void,
  setMenu: (menu: { row: Row; at: Spot }) => void,
): void {
  if (key === "w") {
    e.preventDefault();
    answer(row, "this-week");
    return;
  }
  if (key !== "s") return;
  const el = (e.target as Element).closest<HTMLElement>("[data-dag-task-row]");
  if (!el) return;
  e.preventDefault();
  setMenu({ row, at: under(el) });
}

/** A key the Inbox list leaves alone: a modifier, a key already taken, or a field being typed into. */
function inboxKeySkip(e: { defaultPrevented: boolean; altKey: boolean; metaKey: boolean; target: EventTarget | null }): boolean {
  return e.defaultPrevented || e.altKey || e.metaKey || isTyping(e.target);
}

/** J/K and the arrows: move the focus one row, from nowhere to the first or the last. */
function inboxWalk(
  e: { ctrlKey: boolean; preventDefault(): void },
  key: string,
  at: string | null,
  rows: readonly Row[],
): boolean {
  const step = key === "ArrowDown" || key === "j" ? 1 : key === "ArrowUp" || key === "k" ? -1 : 0;
  if (!step || e.ctrlKey) return false;
  e.preventDefault();
  const i = at ? rows.findIndex((r) => r.name === at) : -1;
  const name = rows[Math.max(0, Math.min(rows.length - 1, i + step))]?.name;
  if (name) document.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(name)}"]`)?.focus();
  return true;
}

/** Ctrl/Cmd+Enter: the row's mark, done or back. */
function inboxCheckKey(
  e: { ctrlKey: boolean; preventDefault(): void },
  key: string,
  at: string | null,
  byName: ReadonlyMap<string, Row>,
  check: (row: Row, to: TaskState) => void,
): boolean {
  if (key !== "Enter" || !e.ctrlKey) return false;
  const row = at ? byName.get(at) : undefined;
  if (!row) return false;
  e.preventDefault();
  check(row, toggledState(row.task.state));
  return true;
}

/** A page key while the focus is anywhere but a field, a menu or a dialog: N, C, or J/K from nowhere. */
function inboxPageKey(e: {
  defaultPrevented: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat: boolean;
  key: string;
  target: EventTarget | null;
}): "new" | "create" | "walk" | null {
  if (e.defaultPrevented || isTyping(e.target) || (e.target as Element | null)?.closest?.("[role=menu], [data-dag-dialog]"))
    return null;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
  const key = e.key.toLowerCase();
  if (key === "n") return "new";
  if (key === "c") return "create";
  const loose = e.target === document.body || e.target === document.documentElement;
  return (key === "j" || key === "k") && loose ? "walk" : null;
}

/** The page under Inbox's header: the row being typed, the captured rows, and what just happened. */
function InboxMain({
  list,
  rows,
  draft,
  setDraft,
  projects,
  locked,
  field,
  onMade,
  fresh,
  onOpen,
  live,
  openStatus,
  answerLive,
  asking,
  onAsk,
  menu,
  setMenu,
  answerState,
  settling,
  setSettling,
  undo,
  onListKey,
  ask,
}: {
  list: BoardTree;
  rows: readonly Row[];
  draft: NewTaskDraft;
  setDraft: Dispatch<SetStateAction<NewTaskDraft>>;
  projects: readonly ProjectChoice[];
  locked: boolean;
  field: RefObject<HTMLInputElement | null>;
  onMade(name: string, open: boolean): void;
  fresh: string | null;
  onOpen(name: string): void;
  live: ((row: Row, to: TaskState) => void) | undefined;
  openStatus(row: Row, at: Spot): void;
  answerLive: ((row: Row, which: InboxAnswer) => void) | undefined;
  asking: boolean;
  onAsk?(open: boolean): void;
  menu: { row: Row; at: Spot } | null;
  setMenu: Dispatch<SetStateAction<{ row: Row; at: Spot } | null>>;
  answerState(row: Row, state: TaskState): void;
  settling: Settling | null;
  setSettling: Dispatch<SetStateAction<Settling | null>>;
  undo(): void;
  onListKey(e: KeyboardEvent<HTMLDivElement>): void;
  ask(): void;
}) {
  return (
    <main className="dag-tasks" data-dag-tasks="inbox">
      <NewTaskRow draft={draft} onDraft={setDraft} projects={projects} locked={locked} field={field} onMade={onMade} />
      <InboxEmpty loaded={list.loaded} empty={rows.length === 0} locked={locked} onNew={ask} />
      {rows.length ? (
        <div className="dag-tasks__groups" onKeyDown={onListKey}>
          <div className="dag-tasks__rows" role="list" aria-label="Inbox">
            {rows.map((r) => (
              <TaskRow
                key={r.name}
                row={r}
                chip={undefined}
                inbox
                onOpen={onOpen}
                onCheck={live}
                onMenu={openStatus}
                onAnswer={answerLive}
                fresh={fresh === r.name}
              />
            ))}
          </div>
        </div>
      ) : null}
      {menu ? (
        <InboxStatusMenu
          row={menu.row}
          at={menu.at}
          onPick={(state) => answerState(menu.row, state)}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {asking ? (
        <NewTaskDialog initial={{ ...draft, title: "" }} projects={projects} onClose={() => onAsk?.(false)} onMade={onMade} />
      ) : null}
      {settling ? (
        <SettledToast settling={settling} undo={undo} onTimeout={() => setSettling(null)} onDismiss={() => setSettling(null)} />
      ) : null}
    </main>
  );
}

/** Undo an Inbox answer: the plan write's state, week and day back in one, or a plain check's state. */
async function undoInbox(
  row: Row,
  was: Task,
  planned: boolean,
  weekStart: number,
  change: (row: Row, state: TaskState) => Promise<Task | null | undefined>,
  setPending: Dispatch<SetStateAction<Record<string, Task>>>,
): Promise<void> {
  if (!planned) {
    await change(row, was.state);
    return;
  }
  /* The state, the week and the day it had, in one plan write — the answer's own, reversed. */
  const day = was.day && (!was.week || weekHolding(was.day, weekStart) === was.week) ? was.day : undefined;
  const week = was.week ?? (day ? undefined : null);
  const got = await planTask(row.name, { state: was.state, ...(week === undefined ? {} : { week }), ...(day ? { day } : {}) });
  if (got) settlePending(setPending, row.name, got);
}

/** The status menu of an Inbox row: its five waiting and under-way states, and the two finished. */
function InboxStatusMenu({ row, at, onPick, onClose }: { row: Row; at: Spot; onPick(state: TaskState): void; onClose(): void }) {
  return (
    <TasksMenu
      at={at}
      label={`${row.title}: status`}
      data={{ "data-dag-task-menu": row.name }}
      onClose={onClose}
      rows={statusRows(row.task.state, (state) => {
        if (state !== row.task.state) onPick(state);
      })}
    />
  );
}

/** The page header's one filled button, on the Tasks page and in Inbox: a task where it lands. */
function NewTaskButton({ words, locked, onAsk }: { words: string; locked: boolean; onAsk?: (open: boolean) => void }) {
  return (
    <Button
      variant="primary"
      size="sm"
      className="dag-tasks__new"
      data-dag-tasks-new=""
      title={locked ? undefined : "New task (C)"}
      onClick={() => (locked ? refuseLocked() : onAsk?.(true))}
    >
      <Plus size={14} strokeWidth={2} aria-hidden="true" />
      {words}
      <kbd className="dag-tasks-kbd" aria-hidden="true">
        C
      </kbd>
    </Button>
  );
}

/** The toast a row that left its list says, with the Undo where it was. */
function SettledToast({
  settling,
  undo,
  onTimeout,
  onDismiss,
}: {
  settling: Settling;
  undo(): void;
  onTimeout(): void;
  onDismiss(): void;
}) {
  const said = settling.said ?? STATE_LABEL[settling.to];
  return (
    <Toast
      icon={settling.to === "done" ? CircleCheck : Circle}
      timeout={SETTLE_MS}
      renew={settling}
      onTimeout={onTimeout}
      onDismiss={onDismiss}
      title={`${said}: ${settling.title}`}
      data-dag-task-toast={settling.name}
      actions={
        <Button size="sm" data-dag-task-undo="" onClick={undo}>
          Undo
        </Button>
      }
    >
      <ToastWords>{`${said}: `}</ToastWords>
      <ToastName text={settling.title} />
    </Toast>
  );
}

/** A filter that matches nothing: what it searched, and the two ways out. */
/** The bar's count: nothing while the list is read, then the line the tabs and filters make. */
function tasksCount(
  loaded: boolean,
  total: number,
  layout: TasksLayout,
  tab: TaskTab,
  counted: Counted,
  filtered: boolean,
): string | null {
  if (!loaded) return null;
  if (total === 0) return "0 tasks";
  return countLine(layout === "board" ? "all" : tab, counted, filtered);
}

/** A vault with no task yet, or a list still being read (#665). */
function TasksEmpty({ loaded, total }: { loaded: boolean; total: number }) {
  if (!loaded) return <PageLoading label="Reading the tasks…" className="dag-tasks__loading" />;
  if (total !== 0) return null;
  return (
    <StateForm
      title="No tasks yet"
      sentence={
        <>
          A task is a note with a status: type a title above and press Enter, or press <kbd className="dag-tasks-kbd">C</kbd> for
          one with a description; any note becomes one with Turn into a task on its own page.
        </>
      }
      data={{ "data-dag-tasks-empty": "" }}
    />
  );
}

/**
 * Inbox with nothing to decide (T5.0): the one form for an empty state (#665) — what it is, one
 * sentence, one action. A place meant to be empty says so without pretending the vault has no tasks.
 */
function InboxEmpty({ loaded, empty, locked, onNew }: { loaded: boolean; empty: boolean; locked: boolean; onNew(): void }) {
  if (!loaded) return <PageLoading label="Reading the tasks…" className="dag-tasks__loading" />;
  if (!empty) return null;
  return (
    <StateForm
      title="Inbox is empty"
      sentence="A task caught from anywhere waits here until you decide what it is."
      actions={[
        {
          label: "New task",
          variant: "secondary",
          onClick: () => (locked ? refuseLocked() : onNew()),
          data: { "data-dag-inbox-new": "" },
        },
      ]}
      data={{ "data-dag-inbox-empty": "" }}
    />
  );
}

function NoMatch({ words, tab, onClear, onAll }: { words: string; tab: TaskTab; onClear(): void; onAll?(): void }) {
  const what = tab === "open" ? "open task" : tab === "done" ? "done task" : "task";
  const actions = [
    { label: "Clear the filter", onClick: onClear, data: { "data-dag-tasks-clear-filter": "" } },
    ...(onAll ? [{ label: "Look in Done too", onClick: onAll, data: { "data-dag-tasks-look-done": "" } }] : []),
  ];
  return (
    <StateForm
      heading="h2"
      title={words.trim() ? `No ${what} matches “${words.trim()}”` : `No ${what} matches the filter`}
      sentence={<>The filter reads titles, folders and projects.{tab === "open" ? " Done tasks are on their own tab." : ""}</>}
      actions={actions}
      data={{ "data-dag-tasks-none": "" }}
      className="dag-tasks__none"
    />
  );
}

/** The work came back and waits for the person (T6.2): said in words, where the date goes. */
const waitingOn = (task: Task): boolean => task.state === "in-review" && !overdue(task);
/** What makes a row need the person (#723): a date that has passed, or work that came back. */
const needsYou = (task: Task): boolean => overdue(task) || waitingOn(task);

/** The date slot: *Waiting for you* for work that came back, else the date, *Overdue* in words once late. */
function DateSlot({ task }: { task: Task }) {
  return (
    <span className="dag-tasks__slot dag-tasks__slot--date" data-dag-task-slot="date">
      {waitingOn(task) ? (
        <span className="dag-tasks__waiting" data-dag-task-waiting="">
          Waiting for you
        </span>
      ) : (
        <DueLabel task={task} said />
      )}
    </span>
  );
}

/**
 * The priority slot: the priority's menu, its four bars and its word, or the empty bars only under
 * the pointer when it has none; read-only while the app is locked (`onMenu` absent).
 */
function PrioritySlot({ row: r, onMenu }: { row: Row; onMenu?(row: Row, at: Spot, of?: "status" | "priority"): void }) {
  const priority = r.task.priority;
  const words = priority ? PRIORITY_LABEL[priority] : null;
  return (
    <span className="dag-tasks__slot dag-tasks__slot--priority" data-dag-task-slot="priority">
      {onMenu ? (
        <button
          type="button"
          className="dag-tasks__pri"
          data-dag-task-priority={priority ?? "none"}
          aria-label={`${r.title}: priority, ${words ? words.toLowerCase() : "none"}`}
          aria-haspopup="menu"
          title={words ? `Priority: ${words}` : "Set a priority"}
          onClick={(e) => onMenu(r, under(e.currentTarget), "priority")}
        >
          <PriorityMark priority={priority} size={14} />
          {words ? <span>{words}</span> : null}
        </button>
      ) : priority ? (
        <span className="dag-tasks__pri" data-dag-task-priority={priority} title={`Priority: ${words}`}>
          <PriorityMark priority={priority} size={14} />
          <span>{words}</span>
        </span>
      ) : null}
    </span>
  );
}

/**
 * One task on the list (#723, decisions T5.0 and T5.1 of the design refresh): its **state mark** (the
 * control that finishes it), its **number**, its **title** (which opens it) with what it holds after
 * it — a parent's count of its sub-tasks and *Blocked by #29* (#718), the check items ticked, its tags
 * and what its week and day say (#720) — then
 * **three slots at the right that keep their place, filled or empty**: project, priority, date. Each
 * slot is a fixed width, so every date starts at the same x down the list, and an empty one leaves
 * its room. Under 720px a row keeps its mark, number, title and date (`chrome/12-tasks.css`, the
 * container query on `.dag-tasks`); Display can switch the project and priority slots off, which
 * takes the slot from every row.
 *
 * **Heavy means needs you**: an overdue task says *Overdue, Tue 1 Dec*, and a task In review says
 * *Waiting for you*, in its date slot, and nothing else in the row is heavy (`needs`, which weighs
 * the row's end and not its name).
 */
function TaskRow({
  style,
  row: r,
  chip,
  onOpen,
  onCheck,
  onMenu,
  onPick,
  selected = false,
  fresh = false,
  inbox = false,
  onAnswer,
}: {
  /** Where a long list places it (`TaskRows`). */
  style?: CSSProperties;
  row: Row;
  chip: Row["project"];
  onOpen(name: string): void;
  /** Absent while the app is locked. */
  onCheck?(row: Row, to: TaskState): void;
  onMenu(row: Row, at: Spot, of?: "status" | "priority"): void;
  /** Ctrl/Cmd- or Shift-click: into the selection or out of it. Absent while the app is locked. */
  onPick?(name: string, range: boolean): void;
  selected?: boolean;
  /** Just made here: tinted for a moment, and brought into view. */
  fresh?: boolean;
  /** In Inbox (T5.0): the row in hand offers its four answers, and the project and priority slots go. */
  inbox?: boolean;
  /** What an answer does; absent while the app is locked. */
  onAnswer?(row: Row, which: InboxAnswer): void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (fresh) ref.current?.scrollIntoView({ block: "nearest" });
  }, [fresh]);
  const items = r.task.items;
  const now = usePlanNow();
  return (
    <ListRow
      rowRef={ref}
      style={style}
      className="dag-tasks__row"
      role="listitem"
      data-dag-task-row={r.name}
      data-fresh={fresh ? "" : undefined}
      selected={selected}
      needs={needsYou(r.task)}
      done={finished(r.task.state)}
      onClickCapture={(e: ReactMouseEvent) => {
        if (!onPick || !(e.ctrlKey || e.metaKey || e.shiftKey)) return;
        e.preventDefault();
        e.stopPropagation();
        onPick(r.name, e.shiftKey);
      }}
      onContextMenu={(e: ReactMouseEvent) => {
        if (!onCheck) return;
        e.preventDefault();
        onMenu(r, { x: e.clientX, y: e.clientY });
      }}
      mark={
        <>
          <StatusButton state={r.task.state} label={r.title} onState={onCheck ? (next) => onCheck(r, next) : undefined} />
          {/* The number has its own width, filled or not, so the titles start together. */}
          <span className="dag-tasks__num" data-dag-task-number={r.task.number ?? ""}>
            {r.task.number ? numberText(r.task.number) : null}
          </span>
        </>
      }
      name={
        <>
          <button
            type="button"
            className="dag-tasks__title dag-listrow__main"
            data-dag-task-open={r.name}
            title={r.name}
            onClick={() => onOpen(r.name)}
            onAuxClick={middle(() => onOpen(r.name))}
          >
            {r.title}
          </button>
          {/* What the other tasks say of it, right after its title (#718): a parent's count of its
              sub-tasks (*1 of 2*) and *Blocked by #29*; then its check items ticked of all. */}
          <RelationWords related={r.related} />
          {items ? (
            <span
              className="dag-tasks__sub dag-tasks__items dag-voice-fact"
              data-dag-task-items={`${items.done}/${items.total}`}
              title={`${items.done} of ${items.total} check items ticked`}
            >
              {items.done}/{items.total}
            </span>
          ) : null}
          {r.task.body ? (
            <span className="dag-tasks__page" data-dag-task-page="" title="Has a description">
              <FileText size={14} strokeWidth={2} aria-hidden="true" />
            </span>
          ) : null}
          <TagChips tags={r.tags} />
          <PlanMark task={r.task} now={now} />
        </>
      }
      facts={
        inbox ? undefined : (
          <>
            <span className="dag-tasks__slot dag-tasks__slot--project" data-dag-task-slot="project">
              {chip ? <ProjectChip project={chip.project} title={chip.title} /> : null}
            </span>
            <PrioritySlot row={r} onMenu={onCheck ? onMenu : undefined} />
          </>
        )
      }
      end={
        <>
          {inbox && onAnswer ? <InboxAnswers row={r} onAnswer={onAnswer} /> : null}
          <DateSlot task={r.task} />
          <span className="dag-tasks__more">
            {onCheck ? (
              <IconButton
                size="sm"
                aria-label={`${r.title}: more`}
                tip="Status"
                data-dag-task-more={r.name}
                onClick={(e) => onMenu(r, under(e.currentTarget))}
              >
                <MoreHorizontal size={14} strokeWidth={2} aria-hidden="true" />
              </IconButton>
            ) : null}
          </span>
        </>
      }
    />
  );
}

/**
 * The row in hand's four answers in Inbox (T5.0): this week, Todo, Backlog, Cancel. They show under
 * the pointer or the keyboard, in place of the date, and on the page under 720px they always show,
 * on a second line, since a finger has no hover. Each is a button, so the pointer and the keyboard
 * reach the same four, and each writes once and leaves the row where it was until its toast goes.
 */
function InboxAnswers({ row: r, onAnswer }: { row: Row; onAnswer(row: Row, which: InboxAnswer): void }) {
  return (
    <span className="dag-tasks__answers" data-dag-task-answers="">
      {INBOX_ANSWERS.map((a) => (
        <Button
          key={a.key}
          variant="quiet"
          size="sm"
          className="dag-tasks__answer"
          data-dag-task-answer={a.key}
          aria-label={`${r.title}: ${a.label.toLowerCase()}`}
          onClick={() => onAnswer(r, a.key)}
        >
          {a.label}
        </Button>
      ))}
    </span>
  );
}

/**
 * What the other tasks say of a row (#718), in words: a parent's count of its sub-tasks — done of
 * all, a cancelled one counted in neither — and *Blocked by #29* while #29 is not finished. Both
 * worked out from the listing (`relationFacts`), never written to this task's file.
 */
function RelationWords({ related }: { related: RelationFacts }) {
  const { subtasks, blockedBy } = related;
  return (
    <>
      {subtasks ? (
        <span
          className="dag-tasks__subtasks dag-voice-fact"
          data-dag-task-subtasks={`${subtasks.done}/${subtasks.total}`}
          title={`${subtasks.done} of ${subtasks.total} sub-tasks done`}
        >
          <CornerDownRight size={12} strokeWidth={2} aria-hidden="true" />
          {subtasks.done} of {subtasks.total}
        </span>
      ) : null}
      {blockedBy !== undefined ? (
        <span className="dag-tasks__blocked dag-voice-fact" data-dag-task-blocked={blockedBy}>
          Blocked by {numberText(blockedBy)}
        </span>
      ) : null}
    </>
  );
}

/** Above this many rows a list draws only those in view and a margin (#267); up to it, every one. */
const DRAW_ALL = 100;

/**
 * A list of task rows — a group's, or the whole list's when it is not grouped. **A long one draws
 * only the rows in view of the page's scroller, and a margin** (`virtual.ts`, as the sidebar and the
 * search do): two thousand tasks were 73,000 elements and nearly a second before the first row
 * showed. Every row is one height, measured off a drawn one, and placed by its offset, so a row
 * kept drawn out of view — the one the focus is on, one just made — stays where it is. The keys
 * walk the rows by name and scroll to one that is not drawn (`focusRow`), which is focused here once
 * it is.
 */
function TaskRows({
  rows,
  draw,
  scroller,
  height,
  onHeight,
  keep,
  want,
  ...attrs
}: {
  rows: readonly Row[];
  draw(r: Row, style?: CSSProperties): ReactNode;
  scroller: RefObject<HTMLElement | null>;
  height: number;
  onHeight(h: number): void;
  keep: ReadonlySet<string>;
  want: MutableRefObject<string | null>;
} & HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement>(null);
  const many = rows.length > DRAW_ALL;
  const offsets = useMemo(
    () => (many ? offsetsOf(new Array<number>(rows.length).fill(height)) : null),
    [many, rows.length, height],
  );
  const [view, setView] = useState<Window | null>(null);
  const sync = useCallback(() => {
    const page = scroller.current;
    const list = box.current;
    if (!page || !list || !offsets) return;
    const top = page.getBoundingClientRect().top - list.getBoundingClientRect().top;
    setView((prev) => windowFor(offsets, top, page.clientHeight, prev));
  }, [scroller, offsets]);
  useLayoutEffect(sync, [sync]);
  useEffect(() => {
    const page = scroller.current;
    if (!page || !many) return;
    page.addEventListener("scroll", sync, { passive: true });
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    watch?.observe(page);
    return () => {
      page.removeEventListener("scroll", sync);
      watch?.disconnect();
    };
  }, [scroller, sync, many]);
  useLayoutEffect(() => {
    const list = box.current;
    if (!list) return;
    const h = list.querySelector("[data-dag-task-row]")?.getBoundingClientRect().height;
    if (h && h !== height) onHeight(h);
    const name = want.current;
    const el = name ? list.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(name)}"]`) : null;
    if (el) {
      want.current = null;
      el.focus({ preventScroll: true });
    }
  });
  if (!offsets)
    return (
      <div ref={box} className="dag-tasks__rows" role="list" {...attrs}>
        {rows.map((r) => draw(r))}
      </div>
    );
  const pins = rows.flatMap((r, i) => (keep.has(r.name) ? [i] : []));
  const shown = drawn(view ?? windowFor(offsets, 0, window.innerHeight), rows.length, pins);
  return (
    <div
      ref={box}
      className="dag-tasks__rows"
      role="list"
      style={{ position: "relative", height: offsets[rows.length] }}
      {...attrs}
    >
      {shown.map((i) => draw(rows[i]!, { position: "absolute", top: offsets[i], left: 0, right: 0 }))}
    </div>
  );
}

/**
 * One group of the list, under a heading of what it is grouped by: a status, a priority, a due
 * date, a project. Done and Cancelled start shut (#723) — they only grow, and they are what nobody is
 * looking for — folded to a quiet heading that says how many they hold, and opened or folded by
 * its twisty, a button, so by the pointer and the keyboard alike. A heading's `+` makes a task with
 * the group's value, where the group has one.
 */
function Group({
  id,
  label,
  mark,
  count,
  open,
  onToggle,
  onAdd,
  children,
}: {
  id: string;
  label: string;
  mark: ReactNode;
  count: number;
  open: boolean;
  onToggle(): void;
  /** The heading's `+`. Absent while the app is locked, and for a group with no one value. */
  onAdd?(): void;
  children: ReactNode;
}) {
  return (
    <section className="dag-tasks__group" data-dag-tasks-group={id} data-dag-tasks-folded={open ? undefined : ""}>
      <h2 className="dag-tasks__head">
        <button type="button" className="dag-tasks__twisty" aria-expanded={open} onClick={onToggle} data-dag-tasks-twisty={id}>
          <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
          {mark}
          <span>{label}</span>
          <span className="dag-tasks__n">{count}</span>
        </button>
        {onAdd ? (
          <IconButton
            size="sm"
            className="dag-tasks__head-add"
            aria-label={`New task in ${label}`}
            data-dag-tasks-group-add={id}
            onClick={onAdd}
          >
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        ) : null}
      </h2>
      {open ? children : null}
    </section>
  );
}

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
 * words, or the top bar's *Read only* pill shaking when the app is locked.
 */
export function QuickAdd({ status, into, locked }: { status: TaskState; into: Into; locked: boolean }) {
  const [state, setState] = useState<QuickAddState>({ title: "", problem: null });
  const [busy, setBusy] = useState(false);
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
          type="text"
          placeholder={NEW_TASK_HINT}
          aria-label={`New task in ${STATE_LABEL[status]} — type a title and press Enter`}
          value={state.title}
          disabled={busy}
          data-dag-task-add={status}
          onChange={(e) => setState((had) => ({ ...had, title: e.target.value }))}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void make();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setState({ title: "", problem: null });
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

/**
 * The board: a column per status, and a card dragged into another column takes that status.
 *
 * The card is the ghost, moved by `translate` and made `pointer-events: none` for the length of the
 * drag, so `elementFromPoint` finds the column under it rather than the card in the hand — the rule
 * `docs/architecture/things-that-will-bite.md` records for the page foot. A press that never moves far enough is a click, and opens.
 */
function Columns({
  by,
  onOpen,
  onChange,
  onCheck,
  chip,
  into,
  locked,
}: {
  by(status: TaskState): Row[];
  onOpen(name: string): void;
  /** Absent while the app is locked. */
  onChange?(row: Row, next: TaskChange): void;
  onCheck?(row: Row, to: TaskState): void;
  chip(row: Row): Row["project"];
  into: Into;
  locked: boolean;
}) {
  const board = useRef<HTMLDivElement>(null);
  const now = usePlanNow();

  const onPress = (row: Row) => (e: ReactPointerEvent<HTMLDivElement>) => {
    const card = e.currentTarget;
    const sx = e.clientX;
    const sy = e.clientY;
    let to: TaskState | null = null;
    const clear = () => {
      for (const el of board.current?.querySelectorAll<HTMLElement>("[data-dag-tasks-over]") ?? [])
        delete el.dataset.dagTasksOver;
    };
    startDrag(e, {
      onMove(ev, first) {
        if (first) card.dataset.dagTaskDragging = "";
        card.style.translate = `${ev.clientX - sx}px ${ev.clientY - sy}px`;
        clear();
        const col = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-dag-tasks-column]");
        const state = col?.dataset.dagTasksColumn as TaskState | undefined;
        to = state && state !== row.task.state ? state : null;
        if (to && col) col.dataset.dagTasksOver = "";
      },
      onDrop() {
        if (to) onChange?.(row, { state: to });
      },
      onClick() {
        onOpen(row.name);
      },
      onEnd() {
        clear();
        card.style.translate = "";
        delete card.dataset.dagTaskDragging;
      },
    });
  };

  return (
    <div className="dag-tasks__columns" ref={board}>
      {STATES.map((status) => {
        const rows = by(status);
        return (
          <section key={status} className="dag-tasks__column" data-dag-tasks-column={status} aria-label={STATE_LABEL[status]}>
            <h2 className="dag-tasks__head">
              <TaskGlyph state={status} />
              <span>{STATE_LABEL[status]}</span>
              <span className="dag-tasks__n">{rows.length}</span>
            </h2>
            <div className="dag-tasks__cards" role="list">
              {rows.map((r) => (
                <div
                  key={r.name}
                  className="dag-tasks__card"
                  role="listitem"
                  tabIndex={0}
                  data-dag-task-card={r.name}
                  onPointerDown={onChange ? onPress(r) : undefined}
                  onClick={onChange ? undefined : () => onOpen(r.name)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpen(r.name);
                    }
                  }}
                >
                  <div className="dag-tasks__card-top">
                    <StatusButton
                      state={r.task.state}
                      label={r.title}
                      onState={onCheck ? (next) => onCheck(r, next) : undefined}
                    />
                    <span className="dag-tasks__card-title">{r.title}</span>
                  </div>
                  {r.task.due || r.task.priority || r.task.items || chip(r) || r.tags.length ? (
                    <div className="dag-tasks__card-meta">
                      {r.task.priority ? (
                        <span
                          className="dag-task-pri"
                          data-dag-task-priority={r.task.priority}
                          title={`Priority: ${PRIORITY_LABEL[r.task.priority]}`}
                        >
                          <PriorityMark priority={r.task.priority} />
                        </span>
                      ) : null}
                      <TagChips tags={r.tags} />
                      {chip(r) ? <ProjectChip project={chip(r)!.project} title={chip(r)!.title} /> : null}
                      {r.task.items ? (
                        <span
                          className="dag-tasks__items dag-voice-fact"
                          data-dag-task-items={`${r.task.items.done}/${r.task.items.total}`}
                          title={`${r.task.items.done} of ${r.task.items.total} check items ticked`}
                        >
                          <ListChecks size={12} strokeWidth={2} aria-hidden="true" />
                          {r.task.items.done}/{r.task.items.total}
                        </span>
                      ) : null}
                      <PlanMark task={r.task} now={now} />
                      <span className="dag-tasks__card-due">
                        <DueLabel task={r.task} />
                      </span>
                    </div>
                  ) : null}
                </div>
              ))}
              <QuickAdd status={status} into={into} locked={locked} />
            </div>
          </section>
        );
      })}
    </div>
  );
}
