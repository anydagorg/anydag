/**
 * A task's two relations (#718, T2.4): `POST /__board/task/parent` makes it a sub-task of another
 * task, and `POST /__board/task/blocked-by` says which task it waits on — each the other task's
 * number, one line of the frontmatter, and `null` to take it out.
 *
 * **A loop is refused, in words.** A task cannot be its own parent or its own blocker, directly or
 * through a chain of any length: the walk is `cycleThrough` (`src/note/relations.ts`), over the
 * files of the tasks on the chain, and the refusal names the chain. Nothing here is written to any task but the one
 * asked about: a parent's count and a row's *Blocked by* are worked out from the listing, never kept.
 *
 * **Two writes at once cannot close a loop between them** (#820). Each alone is no loop — #1 under #2,
 * #2 under #1 — so the walk and the write are one step: the relation writes of a vault run one after
 * the other (`inTurn`), and the walk reads each task on the chain from its file, not from a listing
 * that a watched vault brings up to date only once the watcher hears the write before it.
 */

import type { Hono } from "hono";

import { cycleThrough, cycleWords, type Relation, tasksByNumber, withRelations } from "../../src/note/relations";
import { indexedTask, numberText, taskOf, withTask } from "../../src/note/task";
import type { Session } from "../context";
import { bodyAs, err, mustRead, recompute } from "../http";
import { TaskBlockedByBody, TaskParentBody } from "../schema/relations";
import { highestIn } from "../tasknumber";
import type { Vault } from "../vault";
import { mintSync } from "./docs";

/**
 * The last relation write of each vault, by its folder: the next one starts once it has settled.
 * Not a lock — nothing is held but a promise, and a write that throws settles it like one that
 * answers — and the entry goes when the last write of the vault does.
 */
const lastWrite = new Map<string, Promise<unknown>>();

/** Run `work` after every relation write of `vault` asked before it has settled. */
function inTurn<T>(vault: Vault, work: () => Promise<T>): Promise<T> {
  const before = lastWrite.get(vault.root) ?? Promise.resolve();
  const run = before.then(work, work);
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  lastWrite.set(vault.root, settled);
  void settled.then(() => {
    if (lastWrite.get(vault.root) === settled) lastWrite.delete(vault.root);
  });
  return run;
}

/**
 * What each task on the chain from `other` names by `relation` now, read from its file: the walk
 * `cycleThrough` takes, ahead of it, since it cannot wait for a read. It stops at `name` — the task
 * being changed, whose own line is the one being written — at a number no task carries, and at a
 * task met twice (a loop by hand that does not pass through `name`).
 */
async function chainFrom(
  s: Session,
  name: string,
  relation: Relation,
  other: number,
  byNumber: ReadonlyMap<number, string>,
): Promise<Map<number, number | undefined>> {
  const names = new Map<number, number | undefined>();
  for (let at: number | undefined = other; at !== undefined && !names.has(at); ) {
    const file = byNumber.get(at);
    if (file === undefined || file === name) break;
    let next: number | undefined;
    try {
      next = taskOf((await mustRead(s.vault, file, "note")).text)?.[relation];
    } catch {
      next = undefined; // gone since the listing: it names nothing now
    }
    names.set(at, next);
    at = next;
  }
  return names;
}

/**
 * Set `relation` of the task `name` to the task numbered `other`, or take it out (`null`). The task
 * is given the vault's next number when it has none, as any change to a task does: a relation names
 * a task by its number, and a task with none could not be named back.
 */
function relate(s: Session, name: string, relation: Relation, other: number | null) {
  return inTurn(s.vault, () => relateNow(s, name, relation, other));
}

async function relateNow(s: Session, name: string, relation: Relation, other: number | null) {
  const tasks = (await s.vault.tree()).tasks;
  const byNumber = tasksByNumber(tasks);
  const highest = highestIn(tasks);
  if (other !== null && byNumber.get(other) === undefined)
    throw err(400, `No task is ${numberText(other)} in this vault.`, { code: "no-task" });
  const names = other === null ? null : await chainFrom(s, name, relation, other, byNumber);
  /* Minted once, outside the retries, as `/__board/task` does. */
  let number: number | undefined;
  const text = await recompute(
    s.vault,
    name,
    "note",
    (t) => {
      const was = taskOf(t);
      if (!was) throw err(400, `\`${name}\` is not a task: make it one first`);
      let next = t;
      let self = was.number;
      if (self === undefined) {
        self = number ??= mintSync(s, highest);
        next = withTask(next, { number: self });
      }
      if (other !== null && names) {
        /* What each task on the way names now; this one's own line is the one being changed. */
        const chain = cycleThrough(self, other, (n) => names.get(n));
        if (chain) throw err(400, cycleWords(relation, self, chain), { code: "cycle" });
      }
      return withRelations(next, { [relation]: other });
    },
    "the task",
  );
  return { name, task: indexedTask(text, Date.now())! };
}

export function relationRoutes(app: Hono, s: Session): void {
  app.post("/__board/task/parent", async (c) => {
    const body = await bodyAs(c, TaskParentBody);
    return c.json(await relate(s, String(body.name ?? ""), "parent", body.parent));
  });
  app.post("/__board/task/blocked-by", async (c) => {
    const body = await bodyAs(c, TaskBlockedByBody);
    return c.json(await relate(s, String(body.name ?? ""), "blockedBy", body.by));
  });
}
