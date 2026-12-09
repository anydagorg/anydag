/**
 * Projects as a kind of their own (#719): make one, read it with its progress and its tasks, change
 * its lines, and rename it — the `project:` line of each of its tasks rewritten under that task's own
 * sha1, a task changed meanwhile kept, one that kept changing answered in `missed`. Two projects
 * never share a name, and a milestone a task names that its project lacks is told on both.
 */
import "./sqlite-shim";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { Conflict } from "../../server/vault";
import { makeEnv, readText, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let session: Session;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  app = createApp({ session, token: "t", page: null });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
const call = async (method: string, at: string, body?: unknown) => {
  const res = await app.request(url(at), { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: res.status, body: (await res.json()) as any };
};
const get = (at: string) => call("GET", at);
const post = (at: string, body: unknown) => call("POST", at, body);

const PROJECT = "---\ntitle: Launch\nkind: project\nstate: active\nmilestones:\n  - Beta, 2026-10-01\n---\nShip it.\n";
const task = (state: string, more = "") => `---\nkind: task\nstate: ${state}\nproject: Launch\n${more}---\nbody\n`;

describe("POST /__board/project/create", () => {
  it("makes a titled note that is a project, in the tasks folder, its goal the body", async () => {
    const { status, body } = await post("/__board/project/create", {
      title: "Pricing relaunch",
      target: "2026-12-01",
      milestones: ["Beta, 2026-10-01", { name: "Launch" }],
      goal: "New prices by the new year.",
    });
    expect(status).toBe(200);
    expect(body.name).toBe("Tasks/Pricing relaunch");
    expect(body.project).toEqual({
      state: "planned",
      target: "2026-12-01",
      milestones: [{ name: "Beta", date: "2026-10-01" }, { name: "Launch" }],
    });
    expect(readText(env.root, "Tasks/Pricing relaunch.md")).toMatch(
      /^---\nkind: project\nstate: planned\ntarget: 2026-12-01\nmilestones:\n {2}- Beta, 2026-10-01\n {2}- Launch\n(id: \w+\n)?---\nNew prices by the new year\.\n$/,
    );
  });

  it("refuses a name another project has, without case, in words", async () => {
    write(env.root, "far/away/launch.md", PROJECT);
    const { status, body } = await post("/__board/project/create", { title: "  LAUNCH " });
    expect(status).toBe(400);
    expect(body.code).toBe("project-name-taken");
    expect(body.error).toContain("A project is called LAUNCH already (`far/away/launch`)");
    /* A plain note of that name is no project, and does not stand in the way. */
    write(env.root, "plain.md", "---\ntitle: Plain\n---\n");
    expect((await post("/__board/project/create", { title: "Plain" })).status).toBe(200);
  });

  it("refuses a value that is not one", async () => {
    expect((await post("/__board/project/create", { title: "X", state: "someday" })).status).toBe(400);
    expect((await post("/__board/project/create", { title: "X", target: "soon" })).status).toBe(400);
    expect((await post("/__board/project/create", { title: "X", milestones: "Beta" })).status).toBe(400);
    expect((await post("/__board/project/create", { title: "   " })).status).toBe(400);
  });
});

describe("GET /__board/project", () => {
  it("answers its tasks wherever their files are, its progress without the cancelled, and its problems", async () => {
    write(env.root, "projects/launch.md", PROJECT);
    write(env.root, "a.md", task("done", "milestone: beta\n"));
    write(env.root, "deep/in/b.md", task("todo", "number: 4\nmilestone: Gamma\n"));
    write(env.root, "c.md", task("cancelled"));
    write(env.root, "d.md", task("done"));
    /* An event joins, and is no task: it has no part in the progress. */
    write(env.root, "kickoff.md", "---\nstart: 2026-10-12\nproject: Launch\n---\n");
    write(env.root, "other.md", "---\nkind: task\nstate: todo\nproject: Elsewhere\n---\n");
    for (const asked of ["projects/launch", "launch", " LAUNCH "]) {
      const { status, body } = await get(`/__board/project?name=${encodeURIComponent(asked)}`);
      expect(status).toBe(200);
      expect(body.name).toBe("projects/launch");
      expect(body.title).toBe("Launch");
      expect(body.progress).toMatchObject({ total: 3, done: 2 });
      expect(body.progress.counts).toMatchObject({ done: 2, todo: 1, cancelled: 1 });
      expect(body.tasks.map((t: any) => [t.name, t.state, t.milestone])).toEqual([
        ["deep/in/b", "todo", "Gamma"],
        ["a", "done", "beta"],
        ["c", "cancelled", null],
        ["d", "done", null],
      ]);
      expect(body.problems).toEqual(["A task names the milestone Gamma, which Launch does not have."]);
    }
    expect((await get("/__board/project?name=nothing")).status).toBe(404);
    expect((await get("/__board/project?name=other")).status).toBe(404);
  });

  it("follows a task's line, not its file: moving one changes nothing", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "a.md", task("todo"));
    await env.vault.rename("a", "note", "somewhere/else/a");
    expect((await get("/__board/project?name=Launch")).body.tasks.map((t: any) => t.name)).toEqual(["somewhere/else/a"]);
  });

  it("tells each of two projects written by hand with one name, and resolves members to the first", async () => {
    write(env.root, "a/launch.md", PROJECT);
    write(env.root, "b/launch.md", "---\nkind: project\n---\n");
    write(env.root, "t.md", task("todo"));
    const first = (await get("/__board/project?name=a/launch")).body;
    const second = (await get("/__board/project?name=b/launch")).body;
    expect(first.problems).toEqual(["Another project is called Launch too: b/launch. Rename one of them."]);
    expect(second.problems).toEqual(["Another project is called launch too: a/launch. Rename one of them."]);
    expect(first.tasks.map((t: any) => t.name)).toEqual(["t"]);
    expect(second.tasks).toEqual([]);
  });
});

