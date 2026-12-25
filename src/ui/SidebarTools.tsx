import { PanelLeft, Search } from "lucide-react";
import { createContext, useContext } from "react";

import { ariaKeys, chordName } from "./appKeys";
import { askPage } from "./chrome";
import { IconButton } from "./controls";
import type { Make } from "./making";
import { NewTool } from "./NewMenu";

const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** What the shell hands the window row's three controls: where the column is, and what a press does. */
export interface SidebarToolsOn {
  /** Where the column is drawn: beside the page, over it, or not at all. */
  mode: "docked" | "overlay" | null;
  /** Whether a press puts the column away, which is what the toggle says. */
  shut: boolean;
  /** A phone, where the column is a sheet over the whole window with *Find and run* and *New* in it. */
  sheet: boolean;
  toggle(): void;
  /** The pointer over the toggle floats the column over the page; absent where there is nothing to float. */
  peek?(): void;
  unpeek?(): void;
  /** The open file's folder, or `""`: where *New* makes. */
  here: string;
  /** The folder the vault saves its tasks in, which the New menu marks as the tree does (#1219). */
  taskFolder: string;
  make: Make;
}

/** The shell's, for the row it is handed already drawn (`Shell`'s `row`). `null` with no shell. */
export const SidebarToolsContext = createContext<SidebarToolsOn | null>(null);

/**
 * Hide the sidebar, *Find and run* and *New*: the first three controls of the window row (#1206), in
 * that order, with the column docked, floating or hidden. They were a 40px row of the column's own.
 *
 * **On a phone only the toggle is here.** The row is one line of 44px controls there and the tab in
 * front needs what is left of it, and the sheet the toggle opens covers the row, so *Find and run* and
 * *New* are the sheet's first line instead.
 */
export function SidebarTools() {
  const on = useContext(SidebarToolsContext);
  if (!on) return null;
  const words = on.shut ? "Hide the sidebar" : "Show the sidebar";
  return (
    <div className="dag-windowrow__tools" role="group" aria-label="Sidebar">
      <IconButton
        className="dag-sidebar-toggle"
        data-dag-sidebar-toggle={on.mode ?? "away"}
        aria-label={words}
        title={`${words} (${chordName("sidebar")})`}
        onClick={on.toggle}
        /* A press does not take the focus, so it stays on the board: a focused button eats the
           canvas's keys — `typing()` counts one — and the `space` that opens a chord would press
           it again. The dock gives the focus back after a press; this has no board to give it
           to, so it never takes it. Tab and Enter still reach it, and keep it: the row is never
           unmounted, so the focus has nowhere to fall. */
        onMouseDown={(e) => e.preventDefault()}
        onPointerEnter={on.peek}
        onPointerLeave={on.unpeek}
      >
        {/* One glyph for both states, as Claude.ai's is, and not only for the look. Swapping the
            icon replaces the node under a pointer that has not moved, and React reads the new
            node's `pointerover` as the pointer *entering* the button: a click that put the column
            away peeked it straight back. The label and the tooltip say which way it goes. */}
        <PanelLeft {...ICON} aria-hidden="true" />
      </IconButton>
      {on.sheet ? null : (
        <>
          <FindTool onFind={() => askPage("search")} />
          <NewTool here={on.here} taskFolder={on.taskFolder} onPick={on.make.pick} />
        </>
      )}
    </div>
  );
}

/** *Find and run*, with its chord (#681, decision 6.2) in its tooltip and for a screen reader — but on a phone's sheet, which has no keys. */
export function FindTool({ sheet = false, onFind }: { sheet?: boolean; onFind(): void }) {
  return (
    <IconButton
      data-dag-sidebar-search=""
      aria-label="Find and run"
      aria-keyshortcuts={sheet ? undefined : ariaKeys("find")}
      shortcut={sheet ? undefined : chordName("find")}
      onClick={onFind}
    >
      <Search {...ICON} aria-hidden="true" />
    </IconButton>
  );
}
