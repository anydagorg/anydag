import { CircleSlash, Flag, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import type { Spot } from "@/calendar/menu";
import { numberText, PRIORITY_LABEL, STATE_LABEL, overdue, today, type Task, type TaskChange, type TaskFacts } from "@/note/task";

import { MonthDrop } from "./DateTime";
import { LineFact, LineItem, LineWord, shutMenu } from "./FileLine";
import { ProjectChip } from "./ProjectBar";
import { PropLine, PropNone, PropPress } from "./PropLine";
import { dueText, overdueText, PriorityMark, TaskGlyph } from "./TaskGlyph";
import { dueRows, priorityRows, projectRows, showDatePicker, statusRows, type ProjectChoice } from "./taskMenus";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";
import { HandWord, type HandLine } from "./TaskHand";
import { changedWords, dueDistance, waitingOn } from "./taskModel";
import { dayRows, PlanMark, usePlanNow, weekRows, weekSpan, weekWords } from "./TaskPlan";
import { planChangeFor, type PlanChange, type PlanNow } from "@/note/plan";
import type { Milestone } from "@/note/project";
import { holderWords, worked } from "@/note/handoff";

/**
 * A task's properties (#311): **as property lines** (#670), under its title on its own page as its
 * sheet (#1167) and in the corner's *Properties* card once that has scrolled away — and **the key few
 * as words** (#679) on the calendar's card. Both open the same menus and write through the note's own
 * save (`changeTask` in `NoteView`), the project too: choosing one writes the task's `project:` line,
 * and the file stays where it is (#719).
 */

export interface TaskProps {
  task: Task;
  editable: boolean;
  onChange(change: TaskChange): void;
  /** The projects a task can be in, and the one it is in now, by its note's name. */
  projects: readonly ProjectChoice[];
  project: string | null;
  onProject(name: string | null): void;
  /** What is wrong with the task's project line, in words: no project by that name, or a milestone it lacks. */
  problem?: string;
  /** What the listing knows beside the frontmatter: check items, when the file changed. */
  facts?: TaskFacts;
  /** The note's id, for what links here. */
  id?: string | null;
  /** The task it is a sub-task of (#718), from the listing: its title, or `null` when it is gone. */
  parent?: ParentLine;
  /**
   * *Pick a date…* opens the app's month rather than the browser's own picker (#745): the card on
   * the calendar draws no browser field. The task's own page keeps the browser's.
   */
  appDates?: boolean;
  /** The milestone its `milestone:` line names (#719), and its project's milestones to choose from. */
  milestone?: string;
  milestones?: readonly Milestone[];
  /** Choose a milestone of its project, or none: the `milestone:` line. */
  onMilestone?(name: string | null): void;
  /** What *Hand to* needs on the task's own page (#733); absent, who it is handed to is a fact. */
  hand?: HandLine;
}

/** A sub-task's parent as its page names it: the number its `parent:` line says, and that task's title — `null` once it is gone. */
export interface ParentLine {
  number: number;
  title: string | null;
}

/**
 * A sub-task's parent, in words (#718): *#31 Ship the pricing page*, or — when no task in the vault
 * carries that number any more, trashed or never there — a sentence saying so. Not an error: the
 * sub-task is a task of its own, and the line stays in its file until someone changes it.
 */
function ParentWords({ parent }: { parent: ParentLine }) {
  if (parent.title === null)
    return (
      <span className="dag-taskpanel__muted" data-dag-taskbar-parent="gone">
        Its parent, {numberText(parent.number)}, is gone: it was moved to the trash or is not in this vault.
      </span>
    );
  return (
    <span data-dag-taskbar-parent={parent.number}>
      Sub-task of {numberText(parent.number)} {parent.title}
    </span>
  );
}

type Field = "status" | "priority" | "project" | "milestone" | "due" | "start" | "week" | "day";

/**
 * A project's milestones as a menu (#727): no milestone, then each by its name with its day. A task
 * names one by its `milestone:` line, which means nothing without a project.
 */
const milestoneRows = (
  milestones: readonly Milestone[],
  now: string | undefined,
  pick: (name: string | null) => void,
): MenuRow[] => [
  {
    key: "none",
    label: "No milestone",
    icon: <CircleSlash size={14} strokeWidth={2} aria-hidden="true" />,
    checked: !now,
    data: { "data-dag-task-menu-milestone": "" },
    onPick: () => pick(null),
  },
  ...milestones.map(
    (m): MenuRow => ({
      key: m.name,
      label: m.name,
      icon: <Flag size={14} strokeWidth={2} aria-hidden="true" />,
      hint: m.date ? dueText(m.date) : undefined,
      checked: now?.trim().toLowerCase() === m.name.trim().toLowerCase(),
      data: { "data-dag-task-menu-milestone": m.name },
      onPick: () => pick(m.name),
    }),
  ),
];

/** The menu a property opens, and the date inputs *Pick a date…* opens the browser's picker on. */
function useMenus({ task, onChange, projects, project, onProject, milestone, milestones, onMilestone, appDates }: TaskProps) {
  const [menu, setMenu] = useState<{ field: Field; at: Spot; opener: HTMLElement } | null>(null);
  const [month, setMonth] = useState<{ field: "due" | "start"; opener: HTMLElement } | null>(null);
  const now = usePlanNow();
  /* A week and a day are written together, under the rule that keeps the day inside its week (#720). */
  const plan = (change: PlanChange) => onChange(planChangeFor(task, change, now.weekStart));
  const dates = { due: useRef<HTMLInputElement>(null), start: useRef<HTMLInputElement>(null) };
  const rows = (field: Field): MenuRow[] => {
    switch (field) {
      case "status":
        return statusRows(task.state, (state) => state !== task.state && onChange({ state }));
      case "priority":
        return priorityRows(task.priority ?? null, (priority) => priority !== (task.priority ?? null) && onChange({ priority }));
      case "project":
        return projectRows(projects, project, (name) => name !== project && onProject(name));
      case "milestone":
        return milestoneRows(milestones ?? [], milestone, (name) => onMilestone?.(name));
      case "due":
        return dueRows(
          task.due ?? null,
          (due) => onChange({ due }),
          () => (appDates && menu ? setMonth({ field: "due", opener: menu.opener }) : showDatePicker(dates.due.current)),
        );
      case "start":
        return dueRows(
          task.start ?? null,
          (start) => onChange({ start }),
          () => (appDates && menu ? setMonth({ field: "start", opener: menu.opener }) : showDatePicker(dates.start.current)),
        );
      case "week":
        return weekRows(task, now, plan);
      case "day":
        return dayRows(task, now, plan);
    }
  };
  const open = (field: Field) => (e: { currentTarget: HTMLElement }) =>
    setMenu({ field, at: under(e.currentTarget), opener: e.currentTarget });
  const element = menu ? (
    <TasksMenu
      at={menu.at}
      label={
        {
          status: "Status",
          priority: "Priority",
          project: "Project",
          milestone: "Milestone",
          due: "Due date",
          start: "Start date",
          week: "Week",
          day: "Day",
        }[menu.field]
      }
      data={{ "data-dag-taskbar-menu": menu.field }}
      opener={menu.opener}
      onClose={() => shutMenu(menu.opener, () => setMenu(null))}
      rows={rows(menu.field)}
    />
  ) : null;
  /* Out of sight, and there for *Pick a date…* to open the browser's own picker on — or the app's month. */
  const pickers = appDates ? (
    month ? (
      <MonthDrop
        day={task[month.field] ?? today()}
        label={month.field === "due" ? "Due date: pick a date" : "Start date: pick a date"}
        anchor={month.opener}
        onPick={(day) => onChange({ [month.field]: day })}
        onClose={() => setMonth(null)}
      />
    ) : null
  ) : (
    (["due", "start"] as const).map((f) => (
      <input
        key={f}
        ref={dates[f]}
        type="date"
        className="dag-tasks-pills__date"
        tabIndex={-1}
        aria-hidden="true"
        value={task[f] ?? ""}
        onChange={(e) => onChange({ [f]: e.target.value || null })}
      />
    ))
  );
  return { open, element, pickers, now, showing: menu?.field };
}

/**
 * The lines a task's sheet folds away until *Show more* (#1167): a property with nothing set that is
 * not one of the five a task is planned by — status, priority, project, week, due — and the facts
 * nobody sets (its number, which the title already says, and when it changed). A property with a value
 * is never folded: what is set on a task is what its page says first. *Hand to* is never folded
 * either; where it has nothing to offer it draws nothing, and its line is not drawn.
 */
export function foldedLines(props: TaskProps): string[] {
  const { task, projects, project, facts } = props;
  const chosen = project ? projects.find((p) => p.name === project) : undefined;
  const out: string[] = [];
  if (task.number) out.push("number");
  if (chosen && hasMilestones(props) && !props.milestone) out.push("milestone");
  /* The day is picked inside a week (#720): with a week and no day, it is the next thing to set. */
  if (!task.day && !task.week) out.push("day");
  if (!task.start) out.push("start");
  if (!facts?.items) out.push("items");
  out.push("changed");
  return out;
}

/**
 * A task's properties (#670, #1167): one property line each, in the task model's order (T2 and T3) —
 * its number and parent, status, priority, project, who, week and day, the two dates, then what the
 * listing knows (check items, when it changed). Every value is pressed to change it and writes
 * through the note's own save. Under the task's title, `few` folds away the lines
 * {@link foldedLines} names; the corner's *Properties* card draws them all.
 */
export function TaskLines(props: TaskProps & { few?: boolean }) {
  const { task, editable, onChange, projects, project, facts, parent, few } = props;
  const { open, element, now, showing } = useMenus(props);
  const chosen = project ? projects.find((p) => p.name === project) : undefined;
  const folded = new Set(few ? foldedLines(props) : []);
  const waiting = waitingOn(task);
  const on = (line: string) => !folded.has(line);
  const pick = (field: Field, value: string, children: ReactNode, label: string) => (
    <PropPress
      {...{ [`data-dag-taskbar-${field}`]: value }}
      aria-label={label}
      aria-expanded={showing === field}
      disabled={!editable}
      onClick={open(field)}
    >
      {children}
    </PropPress>
  );
  return (
    <>
      {on("number") ? <NumberLine number={task.number} /> : null}
      {parent ? (
        <PropLine name="Parent" hook="parent">
          <ParentWords parent={parent} />
        </PropLine>
      ) : null}
      {/* The mark turns while an agent works on it (#733), and *Waiting for you* is heavy: it needs the person. */}
      <PropLine name="Status" hook="status">
        {pick(
          "status",
          task.state,
          <>
            <TaskGlyph state={task.state} turning={worked(task)} />
            {waiting ? <strong className="dag-propline__needs">Waiting for you</strong> : STATE_LABEL[task.state]}
          </>,
          `Status: ${STATE_LABEL[task.state]}${waiting ? ", waiting for you" : ""}`,
        )}
      </PropLine>
      <PropLine name="Priority" hook="priority">
        {pick(
          "priority",
          task.priority ?? "none",
          <>
            <PriorityMark priority={task.priority} size={14} />
            {task.priority ? PRIORITY_LABEL[task.priority] : <PropNone />}
          </>,
          `Priority: ${task.priority ? PRIORITY_LABEL[task.priority] : "none"}`,
        )}
      </PropLine>
      <PropLine
        name="Project"
        hook="project"
        said={props.problem ? <span data-dag-taskbar-project-problem="">{props.problem}</span> : undefined}
      >
        {pick(
          "project",
          project ?? "",
          chosen ? <ProjectChip project={chosen.project} title={chosen.title} /> : <PropNone />,
          `Project: ${chosen ? chosen.title : "none"}`,
        )}
      </PropLine>
      {chosen && hasMilestones(props) && on("milestone") ? <MilestoneLine milestone={props.milestone} pick={pick} /> : null}
      <WhoLines task={task} hand={props.hand} editable={editable} />
      <PlanRows task={task} now={now} pick={pick} day={on("day")} />
      {on("start") ? <StartLine task={task} editable={editable} id={`${props.id ?? "task"}-start`} onChange={onChange} /> : null}
      <DueLine task={task} editable={editable} id={`${props.id ?? "task"}-due`} onChange={onChange} />
      {on("items") ? <ItemsLine facts={facts} /> : null}
      {on("changed") ? <ChangedLine changed={facts?.changed} /> : null}
      {element}
    </>
  );
}

/** The task's number, once it has one (#31). */
function NumberLine({ number }: { number: Task["number"] }) {
  if (!number) return null;
  return (
    <PropLine name="Number" hook="number">
      <span data-dag-taskbar-number={number}>{numberText(number)}</span>
    </PropLine>
  );
}

/** Who it is handed to, and *Hand to* (#733) where the page can hand it over; a fact elsewhere. */
function WhoLines({ task, hand, editable }: { task: Task; hand?: HandLine; editable: boolean }) {
  if (hand) {
    return (
      <PropLine name="Who" hook="who">
        <HandWord task={task} line={hand} editable={editable} />
      </PropLine>
    );
  }
  return task.who ? <WhoLine who={task.who} /> : null;
}

/** The *Starts* line: the date the task can begin, never after its due date. */
function StartLine({
  task,
  editable,
  id,
  onChange,
}: {
  task: Task;
  editable: boolean;
  id: string;
  onChange(change: TaskChange): void;
}) {
  return (
    <PropLine name="Starts" hook="start" htmlFor={id}>
      <DateField
        id={id}
        value={task.start}
        max={task.due}
        editable={editable}
        hook="data-dag-taskbar-start"
        label="Start date"
        onChange={(start) => onChange({ start })}
      />
    </PropLine>
  );
}

/** When the file last changed, in words, with the time itself on hover. */
function ChangedLine({ changed }: { changed?: number }) {
  return (
    <PropLine name="Changed" hook="changed">
      <span className="dag-propline__none">
        {changed ? <span title={new Date(changed).toLocaleString()}>{changedWords(changed)}</span> : "just now"}
      </span>
    </PropLine>
  );
}

/**
 * A task's words on the property line under its title (#679, decisions 4.2 and 5.3): its status with
 * the state mark in front, its priority, its project, its milestone (once its project has any), its
 * week and the day picked in it (#727, as T5.0 drew the line), its due date, and who it is handed to —
 * each pressed to open the menu Details opens for it, writing through the same `onChange`, but who,
 * a fact until *Hand to* (#733). A property not set is its name, quiet, so it can be set from here.
 * *Overdue, Tue 1 Dec* and *Waiting for you* are heavy: they need the person. The start and the parent
 * are in Details. Items of a {@link FileLine}, which the page draws round these and the file's tags.
 */
export function TaskWords(props: TaskProps) {
  const { task, editable, projects, project } = props;
  const { open, element, pickers, showing, now } = useMenus(props);
  const chosen = project ? projects.find((p) => p.name === project) : undefined;
  const late = overdue(task);
  const waiting = waitingOn(task);
  const word = (
    field: Field,
    value: string,
    children: ReactNode,
    label: string,
    how: { needs?: boolean; unset?: boolean } = {},
  ) => (
    <LineWord
      {...{ [`data-dag-fileline-${field}`]: value }}
      aria-label={label}
      aria-expanded={showing === field}
      disabled={!editable}
      needs={how.needs}
      unset={how.unset}
      onClick={open(field)}
    >
      {children}
    </LineWord>
  );
  return (
    <>
      <LineItem hook="status">
        {word(
          "status",
          task.state,
          <>
            <TaskGlyph state={task.state} turning={worked(task)} />
            {waiting ? "Waiting for you" : STATE_LABEL[task.state]}
          </>,
          `Status: ${STATE_LABEL[task.state]}${waiting ? ", waiting for you" : ""}`,
          { needs: waiting },
        )}
      </LineItem>
      <LineItem hook="priority">
        {word(
          "priority",
          task.priority ?? "none",
          task.priority ? PRIORITY_LABEL[task.priority] : "Priority",
          `Priority: ${task.priority ? PRIORITY_LABEL[task.priority] : "none"}`,
          { unset: !task.priority },
        )}
      </LineItem>
      <LineItem hook="project">
        {word("project", project ?? "", chosen ? chosen.title : "Project", `Project: ${chosen ? chosen.title : "none"}`, {
          unset: !chosen,
        })}
      </LineItem>
      {/* Its milestone, once its project has any to choose from (#727). */}
      {chosen && hasMilestones(props) ? <MilestoneWord milestone={props.milestone} word={word} /> : null}
      <PlanWords task={task} now={now} word={word} />
      <LineItem hook="due">
        {word(
          "due",
          task.due ?? "",
          task.due ? (late ? overdueText(task.due) : `Due ${dueWords(task.due)}`) : "Due date",
          `Due date: ${task.due ?? "none"}${late ? ", overdue" : ""}`,
          { needs: late, unset: !task.due },
        )}
        {pickers}
        {element}
      </LineItem>
      {/* Who it is handed to, and *Hand to* (#733): a word on its own page, a fact where nothing hands it over. */}
      {props.hand ? (
        <HandWord task={task} line={props.hand} editable={editable} />
      ) : task.who ? (
        <LineItem hook="who">
          <LineFact data-dag-fileline-who={task.who}>{holderWords(task.who)}</LineFact>
        </LineItem>
      ) : null}
    </>
  );
}

type WordFn = (
  field: Field,
  value: string,
  children: ReactNode,
  label: string,
  how?: { needs?: boolean; unset?: boolean },
) => ReactNode;

/** Whether a task's project has milestones to choose from, or the task names one anyway. */
const hasMilestones = (props: TaskProps): boolean => Boolean(props.milestones?.length || props.milestone);

/** The week a task is planned for, and the day picked inside it (#720): a day only once there is a week. */
function PlanWords({ task, now, word }: { task: Task; now: ReturnType<typeof useMenus>["now"]; word: WordFn }) {
  return (
    <>
      <LineItem hook="week">
        {word("week", task.week ?? "", task.week ? weekWords(task.week, now) : "Week", `Week: ${task.week ?? "none"}`, {
          unset: !task.week,
        })}
      </LineItem>
      {task.week ? (
        <LineItem hook="day">
          {word("day", task.day ?? "", task.day ? dueText(task.day, now.today) : "Day", `Day: ${task.day ?? "none"}`, {
            unset: !task.day,
          })}
        </LineItem>
      ) : null}
    </>
  );
}

/** The milestone's word on the line: its name, or *Milestone*, quiet, to choose one. */
function MilestoneWord({ milestone, word }: { milestone?: string; word: WordFn }) {
  return (
    <LineItem hook="milestone">
      {word("milestone", milestone ?? "", milestone ?? "Milestone", `Milestone: ${milestone ?? "none"}`, { unset: !milestone })}
    </LineItem>
  );
}

/** Details' *Milestone* line, once the task's project has any (#727). */
function MilestoneLine({ milestone, pick }: { milestone?: string; pick: PickFn }) {
  return (
    <PropLine name="Milestone" hook="milestone">
      {pick(
        "milestone",
        milestone ?? "",
        milestone ? <span>{milestone}</span> : <PropNone />,
        `Milestone: ${milestone ?? "none"}`,
      )}
    </PropLine>
  );
}

/** Details' *Who* line: who the task is handed to (#716); the property line's word hands it over (#733). */
function WhoLine({ who }: { who: string }) {
  return (
    <PropLine name="Who" hook="who">
      <span data-dag-taskbar-who={who}>{holderWords(who)}</span>
    </PropLine>
  );
}

/** A due date after the word *Due*: *Due today*, *Due Fri 4 Dec* — a day's name keeps its capital. */
const dueWords = (due: string): string => {
  const text = dueText(due);
  return text === "Today" || text === "Tomorrow" || text === "Yesterday" ? text.toLowerCase() : text;
};

type PickFn = (field: Field, value: string, children: ReactNode, label: string) => ReactNode;

/**
 * The *Due* line: the date and the way to take it off, with how far off it is under them as the
 * line's own *said* text (#856). Beside them it did not fit the panel's 360px, and the clear button
 * wrapped onto a second line of its own.
 */
function DueLine({
  task,
  editable,
  id,
  onChange,
}: {
  task: Task;
  editable: boolean;
  id: string;
  onChange(change: TaskChange): void;
}) {
  const late = overdue(task);
  /* Under the line, not in it: the date and the way to take it off are all a 360px panel holds on one. */
  const distance = task.due ? dueDistance(task.due, task.state) : "";
  return (
    <PropLine
      name="Due"
      hook="due"
      htmlFor={id}
      said={
        distance ? (
          <span className="dag-taskpanel__distance" data-late={late ? "" : undefined} data-dag-taskbar-distance="">
            {distance}
          </span>
        ) : undefined
      }
    >
      <DateField
        id={id}
        value={task.due}
        min={task.start}
        editable={editable}
        hook="data-dag-taskbar-due"
        label="Due date"
        late={late}
        onChange={(due) => onChange({ due })}
      />
      {task.due ? (
        <button
          type="button"
          className="dag-taskbar__clear"
          data-dag-taskbar-clear-due=""
          aria-label="Take the due date off"
          disabled={!editable}
          onClick={() => onChange({ due: null })}
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : null}
    </PropLine>
  );
}

/** The *Check items* line: how many of the note's check items are ticked, as a bar and in words. */
function ItemsLine({ facts }: { facts?: TaskFacts }) {
  return (
    <PropLine name="Check items" hook="items">
      <span data-dag-taskbar-items={facts?.items ? `${facts.items.done}/${facts.items.total}` : ""}>
        {facts?.items ? (
          <>
            <span className="dag-tasks__bar-track" aria-hidden="true">
              <span className="dag-tasks__bar-fill" style={{ width: `${(facts.items.done / facts.items.total) * 100}%` }} />
            </span>
            {facts.items.done} of {facts.items.total}
          </>
        ) : (
          <PropNone />
        )}
      </span>
    </PropLine>
  );
}

/** The *Week* and *Day* lines (#720), and what the plan says today beside the week. */
function PlanRows({ task, now, pick, day: showDay = true }: { task: Task; now: PlanNow; pick: PickFn; day?: boolean }) {
  const week = task.week ? (
    <span title={`${task.week}, ${weekSpan(task.week, now.weekStart)}`}>{weekWords(task.week, now)}</span>
  ) : (
    <PropNone />
  );
  const day = task.day ? <span>{dueText(task.day, now.today)}</span> : <PropNone />;
  return (
    <>
      <PropLine name="Week" hook="week">
        <PlanMark task={task} now={now} hook="data-dag-taskbar-plan" />
        {pick("week", task.week ?? "", week, `Week: ${task.week ?? "none"}`)}
      </PropLine>
      {showDay ? (
        <PropLine name="Day" hook="day">
          {pick("day", task.day ?? "", day, `Day: ${task.day ?? "none"}`)}
        </PropLine>
      ) : null}
    </>
  );
}

/**
 * A date in a properties list: the browser's own date input, which knows the person's locale
 * and keyboard — but an empty one says *Empty*, as Notion's does, rather than `mm/dd/yyyy` in the
 * colour of a value. An overdue one is marked in the input itself.
 */
function DateField({
  id,
  value,
  max,
  min,
  editable,
  hook,
  label,
  late,
  onChange,
}: {
  id?: string;
  value?: string | null;
  max?: string;
  min?: string;
  editable: boolean;
  hook: string;
  label: string;
  late?: boolean;
  onChange(next: string | null): void;
}) {
  return (
    <span className={value ? "dag-facts__date" : "dag-facts__date dag-facts__date--empty"} data-late={late ? "" : undefined}>
      <input
        id={id}
        type="date"
        className="dag-propline__field"
        value={value ?? ""}
        max={max}
        min={min}
        disabled={!editable}
        aria-label={label}
        title={late ? "Overdue" : undefined}
        {...{ [hook]: "" }}
        onChange={(e) => onChange(e.target.value || null)}
      />
      {value ? null : (
        <span className="dag-facts__empty" aria-hidden="true">
          Empty
        </span>
      )}
    </span>
  );
}
