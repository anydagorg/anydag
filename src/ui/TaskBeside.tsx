import { Maximize2, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";

import type { BoardTree } from "@/board/useBoard";
import type { Task } from "@/note/task";
import { useIndex } from "@/refs/useIndex";

import { IconButton } from "./controls";
import { escapeFor } from "./escape";
import { NoteView, useNoteKey } from "./NoteView";
import { projectChoices } from "./taskMenus";
import { useParentLine, useSubtasks } from "./TaskSections";

/**
 * **A task opens beside the list** (#727, decisions T4.2 and T5.0 of the design refresh). The page
 * splits: the list narrows to marks, numbers and titles, and the task takes the rest at the reading
 * column — the same one column its own page is (`NoteView`). The split is inside the page, so the
 * side panel stays Details or the Assistant.
 *
 * - **J and K walk the list and the task follows**: they are the list's own keys (`useListKeys`), which
 *   move the focus from row to row; the split hears the focus land on a row and shows that task. The
 *   focus stays in the list.
 * - **Enter opens it as a page, in its own tab**: on a row's title while a task is beside the list.
 *   With none beside it, Enter and a press on a title open the task beside the list.
 * - **Escape closes it**, after what is selected (`ui/escape.ts`'s order): the list is whole again,
 *   and the focus stays on the row.
 * - **On a page narrower than {@link TASK_BESIDE_MIN}** a task opens as its page instead, as it did
 *   before, and a split already open closes.
 */

/**
 * The narrowest page a task opens beside the list on, in CSS pixels; under it, a task opens as its
 * page. The page is measured, not the window: a docked sidebar or the Assistant narrow it. T4.2 named
 * about 900px as a working number, to be set on the real page — where at a 1024px window the docked
 * sidebar leaves the page 768px, and the list at its narrowest (260px) leaves the task 508px, which
 * reads. So it is set at 760.
 */
const TASK_BESIDE_MIN = 760;

/** Whether the page holds a task beside its list: measured on the element the page draws in. */
export function useBesideRoom(page: RefObject<HTMLElement | null>): boolean {
  const [room, setRoom] = useState(true);
  useEffect(() => {
    const el = page.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => setRoom((entry?.contentRect.width ?? 0) >= TASK_BESIDE_MIN));
    watch.observe(el);
    return () => watch.disconnect();
  }, [page]);
  return room;
}

/** The task row a focus or a key is on, by its note's name: `null` off the list. */
const rowOf = (target: EventTarget | null): string | null =>
  target instanceof Element && !target.closest(".dag-tasks-split__task")
    ? (target.closest("[data-dag-task-row]")?.getAttribute("data-dag-task-row") ?? null)
    : null;

/**
 * The split: the list the page draws, and beside it the task it has open. Always drawn round the list,
 * open or not, so opening and closing it never remounts the list — the row with the focus keeps it.
 */
export interface Split {
  /** The task open beside the list, by its note's name; `null` with none. */
  beside: string | null;
  /** The task, drawn beside the list while `beside` names one. */
  pane: ReactNode;
  /** The focus landed on a row: that task beside the list now. */
  onFollow(name: string): void;
  /** Enter on a row with a task beside the list: that task as its page, in its own tab. */
  onPage(name: string): void;
  onClose(): void;
}

/**
 * What a place that lists tasks is handed — Inbox and This week alike — beside its page header, which
 * each declares itself (`header: PageHeader`).
 */
export interface TaskPlaceProps {
  /** The task open beside the list (#727), and what the split does with the list's keys. */
  split?: Split;
  list: BoardTree;
  onOpen(name: string): void;
  locked?: boolean;
  /** Whether the New task dialog is up — the header's button opens it, and `C` on the page. */
  asking?: boolean;
  onAsk?(open: boolean): void;
}

/** No split: a page that lists tasks with nothing beside it. */
export const NO_SPLIT: Split = {
  beside: null,
  pane: null,
  onFollow: () => undefined,
  onPage: () => undefined,
  onClose: () => undefined,
};

