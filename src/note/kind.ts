/**
 * A note's kind: the frontmatter's `kind:` line (#716, T1.0 and T2.0).
 *
 * One item, three kinds: a note, a task and an event are the same Markdown file, and the line says
 * which. Its own line, rather than the presence of another key, is what lets a kind change and
 * everything else stay — a task turned into a note keeps its state, unread, and turning it back
 * restores it (T3.4).
 *
 * `task` is read here and now. `event` and `project` are **reserved**: known words, read as the
 * kind, and nothing more yet — an event is still a note with a `start:` and a project a note with a
 * `project:` until #735 and #719 build on this key. Any other value is the author's, kept and unread.
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import type { FrontRead } from "./front";

/** The kinds a note may say it is: a task, and the two reserved for the issues that build on it. */
const KINDS = ["task", "event", "project"] as const;
export type Kind = (typeof KINDS)[number];

/**
 * A `kind:` value, or `undefined` for none — no line, or a word that is not one of the three.
 * Lenient in spelling only, as every reader of a frontmatter word here is: case and the space
 * around it.
 */
export function kindOf(raw: unknown): Kind | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();
  return (KINDS as readonly string[]).includes(s) ? (s as Kind) : undefined;
}

/** {@link kindOf} over a frontmatter read once (`readFront`): only a block YAML reads as a mapping has one. */
export function kindOfFront(front: FrontRead): Kind | undefined {
  const data = front.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  return kindOf((data as { kind?: unknown }).kind);
}
