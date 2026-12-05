import { Ban, Calendar, CalendarPlus, CircleSlash, CornerDownRight, X } from "lucide-react";
import { useMemo } from "react";

import { collation } from "@/locale";
import { type Project, projectNames, projectOver } from "@/note/project";
import type { Relation } from "@/note/relations";
import type { TurnKind } from "@/note/turn";
import { STATE_LABEL, STATES, today, type Priority, type TaskState } from "@/note/task";

import { ProjectGlyph } from "./ProjectBar";
import { TURN_ICON, turnLabel, turnsFrom } from "./turn";
import { dueText, PRIORITY_KEYS, PriorityMark, TaskGlyph } from "./TaskGlyph";
import type { MenuRow } from "./TasksMenu";

/**
 * The rows of a task's four menus — status, priority, project, due date — written once, because a
 * row on the Tasks page, a pill of a task being made and a line of a task's own page all open the
 * same ones (#311). Each value carries the icon its column draws, and the keys the menu answers.
 */

/** A project a menu can offer: its note's name, the project, and what it is called. */
export interface ProjectChoice {
  name: string;
  project: Project;
  title: string;
}

/**
 * Every project in the listing as a menu offers it: what is being worked on first and the finished
 * ones last, each by what it is called.
 */
export function projectChoices(
  projects: Readonly<Record<string, Project>>,
  titles: Readonly<Record<string, string>>,
): ProjectChoice[] {
  return Object.keys(projects)
    .map((name) => ({ name, project: projects[name]!, title: titles[name] ?? name.slice(name.lastIndexOf("/") + 1) }))
    .sort(
      (a, b) =>
        Number(projectOver(a.project.state)) - Number(projectOver(b.project.state)) ||
        collation({ numeric: true }).compare(a.title, b.title),
    );
}

/** The vault's projects by name (`projectNames`) and as a menu offers them, kept while the listing's are. */
export function useProjects(
  projects: Readonly<Record<string, Project>>,
  titles: Readonly<Record<string, string>>,
): { owners: Map<string, string[]>; choices: ProjectChoice[] } {
  return useMemo(
    () => ({ owners: projectNames(projects, titles), choices: projectChoices(projects, titles) }),
    [projects, titles],
  );
}

export const statusRows = (now: TaskState | null, pick: (s: TaskState) => void): MenuRow[] =>
  STATES.map((s, i) => ({
    key: s,
    label: STATE_LABEL[s],
    icon: <TaskGlyph state={s} />,
    hint: String(i + 1),
    checked: now === s,
    data: { "data-dag-task-menu-status": s },
    onPick: () => pick(s),
  }));

export const priorityRows = (now: Priority | null, pick: (p: Priority | null) => void): MenuRow[] =>
  PRIORITY_KEYS.map(({ priority, key, label }) => ({
    key: priority ?? "none",
    label,
    icon: <PriorityMark priority={priority ?? undefined} />,
    hint: key,
    checked: now === priority,
    data: { "data-dag-task-menu-priority": priority ?? "none" },
    onPick: () => pick(priority),
  }));

export const projectRows = (
  choices: readonly ProjectChoice[],
  now: string | null,
  pick: (name: string | null) => void,
): MenuRow[] => [
  {
    key: "none",
    label: "No project",
    icon: <CircleSlash size={14} strokeWidth={2} aria-hidden="true" />,
    checked: now === null,
    data: { "data-dag-task-menu-project": "" },
    onPick: () => pick(null),
  },
  ...choices.map(
    (p): MenuRow => ({
      key: p.name,
      label: p.title,
      icon: <ProjectGlyph project={p.project} />,
      checked: now === p.name,
      data: { "data-dag-task-menu-project": p.name },
      onPick: () => pick(p.name),
    }),
  ),
];

/**
 * The two rows under a task's states in its menu (#718): *Make a sub-task of…* and *Blocked by…*,
 * each opening the picker (`TaskPicker`), where the line is set, changed or taken out.
 */
export const relationRows = (pick: (relation: Relation) => void): MenuRow[] => [
  { kind: "rule", key: "relations" },
  {
    key: "parent",
    label: "Make a sub-task of…",
    icon: <CornerDownRight size={14} strokeWidth={2} aria-hidden="true" />,
    data: { "data-dag-task-menu-relation": "parent" },
    onPick: () => pick("parent"),
  },
  {
    key: "blocked-by",
    label: "Blocked by…",
    icon: <Ban size={14} strokeWidth={2} aria-hidden="true" />,
    data: { "data-dag-task-menu-relation": "blocked-by" },
    onPick: () => pick("blockedBy"),
  },
];

/**
 * *Turn into* under one task's states and relations (#721): a note, an event or a project, one step
 * each, only the kind changing.
 */
export const turnRows = (pick: (to: TurnKind) => void): MenuRow[] => [
  { kind: "rule", key: "turn" },
  ...turnsFrom("task").map((to): MenuRow => {
    const Icon = TURN_ICON[to];
    return {
      key: `turn-${to}`,
      label: turnLabel(to),
      icon: <Icon size={14} strokeWidth={2} aria-hidden="true" />,
      data: { "data-dag-task-menu-turn": to },
      onPick: () => pick(to),
    };
  }),
];

/** `YYYY-MM-DD`, `days` after today here. */
function inDays(days: number): string {
  const at = new Date();
  at.setDate(at.getDate() + days);
  return today(at);
}

/**
 * A date's menu: today, tomorrow, a week on, the browser's own picker (`pickDate`, which knows the
 * locale and the keyboard), and — once there is one — no date.
 */
export const dueRows = (now: string | null, pick: (day: string | null) => void, pickDate: () => void): MenuRow[] => {
  const day = (key: string, label: string, value: string): MenuRow => ({
    key,
    label,
    icon: <Calendar size={14} strokeWidth={2} aria-hidden="true" />,
    hint: dueText(value),
    checked: now === value,
    data: { "data-dag-task-menu-due": key },
    onPick: () => pick(value),
  });
  return [
    day("today", "Today", inDays(0)),
    day("tomorrow", "Tomorrow", inDays(1)),
    day("week", "In a week", inDays(7)),
    {
      key: "pick",
      label: "Pick a date…",
      icon: <CalendarPlus size={14} strokeWidth={2} aria-hidden="true" />,
      data: { "data-dag-task-menu-due": "pick" },
      onPick: pickDate,
    },
    ...(now
      ? [
          {
            key: "none",
            label: "No date",
            icon: <X size={14} strokeWidth={2} aria-hidden="true" />,
            data: { "data-dag-task-menu-due": "none" },
            onPick: () => pick(null),
          },
        ]
      : []),
  ];
};

/** Open the browser's own date picker on `el`, or focus it where there is no `showPicker`. */
export function showDatePicker(el: HTMLInputElement | null): void {
  if (!el) return;
  try {
    el.showPicker();
  } catch {
    el.focus();
  }
}
