import { useSyncExternalStore } from "react";

import { quizAsNote } from "@/board/oldQuiz";
import { scopedKey } from "@/vault/current";

/**
 * What a page held that is not on disk when it was left (#923, F-60).
 *
 * A note or a table whose save failed, or that is asking *Keep mine* or *Use theirs*, holds
 * text no file has. Leaving it — another file opened in the same tab, the tab closed, a note pushed
 * out of the few kept mounted, the window closed — used to take that text with it: the page made one
 * last `keepalive` try that nobody saw the answer to. Now the page hands it here as it goes:
 *
 * - **Kept until the file is opened again.** The page that opens the file next takes it back
 *   (`takeUnsaved`) and puts it on screen as the person's unsaved change, measured against the text
 *   it was edited from — so its next save writes it, merges it with whatever the file holds now, or
 *   asks, exactly as if the person had never left.
 * - **Said where it is.** The shell draws a notice for each entry (`UnsavedNotices`): the file's name,
 *   that it was not saved, and *Open*, which is where the text is.
 * - **A save still on its way is kept quietly.** A page left with a save pending sends it as it goes;
 *   its text is held here, unsaid, until that write answers — dropped if it landed, said if it did
 *   not. So leaving right after typing says nothing, and leaving into a server that is gone does.
 * - **Closing the window keeps what is said.** The entries the notices show are also written to this
 *   browser's storage (never synced, never the vault), so a window closed on a failed save offers the
 *   text again the next time the app opens. A save that was only pending when the window closed is
 *   the `keepalive` request's, as before.
 *
 * No React but the hook at the foot, so `qa/props/save-model.test.ts` runs it in Node.
 */

export type UnsavedKind = "note" | "table";

export interface Unsaved {
  kind: UnsavedKind;
  name: string;
  /** What the page showed: the person's text. */
  text: string;
  /** The text it was edited from, and that text's sha1 — what its next save is measured against. */
  from: { text: string; base: string };
  /** Whether the notice says so: a save that failed or a question, not a write still on its way. */
  said: boolean;
}

/** This browser's copy of what the notices say: never a preference, never synced — it is text no file has. */
export const UNSAVED_STORE = "dag:unsaved";

const key = (kind: UnsavedKind, name: string) => `${kind}\u0000${name}`;

let entries: Map<string, Unsaved> | null = null;
let said: readonly Unsaved[] = [];
const listeners = new Set<() => void>();

const storage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

function all(): Map<string, Unsaved> {
  if (entries) return entries;
  entries = new Map();
  try {
    const raw = storage()?.getItem(scopedKey(UNSAVED_STORE));
    const list = raw ? (JSON.parse(raw) as Unsaved[]) : [];
    for (const kept of Array.isArray(list) ? list : []) {
      if (!kept || typeof kept.text !== "string") continue;
      /* What an older version kept of a quiz is of its file, which is a note now (#1211). */
      const u = (kept.kind as string) === "quiz" ? { ...kept, kind: "note" as const, name: quizAsNote(kept.name) } : kept;
      entries.set(key(u.kind, u.name), u);
    }
  } catch {
    /* A copy this browser cannot read back is no copy: nothing is offered. */
  }
  said = [...entries.values()].filter((u) => u.said);
  return entries;
}

function changed(): void {
  said = [...all().values()].filter((u) => u.said);
  try {
    const s = storage();
    if (s) {
      if (said.length) s.setItem(scopedKey(UNSAVED_STORE), JSON.stringify(said));
      else s.removeItem(scopedKey(UNSAVED_STORE));
    }
  } catch {
    /* Full or refused: the entry is still held for as long as this window is open. */
  }
  for (const listen of listeners) listen();
}

/** Hold what a page that is going had on screen, in place of anything held for that file before. */
export function keepUnsaved(entry: Unsaved): void {
  all().set(key(entry.kind, entry.name), entry);
  changed();
}

/**
 * The answer to the write a page sent as it went: `null` when it landed, else what to hold now. Only
 * the entry that page kept is touched — once the file was opened again and took it, it is not put back.
 */
export function settleUnsaved(entry: Unsaved, next: Unsaved | null): void {
  const k = key(entry.kind, entry.name);
  if (all().get(k) !== entry) return;
  if (next) all().set(k, next);
  else all().delete(k);
  changed();
}

/** What was left of this file, taken: the page opening it puts it back on screen. */
export function takeUnsaved(kind: UnsavedKind, name: string): Unsaved | null {
  const k = key(kind, name);
  const entry = all().get(k) ?? null;
  if (entry) {
    all().delete(k);
    changed();
  }
  return entry;
}

/** Give up what was kept of this file — the notice's *Discard*. */
export function dropUnsaved(kind: UnsavedKind, name: string): void {
  if (all().delete(key(kind, name))) changed();
}

/** Everything held, said or not: what the model test counts as kept. */
export const unsavedNow = (): readonly Unsaved[] => [...all().values()];

/** For a test: hold nothing in memory — what the next look finds is what this browser's storage has, as a new window would. */
export function forgetUnsaved(): void {
  entries = null;
  said = [];
}

const subscribe = (listen: () => void): (() => void) => {
  listeners.add(listen);
  return () => listeners.delete(listen);
};
const snapshot = (): readonly Unsaved[] => {
  all();
  return said;
};

/** The entries the shell's notices say. */
export function useUnsaved(): readonly Unsaved[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
