/**
 * A task handed over (#733, decisions T1.2 and T6.2): `POST /__board/task/take` — an agent takes a
 * task — `POST /__board/task/back` — it is handed back to the person, In review — and
 * `POST /__board/task/hand` — the person hands it to the app's own Assistant, which works it in a
 * chat tied to the task. The writes are `server/handoff.ts`'s and the lines `src/note/handoff.ts`'s,
 * so an agent through MCP and the Assistant in the app leave the file reading the same.
 */

import type { Hono } from "hono";

import type { Assistant } from "../chat/live";
import type { Session } from "../context";
import { giveBack, takeTask } from "../handoff";
import { bodyAs } from "../http";
import { TaskBackBody, TaskHandBody, TaskTakeBody } from "../schema/handoff";

export function handoffRoutes(app: Hono, s: Session, a: Assistant): void {
  app.post("/__board/task/take", async (c) => {
    const body = await bodyAs(c, TaskTakeBody);
    return c.json(await takeTask(s, String(body.name ?? ""), body.who, { text: body.text, base: body.base }));
  });

  app.post("/__board/task/back", async (c) => {
    const body = await bodyAs(c, TaskBackBody);
    const name = String(body.name ?? "");
    const back = await giveBack(s, name, { text: body.text, base: body.base });
    /* Taken back from the Assistant mid-work: the turn working it stops. The task is back already,
       so the turn's end finds it handed to nobody and writes nothing more. */
    await a.released(s.vault.id, name);
    return c.json(back);
  });

  app.post("/__board/task/hand", async (c) => {
    const body = await bodyAs(c, TaskHandBody);
    return c.json(
      await a.handTask(String(body.name ?? ""), {
        text: body.text,
        base: body.base,
        provider: body.provider,
        model: typeof body.model === "string" && body.model ? body.model : undefined,
        effort: body.effort === null ? null : typeof body.effort === "string" ? body.effort : undefined,
      }),
    );
  });
}
