import {
  CalendarPlus,
  FilePlus2,
  GraduationCap,
  Keyboard,
  LayoutTemplate,
  ListTodo,
  Lock,
  LockOpen,
  MessageSquare,
  PanelLeft,
  Settings,
  Sparkles,
  Table2,
  Trash2,
  Workflow,
} from "lucide-react";
import { useMemo } from "react";

import type { TextKind } from "@/board/useBoard";
import { LOCK_KEYS, refuseLocked, toggleLock, useLocked } from "@/settings/lock";

import { chordName } from "./appKeys";
import { askPage } from "./chrome";
import { useCommands, type RunCommand } from "./commands";
import { openTemplates } from "./templates";
import { parentOf } from "./tree";

/** What the shell hands over: the callbacks its own controls already run. */
export interface ShellCommandsOn {
  /** The file open, if one is: a New makes its file in its folder, as the sidebar's New does. */
  current: string | null;
  /** Whether the sidebar is showing, which is what its toggle's words say. */
  shown: boolean;
  /** Whether this build carries Send feedback, and whether the Assistant is on. */
  feedback: boolean;
  assistant: boolean;
  create(kind: TextKind | "task" | "event", folder: string): void;
  toggleSidebar(): void;
  openTrash(): void;
  openAssistant(): void;
}

/** The kinds the sidebar's New makes, in its menu's order, with its words. */
const NEW = [
  { kind: "board", label: "New board", icon: Workflow },
  { kind: "note", label: "New note", icon: FilePlus2 },
  { kind: "task", label: "New task", icon: ListTodo },
  { kind: "event", label: "New event", icon: CalendarPlus },
  { kind: "quiz", label: "New quiz", icon: GraduationCap },
  { kind: "table", label: "New table", icon: Table2 },
] as const;

/**
 * The commands that work on every page, published by the shell for find and run (#676): the
 * sidebar's New, its Settings, Trash, Assistant and Send feedback, the sidebar's own toggle and the
 * lock. Each runs what its control runs; none is new. A page's own (its `⋯`) and a board's chords
 * are published by the page, and come first.
 */
export function useShellCommands(on: ShellCommandsOn): void {
  const locked = useLocked();
  const { current, shown, feedback, assistant, create, toggleSidebar, openTrash, openAssistant } = on;
  const here = parentOf(current ?? "");
  const list = useMemo<RunCommand[]>(() => {
    const refused = locked ? "Read only" : undefined;
    const making = (run: () => void) => () => (locked ? refuseLocked() : run());
    return [
      ...NEW.map(
        (n): RunCommand => ({
          id: `app:new-${n.kind}`,
          label: n.label,
          icon: n.icon,
          refused,
          run: making(() => create(n.kind, here)),
        }),
      ),
      {
        id: "app:template",
        label: "New note from a template…",
        icon: LayoutTemplate,
        keys: "Space M",
        refused,
        run: making(() => openTemplates({ folder: here })),
      },
      ...(assistant
        ? [{ id: "app:assistant", label: "The Assistant", icon: Sparkles, keys: chordName("assistant"), run: openAssistant }]
        : []),
      {
        id: "app:sidebar",
        label: shown ? "Hide the sidebar" : "Show the sidebar",
        icon: PanelLeft,
        keys: chordName("sidebar"),
        run: toggleSidebar,
      },
      { id: "app:settings", label: "Settings", icon: Settings, keys: chordName("settings"), run: () => askPage("settings") },
      { id: "app:shortcuts", label: "Keyboard shortcuts", icon: Keyboard, run: () => askPage("settings", "shortcuts") },
      { id: "app:trash", label: "Trash", icon: Trash2, run: openTrash },
      ...(feedback ? [{ id: "app:feedback", label: "Send feedback", icon: MessageSquare, run: () => askPage("feedback") }] : []),
      locked
        ? { id: "lock", label: "Unlock", icon: LockOpen, keys: LOCK_KEYS, run: toggleLock }
        : { id: "lock", label: "Lock: read only", icon: Lock, keys: LOCK_KEYS, run: toggleLock },
    ];
  }, [locked, here, shown, feedback, assistant, create, toggleSidebar, openTrash, openAssistant]);
  useCommands(list, 2);
}
