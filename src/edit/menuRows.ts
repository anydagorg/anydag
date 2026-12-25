import type { BoardItem } from "@/board/types";
import type { Align } from "@/dsl/ir";

import { ALIGN_CHOICES } from "./aligns";
import { alignShown } from "./build";
import type { BoardExportKind } from "./useEditor";
import type { PickedEdge, PickedNode } from "./pick";

/**
 * **What the canvas's right-click menu offers** (#1222): one list for the empty canvas, one for what
 * is selected. No pointer and no DOM here: `useEditor` says which menu was asked for and where,
 * `CanvasMenu` draws the rows and runs them, and this says which rows there are.
 *
 * Every row is a command the board already had. The item's are its selection bar's, and *Copy link*.
 */

/** What a row does; `CanvasMenu` maps each onto the command that does it. */
export type MenuAct =
  | { do: "paste" | "library" | "select-all" | "edit" | "duplicate" | "copy-link" | "delete" }
  | { do: "align"; to: Align }
  | { do: "export"; as: BoardExportKind };

/** A row, a name over a group of them, or a line between two groups. */
export type MenuEntry =
  | {
      act: MenuAct;
      label: string;
      /** The key that does the same. */
      keys?: string;
      /** The app is locked and the row writes: drawn, and refused with the reason. */
      refused?: boolean;
      /** One of a set, and whether it is the one in use. */
      checked?: boolean;
    }
  | { heading: string }
  | { rule: true };

/** What Delete and Duplicate act on when something inside a diagram is picked, in the bar's words. */
export type Inside = "card" | "line" | "message" | "messages" | null;

export function insideOf(node: PickedNode | null, edge: PickedEdge | null, type: string | undefined): Inside {
  if (node) return "card";
  if (!edge) return null;
  if (type !== "sequence") return "line";
  return edge.to ? "messages" : "message";
}

/** A right click on the paper. `library` is the chord that opens it, as the dock names it. */
export function canvasEntries({ locked, library }: { locked: boolean; library?: string }): MenuEntry[] {
  return [
    { act: { do: "paste" }, label: "Paste", keys: "Ctrl+V", refused: locked },
    { act: { do: "library" }, label: "Add from the library", keys: library, refused: locked },
    { rule: true },
    { act: { do: "select-all" }, label: "Select all", keys: "Ctrl+A" },
  ];
}

/**
 * A right click on an item, for everything selected: *Edit*, *Copy link* and the alignments are about
 * one item and are left out for several, as the selection bar leaves them out.
 */
export function itemEntries({
  items,
  inside,
  locked,
  linkable,
  saves,
}: {
  items: readonly BoardItem[];
  inside: Inside;
  locked: boolean;
  /** Whether the board has an id a link can name. */
  linkable: boolean;
  /** The board's one export (`useBoardExport`), over the same selection. */
  saves: { heading: string; options: readonly { value: BoardExportKind; label: string }[] };
}): MenuEntry[] {
  const one = items.length === 1 ? items[0]! : null;
  const aligned = one ? alignShown(one) : null;
  const out: MenuEntry[] = [];
  /* Enter on a card of text opens the text where it stands, not the panel this opens (#145). */
  if (one) out.push({ act: { do: "edit" }, label: "Edit", keys: one.type === "md" ? undefined : "Enter", refused: locked });
  out.push({
    act: { do: "duplicate" },
    label: inside === "card" ? "Duplicate the picked card" : "Duplicate",
    keys: "Ctrl+D",
    refused: locked,
  });
  if (one && linkable) out.push({ act: { do: "copy-link" }, label: "Copy link" });
  if (aligned)
    out.push(
      { heading: "Text alignment" },
      ...ALIGN_CHOICES.map(({ to, label }) => ({
        act: { do: "align" as const, to },
        label,
        checked: aligned === to,
        refused: locked,
      })),
    );
  out.push(
    { heading: saves.heading },
    ...saves.options.map((o) => ({ act: { do: "export" as const, as: o.value }, label: o.label })),
    { rule: true },
    { act: { do: "delete" }, label: inside ? `Delete the picked ${inside}` : "Delete", keys: "Del", refused: locked },
  );
  return out;
}

/**
 * Whether a right click comes in the middle of a gesture: any button held besides the right one
 * itself. macOS's ctrl-click is a right click made with the left button, and is no gesture.
 */
export function midGesture(e: { button: number; buttons: number; ctrlKey: boolean }): boolean {
  if (e.button === 0 && e.ctrlKey && e.buttons === 1) return false;
  return (e.buttons & ~2) !== 0;
}
