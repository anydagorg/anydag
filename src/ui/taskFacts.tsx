import { CornerDownRight } from "lucide-react";
import type { MouseEvent as ReactMouseEvent } from "react";

import { numberText, overdue, type Task } from "@/note/task";
import type { Project } from "@/note/project";
import type { RelationFacts } from "@/note/relations";

/**
 * What a task is on the Tasks page, and the facts a row of the list and a card of the board both
 * say about it (#723, #732): one task, two layouts, the same words.
 */

export interface Row {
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

/** The work came back and waits for the person (T6.2): said in words, where the date goes. */
export const waitingOn = (task: Task): boolean => task.state === "in-review" && !overdue(task);

/** What makes a task need the person (#723): a date that has passed, or work that came back. */
export const needsYou = (task: Task): boolean => overdue(task) || waitingOn(task);

/** Ctrl or Cmd-click adds a task to the selection or takes it out, Shift-click the run to it: a row's and a card's. */
export const pickOnClick =
  (name: string, onPick: ((name: string, range: boolean) => void) | undefined) => (e: ReactMouseEvent) => {
    if (!onPick || !(e.ctrlKey || e.metaKey || e.shiftKey)) return;
    e.preventDefault();
    e.stopPropagation();
    onPick(name, e.shiftKey);
  };

/**
 * What the other tasks say of a task (#718), in words: a parent's count of its sub-tasks — done of
 * all, a cancelled one counted in neither — and *Blocked by #29* while #29 is not finished. Both
 * worked out from the listing (`relationFacts`), never written to this task's file.
 */
export function RelationWords({ related }: { related: RelationFacts }) {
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
