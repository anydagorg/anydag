/**
 * A task handed to an agent, and handed back (#733, decisions T1.2 and T6.2 of the design refresh).
 *
 * **The file is the whole record.** Handing a task over is two lines of its frontmatter and a few
 * of its log, and nothing else: its `who:` names the agent and its `state:` is `in-progress`; handed
 * back, the `who:` line goes and the state is `in-review` — *the work is back and waits for the
 * person*. The log says each step in the words `tasklog.ts` already writes for a change of state and
 * of owner (`Todo to In progress`, `Handed to claude-code`, `In progress to In review`, `Back from
 * claude-code`), after a line of the hander's own when there is one: what the person asked for when
 * they sent it back, or what the agent did when it hands it back. So the app's own Assistant and an
 * agent outside the app through MCP leave the file reading the same, whichever of them did the work.
 *
 * **However it comes back, it comes back In review**: finished, stopped, failed, taken back by the
 * person, or found still handed after the app was closed mid-work. One rule, so a task is never left
 * looking worked when nobody is working it, and the person always has the next move — finish it, or
 * send it back with a line.
 *
 * No browser, no React, no `@/` aliases: the server, the CLI and the conformance suite bundle this.
 */
import { logOf, logText, withLogEntry, type LogEntry } from "./log";
import { taskLogWords } from "./tasklog";
import { finished, taskOf, withTask, type Task } from "./task";

/** The app's own Assistant, as a `who:` names it. An agent outside the app takes a task under its own name. */
export const ASSISTANT = "assistant";

/** Who a `who:` is, as a sentence says it: *the Assistant*, or the agent's own name. */
export const holderWords = (who: string): string => (who === ASSISTANT ? "the Assistant" : who);

/**
 * Whether the task is being worked by an agent: handed (`who:`) and In progress. This is when its
 * state mark turns (T6.2), the one thing on a task screen that loops: work in flight.
 */
export const worked = (task: Pick<Task, "who" | "state"> | undefined): boolean => !!task?.who && task.state === "in-progress";

/** What a hand-over writes beside the lines it changes: the stamp, and a line of the hander's own. */
export interface HandEntry {
  /** The log's stamp, `YYYY-MM-DD HH:MM` in the vault's time zone (`logStamp`). */
  at: string;
  /** A line of the hander's own, written before the app's: what to change, or what was done. */
  text?: string;
}

/** `text` with the hander's own line at the end of its log, when there is one. */
function withOwnLine(text: string, entry: HandEntry): string {
  const own = entry.text ? logText(entry.text) : "";
  return own ? (withLogEntry(text, { at: entry.at, text: own }) ?? text) : text;
}

/** `next` with the app's lines for the change from `was` (`taskLogWords`), after any line already added. */
const withAppLines = (next: string, was: Task, at: string): string =>
  taskLogWords(was, taskOf(next)).reduce((t, w) => withLogEntry(t, { at, text: w }) ?? t, next);

/**
 * The task in `text` handed to `who`: its `who:` line names it and it is In progress, and the log
 * says so. `undefined` when the text is no task, when `who` is blank, or when another agent holds it
 * (it hands it back first, or the person takes it back). Handing a task to the one already holding
 * it writes only the hander's line, which is how it is sent back with a line while still handed.
 */
export function handedTo(text: string, who: string, entry: HandEntry): string | undefined {
  const was = taskOf(text);
  const name = who.trim();
  if (!was || !name) return undefined;
  if (was.who && was.who !== name) return undefined;
  return withAppLines(withTask(withOwnLine(text, entry), { state: "in-progress", who: name }), was, entry.at);
}

/**
 * The task in `text` handed back to the person: its `who:` line goes and it is In review, after the
 * hander's line in the log — what was done, or why it stopped. `undefined` when the text is no task
 * or is handed to nobody. A finished task stays finished: only the owner changes, so a task the
 * person closed while it was handed is not reopened by its agent coming back.
 */
export function handedBack(text: string, entry: HandEntry): string | undefined {
  const was = taskOf(text);
  if (!was?.who) return undefined;
  const change = finished(was.state) ? { who: null } : { state: "in-review" as const, who: null };
  return withAppLines(withTask(withOwnLine(text, entry), change), was, entry.at);
}

const BACK_FROM = /^Back from (.+)$/;
const HANDED_TO = /^Handed to .+$/;

/**
 * Who a task last came back from, read off its log: the agent of its last `Back from …` line, when
 * no `Handed to …` follows it. This is who *Send back* hands it to again. `undefined` for a task
 * that never was handed, or is handed now.
 */
function cameBackFrom(log: readonly LogEntry[] | undefined): string | undefined {
  for (let i = (log?.length ?? 0) - 1; i >= 0; i--) {
    const words = log![i]!.text;
    const back = BACK_FROM.exec(words);
    if (back) return back[1]!.trim();
    if (HANDED_TO.test(words)) return undefined;
  }
  return undefined;
}

/** {@link cameBackFrom} for a whole text: its log, read. */
export const cameBackIn = (text: string): string | undefined => cameBackFrom(logOf(text));

/** The longest line a report is written as: a log line is read at a glance, the chat holds the rest. */
export const REPORT_MAX = 280;

/**
 * What an agent's reply says it did, as one log line: the reply's last paragraph — the system prompt
 * asks it to end with one that says what it did — with Markdown's marks taken off (a link is its
 * words, since the log is drawn as text), its line breaks folded, and cut at {@link REPORT_MAX}.
 * `undefined` for a reply with nothing in it.
 */
export function reportOf(reply: string): string | undefined {
  const paragraphs = reply
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const last = paragraphs[paragraphs.length - 1];
  if (!last) return undefined;
  const plain = logText(
    last
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^[ \t]*(?:[-*+]|\d+[.)]|#{1,6})[ \t]+/gm, "")
      .replace(/(\*\*|__|`)/g, ""),
  );
  if (!plain) return undefined;
  return plain.length <= REPORT_MAX ? plain : `${plain.slice(0, REPORT_MAX - 1).trimEnd()}…`;
}

/** The line a hand-back that did not finish writes: the Assistant stopped, and why, in a few words. */
export const stoppedWords = (why?: string): string => {
  const reason = why ? logText(why) : "";
  if (!reason) return "Stopped before it finished";
  const cut = reason.length <= 160 ? reason : `${reason.slice(0, 159).trimEnd()}…`;
  return `Stopped before it finished: ${cut}`;
};