describe("POST /__board/project", () => {
  it("sets the state, the target and the milestones, and touches no other byte", async () => {
    write(env.root, "launch.md", "---\ntitle: Launch\nkind: project\nstate: planned\ntags: [x]\n---\nbody\n");
    const { status, body } = await post("/__board/project", {
      name: "launch",
      state: "active",
      target: "2026-12-01",
      milestones: ["Beta, 2026-10-01"],
    });
    expect(status).toBe(200);
    expect(body.project).toEqual({ state: "active", target: "2026-12-01", milestones: [{ name: "Beta", date: "2026-10-01" }] });
    expect(readText(env.root, "launch.md")).toBe(
      "---\ntitle: Launch\nkind: project\nstate: active\ntags: [x]\ntarget: 2026-12-01\nmilestones:\n  - Beta, 2026-10-01\n---\nbody\n",
    );
    expect((await post("/__board/project", { name: "launch", target: null, milestones: [] })).body.project).toEqual({
      state: "active",
    });
  });

  it("makes a plain note a project with a state, and a note again with `kind: null`, keeping its lines", async () => {
    write(env.root, "plan.md", "---\ntitle: Plan\n---\n");
    expect((await post("/__board/project", { name: "plan", state: "active" })).body.project).toEqual({ state: "active" });
    expect((await post("/__board/project", { name: "plan", kind: null })).body.project).toBeNull();
    expect(readText(env.root, "plan.md")).toBe("---\ntitle: Plan\nstate: active\n---\n");
    /* A target alone on a plain note says nothing about what it is. */
    expect((await post("/__board/project", { name: "plan", target: "2026-12-01" })).status).toBe(400);
  });

  it("refuses to make a note a project under a name another has", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "elsewhere/Launch.md", "plain\n");
    const { status, body } = await post("/__board/project", { name: "elsewhere/Launch", kind: "project" });
    expect(status).toBe(400);
    expect(body.code).toBe("project-name-taken");
  });

  it("keeps a CRLF file's endings and its mark out of what it writes: the store's canonical form", async () => {
    write(env.root, "p.md", "﻿---\r\ntitle: P\r\nkind: project\r\n---\r\nbody\r\n");
    await post("/__board/project", { name: "p", state: "done" });
    expect(readText(env.root, "p.md")).toBe("---\ntitle: P\nkind: project\nstate: done\n---\nbody\n");
  });
});

