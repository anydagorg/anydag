/**
 * A task's two relations (#718, T2.4): `POST /__board/task/parent` makes it a sub-task of another
 * task, and `POST /__board/task/blocked-by` says which task it waits on — each the other task's
 * number, one line of the frontmatter, and `null` to take it out.
 *
 * **A loop is refused, in words.** A task cannot be its own parent or its own blocker, directly or
 * through a chain of any length: the walk is `cycleThrough` (`src/note/relations.ts`), over the
 * listing's tasks, and the refusal names the chain. Nothing here is written to any task but the one
 * asked about: a parent's count and a row's *Blocked by* are worked out from the listing, never kept.
 */

import type { Hono } from "hono";

import { cycleThrough, cycleWords, type Relation, tasksByNumber, withRelations } from "../../src/note/relations";
import { indexedTask, numberText, taskOf, withTask } from "../../src/note/task";
import type { Session } from "../context";
import { bodyAs, err, recompute } from "../http";
import { TaskBlockedByBody, TaskParentBody } from "../schema/relations";
import { highestIn } from "../tasknumber";
import { mintSync } from "./docs";

/**
 * Set `relation` of the task `name` to the task numbered `other`, or take it out (`null`). The task
 * is given the vault's next number when it has none, as any change to a task does: a relation names
 * a task by its number, and a task with none could not be named back.
 */
async function relate(s: Session, name: string, relation: Relation, other: number | null) {
  const tasks = (await s.vault.tree()).tasks;
  const byNumber = tasksByNumber(tasks);
  const highest = highestIn(tasks);
  if (other !== null && byNumber.get(other) === undefined)
    throw err(400, `No task is ${numberText(other)} in this vault.`, { code: "no-task" });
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
      if (other !== null) {
        /* What each task on the way names now; this one's own line is the one being changed. */
        const chain = cycleThrough(self, other, (n) => {
          const at = byNumber.get(n);
          return at === undefined || at === name ? undefined : tasks[at]?.[relation];
        });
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
