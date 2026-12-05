/**
 * A task's number (#716, T2.1): one count for the vault, kept in `.anydag/tasks.json`, minted only
 * when something becomes a task, never given twice — not to two writers at once, not after the task
 * that had it is trashed — and never written by opening the vault.
 */
import "./sqlite-shim";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { mergeContent } from "../../server/sync/merge";
import { type CountStore, CountRefused, keepCounted, lastOf, mintNumbers, TASKS_FILE } from "../../server/tasknumber";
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

const countFile = () => path.join(env.root, ".anydag", "tasks.json");
const last = () => lastOf(fs.existsSync(countFile()) ? fs.readFileSync(countFile(), "utf8") : null);
const task = (state = "todo") => `---\nkind: task\nstate: ${state}\n---\n`;

/** Every file under the vault, with its bytes: what "writes nothing" is held to. */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = path.join(dir, e.name);
      if (e.isDirectory()) walk(at);
      else out[path.relative(root, at)] = fs.readFileSync(at, "base64");
    }
  };
  walk(root);
  return out;
}

describe("the count", () => {
  /** A store in memory, with the hook a racing writer needs. */
  function memory(start: string | null = null) {
    let bytes: Buffer | null = start === null ? null : Buffer.from(start);
    let before: (() => void) | null = null;
    const store: CountStore & { text(): string | null; between(f: () => void): void } = {
      readRaw: () => bytes,
      writeRawIf(_rel, next, expect) {
        const f = before;
        before = null;
        f?.();
        const sha = bytes ? createHash("sha1").update(bytes).digest("hex") : null;
        if (sha !== expect) return false;
        bytes = Buffer.from(next);
        return true;
      },
      text: () => bytes?.toString("utf8") ?? null,
      between: (f) => {
        before = f;
      },
    };
    return store;
  }

  it("starts at one, counts up, and never goes below a number a task carries", () => {
    const s = memory();
    expect(mintNumbers(s, 0)).toEqual([1]);
    expect(mintNumbers(s, 0, 2)).toEqual([2, 3]);
    expect(mintNumbers(s, 40)).toEqual([41]);
    expect(mintNumbers(s, 2)).toEqual([42]);
    expect(JSON.parse(s.text()!)).toEqual({ last: 42 });
  });

  it("keeps the file's other keys, and puts right a file somebody broke", () => {
    const s = memory('{"last": 5, "later": {"x": 1}}');
    mintNumbers(s, 0);
    expect(JSON.parse(s.text()!)).toEqual({ last: 6, later: { x: 1 } });
    const broken = memory("{not json");
    expect(mintNumbers(broken, 3)).toEqual([4]);
    expect(lastOf('{"last": -2}')).toBe(0);
    expect(lastOf('{"last": 2.5}')).toBe(0);
    expect(lastOf("[7]")).toBe(0);
  });

  it("starts again when another writer changed the file between its read and its write", () => {
    const s = memory('{"last": 9}');
    /* The other writer takes 10 while this one is between reading 9 and writing 10. */
    s.between(() => {
      expect(mintNumbers(s, 0)).toEqual([10]);
    });
    expect(mintNumbers(s, 0)).toEqual([11]);
    expect(lastOf(s.text())).toBe(11);
  });

  it("refuses, rather than guess, when the file never holds still", () => {
    const s = memory('{"last": 1}');
    const restless: CountStore = { readRaw: s.readRaw, writeRawIf: () => false };
    expect(() => mintNumbers(restless, 0)).toThrow(CountRefused);
  });

  it("is kept above a number about to leave the vault, and writes nothing when it is already", () => {
    const s = memory('{"last": 3}');
    keepCounted(s, [2, 0]);
    expect(s.text()).toBe('{"last": 3}');
    keepCounted(s, [12]);
    expect(lastOf(s.text())).toBe(12);
    const none = memory();
    keepCounted(none, [0]);
    expect(none.text()).toBeNull();
  });

  it("merges two devices' counts by keeping the larger", () => {
    const bytes = (s: string) => new Uint8Array(Buffer.from(s));
    const got = mergeContent(TASKS_FILE, bytes('{"last": 4}'), bytes('{"last": 9}'), bytes('{"last": 6, "x": 1}'));
    expect("merged" in got && JSON.parse(Buffer.from(got.merged).toString("utf8"))).toEqual({ last: 9, x: 1 });
  });
});

describe("opening a vault", () => {
  it("writes no byte, numbers no task and makes no count, however many tasks it holds", async () => {
    write(env.root, "a.md", task());
    write(env.root, "b.md", "---\nkind: task\nnumber: 4\n---\n");
    write(env.root, "old.md", "---\nstatus: todo\nstart: 2026-10-12\n---\n");
    const before = snapshot(env.root);
    const list = await get("/__board/list");
    await get("/__board/index");
    await get("/__board/get?kind=note&name=a");
    expect(Object.keys(list.tasks).sort()).toEqual(["a", "b"]);
    expect(list.tasks.a.number).toBeUndefined();
    expect(list.tasks.b.number).toBe(4);
    /* A task written before #716 is the event its `start:` makes it — and is not rewritten. */
    expect(list.events.old).toEqual({ start: "2026-10-12" });
    expect(snapshot(env.root)).toEqual(before);
    expect(fs.existsSync(countFile())).toBe(false);
  });
});

