/**
 * A task's two relations through the local server (#718): `POST /__board/task/parent` and
 * `/__board/task/blocked-by`. Each writes one line of the task asked about and nothing else — a
 * parent's count and a row's *Blocked by* are worked out from the listing — and a loop through a
 * chain of any length is refused in words.
 */
import "./sqlite-shim";
import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { makeEnv, readText, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  env = makeEnv();
  app = createApp({ session: new Session(env.home, env.vault, "test"), token: "t", page: null });
});
afterEach(async () => {
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
const get = async (at: string) => (await app.request(url(at), { headers })).json() as Promise<any>;
const post = (at: string, body: unknown) => app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) });
const json = async (at: string, body: unknown) => {
  const res = await post(at, body);
  expect(res.status, await res.clone().text()).toBe(200);
  return res.json() as Promise<any>;
};
const refused = async (at: string, body: unknown) => {
  const res = await post(at, body);
  expect(res.status).toBe(400);
  return res.json() as Promise<{ error: string; code?: string }>;
};

/** A task file numbered `n`, with any more frontmatter lines. */
const task = (name: string, n: number, more = "") =>
  write(env.root, `${name}.md`, `---\nkind: task\nnumber: ${n}\nstate: todo\n${more}---\n`);
const text = (name: string) => readText(env.root, `${name}.md`);

describe("POST /__board/task/parent", () => {
  it("writes the parent's number on the sub-task and nothing on the parent", async () => {
    task("p", 31);
    task("s", 32);
    const before = text("p");
    const got = await json("/__board/task/parent", { name: "s", parent: "#31" });
    expect(got.task).toMatchObject({ number: 32, parent: 31 });
    expect(text("s")).toBe("---\nkind: task\nnumber: 32\nstate: todo\nparent: 31\n---\n");
    expect(text("p")).toBe(before);
    const list = await get("/__board/list");
    expect(list.tasks.s.parent).toBe(31);
    expect(list.tasks.p.parent).toBeUndefined();
  });

  it("takes the line out with null", async () => {
    task("p", 31);
    task("s", 32, "parent: 31\n");
    await json("/__board/task/parent", { name: "s", parent: null });
    expect(text("s")).not.toContain("parent:");
  });

  it("refuses a task as its own parent, directly, two steps away and through a long chain", async () => {
    task("t1", 1, "parent: 2\n");
    task("t2", 2, "parent: 3\n");
    task("t3", 3, "parent: 4\n");
    task("t4", 4);
    expect(await refused("/__board/task/parent", { name: "t4", parent: 4 })).toEqual({
      error: "#4 cannot be a sub-task of itself.",
      code: "cycle",
    });
    expect((await refused("/__board/task/parent", { name: "t3", parent: 2 })).error).toBe(
      "#3 cannot be a sub-task of #2: #2 is a sub-task of #3.",
    );
    expect((await refused("/__board/task/parent", { name: "t4", parent: 1 })).error).toBe(
      "#4 cannot be a sub-task of #1: #1 is a sub-task of #2, which is a sub-task of #3, which is a sub-task of #4.",
    );
    expect(text("t4")).not.toContain("parent:");
  });

  it("refuses a number no task carries, and a note that is not a task", async () => {
    task("t", 1);
    write(env.root, "plain.md", "---\ntitle: Plain\n---\n");
    expect(await refused("/__board/task/parent", { name: "t", parent: 9 })).toEqual({
      error: "No task is #9 in this vault.",
      code: "no-task",
    });
    expect((await refused("/__board/task/parent", { name: "plain", parent: 1 })).error).toContain("is not a task");
    expect((await refused("/__board/task/parent", { name: "t", parent: "soon" })).error).toContain("is not a task's number");
  });

  it("gives a task with no number one in the same write", async () => {
    task("p", 5);
    write(env.root, "s.md", "---\nkind: task\nstate: todo\n---\n");
    const got = await json("/__board/task/parent", { name: "s", parent: 5 });
    expect(got.task).toMatchObject({ number: 6, parent: 5 });
    expect(text("s")).toBe("---\nkind: task\nnumber: 6\nstate: todo\nparent: 5\n---\n");
  });
});

