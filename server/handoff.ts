/**
 * The two writes a hand-over is (#733): a task **taken** by an agent — its `who:` names it and it is
 * In progress — and **handed back** — the `who:` goes and it is In review — each with its log's lines,
 * in one write. What the lines are is `src/note/handoff.ts`'s; this is where they meet the vault.
 *
 * The app's own Assistant (`server/chat/live.ts`) and an agent outside the app (`task_take`,
 * `task_hand_back` over MCP, through `server/routes/handoff.ts`) both write through here, so the file
 * reads the same whichever did the work.
 *
 * **A writer that read the file says so** with the sha1 `base` it read: a stale one is a 409 with the
 * text that replaced it, and nothing is written — a person who handed over the task as it read on
 * their screen does not hand over another one. A writer with no `base` (the Assistant ending its
 * turn, an agent) is recomputed over whatever beat it, as `POST /__board/task` is, so a line somebody
 * added meanwhile stays above the ones written here. Either way only the lines the hand-over is about
 * change (`withTask`, `withLogEntry`).
 */

import { ASSISTANT, handedBack, handedTo, holderWords } from "../src/note/handoff";
import { logStamp } from "../src/note/log";
import { indexedTask, numberText, taskOf, withTask, type Task } from "../src/note/task";
import type { Session } from "./context";
import { err, mustRead, recompute } from "./http";
import { mintSync, zoneOf } from "./routes/docs";
import { highestIn } from "./tasknumber";
import { Conflict } from "./vault";

/** What a hand-over answers: the task as it is now. */
export interface Handed {
  name: string;
  task: Task | null;
}

/** A task as a refusal names it: its number, else its note's name. */
const called = (name: string, task: Task): string => (task.number !== undefined ? numberText(task.number) : `\`${name}\``);

/**
 * Write `edit` to the task note `name`, with the vault's next number when it has none (any change
 * to a task gives it one, as `POST /__board/task` does). `edit` is handed the text and the log's
 * stamp, and throws the refusal for a text it will not change.
 */
async function written(
  s: Session,
  name: string,
  edit: (text: string, at: string) => string,
  base?: string | null,
): Promise<Handed> {
  const at = logStamp(Date.now(), zoneOf(s));
  const highest = highestIn((await s.vault.tree()).tasks);
  /* Minted once, outside the retries: a recomputed edit reuses it rather than spending another. */
  let number: number | undefined;
  const full = (t: string): string => {
    let next = edit(t, at);
    if (taskOf(next)?.number === undefined) next = withTask(next, { number: (number ??= mintSync(s, highest)) });
    return next;
  };
  let text: string;
  if (base != null) {
    const current = await mustRead(s.vault, name, "note");
    if (current.base !== base) throw new Conflict(current.base, current.text);
    text = full(current.text);
    if (text !== current.text) await s.vault.write(name, "note", text, base);
  } else {
    text = await recompute(s.vault, name, "note", full, "the task");
  }
  return { name, task: indexedTask(text, Date.now()) ?? null };
}

/**
 * The task `name` taken by `who`: In progress, its `who:` naming it, the log saying so after `text`
 * when there is one. Refused for a note that is no task, and for a task another agent holds.
 */
export function takeTask(
  s: Session,
  name: string,
  who: string,
  o: { text?: string; base?: string | null } = {},
): Promise<Handed> {
  return written(
    s,
    name,
    (t, at) => {
      const was = taskOf(t);
      if (!was) throw err(400, `\`${name}\` is not a task: only a task is handed over`);
      if (was.who && was.who !== who)
        throw err(
          409,
          `${called(name, was)} is with ${holderWords(was.who)}: it hands it back first, or the person takes it back`,
          {
            code: "held",
          },
        );
      return handedTo(t, who, { at, text: o.text }) ?? t;
    },
    o.base,
  );
}

/**
 * The task `name` handed back to the person: In review, its `who:` gone, after `text` in the log —
 * what was done, or why it stopped. Refused for a note that is no task, and for a task nobody holds.
 */
export function giveBack(s: Session, name: string, o: { text?: string; base?: string | null } = {}): Promise<Handed> {
  return written(
    s,
    name,
    (t, at) => {
      const was = taskOf(t);
      if (!was) throw err(400, `\`${name}\` is not a task: only a task is handed over`);
      if (!was.who) throw err(409, `${called(name, was)} is not handed to anyone`, { code: "not-handed" });
      return handedBack(t, { at, text: o.text }) ?? t;
    },
    o.base,
  );
}

/** Whether the task note `name` is handed to the app's own Assistant now. Reads, never writes. */
export async function withAssistant(s: Session, name: string): Promise<boolean> {
  const v = await s.vault.read(name, "note");
  return !!v && taskOf(v.text)?.who === ASSISTANT;
}
