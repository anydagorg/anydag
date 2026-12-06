/**
 * Kept views on the server (#731): `.anydag/views.json` read and never written by reading, changed
 * only under the `base` it was read with, one view's tasks as the page draws them, the views that
 * follow a renamed project or tag, their place in sync, and the MCP tools over the routes.
 */
import "./sqlite-shim";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { inProcess } from "../../server/mcp/backend";
import { buildMcp } from "../../server/mcp/server";
import { isJson, mergeContent } from "../../server/sync/merge";
import { syncs } from "../../server/sync/scope";
import { listen, makeEnv, sleep, sweepTemps, until, write, type Env } from "./helpers";

let env: Env;
let session: Session;
let app: ReturnType<typeof createApp>;
let stops: (() => void)[] = [];
let clients: Client[] = [];

beforeEach(() => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  app = createApp({ session, token: "t", page: null });
  stops = [];
});
afterEach(async () => {
  for (const s of stops) s();
  for (const c of clients) await c.close();
  clients = [];
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
const get = async (at: string) => (await app.request(url(at), { headers })).json() as Promise<any>;
const post = async (at: string, body: unknown) => {
  const res = await app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
};

const FILE = () => path.join(env.root, ".anydag", "views.json");
const stored = () => JSON.parse(fs.readFileSync(FILE(), "utf8"));
const sha1 = (text: string) => crypto.createHash("sha1").update(text).digest("hex");

/** Keep a view under the views as they are. */
async function keep(name: string, view: Record<string, unknown> = {}) {
  const { base } = await get("/__board/views");
  const got = await post("/__board/views/keep", { base, name, view });
  expect(got.status).toBe(200);
  return got.body.view as { id: string; name: string; view: Record<string, unknown> };
}

function seed(): void {
  write(env.root, "Projects/Launch.md", "---\nkind: project\n---\n");
  write(env.root, "Tasks/Ship.md", "---\nkind: task\nstate: todo\npriority: high\nproject: Launch\ntags: [web]\n---\n");
  write(
    env.root,
    "Tasks/Write.md",
    "---\nkind: task\nstate: in-progress\npriority: high\nproject: Launch\ndue: 2020-01-01\n---\n",
  );
  write(env.root, "Tasks/Later.md", "---\nkind: task\nstate: todo\npriority: low\nproject: Launch\n---\n");
  write(env.root, "Tasks/Alone.md", "---\nkind: task\nstate: todo\npriority: high\n---\n");
}

describe("the file", () => {
  it("is not written by reading: a vault nobody kept a view in has none", async () => {
    seed();
    const got = await get("/__board/views");
    expect(got).toEqual({ views: [], base: sha1("") });
    expect(fs.existsSync(FILE())).toBe(false);
  });

  it("holds a kept view by its id, its fields as spec/vault.md says them", async () => {
    const view = await keep("  Launch,  high ", {
      priority: ["high"],
      project: ["Launch"],
      tie: { by: "priority", dir: "first" },
    });
    expect(view.id).toMatch(/^[0-9a-z]{10}$/);
    expect(stored()).toEqual({
      [view.id]: {
        name: "Launch, high",
        layout: "list",
        group: "status",
        order: { by: "due", dir: "first" },
        tie: { by: "priority", dir: "first" },
        priority: ["high"],
        project: ["Launch"],
      },
    });
    const got = await get("/__board/views");
    expect(got.base).toBe(sha1(fs.readFileSync(FILE(), "utf8")));
    expect(got.views).toEqual([view]);
  });

  it("keeps a key a later version wrote", async () => {
    write(env.root, ".anydag/views.json", JSON.stringify({ abc: { name: "One", colour: "teal" } }));
    const { base } = await get("/__board/views");
    expect((await post("/__board/views/rename", { base, id: "abc", name: "Two" })).status).toBe(200);
    const again = await get("/__board/views");
    expect((await post("/__board/views/keep", { base: again.base, id: "abc", view: { layout: "board" } })).status).toBe(200);
    expect(stored().abc).toMatchObject({ name: "Two", layout: "board", colour: "teal" });
  });

  it("is changed only under the base it was read with", async () => {
    const view = await keep("One");
    const text = fs.readFileSync(FILE(), "utf8");
    for (const [at, body] of [
      ["/__board/views/keep", { name: "Two", view: {} }],
      ["/__board/views/rename", { id: view.id, name: "Two" }],
      ["/__board/views/remove", { id: view.id }],
    ] as const) {
      const stale = await post(at, { ...body, base: sha1("") });
      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ base: sha1(text), text });
      expect((await post(at, body)).status).toBe(400);
    }
    expect(fs.readFileSync(FILE(), "utf8")).toBe(text);
  });

  it("refuses a name another view has, case aside, and a view that does not read", async () => {
    await keep("Launch");
    const other = await keep("Other");
    const { base } = await get("/__board/views");
    for (const got of [
      await post("/__board/views/keep", { base, name: "launch", view: {} }),
      await post("/__board/views/rename", { base, id: other.id, name: "LAUNCH" }),
    ]) {
      expect(got.status).toBe(409);
      expect(got.body.code).toBe("view-name-taken");
    }
    for (const view of [{ priority: ["hihg"] }, { sort: "due" }, { tag: "2026" }, null]) {
      expect((await post("/__board/views/keep", { base, name: "New", view })).status).toBe(400);
    }
    expect((await post("/__board/views/keep", { base, name: " ", view: {} })).status).toBe(400);
    expect((await post("/__board/views/keep", { base, name: "x".repeat(81), view: {} })).status).toBe(400);
  });

  it("removes a view, and keeps it again under its id when asked to", async () => {
    const view = await keep("One", { due: ["overdue"] });
    const { base } = await get("/__board/views");
    const gone = await post("/__board/views/remove", { base, id: view.id });
    expect(gone.body.view).toEqual(view);
    expect(gone.body.views).toEqual([]);
    const again = { base: gone.body.base, id: view.id, name: view.name, view: view.view };
    expect((await post("/__board/views/keep", again)).status).toBe(404);
    expect((await post("/__board/views/keep", { ...again, restore: true })).body.views).toEqual([view]);
  });

  it("that does not read lists none, says why, and is not written over", async () => {
    write(env.root, ".anydag/views.json", "{ half");
    const got = await get("/__board/views");
    expect(got.views).toEqual([]);
    expect(got.problem).toContain("not JSON");
    const refused = await post("/__board/views/keep", { base: got.base, name: "One", view: {} });
    expect(refused.status).toBe(409);
    expect(fs.readFileSync(FILE(), "utf8")).toBe("{ half");
  });
});

