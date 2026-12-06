/**
 * J-CONVERT — *Turn into* through the route (`server/routes/turn.ts`): what `turnInto` alone cannot
 * make, the route refuses with nothing written, rather than saying it turned.
 */
import { afterEach, describe, expect, it } from "vitest";

import { server, type Server } from "./harness";

let s: Server | undefined;
afterEach(async () => {
  await s?.close();
  s = undefined;
});

describe("findings", () => {
  it("F-03 (#815) Turn into a task on a note whose frontmatter YAML does not read makes a task, or refuses", async () => {
    s = server();
    const note = "---\ntitle: Budget: Q1\n---\nNumbers.\n";
    s.write("Budget", note);
    for (const to of ["task", "event", "project"]) {
      const r = await s.post("/__board/turn", { name: "Budget", to });
      /* Refused since #815, with the line to fix; before it, 200 and a `kind:` line nothing reads. */
      expect({ to, status: r.status, text: s.text("Budget") }).toEqual({ to, status: 400, text: note });
    }
  });
});