describe("POST /__board/task/blocked-by", () => {
  it("writes the blocker's number, and refuses a loop through any chain", async () => {
    task("a", 1);
    task("b", 2, "blocked-by: 1\n");
    await json("/__board/task/blocked-by", { name: "a", by: null });
    expect(await refused("/__board/task/blocked-by", { name: "a", by: 2 })).toEqual({
      error: "#1 cannot be blocked by #2: #2 is blocked by #1.",
      code: "cycle",
    });
    expect(await refused("/__board/task/blocked-by", { name: "a", by: 1 })).toMatchObject({ code: "cycle" });
    task("c", 3);
    expect((await json("/__board/task/blocked-by", { name: "c", by: 2 })).task.blockedBy).toBe(2);
  });

  it("writes nothing to the blocked task when its blocker finishes", async () => {
    task("a", 1);
    task("b", 2, "blocked-by: 1\n");
    const before = text("b");
    await json("/__board/task", { name: "a", state: "done" });
    expect(text("b")).toBe(before);
  });
});

describe("reading", () => {
  it("lists the two lines and writes no byte of the vault", async () => {
    task("p", 31);
    task("s", 32, "parent: 31\nblocked-by: 31\n");
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const at = path.join(dir, e.name);
        return e.isDirectory() ? walk(at) : [`${at}:${fs.readFileSync(at, "base64")}`];
      });
    const before = walk(env.root);
    const list = await get("/__board/list");
    expect(list.tasks.s).toMatchObject({ parent: 31, blockedBy: 31 });
    expect(walk(env.root)).toEqual(before);
  });
});

/**
 * Two writers at once — the page and an agent, two agents, two tabs (#820, F-04): each write alone
 * closes no loop, so only the walk and the write as one step refuses the second. Fired together,
 * many times, in a vault watched or not (`ANYDAG_TEST_WATCH`).
 */
describe("two writes at once", () => {
  /** Wait until the listing has every one of `names` numbered, as a watched vault lists a moment later. */
  const listed = async (...names: string[]) => {
    for (let i = 0; i < 100; i++) {
      const tasks = (await get("/__board/list")).tasks ?? {};
      if (names.every((n) => tasks[n]?.number)) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`never listed: ${names.join(", ")}`);
  };
  const ROUNDS = 25;

  for (const [path, key, line] of [
    ["/__board/task/parent", "parent", "parent:"],
    ["/__board/task/blocked-by", "by", "blocked-by:"],
  ] as const) {
    it(`${path}: of two that close a loop between them, one is written and one refused as a cycle`, async () => {
      task("a", 1);
      task("b", 2);
      await listed("a", "b");
      for (let round = 0; round < ROUNDS; round++) {
        const answers = await Promise.all([post(path, { name: "a", [key]: 2 }), post(path, { name: "b", [key]: 1 })]);
        expect(answers.map((r) => r.status).sort()).toEqual([200, 400]);
        const no = answers.find((r) => r.status === 400)!;
        expect(((await no.json()) as { code?: string }).code).toBe("cycle");
        expect([text("a").includes(line), text("b").includes(line)].filter(Boolean)).toHaveLength(1);
        await Promise.all([json(path, { name: "a", [key]: null }), json(path, { name: "b", [key]: null })]);
      }
    });
  }

  it("of three that close a loop of three, the last to land is refused", async () => {
    task("a", 1);
    task("b", 2);
    task("c", 3);
    await listed("a", "b", "c");
    for (let round = 0; round < ROUNDS; round++) {
      const answers = await Promise.all([
        post("/__board/task/parent", { name: "a", parent: 2 }),
        post("/__board/task/parent", { name: "b", parent: 3 }),
        post("/__board/task/parent", { name: "c", parent: 1 }),
      ]);
      expect(answers.map((r) => r.status).sort()).toEqual([200, 200, 400]);
      for (const n of ["a", "b", "c"]) await json("/__board/task/parent", { name: n, parent: null });
    }
  });

  it("a refused write does not hold up the next", async () => {
    task("a", 1);
    task("b", 2);
    await listed("a", "b");
    const [no, yes] = await Promise.all([
      post("/__board/task/parent", { name: "a", parent: 99 }),
      post("/__board/task/parent", { name: "a", parent: 2 }),
    ]);
    expect(no.status).toBe(400);
    expect(yes.status).toBe(200);
    expect(text("a")).toContain("parent: 2");
  });
});
