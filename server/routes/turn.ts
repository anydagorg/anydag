/**
 * *Turn into* (#721): `POST /__board/turn {name, to, base?}` turns a note into a note, a task, an
 * event or a project in one step. The rules are `src/note/turn.ts`'s, the page's own; this reads the
 * three things only the server knows — the vault's next task number, its time zone (`zoneOf`) and the
 * person's *Weeks start on* (`planNow`) — and finds a task's sub-tasks in the listing.
 *
 * **Each file is written under the sha1 it was read at.** The note's first read is held to `base`
 * when one is sent, so a page that read it stale is a 409 with the text that won; after that a
 * conflict is recomputed over the text that beat it, `/__board/task`'s way, since what changes is a
 * line or two. **The answer is what an undo needs**: for every file written, the text it held before
 * and the sha1 it holds now. The page's Undo puts each one back with `POST /__board/put` under that
 * sha1 — a version of the file, never an inverse op — so a file somebody changed since is not undone
 * over their change. No log line is written: a kind changing is not one of the log's (#717), and a
 * line would make the round trip a different file.
 *
 * **A task made a project takes its sub-tasks** — every listed task whose `parent:` names its number —
 * each written under its own sha1, recomputed over a change it meets, and answered in `missed` when it
 * kept changing; nothing is rolled back, the tag rename's rule.
 *
 * **A conversion that would not take is refused before a byte is written** (#815). Every edit is
 * held to the kind it asked for: when what would be written does not read as that kind, the route
 * answers 400 and leaves the file as it was, rather than writing a `kind:` line nothing reads and
 * saying it turned. The one way there today is a frontmatter YAML cannot read — `title: Budget: Q1`,
 * a colon in a value, which Obsidian writes — so the words name the line and the fix
 * (`properties-unreadable`); anything else is `turn-not-taken`. The page's notice, the sidebar's, a
 * row's and `turn_into` all come here, so all of them say it.
 */

import type { Hono } from "hono";
import { parseDocument } from "yaml";

import { eventOf } from "../../src/note/event";
import { readFront } from "../../src/note/front";
import { planChangeFor } from "../../src/note/plan";
import { joinOf, projectOf } from "../../src/note/project";
import { QUIET } from "../../src/note/quiet";
import { tasksByNumber } from "../../src/note/relations";
import { indexedTask, taskOf, withTask } from "../../src/note/task";
import { adoptedBy, kindNow, TURN_LABEL, turnInto, type TurnContext, type TurnKind } from "../../src/note/turn";
import type { Session } from "../context";
import { Http, bodyAs, err, mustRead } from "../http";
import { projectName, refuseClash } from "../projects";
import { TurnBody } from "../schema/turn";
import { highestIn } from "../tasknumber";
import { Conflict, type Tree } from "../vault";
import { mintSync, zoneOf } from "./docs";
import { planNow } from "./week";

/** A file a conversion wrote: the text it held before, and the sha1 of what it holds now. */
interface Turned {
  name: string;
  was: string;
  base: string;
}

/**
 * Write `edit(text)` over the note `name`, recomputed on a conflict; with a `base` it is one write
 * over that text, and a conflict is the answer (#907). `null` when the edit changes nothing.
 */
async function writeOver(s: Session, name: string, edit: (text: string) => string, base?: string | null): Promise<Turned | null> {
  for (let i = 0; i < 4; i++) {
    const current = await mustRead(s.vault, name, "note");
    if (base != null && base !== current.base) throw new Conflict(current.base, current.text);
    const text = edit(current.text);
    if (text === current.text) return null;
    try {
      const after = await s.vault.write(name, "note", text, current.base);
      return { name, was: current.text, base: after.base };
    } catch (e) {
      if (!(e instanceof Conflict) || base != null) throw e;
    }
  }
  throw err(409, `\`${name}\` kept changing underneath the conversion; try again`);
}

/**
 * The sub-tasks of the task `name`, numbered `self`, made the project `called`'s tasks — each written
 * under its own sha1 — and the ones that kept changing.
 */
async function adopt(s: Session, tree: Tree, name: string, self: number, called: string) {
  const files: Turned[] = [];
  const missed: string[] = [];
  const subs = Object.entries(tree.tasks)
    .filter(([n, t]) => n !== name && t.parent === self)
    .map(([n]) => n)
    .sort();
  for (const sub of subs) {
    try {
      const done = await writeOver(s, sub, (t) => (taskOf(t)?.parent === self ? adoptedBy(t, called) : t));
      if (done) files.push(done);
    } catch (e) {
      if (!(e instanceof Http)) throw e;
      /* A sub-task gone since the listing has nothing left to adopt. */
      if (e.status !== 404) missed.push(sub);
    }
  }
  return { files, missed };
}