describe("POST /__board/project/rename", () => {
  it("renames the project and rewrites the line in each of its tasks, wherever they are", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "a.md", task("todo", "milestone: Beta\n"));
    write(env.root, "deep/b.md", "---\nkind: task\nproject: launch\n---\n");
    write(env.root, "kickoff.md", "---\nstart: 2026-10-12\nproject: Launch\n---\n");
    write(env.root, "other.md", "---\nkind: task\nproject: Other\n---\n");
    const { status, body } = await post("/__board/project/rename", { name: "Launch", to: "Liftoff" });
    expect(status).toBe(200);
    expect(body.title).toBe("Liftoff");
    expect(body.rejoined).toMatchObject({ from: "Launch", to: "Liftoff", missed: [] });
    expect(body.rejoined.files.map((f: any) => f.name)).toEqual(["a", "deep/b", "kickoff"]);
    expect(readText(env.root, "a.md")).toBe("---\nkind: task\nstate: todo\nproject: Liftoff\nmilestone: Beta\n---\nbody\n");
    expect(readText(env.root, "deep/b.md")).toBe("---\nkind: task\nproject: Liftoff\n---\n");
    expect(readText(env.root, "other.md")).toBe("---\nkind: task\nproject: Other\n---\n");
    const read = (await get("/__board/project?name=Liftoff")).body;
    expect(read.tasks.map((t: any) => t.name)).toEqual(["a", "deep/b"]);
    expect(read.problems).toEqual([]);
  });

  it("refuses a name another project has, and renaming to its own name is no clash", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "other.md", "---\ntitle: Other\nkind: project\n---\n");
    const taken = await post("/__board/project/rename", { name: "Launch", to: "other" });
    expect(taken.status).toBe(400);
    expect(taken.body.code).toBe("project-name-taken");
    expect(readText(env.root, "launch.md")).toBe(PROJECT);
    expect((await post("/__board/project/rename", { name: "Launch", to: "Launch" })).status).toBe(200);
    expect((await post("/__board/project/rename", { name: "Nothing", to: "X" })).status).toBe(404);
  });

  it("keeps a task changed meanwhile, rewritten over what changed", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "a.md", task("todo"));
    const real = env.vault.write.bind(env.vault);
    let once = true;
    vi.spyOn(env.vault, "write").mockImplementation(async (name, kind, text, base) => {
      if (name === "a" && once) {
        once = false;
        /* Someone checks it off between the read and the write. */
        write(env.root, "a.md", task("done"));
        throw new Conflict("someone else", task("done"));
      }
      return real(name, kind, text, base);
    });
    const { body } = await post("/__board/project/rename", { name: "Launch", to: "Liftoff" });
    expect(body.rejoined.missed).toEqual([]);
    expect(readText(env.root, "a.md")).toBe("---\nkind: task\nstate: done\nproject: Liftoff\n---\nbody\n");
  });

  it("answers a task that kept changing in `missed`, rolls nothing back, and finishes once its line is set", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "a.md", task("todo"));
    write(env.root, "b.md", task("todo"));
    const real = env.vault.write.bind(env.vault);
    const spy = vi.spyOn(env.vault, "write").mockImplementation(async (name, kind, text, base) => {
      if (name === "b") throw new Conflict("someone else", task("todo"));
      return real(name, kind, text, base);
    });
    const first = (await post("/__board/project/rename", { name: "Launch", to: "Liftoff" })).body;
    expect(first.rejoined.files.map((f: any) => f.name)).toEqual(["a"]);
    expect(first.rejoined.missed).toEqual([{ name: "b", kind: "note" }]);
    expect(readText(env.root, "b.md")).toBe(task("todo"));
    spy.mockRestore();
    /* The old name is nobody's now: the task left is finished by setting its line. */
    expect((await post("/__board/task", { name: "b", project: "Liftoff" })).status).toBe(200);
    expect((await get("/__board/project?name=Liftoff")).body.tasks.map((t: any) => t.name).sort()).toEqual(["a", "b"]);
  });

  it("keeps the members of a project retitled on its own page", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "a.md", task("todo"));
    const { status, body } = await post("/__board/retitle", { name: "launch", kind: "note", title: "Liftoff" });
    expect(status).toBe(200);
    expect(body.rejoined).toMatchObject({ from: "Launch", to: "Liftoff", missed: [] });
    expect(readText(env.root, "a.md")).toContain("project: Liftoff\n");
    write(env.root, "other.md", "---\ntitle: Other\nkind: project\n---\n");
    const clash = await post("/__board/retitle", { name: "other", kind: "note", title: "liftoff" });
    expect(clash.status).toBe(400);
    expect(clash.body.code).toBe("project-name-taken");
  });
});

