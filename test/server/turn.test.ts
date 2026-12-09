/**
 * *Turn into* through the local server (#721): `POST /__board/turn`. Only the kind changes, the
 * number is the vault's, a stale `base` is a 409, a task made a project takes its sub-tasks, and what
 * it answers is enough to undo every file it wrote with `/__board/put`.
 */
import "./sqlite-shim";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { writePrefs } from "../../server/routes/prefs";
import { makeEnv, readText, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let app: ReturnType<typeof createApp>;
let session: Session;

beforeEach(() => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  app = createApp({ session, token: "t", page: null });
});
afterEach(async () => {
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
const get = async (at: string) => (await app.request(url(at), { headers })).json() as Promise<any>;
const post = (at: string, body: unknown) => app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) });
const turn = async (body: unknown) => {
  const res = await post("/__board/turn", body);
  expect(res.status, await res.clone().text()).toBe(200);
  return res.json() as Promise<any>;
};
const text = (name: string) => readText(env.root, `${name}.md`);

const TASK =
  "---\ntitle: Interview customers\nkind: task\nnumber: 31\nstate: in-progress\npriority: high\nweek: 2026-W49\nday: 2026-12-03\n---\nFive calls.\n";

describe("POST /__board/turn", () => {
  it("makes a note a task in a week, in Todo and in one write, which its answer undoes (#729)", async () => {
    write(env.root, "n.md", "# Ship it\n");
    const got = await turn({ name: "n", to: "task", week: "2026-W49" });
    expect(got.task).toMatchObject({ state: "todo", week: "2026-W49", number: 1 });
    expect(got.files).toHaveLength(1);
    expect(got.files[0].was).toBe("# Ship it\n");
  });

  it("refuses a week that does not read, or one sent with another kind (#729)", async () => {
    write(env.root, "n.md", "# Ship it\n");
    expect((await post("/__board/turn", { name: "n", to: "task", week: "soon" })).status).toBe(400);
    expect((await post("/__board/turn", { name: "n", to: "event", week: "2026-W49" })).status).toBe(400);
    expect(text("n")).toBe("# Ship it\n");
  });

  it("turns a task into a note and back to the same bytes, with the same number", async () => {
    write(env.root, "t.md", TASK);
    const there = await turn({ name: "t", to: "note" });
    expect(there).toMatchObject({ from: "task", to: "note", task: null, missed: [] });
    expect(text("t")).toBe(TASK.replace("kind: task\n", ""));
    await turn({ name: "t", to: "task" });
    expect(text("t")).toBe(TASK);
    expect((await get("/__board/list")).tasks.t.number).toBe(31);
  });

  it("gives a note that was never a task the vault's next number, and keeps it as a note again", async () => {
    write(env.root, "other.md", "---\nkind: task\nnumber: 7\nstate: todo\n---\n");
    write(env.root, "n.md", "---\ntitle: Plain\n---\nBody.\n");
    const got = await turn({ name: "n", to: "task" });
    expect(got.task).toMatchObject({ number: 8, state: "inbox" });
    expect(text("n")).toBe("---\ntitle: Plain\nkind: task\nnumber: 8\nstate: inbox\n---\nBody.\n");
    await turn({ name: "n", to: "note" });
    expect(text("n")).toBe("---\ntitle: Plain\nnumber: 8\nstate: inbox\n---\nBody.\n");
  });

  it("makes a task with a day an event on that day, and the event a task with that day", async () => {
    writePrefs(session, "app", { "dag:time-zone": "UTC" });
    write(env.root, "t.md", TASK);
    const got = await turn({ name: "t", to: "event" });
    expect(got.event.start).toMatch(/^2026-12-03T\d{2}:00\+00:00$/);
    expect(got.from).toBe("task");
    write(env.root, "e.md", "---\nkind: event\nstart: 2026-12-10T14:00Z\nend: 2026-12-10T15:00Z\n---\n");
    const back = await turn({ name: "e", to: "task" });
    expect(back.task).toMatchObject({ state: "todo", day: "2026-12-10", week: "2026-W50" });
    expect(back.task.number).toBeGreaterThan(0);
  });

  it("makes a task with two sub-tasks a project with two tasks, and no file moves", async () => {
    write(env.root, "Tasks/grow.md", "---\ntitle: Launch\nkind: task\nnumber: 1\nstate: todo\n---\n");
    write(env.root, "a/one.md", "---\ntitle: One\nkind: task\nnumber: 2\nstate: todo\nparent: 1\n---\n");
    write(env.root, "b/two.md", "---\ntitle: Two\nkind: task\nnumber: 3\nstate: done\nparent: 1\n---\n");
    write(env.root, "c/three.md", "---\ntitle: Three\nkind: task\nnumber: 4\nstate: todo\nparent: 2\n---\n");
    const got = await turn({ name: "Tasks/grow", to: "project" });
    expect(got.files.map((f: any) => f.name)).toEqual(["Tasks/grow", "a/one", "b/two"]);
    expect(text("a/one")).toBe("---\ntitle: One\nkind: task\nnumber: 2\nstate: todo\nproject: Launch\n---\n");
    expect(text("b/two")).toBe("---\ntitle: Two\nkind: task\nnumber: 3\nstate: done\nproject: Launch\n---\n");
    /* A sub-task of a sub-task is still that sub-task's. */
    expect(text("c/three")).toContain("parent: 2\n");
    const project = await get(`/__board/project?name=${encodeURIComponent("Tasks/grow")}`);
    expect(project.tasks.map((t: any) => t.name)).toEqual(["a/one", "b/two"]);
    expect(project.progress).toMatchObject({ total: 2, done: 1 });
  });

  it("answers what undoes every file it wrote, as one step, under each file's sha1", async () => {
    write(env.root, "Tasks/grow.md", "---\ntitle: Launch\nkind: task\nnumber: 1\nstate: todo\n---\n");
    write(env.root, "one.md", "---\ntitle: One\nkind: task\nnumber: 2\nstate: todo\nparent: 1\n---\n");
    const before = { grow: text("Tasks/grow"), one: text("one") };
    const got = await turn({ name: "Tasks/grow", to: "project" });
    for (const f of [...got.files].reverse()) {
      const res = await app.request(url(`/__board/put?name=${encodeURIComponent(f.name)}&kind=note`), {
        method: "POST",
        headers,
        body: JSON.stringify({ text: f.was, base: f.base }),
      });
      expect(res.status).toBe(200);
    }
    expect(text("Tasks/grow")).toBe(before.grow);
    expect(text("one")).toBe(before.one);
  });

  it("refuses a stale base with the text that won, and writes nothing", async () => {
    write(env.root, "t.md", TASK);
    const res = await post("/__board/turn", { name: "t", to: "note", base: "0".repeat(40) });
    expect(res.status).toBe(409);
    expect((await res.json()).text).toBe(TASK);
    expect(text("t")).toBe(TASK);
    const { base } = await get("/__board/get?kind=note&name=t");
    await turn({ name: "t", to: "note", base });
    expect(text("t")).not.toContain("kind:");
  });

  it("refuses a project's name another project has, and an unknown kind", async () => {
    write(env.root, "p.md", "---\ntitle: Launch\nkind: project\nstate: active\n---\n");
    write(env.root, "n.md", "---\ntitle: Launch\n---\n");
    const clash = await post("/__board/turn", { name: "n", to: "project" });
    expect(clash.status).toBe(400);
    expect((await clash.json()).code).toBe("project-name-taken");
    expect((await post("/__board/turn", { name: "n", to: "chore" })).status).toBe(400);
    expect((await post("/__board/turn", { name: "missing", to: "task" })).status).toBe(404);
  });

  it("refuses a note whose properties do not read, for a task, an event and a project, and writes nothing (#815)", async () => {
    const BROKEN = "---\ntitle: Budget: Q1\n---\nNumbers for the first quarter.\n";
    write(env.root, "Budget Q1.md", BROKEN);
    for (const to of ["task", "event", "project"]) {
      const res = await post("/__board/turn", { name: "Budget Q1", to });
      expect(res.status, to).toBe(400);
      const got = await res.json();
      expect(got.code).toBe("properties-unreadable");
      expect(got.error).toBe('its properties do not read at line 2. Write it “title: "Budget: Q1"”.');
      expect(text("Budget Q1"), to).toBe(BROKEN);
    }
    /* Dropped on This week, the same refusal, and still no write. */
    const week = await post("/__board/turn", { name: "Budget Q1", to: "task", week: "2026-W49" });
    expect(week.status).toBe(400);
    expect((await week.json()).code).toBe("properties-unreadable");
    expect(text("Budget Q1")).toBe(BROKEN);
    /* No number was minted for it. */
    write(env.root, "n.md", "# Plain\n");
    expect((await turn({ name: "n", to: "task" })).task.number).toBe(1);
    /* Turned into a note it is one already: nothing to refuse, nothing written. */
    expect(await turn({ name: "Budget Q1", to: "note" })).toMatchObject({ files: [], from: "note" });
    /* Fixed as the words say, it turns. */
    write(env.root, "Budget Q1.md", BROKEN.replace("Budget: Q1", '"Budget: Q1"'));
    expect((await turn({ name: "Budget Q1", to: "task" })).task).toMatchObject({ state: "inbox", number: 2 });
  });

  it("says where YAML stops reading, and to fix it, when quoting a value would not do (#815)", async () => {
    const BROKEN = "---\ntags: [a, b\nstate: todo\n---\n";
    write(env.root, "n.md", BROKEN);
    const res = await post("/__board/turn", { name: "n", to: "project" });
    expect(res.status).toBe(400);
    const got = await res.json();
    expect(got.code).toBe("properties-unreadable");
    expect(got.error).toBe("its properties do not read at line 3, “state: todo”. Fix that line in the file.");
    expect(text("n")).toBe(BROKEN);
  });

  it("writes nothing for a note that is that kind already", async () => {
    write(env.root, "t.md", TASK);
    expect(await turn({ name: "t", to: "task" })).toMatchObject({ files: [], from: "task", to: "task" });
    expect(text("t")).toBe(TASK);
  });

  it("keeps a CRLF file's lines apart from the kind, and writes it canonical", async () => {
    write(env.root, "t.md", `﻿${TASK.replace(/\n/g, "\r\n")}`);
    await turn({ name: "t", to: "note" });
    expect(text("t")).toBe(TASK.replace("kind: task\n", ""));
  });
});
