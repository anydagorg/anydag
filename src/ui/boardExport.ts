import { Copy, FileCode, FileImage } from "lucide-react";
import { useCallback, useMemo } from "react";

import type { BoardExportKind } from "@/edit/useEditor";

import { useCommands, type RunCommand } from "./commands";
import type { ExportOption } from "./Export";
import { useTabActive } from "./tabs/keep";

/**
 * A board's one export (#1218): **what is selected when something is, and the board when nothing is.**
 *
 * There were three ways to export a board, and a person had to learn which one saved what they had
 * selected. The scope is worked out here, once, and everything that offers an export draws the same
 * answer: the corner's **Export** button, find and run's commands, and any menu after them.
 */
export interface BoardExport {
  /** What is saved, over the formats: *Export board*, *Export 2 items*. */
  heading: string;
  options: BoardExportOption[];
  /** The items to save; absent is the whole board. */
  ids?: string[];
}

interface BoardExportOption extends ExportOption<BoardExportKind> {
  /** The end of the sentence find and run says, after the heading: *Export board* **as SVG**. */
  as: string;
}

/**
 * The scope and its formats, for the items selected on the page. The PNG says its scale, because the
 * scale is a setting and a caption stating a constant is a lie the moment the constant is a
 * preference: the caller holds `useSettings()` already.
 *
 * A board also saves as its own file. Some of its items do not: a board file is a whole board.
 */
export function boardExport(selected: readonly string[], scale: number): BoardExport {
  const options: BoardExportOption[] = [
    { value: "svg", label: "SVG", as: "as SVG", hint: "A picture that stays sharp at any size, fonts included", icon: FileImage },
    {
      value: "png",
      label: `PNG (${scale}×)`,
      as: `as PNG (${scale}×)`,
      hint: `A picture at ${scale}× its size on the board`,
      icon: FileImage,
    },
    {
      value: "md",
      label: "Board file (.board.md)",
      as: "as a board file (.board.md)",
      hint: "The board itself, which imports back with its links intact. With pictures or files, it comes as a .zip",
      icon: FileCode,
    },
    {
      value: "copy",
      label: "Copy SVG source",
      as: "to the clipboard as SVG source",
      hint: "The SVG's text on the clipboard, to paste into an editor",
      icon: Copy,
    },
  ];
  const n = selected.length;
  if (n === 0) return { heading: "Export board", options };
  return {
    heading: `Export ${n} ${n === 1 ? "item" : "items"}`,
    options: options.filter((o) => o.value !== "md"),
    ids: [...selected],
  };
}

/** The same choices as find and run's commands, each a whole sentence: *Export 2 items as SVG*. */
export const exportCommands = (it: BoardExport, run: (kind: BoardExportKind) => Promise<void>): RunCommand[] =>
  it.options.map((o) => ({
    id: `export-${o.value}`,
    label: `${it.heading} ${o.as}`,
    icon: o.icon,
    /* A failure here has nowhere to be said, so it is only handled: the button is the one that says it. */
    run: () => void run(o.value).catch(() => undefined),
  }));

/**
 * The board page's export: the scope, and `run`, which saves it and hands the focus back to the
 * board (`after`). Published as commands while `ready` and the page is the tab in front, since they
 * are no rows of the `⋯` for the top bar to publish.
 */
export function useBoardExport({
  exportAs,
  selected,
  scale,
  ready,
  after,
}: {
  exportAs(kind: BoardExportKind, ids?: string[]): Promise<void>;
  selected: readonly { id: string }[];
  scale: number;
  ready: boolean;
  after(): void;
}): BoardExport & { run(kind: BoardExportKind): Promise<void> } {
  const it = useMemo(
    () =>
      boardExport(
        selected.map((s) => s.id),
        scale,
      ),
    [selected, scale],
  );
  const { ids } = it;
  const run = useCallback(
    async (kind: BoardExportKind) => {
      await exportAs(kind, ids);
      after();
    },
    [exportAs, ids, after],
  );
  const live = useTabActive() && ready;
  useCommands(
    useMemo(() => exportCommands(it, run), [it, run]),
    0,
    live,
  );
  return { ...it, run };
}