describe("POST /__board/task, a task's project", () => {
  it("writes the line and the milestone, takes both out, and says what is wrong in words", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "t.md", "---\nkind: task\nnumber: 1\nstate: todo\n---\nbody\n");
    const joined = await post("/__board/task", { name: "t", project: "Launch", milestone: "Beta" });
    expect(joined.status).toBe(200);
    expect(joined.body.joins).toEqual({ project: "Launch", milestone: "Beta" });
    /* The lines change and nothing else does, but for the log's line for the move (#717). */
    expect(readText(env.root, "t.md")).toMatch(
      /^---\nkind: task\nnumber: 1\nstate: todo\nproject: Launch\nmilestone: Beta\n---\nbody\n\n## Log\n- [\d-]{10} [\d:]{5} {2}Moved to Launch\n$/,
    );
    await post("/__board/task", { name: "t", milestone: "Gamma" });
    expect((await get("/__board/project?name=Launch")).body.problems).toEqual([
      "A task names the milestone Gamma, which Launch does not have.",
    ]);
    const left = await post("/__board/task", { name: "t", project: null });
    expect(left.body.joins).toBeNull();
    expect(readText(env.root, "t.md")).toMatch(
      /^---\nkind: task\nnumber: 1\nstate: todo\n---\nbody\n\n## Log\n.*\n.*Moved out of Launch\n$/,
    );
  });
});

/* A name is any portable file name, `constructor` and `__proto__` among them (#988). */
describe("a name that is a key of `Object.prototype`", () => {
  it("is no project until a note is called that", async () => {
    for (const name of ["valueOf", "constructor", "__proto__"]) {
      const { status, body } = await get(`/__board/project?name=${name}`);
      expect(`${status} ${body.error}`).toBe(`404 no project \`${name}\`: name its note or what it is called`);
    }
  });

  it("names a project like any other: read, renamed, its tasks following", async () => {
    for (const name of ["constructor", "__proto__"]) {
      write(env.root, `${name}.md`, "---\nkind: project\nstate: active\n---\n");
      write(env.root, `${name} task.md`, `---\nkind: task\nstate: todo\nproject: ${name}\n---\n`);
      expect((await get(`/__board/project?name=${name}`)).body.tasks).toHaveLength(1);

      const { status, body } = await post("/__board/project/rename", { name, to: `${name} renamed` });
      expect(`${status} ${body.error ?? ""}`).toBe("200 ");
      expect(readText(env.root, `${name} task.md`)).toContain(`project: ${name} renamed\n`);
    }
  });
});

describe("opening a vault with projects", () => {
  it("writes no byte of it", async () => {
    write(env.root, "launch.md", PROJECT);
    write(env.root, "a.md", task("todo", "milestone: Nope\n"));
    write(env.root, "b.md", "---\nproject: active\nhue: coral\n---\n");
    const before = ["launch.md", "a.md", "b.md"].map((f) => readText(env.root, f));
    await get("/__board/list");
    await get("/__board/project?name=Launch");
    await get("/__board/graph");
    expect(["launch.md", "a.md", "b.md"].map((f) => readText(env.root, f))).toEqual(before);
  });
});