/** A place's props with what is left out filled in: no split, not locked, no dialog up. */
export function placeProps<P extends TaskPlaceProps>(props: P): P & { split: Split; locked: boolean; asking: boolean } {
  return { ...props, split: props.split ?? NO_SPLIT, locked: props.locked ?? false, asking: props.asking ?? false };
}

export function TaskSplit({ beside, pane, onFollow, onPage, onClose, children }: Split & { children: ReactNode }) {
  const open = beside !== null;
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const row = open ? rowOf(e.target) : null;
    if (row && row !== beside) onFollow(row);
  };
  const onKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!open || e.key !== "Enter" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.nativeEvent.isComposing) return;
    const title = (e.target as Element).closest?.("[data-dag-task-open]");
    const row = title && rowOf(title);
    if (!row) return;
    e.preventDefault();
    e.stopPropagation();
    onPage(row);
  };
  /* After the list's own handler, which lets go of a selection first and says so. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!open || e.key !== "Escape" || e.defaultPrevented || !escapeFor(e, "selection")) return;
    if ((e.target as Element).closest?.(".dag-tasks-split__task")) return;
    e.preventDefault();
    onClose();
  };
  return (
    <div
      className="dag-tasks-split"
      data-dag-tasks-split={open ? "open" : undefined}
      onFocus={onFocus}
      onKeyDownCapture={onKeyDownCapture}
      onKeyDown={onKeyDown}
    >
      {children}
      {open ? pane : null}
    </div>
  );
}

/**
 * The task beside the list: its page's column — the title with its number, the property line, the
 * description in the note's editor, the sub-tasks and the log — with two buttons at its corner for
 * what Enter and Escape do from the list.
 */
export function TaskBeside({
  name,
  list,
  locked,
  scheme,
  panel,
  onPanelRoom,
  onPage,
  onClose,
  onOpenTask,
  onRenamed,
}: {
  name: string;
  list: BoardTree;
  locked: boolean;
  scheme: "light" | "dark";
  /** The task's Details: in the side panel, or folded. */
  panel: "open" | "folded";
  onPanelRoom(room: boolean): void;
  onPage(name: string): void;
  onClose(): void;
  /** A sub-task's row: that task beside the list in this one's place. */
  onOpenTask(name: string): void;
  /** The title written here moved the file. */
  onRenamed(from: string, to: string): void;
}) {
  const [task, setTask] = useState<Task | undefined>(undefined);
  const projects = useMemo(() => projectChoices(list.projects, list.titles), [list.projects, list.titles]);
  const parent = useParentLine(list, task?.parent);
  const subtasks = useSubtasks(list, name, task?.number);
  const noteId = useIndex().docs.find((d) => d.kind === "note" && d.name === name)?.id;
  /* A title written here renames the file under an editor that stays up (`useNoteKey`). */
  const mounted = useNoteKey(name);
  const { moved } = mounted;
  const renamed = useCallback(
    (from: string, to: string) => {
      moved(to);
      onRenamed(from, to);
    },
    [moved, onRenamed],
  );
  const noTitle = useCallback(() => undefined, []);
  return (
    <section className="dag-tasks-split__task" aria-label="Task" data-dag-taskbeside={name}>
      <div className="dag-tasks-split__acts">
        <IconButton
          aria-label="Open as a page"
          tip="Open as a page"
          shortcut="Enter"
          data-dag-taskbeside-page=""
          onClick={() => onPage(name)}
        >
          <Maximize2 size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
        <IconButton aria-label="Close the task" tip="Close" shortcut="Esc" data-dag-taskbeside-close="" onClick={onClose}>
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </div>
      <NoteView
        key={mounted.key}
        name={name}
        scheme={scheme}
        snapshot={false}
        locked={locked}
        onTitle={noTitle}
        onTask={setTask}
        onRenamed={renamed}
        panel={panel}
        onPanelRoom={onPanelRoom}
        projects={projects}
        facts={list.tasks[name]}
        parent={parent}
        noteId={noteId}
        subtasks={subtasks}
        onOpenTask={onOpenTask}
        taskFolder={list.taskFolder}
      />
    </section>
  );
}