describe("a view's tasks", () => {
  it("are what it narrows to, in its order, under its groups", async () => {
    seed();
    const view = await keep("Launch, high", { priority: ["high"], project: ["launch"] });
    const got = await get(`/__board/views/tasks?view=${view.id}`);
    expect(got.tasks.map((t: any) => [t.group.label, t.title])).toEqual([
      ["In progress", "Write"],
      ["Todo", "Ship"],
    ]);
    expect(got.tasks[1]).toMatchObject({ name: "Tasks/Ship", tags: ["web"], project: { title: "Launch" } });
    expect(got.missingProjects).toEqual([]);
  });

  it("are asked for by name too, and a project nobody has matches nothing", async () => {
    seed();
    await keep("Gone", { project: ["Nowhere"] });
    await keep("Board", { layout: "board", text: "ship", tag: "web" });
    expect(await get("/__board/views/tasks?view=gone")).toMatchObject({ tasks: [], missingProjects: ["Nowhere"] });
    expect((await get("/__board/views/tasks?view=Board")).tasks.map((t: any) => t.group.key)).toEqual(["todo"]);
    expect((await app.request(url("/__board/views/tasks?view=none"), { headers })).status).toBe(404);
    expect((await app.request(url("/__board/views/tasks"), { headers })).status).toBe(400);
  });
});

describe("what the views follow", () => {
  it("a renamed project, and a renamed tag", async () => {
    seed();
    const view = await keep("Launch", { project: ["Launch", ""], tag: "web" });
    expect((await post("/__board/project/rename", { name: "Projects/Launch", to: "Lift-off" })).status).toBe(200);
    expect((await post("/__board/tags/rename", { from: "web", to: "site" })).status).toBe(200);
    expect(stored()[view.id]).toMatchObject({ project: ["", "Lift-off"], tag: "site" });
  });

  it("the file changing, on the feed", async () => {
    const f = await listen(env.vault);
    stops.push(f.stop);
    await sleep(100);
    write(env.root, ".anydag/views.json", JSON.stringify({ abc: { name: "One" } }));
    await until(() => f.events.find((e) => e.type === "views"), 5000, "dag:views");
  });

  it("sync, merged view by view", () => {
    const types = new Set<string>();
    expect(syncs(".anydag/views.json", types)).toBe(true);
    expect(syncs(".anydag/views.json/x", types)).toBe(false);
    expect(isJson(".anydag/views.json")).toBe(true);
    const bytes = (o: unknown) => new Uint8Array(Buffer.from(JSON.stringify(o)));
    const a = { name: "A" };
    const r = mergeContent(".anydag/views.json", bytes({ a }), bytes({ a, b: { name: "B" } }), bytes({ a, c: { name: "C" } }));
    expect(JSON.parse(Buffer.from((r as { merged: Uint8Array }).merged).toString("utf8"))).toEqual({
      a,
      b: { name: "B" },
      c: { name: "C" },
    });
  });
});

describe("the MCP tools", () => {
  async function connect() {
    const server = await buildMcp(inProcess(app, "t"), { readOnly: false });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    clients.push(client);
    return async (name: string, args: Record<string, unknown> = {}) => {
      const res: any = await client.callTool({ name, arguments: args });
      const text = res.content[0].text as string;
      return res.isError ? { error: text, data: undefined } : { error: undefined, data: JSON.parse(text) };
    };
  }

  it("keep, list, read, rename and remove a view", async () => {
    seed();
    const call = await connect();
    const made = (await call("view_keep", { name: "High", priority: ["high"] })).data.view;
    expect((await call("view_list")).data.views).toEqual([made]);
    expect((await call("view_read", { view: "high" })).data.tasks.map((t: any) => t.title)).toEqual(["Write", "Alone", "Ship"]);
    const wider = (await call("view_keep", { id: "High", layout: "board" })).data.view;
    expect(wider.view).toMatchObject({ layout: "board", priority: ["high"] });
    expect((await call("view_rename", { view: made.id, to: "Urgent work" })).data.view.name).toBe("Urgent work");
    expect((await call("view_remove", { view: "urgent work" })).error).toContain("confirm");
    expect((await call("view_remove", { view: made.id, confirm: "Urgent work" })).data.views).toEqual([]);
    expect((await call("view_read", { view: made.id })).error).toContain("no kept view");
    expect((await call("view_rename", { view: "nope", to: "x" })).error).toContain("view_list");
    expect((await call("view_keep", { layout: "board" })).error).toContain("name");
  });
});
