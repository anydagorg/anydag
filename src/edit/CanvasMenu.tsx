import {
  BoxSelect,
  ClipboardPaste,
  CopyPlus,
  LibraryBig,
  Link as LinkMark,
  PanelRightOpen,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useEffect } from "react";

import type { BoardItem } from "@/board/types";
import { assertNever } from "@/board/useBoard";
import { sayProblem } from "@/files/problem";
import { appLink } from "@/refs/link";
import { track } from "@/telemetry/client";
import type { BoardExport } from "@/ui/boardExport";
import { copyText } from "@/ui/clipboard";
import { TasksMenu, type MenuRow } from "@/ui/TasksMenu";

import { ALIGN_CHOICES } from "./aligns";
import { chordFor } from "./bindings";
import { canvasEntries, insideOf, itemEntries, type MenuAct, type MenuEntry } from "./menuRows";
import type { BoardExportKind, Editor, OpenMenu } from "./useEditor";

/**
 * The canvas's right-click menu (#1222): the app's one menu, `TasksMenu`, over the rows `menuRows.ts`
 * says there are. This is where a row's act becomes the command that was already there — the editor's,
 * the board's one export, the dock's library — and nothing here is a command of its own.
 */

const ICON = { size: 16, strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const MARKS: Record<Exclude<MenuAct["do"], "align" | "export">, LucideIcon> = {
  paste: ClipboardPaste,
  library: LibraryBig,
  "select-all": BoxSelect,
  edit: PanelRightOpen,
  duplicate: CopyPlus,
  "copy-link": LinkMark,
  delete: Trash2,
};

interface Props {
  editor: Editor;
  menu: OpenMenu;
  /** What is selected. */
  items: BoardItem[];
  locked: boolean;
  /** The board's permanent id, which a link to an item names; `null` before the board has loaded. */
  docId: string | null;
  saves: BoardExport & { run(kind: BoardExportKind): Promise<void> };
  onLibrary(): void;
}

export function CanvasMenu({ editor, menu, items, locked, docId, saves, onLibrary }: Props) {
  const { closeMenu } = editor;
  /* What it was about went while it was open: another writer took the item out of the file. */
  const gone = menu.on === "items" && items.length === 0;
  useEffect(() => {
    if (gone) closeMenu();
  }, [gone, closeMenu]);
  if (gone) return null;

  const one = items.length === 1 ? items[0]! : null;

  const run = (act: MenuAct): void => {
    switch (act.do) {
      case "paste":
        void editor.pasteAt(menu.to);
        break;
      case "library":
        onLibrary();
        break;
      case "select-all":
        editor.selectAll();
        break;
      case "edit":
        if (one) editor.ctl.open(one.id);
        break;
      case "duplicate":
        editor.duplicateSelection();
        break;
      case "copy-link":
        if (one && docId) void copyLink(docId, one.id);
        break;
      case "align":
        if (one) editor.ctl.align(one.id, act.to);
        break;
      case "export":
        void save(saves.run, act.as);
        break;
      case "delete":
        editor.removeSelection();
        break;
      default:
        assertNever(act);
    }
  };

  const entries =
    menu.on === "canvas"
      ? canvasEntries({ locked, library: chordFor("library") })
      : itemEntries({
          items,
          inside: insideOf(editor.pickedNode, editor.pickedEdge, one?.type),
          locked,
          linkable: docId !== null,
          saves,
        });

  return (
    <TasksMenu
      at={menu.at}
      label={menu.on === "canvas" ? "Canvas" : one ? "Item" : `${items.length} items`}
      data={{ "data-dag-canvas-menu": menu.on }}
      fromTop
      rows={entries.map((e, i) => rowOf(e, i, saves, run))}
      footer={locked ? "Read only: unlock to change it." : undefined}
      onClose={closeMenu}
    />
  );
}

/** One entry as the menu draws it, with its mark. */
function rowOf(e: MenuEntry, i: number, saves: BoardExport, run: (act: MenuAct) => void): MenuRow {
  if ("rule" in e) return { kind: "rule", key: `rule-${i}` };
  if ("heading" in e) return { kind: "heading", key: e.heading, label: e.heading };
  const { act, label, keys, refused, checked } = e;
  const key = act.do === "align" ? `align-${act.to}` : act.do === "export" ? `export-${act.as}` : act.do;
  const Icon = markOf(act, saves);
  return {
    key,
    label,
    icon: <Icon {...ICON} aria-hidden="true" />,
    hint: keys,
    refused,
    checked,
    data: { "data-dag-canvas-menu-item": key },
    onPick: () => run(act),
  };
}

function markOf(act: MenuAct, saves: BoardExport): LucideIcon {
  if (act.do === "align") return ALIGN_CHOICES.find((c) => c.to === act.to)!.Icon;
  if (act.do === "export") return saves.options.find((o) => o.value === act.as)!.icon;
  return MARKS[act.do];
}

/** The app's link to the board, at this item: opening it selects the item and brings it into view. */
async function copyLink(board: string, item: string): Promise<void> {
  if (!(await copyText(appLink(board, item)))) sayProblem("The link could not be copied. Try again.");
}

/** The corner's Export says a failure under its button; the menu has shut by then, so a toast does. */
async function save(run: Props["saves"]["run"], kind: BoardExportKind): Promise<void> {
  try {
    await run(kind);
    track("feature.use", { what: `export.${kind}` });
  } catch (e) {
    sayProblem(`Couldn't export: ${e instanceof Error ? e.message : String(e)}`);
  }
}
