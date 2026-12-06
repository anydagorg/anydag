import { ArrowUpDown, ListFilter, Plus, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";

import { refuseLocked } from "@/settings/lock";

import { Button } from "./controls";

/**
 * What a page of tasks puts on its header: the quiet line button (Filter, Order, Display) and *New
 * task*. A module of its own, so a project's page (#728) puts the same two on a note's header without
 * the Tasks page's chunk.
 */

/** A quiet 24px button of the filter line: Filter, Order, Display. */
export function LineButton({
  kind,
  label,
  onOpen,
  pressed,
  expanded,
}: {
  kind: "filter" | "order" | "display";
  label: string;
  onOpen(el: HTMLElement): void;
  pressed?: boolean;
  /** Whether the menu it opens is open: said to a screen reader, as every header toggle says it. */
  expanded?: boolean;
}) {
  const Icon = kind === "filter" ? ListFilter : kind === "order" ? ArrowUpDown : SlidersHorizontal;
  return (
    <Button
      variant="quiet"
      size="sm"
      className="dag-tasks__line-button"
      aria-haspopup="menu"
      aria-expanded={expanded ?? false}
      aria-label={label}
      data-on={pressed ? "" : undefined}
      {...{ [`data-dag-tasks-${kind}-button`]: "" }}
      data-dag-display={kind === "display" ? "" : undefined}
      onClick={(e) => onOpen(e.currentTarget)}
    >
      <Icon size={14} strokeWidth={2} aria-hidden="true" />
      <span className="dag-tasks__line-word">{label}</span>
    </Button>
  );
}

/** *New task* on the header: the dialog, or — read only — the lock's word. */
export const newTaskAction = (locked: boolean, onAsk?: (open: boolean) => void) => ({
  label: "New task",
  verb: "New",
  render: (words: ReactNode) => (
    <Button
      variant="primary"
      size="sm"
      className="dag-tasks__new"
      data-dag-tasks-new=""
      title={locked ? undefined : "New task (C)"}
      onClick={() => (locked ? refuseLocked() : onAsk?.(true))}
    >
      <Plus size={14} strokeWidth={2} aria-hidden="true" />
      {words}
      <kbd className="dag-tasks-kbd" aria-hidden="true">
        C
      </kbd>
    </Button>
  ),
});

/** Display on the header: the button that opens the page's menu. */
export const displayPart = (menu: { of: string } | null, open: (el: HTMLElement) => void) => () => (
  <LineButton kind="display" label="Display" expanded={menu?.of === "display" || menu?.of === "order"} onOpen={open} />
);
