import { Briefcase, CalendarClock, FileText, GraduationCap, Table2, Workflow } from "lucide-react";

import { assertNever } from "@/board/useBoard";
import { FileIcon as AttachmentIcon } from "@/files/FileIcon";

import { shownKind, type Kinds } from "./filter";
import { TaskGlyph } from "./TaskGlyph";
import type { Entry } from "./tree";

const SMALL = { size: 14, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * A file's mark, **wherever the file is drawn as a row or a tab** (#862): the sidebar's tree and the
 * window row's tabs call this one function, so a thing is told by one mark in both (decisions 2.0
 * and 5.0, *Icons* in `DESIGN.md`).
 *
 * A board wears a board's, a note a note's, a quiz a graduation cap, a table a grid, an attachment its
 * type's — and a note that is something more wears that: a task its status ring (the one thing about
 * a task worth seeing without opening it, so it follows the status when that changes), a project a
 * briefcase (a project has no colour, T7.2), an event a calendar with a clock on it.
 *
 * Which of those a note is comes from `shownKind`, the rule the sidebar's filter uses, so the row that
 * hides a file is always the row whose mark it wears. A choice between them is a `switch` ending in
 * `assertNever`, so a kind added to `ShownKind` without a mark is a type error.
 */
export function FileMark({ entry, kinds }: { entry: Pick<Entry, "kind" | "name">; kinds: Kinds }) {
  const shown = shownKind(entry, kinds);
  switch (shown) {
    case "task": {
      const task = kinds.tasks[entry.name];
      return task ? <TaskGlyph state={task.state} /> : <FileText {...SMALL} aria-hidden="true" />;
    }
    case "project":
      return <Briefcase {...SMALL} className="dag-sidebar__project" aria-hidden="true" />;
    case "event":
      return <CalendarClock {...SMALL} className="dag-sidebar__event" aria-hidden="true" />;
    case "note":
      return <FileText {...SMALL} aria-hidden="true" />;
    case "board":
      return <Workflow {...SMALL} aria-hidden="true" />;
    case "quiz":
      return <GraduationCap {...SMALL} aria-hidden="true" />;
    case "table":
      return <Table2 {...SMALL} aria-hidden="true" />;
    case "attachment":
      /* An attachment wears its type's — a PDF, a spreadsheet, a video. */
      return <AttachmentIcon name={entry.name} {...SMALL} />;
    default:
      return assertNever(shown);
  }
}
