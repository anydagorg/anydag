import {
  CalendarPlus,
  FileText,
  FolderPlus,
  GraduationCap,
  LayoutTemplate,
  SquareCheckBig,
  SquarePen,
  Table2,
  Upload,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import type { TextKind } from "@/board/useBoard";
import { LOCK_HINT, lockedAffordance, refuseLocked, useLocked } from "@/settings/lock";

import { IconButton } from "./controls";
import { FolderMark } from "./FolderMark";
import { useMenuBox } from "./menuBox";
import { leaf } from "./tree";

const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** What the New menu makes: the five kinds with a text, the two notes that start as more, and the two that are not files. */
export type Making = TextKind | "task" | "event" | "template" | "folder" | "upload";

/** The New menu's rows, in the order a person reaches for them — a board first, as the app is a canvas. */
const MAKES: { what: Making; label: string; icon: LucideIcon; hook?: string }[] = [
  { what: "board", label: "Board", icon: Workflow, hook: "data-dag-sidebar-new-board" },
  { what: "note", label: "Note", icon: FileText, hook: "data-dag-sidebar-new-note" },
  { what: "template", label: "Note from template…", icon: LayoutTemplate, hook: "data-dag-sidebar-new-template" },
  { what: "task", label: "Task", icon: SquareCheckBig, hook: "data-dag-sidebar-new-task" },
  { what: "event", label: "Event", icon: CalendarPlus, hook: "data-dag-sidebar-new-event" },
  { what: "quiz", label: "Quiz", icon: GraduationCap, hook: "data-dag-sidebar-new-quiz" },
  { what: "table", label: "Table", icon: Table2, hook: "data-dag-sidebar-new-table" },
];

/**
 * *New*: the one button that makes anything, and the menu it opens under itself. It says where the
 * file will go — the open file's folder, `here`, which is where somebody working in one wants the
 * next file, with the top level one press away. It is in the window row, and in the sheet's head on a
 * phone, where the sheet covers that row (`SidebarTools.tsx`).
 */
export function NewTool({
  here,
  taskFolder,
  onPick,
}: {
  here: string;
  taskFolder: string;
  onPick(what: Making, folder: string): void;
}) {
  const locked = useLocked();
  const [open, setOpen] = useState<{ at: { x: number; y: number }; from: HTMLElement } | null>(null);
  const close = useCallback(() => setOpen(null), []);
  return (
    <>
      <IconButton
        data-dag-sidebar-new=""
        aria-label="New"
        aria-haspopup="menu"
        aria-expanded={open !== null}
        tip="New board, note, task, event, quiz, table or folder, or upload files"
        {...lockedAffordance(locked)}
        onClick={(e) => {
          if (locked) return void refuseLocked();
          const from = e.currentTarget;
          const r = from.getBoundingClientRect();
          setOpen(open ? null : { at: { x: r.left, y: r.bottom + 4 }, from });
        }}
      >
        <SquarePen {...ICON} aria-hidden="true" />
      </IconButton>
      {open ? (
        <NewMenu
          at={open.at}
          here={here}
          taskFolder={taskFolder}
          from={open.from}
          locked={locked}
          onClose={close}
          onPick={(what, folder) => {
            close();
            onPick(what, folder);
          }}
        />
      ) : null}
    </>
  );
}

/**
 * The New menu: everything the shell makes, in one place, and where it will go.
 *
 * **In the open file's folder**, said at the top with the top level one press away: a file made from inside a folder used to land at the top
 * level, far from the work, and nothing said so. With nothing open, or a file at the top level,
 * there is nowhere else to offer and the header says where it goes. From the tree's empty space,
 * `here` is already `""` — there is no file to be in, and the head says *New at the top level*.
 *
 * **The lock keeps the press, and the entries carry its style.** *New* refuses before its menu
 * opens, but a right-click — like the row menus, which open and offer less — opens with its entries
 * `aria-disabled` and in the chrome's blocked style (`lockedAffordance`), and a press on one is
 * answered with the lock's notice. So the menu the pointer asked for is the one it gets.
 *
 * The six kinds keep the hooks the six rows they replace had (`data-dag-sidebar-new-board` and the
 * rest), so a check that pressed a row presses the same element one menu deeper.
 */
export function NewMenu({
  at,
  here,
  taskFolder,
  from,
  locked = false,
  onPick,
  onClose,
}: {
  at: { x: number; y: number };
  /** The open file's folder, or `""`. */
  here: string;
  /** The folder the vault saves its tasks in, which the head marks as the tree does. */
  taskFolder: string;
  /** The button that opened it, which closes it itself and takes the focus back; none from the tree. */
  from?: HTMLElement | null;
  /** Read only: every entry is offered and answers a press with the lock's notice, and makes nothing. */
  locked?: boolean;
  onPick(what: Making, folder: string): void;
  onClose(): void;
}) {
  const box = useMenuBox(at, onClose, from);
  const [top, setTop] = useState(false);
  const folder = top ? "" : here;

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape") return box.onKeyDown(e);
    e.preventDefault();
    e.stopPropagation();
    onClose();
    (from ?? document.querySelector<HTMLElement>("[data-dag-sidebar-new]"))?.focus();
  };

  return (
    <div
      ref={box.ref}
      className="dag-sidebar__menu dag-sidebar__menu--row dag-sidebar__menu--new"
      role="menu"
      aria-label="New"
      data-dag-sidebar-new-menu=""
      style={box.style}
      onKeyDown={onKey}
    >
      <p className="dag-sidebar__menu-where" data-dag-sidebar-new-where={folder}>
        <FolderMark path={folder} taskFolder={taskFolder} />
        <span>
          {folder ? (
            <>
              New in <strong>{leaf(folder)}</strong>
            </>
          ) : (
            "New at the top level"
          )}
        </span>
        {/* A word in the sentence it ends, not a `Button`. The menu's rows below are menu items. */}
        {here ? (
          <button
            type="button"
            className="dag-sidebar__menu-switch"
            data-dag-sidebar-new-top=""
            title={top ? here : "Make it at the top level instead"}
            onClick={() => setTop((v) => !v)}
          >
            {top ? `In ${leaf(here)}` : "Top level"}
          </button>
        ) : null}
      </p>
      {MAKES.map(({ what, label, icon: Icon, hook }) => (
        <button
          key={what}
          type="button"
          role="menuitem"
          className="dag-more__item"
          data-dag-sidebar-new-kind={what}
          {...(hook ? { [hook]: "" } : {})}
          {...lockedAffordance(locked)}
          onClick={() => {
            if (locked) return void refuseLocked();
            onPick(what, folder);
          }}
        >
          <Icon {...ICON} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
      <hr className="dag-vault__rule" />
      <button
        type="button"
        role="menuitem"
        className="dag-more__item"
        data-dag-sidebar-new-kind="folder"
        {...lockedAffordance(locked)}
        onClick={() => {
          if (locked) return void refuseLocked();
          onPick("folder", folder);
        }}
      >
        <FolderPlus {...ICON} aria-hidden="true" />
        <span>Folder</span>
      </button>
      {/* Any file a person works with: a PDF, a sheet, a deck, a recording. */}
      <button
        type="button"
        role="menuitem"
        className="dag-more__item"
        data-dag-sidebar-new-kind="upload"
        data-dag-sidebar-upload=""
        title={locked ? LOCK_HINT : "Upload files: PDFs, pictures, documents, sheets, slides, audio, video"}
        {...lockedAffordance(locked)}
        onClick={() => {
          if (locked) return void refuseLocked();
          onPick("upload", folder);
        }}
      >
        <Upload {...ICON} aria-hidden="true" />
        <span>Upload files…</span>
      </button>
      {locked ? (
        <p className="dag-sidebar__menu-locked" data-dag-sidebar-menu-locked="">
          Read only: unlock to make anything.
        </p>
      ) : null}
    </div>
  );
}
