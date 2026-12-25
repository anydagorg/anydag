import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import { BINDINGS, bindingOn, chordFor, type Command } from "@/edit/bindings";
import type { AiSwitch } from "@/settings/aiSwitch";

import { useTabActive } from "./tabs/keep";

/**
 * Every command the app has, for find and run (#676, decision 2.2): **gathered from where each
 * already lives, never written a second time.**
 *
 * There is no command table of the app's: a board's leader chords are `BINDINGS`
 * (`src/edit/bindings.ts`), a page's are its top bar's `⋯` rows (`MoreItem`) and a board's Export (`boardExport.ts`), and what
 * works on every page — New, Settings, the sidebar, the lock — is the shell's. Each of those three
 * **publishes** its list here while it is up, and the field reads what is published when it draws.
 * A command is therefore the same callback its button or chord runs, and a row that leaves a menu
 * leaves the field with it: a copy here would be a fourth list waiting to drift from the other three.
 *
 * A page kept mounted behind the tab in front publishes nothing (`live`), so the field lists the
 * front page's commands and not a board's two tabs back.
 */
export interface RunCommand {
  /** Stable, and shared by two sources that offer the same thing: the first published wins. */
  id: string;
  /** What the row says, in the menu's words: a verb first where the menu has one. */
  label: string;
  icon?: LucideIcon;
  /** The chord that does the same, as the sheet writes it: `Space T`, `Ctrl+,`. */
  keys?: string;
  /** Why it cannot run here and now, in words (*Read only*). The row is drawn, dimmed, and runs nothing. */
  refused?: string;
  run(): void;
}

/** What each source has published, in the order the sources were first published. */
const sources = new Map<object, { rank: number; list: readonly RunCommand[] }>();

/**
 * Publish `list` while `live`: a page's top bar, a board's leader, the shell's own. `rank` orders the
 * sources — the page's own first (0), what works on the page next (1), the app's last (2) — so the
 * field lists what is about the thing in front before what is about the app.
 */
export function useCommands(list: readonly RunCommand[], rank: number, live = true): void {
  const me = useRef<object>({}).current;
  useEffect(() => {
    if (!live) return;
    sources.set(me, { rank, list });
    return () => void sources.delete(me);
  }, [me, list, rank, live]);
}

/** Every command published now, the page's first, one per id. */
export function commandsNow(): RunCommand[] {
  const seen = new Set<string>();
  const out: RunCommand[] = [];
  const ranked = [...sources.values()].sort((a, b) => a.rank - b.rank);
  for (const { list } of ranked)
    for (const c of list) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
  return out;
}

/** The leader's commands find and run leaves to others: itself, and two the shell lists on every page. */
const NOT_HERE: ReadonlySet<Command> = new Set<Command>(["boards", "assistant", "template"]);

/**
 * A board's leader chords as commands (`BINDINGS`, the table the chord, the which-key overlay and the
 * sheet already read): each runs through the editor's own switch, so it does what its chord does.
 * An AI feature that is off takes its row with it, as it takes its chord.
 */
export function leaderCommands(
  on: (feature: AiSwitch) => boolean,
  run: (command: Command) => void,
  enabled: boolean,
): RunCommand[] {
  return BINDINGS.filter((b) => !NOT_HERE.has(b.command) && bindingOn(b, on)).map((b) => ({
    id: `board:${b.command}`,
    label: b.label,
    keys: chordFor(b.command),
    refused: enabled ? undefined : "Not available here",
    run: () => run(b.command),
  }));
}

/** A board page's leader commands, published while it is the tab in front and not a snapshot. */
export function useLeaderCommands(
  ai: Readonly<Record<AiSwitch, boolean>>,
  run: (command: Command) => void,
  enabled: boolean,
  snapshot: boolean,
): void {
  const live = useTabActive() && !snapshot;
  const list = useMemo(() => leaderCommands((f) => ai[f], run, enabled), [ai, run, enabled]);
  useCommands(list, 1, live);
}
