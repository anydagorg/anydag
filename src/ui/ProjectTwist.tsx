import { ChevronRight } from "lucide-react";
import type { CSSProperties, MouseEvent as ReactMouseEvent } from "react";

import type { Task } from "@/note/task";

import { moreWords, numberOf } from "./projectRows";
import { middle, type NewTab } from "./tabs/intent";
import { labelOf, type Entry, type FileRow, type Row } from "./tree";

/**
 * The drawing of a project's tasks in *Files* (#1171): a project's chevron and its count, a task's
 * number before its name, and the line that opens the rest. Which tasks those are is
 * `projectRows.ts`'s, and the keys, the drag and the menu are the tree's own (`Sidebar.tsx`).
 */

const SMALL = { size: 14, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** The chevron of a project with tasks, and the room for one on every other file's row. */
export function ProjectTwist({ fold }: { fold?: { open: boolean } }) {
  if (!fold) return <span className="dag-sidebar__chev" aria-hidden="true" />;
  return (
    <span className="dag-sidebar__twist" data-dag-sidebar-twist={fold.open ? "open" : "shut"} aria-hidden="true">
      <ChevronRight {...SMALL} className="dag-sidebar__chev" />
    </span>
  );
}

/** Whether a press on a row was on its chevron, which folds it where the rest of the row opens the file. */
export const onTwist = (e: ReactMouseEvent): boolean =>
  e.target instanceof Element && e.target.closest("[data-dag-sidebar-twist]") !== null;

/** What a file is called in the column: a task's number, then its title. */
export function FileName({ entry, tasks }: { entry: Entry; tasks: Readonly<Record<string, Task>> }) {
  const number = numberOf(entry, tasks);
  const name = labelOf(entry);
  return (
    <span className="dag-sidebar__name" title={number ? `${number} ${name}` : name}>
      {number ? <span className="dag-sidebar__number">{number} </span> : null}
      {name}
    </span>
  );
}

/**
 * What a screen reader is told a row is: its name, a task's number first, and a project's count after.
 * The folder the vault saves its tasks in says so, as its mark does (#1219).
 */
export function spoken(line: FileRow, name: string, tasks: Readonly<Record<string, Task>>, taskFolder: string): string {
  if (line.type === "folder") return line.path === taskFolder ? `${name}, the tasks folder` : name;
  const number = numberOf(line.entry, tasks);
  if (number) return `${number} ${name}`;
  const n = line.fold?.unfinished;
  return n ? `${name}, ${n} ${n === 1 ? "task" : "tasks"} to do` : name;
}

/** The last line of an open project: how many tasks it has besides the ones above, opening the project. */
export function MoreTasks(props: {
  line: Extract<Row, { type: "more" }>;
  rowKey: string;
  title: string;
  tabStop: boolean;
  /** The folder a file let go on it is filed in: the one the project is in. */
  drop: string;
  style: CSSProperties;
  onFocus(): void;
  onOpen(tab?: NewTab): void;
}) {
  const { line, title } = props;
  const words = moreWords(line.n, title, line.alone);
  return (
    <div
      className="dag-sidebar__line"
      role="treeitem"
      aria-level={line.depth + 1}
      aria-setsize={line.size}
      aria-posinset={line.pos}
      aria-label={words}
      style={props.style}
    >
      <button
        type="button"
        className="dag-sidebar__row dag-sidebar__row--more"
        data-dag-sidebar-row=""
        data-dag-sidebar-key={props.rowKey}
        data-dag-sidebar-more-tasks={line.project}
        data-dag-sidebar-drop={props.drop}
        tabIndex={props.tabStop ? 0 : -1}
        title={`Open ${title}`}
        style={{ "--depth": line.depth } as CSSProperties}
        onFocus={props.onFocus}
        onClick={() => props.onOpen()}
        onAuxClick={middle(() => props.onOpen("behind"))}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="dag-sidebar__indent" aria-hidden="true" />
        <span className="dag-sidebar__chev" aria-hidden="true" />
        <span className="dag-sidebar__name">{words}</span>
      </button>
    </div>
  );
}
