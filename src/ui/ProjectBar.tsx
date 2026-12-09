import { useRef, useState } from "react";

import {
  CalendarDays,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CirclePause,
  CircleX,
  FolderKanban,
  ListChecks,
  type LucideIcon,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import {
  PROJECT_STATE_LABEL,
  PROJECT_STATES,
  type Milestone,
  type Project,
  type ProjectChange,
  projectOver,
  type ProjectState,
} from "@/note/project";
import { STATE_LABEL, STATES, today, type TaskState } from "@/note/task";

import type { Spot } from "@/calendar/menu";

import { Button } from "./controls";
import { MonthDrop } from "./DateTime";
import { LineFact, LineItem, LineWord, shutMenu } from "./FileLine";
import { PropLine, PropNone, PropPress, PropSection } from "./PropLine";
import { progressWords } from "./projectModel";
import { dueText, overdueText, TaskGlyph } from "./TaskGlyph";
import { dueRows, showDatePicker } from "./taskMenus";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";

/**
 * A project's marks: its words on the property line of its own page, its Details, the line on a
 * read-only one, the state mark and the progress bar the Projects page draws (#728), and the chip a
 * task row names its project with.
 *
 * A project is a note that says `kind: project`, and a task is in it when its `project:` line names
 * it (#719) — so everything here reads a note's frontmatter or the listing, and nothing stores a
 * membership. A project has no colour (T7.2): it is told by its name, its state by a mark's shape
 * and a word, and how far along it is by words and a bar's length.
 */

const STATE_ICON = {
  planned: CircleDashed,
  active: CircleDot,
  paused: CirclePause,
  done: CircleCheck,
  cancelled: CircleX,
} satisfies Record<ProjectState, LucideIcon>;

/** A project's state as a mark, told by its shape. Named for a screen reader only where `label` asks. */
export function ProjectStateMark({ state, size = 14 }: { state: ProjectState; size?: number }) {
  const Icon = STATE_ICON[state];
  return <Icon size={size} strokeWidth={2} className="dag-project-glyph" aria-hidden="true" />;
}

/**
 * A project's target date in words: *Fri 18 Dec*, or, once it has passed and the project is not
 * over, *Overdue, Tue 1 Dec* — and `late` says the words need the person (heavy, never a hue alone).
 */
export function targetWords(project: Project, now: string = today()): { words: string; late: boolean } | null {
  const target = project.target;
  if (!target) return null;
  const late = !projectOver(project.state) && target < now;
  return { words: late ? overdueText(target, now) : dueText(target, now), late };
}

/** How far along, as a bar told by its length, in ink on paper; the words beside it say the count. */
export function ProjectProgressBar({ done, total }: { done: number; total: number }) {
  return (
    <span className="dag-tasks__bar-track dag-project-bar" data-dag-project-bar={`${done}/${total}`} aria-hidden="true">
      <span className="dag-tasks__bar-fill" style={{ width: total ? `${(done / total) * 100}%` : 0 }} />
    </span>
  );
}

/** What a project holds, as far as the project's page needs to say: its tasks, counted by state. */
export interface ProjectMembers {
  /** How many tasks naming the project are in each state. */
  counts: Readonly<Record<TaskState, number>>;
  /** How far along it is: the done tasks of every one that is not cancelled. */
  done: number;
  total: number;
  /** What is wrong with it, in words: another project with its name, a milestone a task names that it lacks. */
  problems: readonly string[];
  /** Open the Tasks page filtered to this project. */
  onTasks?(): void;
  /** Open the calendar filtered to this project. */
  onCalendar?(): void;
  /** Ask for a milestone: a new one (`null`), or the one called `name` changed. */
  onMilestone?(name: string | null): void;
  /** Take the milestone called `name` out of the project, and its line out of each of its tasks. */
  onRemoveMilestone?(name: string): void;
}

/** A project's mark: the kanban folder, in the chrome's slate — a project has no colour (T7.2). */
export function ProjectGlyph({ size = 14 }: { project?: Project; size?: number }) {
  return <FolderKanban size={size} strokeWidth={2} className="dag-project-glyph" aria-hidden="true" />;
}

/** The five states as a menu's rows, the one in force ticked: Details', the property line's and a new project's. */
export const projectStateRows = (now: ProjectState, pick: (state: ProjectState) => void): MenuRow[] =>
  PROJECT_STATES.map((state) => ({
    key: state,
    label: PROJECT_STATE_LABEL[state],
    icon: <ProjectStateMark state={state} />,
    checked: now === state,
    data: { "data-dag-projectbar-state": state },
    onPick: () => state !== now && pick(state),
  }));

/**
 * A project's words on the property line under its title (#679, decision T5.3): its state with its
 * mark in front, pressed to choose one of the five; its target date, pressed for the due date's menu
 * (*Today*, *In a week*, *Pick a date…*); and how far along it is, words and a bar, pressed for the
 * ways onward: its tasks, its calendar, a new milestone. The same writer as Details: the note's one
 * save. Items of a `FileLine`.
 */
export function ProjectWords({
  project,
  members,
  onChange,
  editable,
  appDates,
}: {
  project: Project;
  members?: ProjectMembers;
  onChange(change: ProjectChange): void;
  editable: boolean;
  /** *Pick a date…* opens the app's month, not the browser's picker (#745): the calendar's card. */
  appDates?: boolean;
}) {
  const [menu, setMenu] = useState<{ of: "state" | "target"; at: Spot; opener: HTMLElement } | null>(null);
  const [month, setMonth] = useState<HTMLElement | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const open = (of: "state" | "target") => (e: { currentTarget: HTMLElement }) =>
    setMenu({ of, at: under(e.currentTarget), opener: e.currentTarget });
  const target = targetWords(project);
  const rows =
    menu?.of === "target"
      ? dueRows(
          project.target ?? null,
          (target) => target !== (project.target ?? null) && onChange({ target }),
          () => (appDates && menu ? setMonth(menu.opener) : showDatePicker(picker.current)),
        )
      : projectStateRows(project.state, (state) => onChange({ state }));
  return (
    <>
      <LineItem hook="project-state">
        <LineWord
          data-dag-fileline-project-state={project.state}
          aria-label={`State: ${PROJECT_STATE_LABEL[project.state]}`}
          aria-expanded={menu?.of === "state"}
          disabled={!editable}
          onClick={open("state")}
        >
          <ProjectStateMark state={project.state} />
          {PROJECT_STATE_LABEL[project.state]}
        </LineWord>
      </LineItem>
      <LineItem hook="target">
        <LineWord
          data-dag-fileline-target={project.target ?? ""}
          aria-label={`Target date: ${project.target ?? "none"}`}
          aria-expanded={menu?.of === "target"}
          disabled={!editable}
          unset={!project.target}
          needs={target?.late}
          onClick={open("target")}
        >
          {target
            ? target.late
              ? `Target ${target.words.replace("Overdue", "overdue")}`
              : `Target ${target.words}`
            : "Target date"}
        </LineWord>
        {appDates ? (
          month ? (
            <MonthDrop
              day={project.target ?? today()}
              label="Target date: pick a date"
              anchor={month}
              onPick={(target) => onChange({ target })}
              onClose={() => setMonth(null)}
            />
          ) : null
        ) : (
          <input
            ref={picker}
            type="date"
            className="dag-tasks-pills__date"
            tabIndex={-1}
            aria-hidden="true"
            value={project.target ?? ""}
            onChange={(e) => onChange({ target: e.target.value || null })}
          />
        )}
      </LineItem>
      {members ? <ProgressWord members={members} editable={editable} /> : null}
      {menu ? (
        <TasksMenu
          at={menu.at}
          label={menu.of === "state" ? "Project state" : "Target date"}
          data={{ "data-dag-projectbar-menu": menu.of }}
          opener={menu.opener}
          onClose={() => shutMenu(menu.opener, () => setMenu(null))}
          rows={rows}
        />
      ) : null}
    </>
  );
}

/** The ways on from how far along a project is: its tasks in All tasks, its calendar, a new milestone. */
function progressRows(members: ProjectMembers, editable: boolean): MenuRow[] {
  const row = (key: string, label: string, Icon: LucideIcon, onPick: () => void): MenuRow => ({
    key,
    label,
    icon: <Icon size={14} strokeWidth={2} aria-hidden="true" />,
    data: { "data-dag-projectbar-progress-row": key },
    onPick,
  });
  return [
    ...(members.onTasks ? [row("tasks", "Open in All tasks", ListChecks, members.onTasks)] : []),
    ...(members.onCalendar ? [row("calendar", "Open calendar", CalendarDays, members.onCalendar)] : []),
    ...(members.onMilestone && editable ? [row("milestone", "Add a milestone…", Plus, () => members.onMilestone!(null))] : []),
  ];
}

/** How far along a project is, on its line: *1 of 2 done* beside a bar, pressed for the ways on. */
function ProgressWord({ members, editable }: { members: ProjectMembers; editable: boolean }) {
  const [menu, setMenu] = useState<{ at: Spot; opener: HTMLElement } | null>(null);
  const words = progressWords(members);
  const hook = { "data-dag-fileline-progress": `${members.done}/${members.total}` };
  const rows = progressRows(members, editable);
  const said = (
    <>
      {words}
      <ProjectProgressBar done={members.done} total={members.total} />
    </>
  );
  return (
    <LineItem hook="progress">
      {rows.length ? (
        <LineWord
          aria-label={`Progress: ${words}`}
          aria-expanded={menu !== null}
          onClick={(e) => setMenu({ at: under(e.currentTarget), opener: e.currentTarget })}
          {...hook}
        >
          {said}
        </LineWord>
      ) : (
        <LineFact {...hook}>{said}</LineFact>
      )}
      {menu ? (
        <TasksMenu
          at={menu.at}
          label="Progress"
          data={{ "data-dag-projectbar-menu": "progress" }}
          opener={menu.opener}
          onClose={() => shutMenu(menu.opener, () => setMenu(null))}
          rows={rows}
        />
      ) : null}
    </LineItem>
  );
}

/** What a project holds and how far along it is: *3 of 5 done*, then a count per state. */
function ProjectCounts({ members }: { members: ProjectMembers }) {
  const counted = STATES.reduce((n, s) => n + members.counts[s], 0);
  return (
    <span
      className="dag-projectbar__counts"
      data-dag-projectbar-counts={counted}
      data-dag-projectbar-progress={`${members.done}/${members.total}`}
    >
      {counted === 0 ? (
        "No tasks in it yet"
      ) : (
        <>
          <span className="dag-projectbar__count">
            {members.done} of {members.total} done
          </span>
          {STATES.filter((s) => members.counts[s] > 0).map((s) => (
            <span key={s} className="dag-projectbar__count" data-dag-projectbar-count={s}>
              <TaskGlyph state={s} />
              {members.counts[s]} {STATE_LABEL[s].toLowerCase()}
            </span>
          ))}
        </>
      )}
    </span>
  );
}

/**
 * A project's milestones in Details (#728): each by name and date, pressed to change it or take it
 * out, then *Add milestone*. Without the writers (a page not drawing its tasks) it is the names.
 */
function ProjectMilestones({
  milestones,
  members,
  editable,
}: {
  milestones: readonly Milestone[];
  members?: ProjectMembers;
  editable: boolean;
}) {
  const [menu, setMenu] = useState<{ name: string; at: Spot; opener: HTMLElement } | null>(null);
  const change = members?.onMilestone;
  const remove = members?.onRemoveMilestone;
  const can = editable && !!change && !!remove;
  const said = (m: Milestone) => (m.date ? `${m.name} · ${dueText(m.date)}` : m.name);
  return (
    <>
      <PropLine name="Milestones" hook="milestones">
        <span className="dag-projectbar__milestones">
          {milestones.length ? (
            milestones.map((m) =>
              can ? (
                <PropPress
                  key={m.name}
                  data-dag-projectbar-milestone={m.name}
                  aria-label={`Milestone ${said(m)}`}
                  onClick={(e) => setMenu({ name: m.name, at: under(e.currentTarget), opener: e.currentTarget })}
                >
                  {said(m)}
                </PropPress>
              ) : (
                <span key={m.name} data-dag-projectbar-milestone={m.name}>
                  {said(m)}
                </span>
              ),
            )
          ) : (
            <PropNone />
          )}
        </span>
      </PropLine>
      {can ? (
        <div className="dag-details__acts">
          <Button size="sm" data-dag-projectbar-add-milestone="" onClick={() => change(null)}>
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
            Add milestone
          </Button>
        </div>
      ) : null}
      {menu && change && remove ? (
        <TasksMenu
          at={menu.at}
          label={`Milestone ${menu.name}`}
          data={{ "data-dag-projectbar-menu": "milestone" }}
          opener={menu.opener}
          onClose={() => setMenu(null)}
          rows={milestoneRows(
            () => change(menu.name),
            () => remove(menu.name),
          )}
        />
      ) : null}
    </>
  );
}

/** What can be done with a milestone, in its menu: in Details and on its heading. */
export const milestoneRows = (edit: () => void, remove: () => void): MenuRow[] => [
  {
    key: "edit",
    label: "Rename or set date…",
    icon: <Pencil size={14} strokeWidth={2} aria-hidden="true" />,
    data: { "data-dag-milestone-row": "edit" },
    onPick: edit,
  },
  {
    key: "remove",
    label: "Remove milestone",
    icon: <Trash2 size={14} strokeWidth={2} aria-hidden="true" />,
    data: { "data-dag-milestone-row": "remove" },
    onPick: remove,
  },
];

/**
 * A project's properties in Details (#670): its state, pressed to choose one of the five; its target
 * date; what it holds and how far along it is, with the ways to its tasks and its calendar; and what
 * is wrong with it, in words. Writes through the same `onChange` as the bar: the note's one save.
 */
export function ProjectDetails({
  project,
  members,
  onChange,
  editable,
}: {
  project: Project;
  members?: ProjectMembers;
  onChange(change: ProjectChange): void;
  editable: boolean;
}) {
  const [menu, setMenu] = useState<Spot | null>(null);
  const target = targetWords(project);
  return (
    <PropSection label="Project" hook="project" data={{ "data-dag-projectbar": project.state }}>
      <PropLine name="State" hook="state">
        <PropPress
          data-dag-projectbar-state-pick={project.state}
          aria-label={`State: ${PROJECT_STATE_LABEL[project.state]}`}
          disabled={!editable}
          onClick={(e) => setMenu(under(e.currentTarget))}
        >
          <ProjectStateMark state={project.state} />
          {PROJECT_STATE_LABEL[project.state]}
        </PropPress>
      </PropLine>
      <PropLine name="Target" hook="target">
        {target ? (
          <span data-dag-projectbar-target={project.target} data-late={target.late ? "" : undefined}>
            {project.target}
            {target.late ? " (overdue)" : ""}
          </span>
        ) : (
          <PropNone />
        )}
      </PropLine>
      <ProjectMilestones milestones={project.milestones ?? []} members={members} editable={editable} />
      {members ? (
        <>
          <PropLine name="Tasks" hook="tasks">
            <ProjectCounts members={members} />
          </PropLine>
          {members.problems.map((p) => (
            <p key={p} className="dag-propline__said" data-dag-projectbar-problem="" role="note">
              {p}
            </p>
          ))}
          {members.onTasks || members.onCalendar ? (
            <div className="dag-details__acts">
              {members.onTasks ? (
                <Button size="sm" data-dag-projectbar-tasks="" onClick={members.onTasks}>
                  Open tasks
                </Button>
              ) : null}
              {members.onCalendar ? (
                <Button size="sm" data-dag-projectbar-calendar="" onClick={members.onCalendar}>
                  Open calendar
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {menu ? (
        <TasksMenu
          at={menu}
          label="Project state"
          data={{ "data-dag-projectbar-menu": "state" }}
          onClose={() => setMenu(null)}
          rows={projectStateRows(project.state, (state) => onChange({ state }))}
        />
      ) : null}
    </PropSection>
  );
}

/** A project's state on a page that cannot change it: `?view=1`, a share link, a snapshot, the PDF. */
export function ProjectLine({ project }: { project: Project }) {
  return (
    <p className="dag-taskbar dag-taskbar--read" data-dag-projectline={project.state}>
      <ProjectGlyph project={project} />
      <span>Project</span>
      <span aria-hidden="true">·</span>
      <span>{PROJECT_STATE_LABEL[project.state]}</span>
      {project.target ? (
        <>
          <span aria-hidden="true">·</span>
          <span>Target {project.target}</span>
        </>
      ) : null}
    </p>
  );
}

/** The project a task belongs to, on its row: the glyph and its name. */
export function ProjectChip({ title }: { project?: Project; title: string }) {
  return (
    <span className="dag-project-chip" data-dag-project-chip={title} title={`In the project ${title}`}>
      <ProjectGlyph size={12} />
      <span>{title}</span>
    </span>
  );
}
