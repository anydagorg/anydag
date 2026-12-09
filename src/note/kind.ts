/**
 * A note's kind: the frontmatter's `kind:` line (#716, T1.0 and T2.0).
 *
 * One item, three kinds: a note, a task and an event are the same Markdown file, and the line says
 * which. Its own line, rather than the presence of another key, is what lets a kind change and
 * everything else stay — a task turned into a note keeps its state, unread, and turning it back
 * restores it (T3.4).
 *
 * `task` makes a task (`task.ts`), `event` an event (`event.ts`, #735) — a note with a `start:` and
 * no kind, written before #735, is still read as an event there — and `project` a project
 * (`project.ts`, #719). `note` says it is a plain note, and only *Turn into* writes it (#721,
 * `turn.ts`): where taking the line out would leave a `start:` that reads as an event, the line says
 * `note` instead, so the note is a note and keeps every line. Any other value is the author's, kept
 * and unread.
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import type { FrontRead } from "./front";

/** The kinds a note may say it is: a task, an event, a project — and a plain note, which *Turn into* says (#721). */
const KINDS = ["task", "event", "project", "note"] as const;
export type Kind = (typeof KINDS)[number];

/**
 * A `kind:` value, or `undefined` for none — no line, or a word that is not one of the four.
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
