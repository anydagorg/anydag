/**
 * A task's log: the last section of its file, `## Log`, one line for each entry (#717, T2.3).
 *
 *     ## Log
 *     - 2026-11-30 09:12  Inbox to Todo
 *     - 2026-12-02 10:05  Todo to In progress
 *     - 2026-12-03 16:30  Two calls done. Both stopped at the CSV step.
 *
 * A local date and time with no zone, in the vault's time zone (*The time zone*), two spaces, then
 * what happened. The app writes a line when the state, the project or the owner changes; the person
 * writes lines of their own in the editor, and an agent through `task_log`. Because it is text in the
 * file, sync carries it and any editor reads it, and **nothing but the text says what it holds**: an
 * entry is changed or taken out by editing the file.
 *
 * **The writer adds one line at the end of the file and touches no other byte** — the mark, the line
 * endings, every line above stay as they were. A task with no entry has no section, and the first
 * entry makes it. That is what lets the app's line and the person's line meet: both are appends at
 * the end, so a write that lost the race re-reads and appends again (`recompute`), and the note's own
 * save merges two appends rather than asking (`merge3`).
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { frontBlock } from "./front";
import { currentZone, wallOf } from "./zone";

/** The heading the section opens with, `## Log`; read in any case, and with trailing `#`s. */
const LOG_HEADING = "## Log";

/**
 * One line of the log. `at` is the stamp it starts with — `YYYY-MM-DD HH:MM`, or a date alone when a
 * person wrote one — and is absent for a line with none; `text` is the rest, a line indented under
 * it joined on with a space.
 */
export interface LogEntry {
  at?: string;
  text: string;
}

/** A code fence's opening line: what it opens with is what closes it. `task.ts`'s rule. */
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
/** An ATX heading of level one or two, and its text without the closing `#`s. */
const HEADING = /^ {0,3}(#{1,2})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
/** An entry: a bullet at column 0. */
const ENTRY = /^[-*+][ \t]+(.*)$/;
/** The stamp an entry starts with: a date, and a time when there is one, then white space. */
const STAMP = /^(\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?)(?:[ \t]+|$)(.*)$/;

/**
 * Every line of `text` from offset `from` that is not code, with the offset it starts at — a fence's
 * lines and what is between them are left out, a line's own break is not part of it — and whether a
 * fence was still open at the end, which runs to the end of the file.
 */
function prose(text: string, from: number): { lines: { at: number; line: string }[]; open: boolean } {
  const lines: { at: number; line: string }[] = [];
  let fence: string | null = null;
  for (let at = from; at <= text.length; ) {
    const nl = text.indexOf("\n", at);
    const end = nl < 0 ? text.length : nl;
    const line = text.slice(at, end > at && text[end - 1] === "\r" ? end - 1 : end);
    const f = FENCE.exec(line);
    if (f) {
      if (fence === null) fence = f[1]!;
      else if (f[1]!.startsWith(fence[0]!) && f[1]!.length >= fence.length) fence = null;
    } else if (fence === null) lines.push({ at, line });
    if (nl < 0) break;
    at = nl + 1;
  }
  return { lines, open: fence !== null };
}

/** Where the body starts: after the frontmatter, or after the mark when there is none. */
const bodyStart = (text: string): number => frontBlock(text)?.[0].length ?? (text.startsWith("\uFEFF") ? 1 : 0);

/**
 * Where the log section starts in `text` — the offset of its `## Log` line — or `-1` when the file has
 * none. The log is the **last** section: the `## Log` heading after which no heading of level one or
 * two comes, outside a code fence. A `## Log` followed by another `## Notes` is the person's own
 * heading, and the next entry makes a section of its own at the end. Only an ATX heading is one here:
 * the writer never writes the underlined form.
 */
export function logStart(text: string): number {
  let last = -1;
  let isLog = false;
  const { lines, open } = prose(text, bodyStart(text));
  for (const { at, line } of lines) {
    const h = HEADING.exec(line);
    if (!h) continue;
    last = at;
    isLog = h[1] === "##" && (h[2] ?? "").trim().toLowerCase() === "log";
  }
  /* A fence never closed runs to the end of the file: a line written after it would be code. */
  return isLog && !open ? last : -1;
}

/** The entries of `text`'s log, oldest first, or `undefined` when it has no log section. */
export function logOf(text: string): LogEntry[] | undefined {
  const start = logStart(text);
  if (start < 0) return undefined;
  const out: LogEntry[] = [];
  for (const { line } of prose(text, start).lines.slice(1)) {
    const e = ENTRY.exec(line);
    if (e) {
      const s = STAMP.exec(e[1]!);
      out.push(s ? { at: s[1]!, text: s[2]!.trim() } : { text: e[1]!.trim() });
      continue;
    }
    /* A line indented under an entry goes on with it. */
    const prev = out[out.length - 1];
    if (prev && /^[ \t]+\S/.test(line)) prev.text = `${prev.text} ${line.trim()}`.trim();
  }
  return out;
}

/** What an entry's text is once it is on its one line: every run of line breaks a space, trimmed. */
export const logText = (text: string): string => text.replace(/[ \t]*\r?\n[\s]*/g, " ").trim();

/** The line an entry is written as: `- 2026-12-02 10:05  Todo to In progress`. */
const logLine = (entry: { at: string; text: string }): string => `- ${entry.at}  ${logText(entry.text)}`;

/** The line break `text` ends its last line with, `\n` when it has none: what a new line is given. */
function eolAt(text: string): string {
  const nl = text.lastIndexOf("\n");
  return nl > 0 && text[nl - 1] === "\r" ? "\r\n" : "\n";
}

/**
 * `text` with one entry added at its end, and **every byte before it as it was**: the result always
 * starts with `text`. The entry goes after the last line of the log section; a file with none grows
 * it, behind a blank line when the text above is not one already, or right under the frontmatter
 * when there is no body. The new lines take the line break the file's last one has, and end with
 * one — a last line that had none is given it, which adds a byte and changes none.
 *
 * `undefined` for an entry with no text: a blank line is nothing to log.
 */
export function withLogEntry(text: string, entry: { at: string; text: string }): string | undefined {
  if (!logText(entry.text)) return undefined;
  const eol = eolAt(text);
  const line = `${logLine(entry)}${eol}`;
  const start = bodyStart(text);
  /* The text so far, ended: what was its last line is a line now, whatever comes after it. */
  const ended = text.endsWith("\n") || text === "" || text === "\uFEFF" ? text : `${text}${eol}`;
  if (logStart(text) >= 0) return `${ended}${line}`;
  const body = ended.slice(start);
  /* Nothing under the frontmatter: the section is the body, right under it, as a body is. */
  if (body === "") return `${ended}${LOG_HEADING}${eol}${line}`;
  const lines = body.split("\n");
  const blankLast = (lines[lines.length - 2] ?? "").trim() === "";
  return `${ended}${blankLast ? "" : eol}${LOG_HEADING}${eol}${line}`;
}

/** How an entry is stamped: the wall clock in `zone` at `at`, `YYYY-MM-DD HH:MM`, with no zone. */
export function logStamp(at: Date | number = Date.now(), zone: string = currentZone()): string {
  const w = wallOf(at, zone);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${String(w.year).padStart(4, "0")}-${two(w.month)}-${two(w.day)} ${two(w.hour)}:${two(w.minute)}`;
}