/** What the note is now, as the answer says it. */
function kinds(text: string) {
  return {
    task: indexedTask(text, Date.now()) ?? null,
    event: eventOf(text) ?? null,
    project: projectOf(text) ?? null,
    joins: joinOf(text) ?? null,
  };
}

/**
 * `lines` with the `key: value` line at `at` (0-based) written with its value in quotes, when that
 * makes the whole block read — `title: Budget: Q1`, a colon in a value — or `undefined`.
 */
function quoted(lines: string[], at: number): string | undefined {
  const m = /^([^\s:#'"][^:#]*?):[ \t]+(.*\S)$/.exec(lines[at]!.trim());
  if (!m || /^["'[{|>]/.test(m[2]!)) return undefined;
  const fix = `${m[1]}: "${m[2]!.replace(/["\\]/g, "\\$&")}"`;
  const fixed = lines.map((l, i) => (i === at ? l.replace(lines[at]!.trim(), fix) : l)).join("\n");
  return parseDocument(fixed, QUIET).errors.length ? undefined : fix;
}

/**
 * The refusal for `text` when what a conversion would write does not read as the kind asked for
 * (#815), in words a person can act on: where YAML stops reading the frontmatter, and — when quoting
 * a value is the fix — that line as it would read.
 */
function notTaken(text: string): never {
  const front = readFront(text);
  if (!front.block || front.data !== undefined)
    throw err(400, `it would still be ${TURN_LABEL[kindNow(text)]}: nothing was written`, { code: "turn-not-taken" });
  const lines = front.block[1]!.split(/\r?\n/);
  const at = (parseDocument(lines.join("\n"), QUIET).errors[0]?.linePos?.[0].line ?? 0) - 1;
  const line = lines[at]?.trim();
  const code = { code: "properties-unreadable" };
  /* Short, the fix first: the notice is one line (DESIGN.md, *Toast*). The file's first line is the `---`. */
  if (!line) throw err(400, "its properties do not read. Fix the lines between the two --- at the top of the file.", code);
  const fix = quoted(lines, at);
  if (fix) throw err(400, `its properties do not read at line ${at + 2}. Write it “${fix}”.`, code);
  throw err(400, `its properties do not read at line ${at + 2}, “${line}”. Fix that line in the file.`, code);
}

/** A task just made, planned for `week` (#729): Inbox and Backlog are not decided, so it is in Todo. */
function intoWeek(text: string, week: string, weekStart: number): string {
  const task = taskOf(text)!;
  const undecided = task.state === "inbox" || task.state === "backlog";
  return withTask(text, { ...planChangeFor(task, { week }, weekStart), ...(undecided ? { state: "todo" as const } : {}) });
}

/** Turn `name` into `to`, and a task made a project's sub-tasks into its tasks. */
async function turn(s: Session, name: string, to: TurnKind, base?: string | null, week?: string) {
  if (week && to !== "task") throw err(400, "expected `to`: `task` when `week` is sent");
  const before = await mustRead(s.vault, name, "note");
  const from = kindNow(before.text);
  const tree = await s.vault.tree();
  /* Two projects cannot have one name (#719): a project is called its title, else its file's name. */
  if (to === "project" && from !== "project") refuseClash(tree, projectName(tree, name), name);
  const ctx: TurnContext = { now: Date.now(), zone: zoneOf(s), weekStart: planNow(s).weekStart };
  /* Minted once, outside the retries, and only for a task that has no number: a recomputed edit reuses it. */
  const highest = highestIn(tree.tasks);
  let number: number | undefined;
  const numbered = (t: string): string => {
    const made = turnInto(t, to, ctx);
    /* Held to the kind asked for before anything is written (#815): a `kind:` line nothing reads is no conversion. */
    if (kindNow(made) !== to) notTaken(t);
    const out = week ? intoWeek(made, week, ctx.weekStart) : made;
    const task = taskOf(out);
    return task && task.number === undefined ? withTask(out, { number: (number ??= mintSync(s, highest)) }) : out;
  };
  const own = await writeOver(s, name, numbered, base);
  if (!own) return { name, from, to, ...kinds(before.text), files: [], missed: [] };

  /* A task that grew: its sub-tasks become the project's tasks, by a line, and none moves. */
  const self = from === "task" && to === "project" ? taskOf(own.was)?.number : undefined;
  const grown =
    self !== undefined && tasksByNumber(tree.tasks).get(self) === name
      ? await adopt(s, tree, name, self, projectName(tree, name))
      : { files: [], missed: [] };
  const text = (await mustRead(s.vault, name, "note")).text;
  return { name, from, to, ...kinds(text), files: [own, ...grown.files], missed: grown.missed };
}

export function turnRoutes(app: Hono, s: Session): void {
  app.post("/__board/turn", async (c) => {
    const body = await bodyAs(c, TurnBody);
    const name = typeof body.name === "string" ? body.name : "";
    if (!name) throw err(400, "expected `name`");
    return c.json(await turn(s, name, body.to, body.base, body.week));
  });
}