describe("POST /__board/create", () => {
  it("gives a new task the next number, in the same write, and a plain note none", async () => {
    const a = await json("/__board/create", { name: "Tasks/a", kind: "note", text: task() });
    const b = await json("/__board/create", { name: "Tasks/b", kind: "note", text: task("inbox") });
    const plain = await json("/__board/create", { name: "plain", kind: "note", text: "# Plain\n" });
    expect(a.text).toContain("\nkind: task\nnumber: 1\nstate: todo\n");
    expect(b.text).toContain("\nnumber: 2\n");
    expect(plain.text).not.toContain("number:");
    expect(last()).toBe(2);
    /* Into the folder asked for, which is made by the first task in it. */
    expect(fs.existsSync(path.join(env.root, "Tasks", "a.md"))).toBe(true);
  });

  it("gives a task made with a number of its own a new one", async () => {
    write(env.root, "kept.md", "---\nkind: task\nnumber: 30\n---\n");
    const made = await json("/__board/create", { name: "copy", kind: "note", text: "---\nkind: task\nnumber: 30\n---\n" });
    expect(made.text).toContain("\nnumber: 31\n");
  });

  it("gives two tasks made at once two numbers", async () => {
    const made = await Promise.all(
      Array.from({ length: 12 }, (_, i) => json("/__board/create", { name: `t${i}`, kind: "note", text: task() })),
    );
    const numbers = made.map((m) => Number(/\nnumber: (\d+)\n/.exec(m.text)![1])).sort((x, y) => x - y);
    expect(numbers).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(last()).toBe(12);
  });
});

describe("a number is never given twice", () => {
  it("after its task is trashed", async () => {
    await json("/__board/create", { name: "a", kind: "note", text: task() });
    await json("/__board/create", { name: "b", kind: "note", text: task() });
    await json("/__board/delete", { name: "b", kind: "note" });
    const c = await json("/__board/create", { name: "c", kind: "note", text: task() });
    expect(c.text).toContain("\nnumber: 3\n");
  });

  it("after a task numbered by hand above the count is trashed", async () => {
    write(env.root, "hand.md", "---\nkind: task\nnumber: 50\n---\n");
    await json("/__board/delete", { name: "hand", kind: "note" });
    expect(last()).toBe(50);
    const next = await json("/__board/create", { name: "n", kind: "note", text: task() });
    expect(next.text).toContain("\nnumber: 51\n");
  });

  it("to a copy, which is a new task", async () => {
    await json("/__board/create", { name: "a", kind: "note", text: task() });
    const copy = await json("/__board/duplicate", { name: "a", kind: "note", to: "a copy" });
    expect(readText(env.root, `${copy.name}.md`)).toContain("\nnumber: 2\n");
    expect(readText(env.root, "a.md")).toContain("\nnumber: 1\n");
  });

  it("to a page and an agent asking at once", async () => {
    const asked = await Promise.all([
      json("/__board/task/number", {}),
      json("/__board/create", { name: "x", kind: "note", text: task() }),
      json("/__board/task/number", {}),
    ]);
    const numbers = [asked[0].number, Number(/\nnumber: (\d+)\n/.exec(asked[1].text)![1]), asked[2].number];
    expect(new Set(numbers).size).toBe(3);
    expect(Math.max(...numbers)).toBe(last());
  });
});

describe("POST /__board/task", () => {
  it("makes a note a task in Inbox with the next number, and a note again with only the kind line gone", async () => {
    write(env.root, "n.md", "---\ntitle: N\n---\nbody\n");
    const made = await json("/__board/task", { name: "n", kind: "task" });
    expect(made.task).toMatchObject({ state: "inbox", number: 1 });
    expect(readText(env.root, "n.md")).toBe("---\ntitle: N\nkind: task\nnumber: 1\nstate: inbox\n---\nbody\n");
    await json("/__board/task", { name: "n", state: "in-review" });
    const note = await json("/__board/task", { name: "n", kind: null });
    expect(note.task).toBeNull();
    /* The state's change left its line in the log (#717), and taking the kind out leaves the log too. */
    expect(readText(env.root, "n.md")).toMatch(
      /^---\ntitle: N\nnumber: 1\nstate: in-review\n---\nbody\n\n## Log\n- \d{4}-\d{2}-\d{2} \d{2}:\d{2} {2}Inbox to In review\n$/,
    );
    /* Back again: the same number and the state it had, and no second number spent. */
    const again = await json("/__board/task", { name: "n", kind: "task" });
    expect(again.task).toMatchObject({ state: "in-review", number: 1 });
    expect(last()).toBe(1);
  });

  it("sets each of the seven states, and who it is handed to", async () => {
    await json("/__board/create", { name: "t", kind: "note", text: task() });
    for (const state of ["inbox", "backlog", "todo", "in-progress", "in-review", "done", "cancelled"]) {
      expect((await json("/__board/task", { name: "t", state })).task.state).toBe(state);
      expect((await get("/__board/list")).tasks.t.state).toBe(state);
    }
    expect((await json("/__board/task", { name: "t", who: "claude-code" })).task.who).toBe("claude-code");
    expect((await json("/__board/task", { name: "t", who: null })).task.who).toBeUndefined();
  });

  it("makes a plain note a task when given a state, and refuses any other field on one", async () => {
    write(env.root, "p.md", "# P\n");
    expect((await post("/__board/task", { name: "p", due: "2026-10-03" })).status).toBe(400);
    expect(readText(env.root, "p.md")).toBe("# P\n");
    expect((await json("/__board/task", { name: "p", state: "todo" })).task).toMatchObject({ state: "todo", number: 1 });
    expect((await post("/__board/task", { name: "p", state: "doing" })).status).toBe(400);
  });

  it("numbers a task that had none on its first change, and an old status note is left as it was", async () => {
    write(env.root, "hand.md", "---\nkind: task\nstate: todo\n---\n");
    write(env.root, "old.md", "---\nstatus: todo\n---\n");
    expect((await json("/__board/task", { name: "hand", due: "2026-10-03" })).task).toMatchObject({
      number: 1,
      due: "2026-10-03",
    });
    expect(readText(env.root, "old.md")).toBe("---\nstatus: todo\n---\n");
  });
});
