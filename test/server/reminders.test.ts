/**
 * A reminder on an event (#737): `remind:` through the route, the index and the MCP tools, on a real
 * vault. The line's rules are `src/note/remind.ts`'s (`test/remind.test.ts`); this holds the server to
 * them — one line written after the event's, a value that does not read refused in words, a stale
 * write a 409, a file's line endings and mark kept, and nothing written by opening.
 */
import "./sqlite-shim";
import fs from "node:fs";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { inProcess } from "../../server/mcp/backend";
import { buildMcp } from "../../server/mcp/server";
import { makeEnv, readText, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let session: Session;
let app: ReturnType<typeof createApp>;
let clients: Client[] = [];

beforeEach(() => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  app = createApp({ session, token: "t", page: null });
});
afterEach(async () => {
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

async function connect(): Promise<Client> {
  const server = await buildMcp(inProcess(app, "t"), { readOnly: false });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  clients.push(client);
  return client;
}

async function call(c: Client, name: string, args: Record<string, unknown> = {}): Promise<{ data?: any; error?: string }> {
  const res: any = await c.callTool({ name, arguments: args });
  const text = res.content[0].text as string;
  return res.isError ? { error: text } : { data: JSON.parse(text) };
}

/** Every file in the vault and its bytes, `.anydag/` aside. */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".anydag") continue;
      const at = path.join(dir, e.name);
      if (e.isDirectory()) walk(at);
      else out[path.relative(root, at)] = fs.readFileSync(at, "latin1");
    }
  };
  walk(root);
  return out;
}

describe("POST /__board/event with `remind`", () => {
  it("writes the line after the event's, reads it back, and takes it out with null", async () => {
    write(env.root, "Dentist.md", "---\nkind: event\nstart: 2026-12-04T16:30+00:00\nwhere: Rabat\n---\nBring the X-rays.\n");
    let res = await post("/__board/event", { name: "Dentist", remind: " 30 M " });
    expect(res.status).toBe(200);
    expect(res.body.event).toEqual({ start: "2026-12-04T16:30+00:00", where: "Rabat", remind: "30m" });
    expect(readText(env.root, "Dentist.md")).toBe(
      "---\nkind: event\nstart: 2026-12-04T16:30+00:00\nwhere: Rabat\nremind: 30m\n---\nBring the X-rays.\n",
    );
    res = await post("/__board/event", { name: "Dentist", remind: "1h" });
    expect(readText(env.root, "Dentist.md")).toContain("where: Rabat\nremind: 1h\n---");
    res = await post("/__board/event", { name: "Dentist", remind: null });
    expect(res.body.event).toEqual({ start: "2026-12-04T16:30+00:00", where: "Rabat" });
    expect(readText(env.root, "Dentist.md")).toBe(
      "---\nkind: event\nstart: 2026-12-04T16:30+00:00\nwhere: Rabat\n---\nBring the X-rays.\n",
    );
  });

  it("refuses a value that does not read, in words, and writes nothing", async () => {
    write(env.root, "Dentist.md", "---\nkind: event\nstart: 2026-12-04\n---\n");
    const res = await post("/__board/event", { name: "Dentist", remind: "soon" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/`soon` is not a time before the start: write a number and m, h or d/);
    expect(readText(env.root, "Dentist.md")).toBe("---\nkind: event\nstart: 2026-12-04\n---\n");
  });

  it("refuses a reminder on a note that is no event, and on a task", async () => {
    write(env.root, "Plain.md", "---\ntitle: Plain\n---\n");
    write(env.root, "Ship.md", "---\nkind: task\nstate: todo\n---\n");
    expect((await post("/__board/event", { name: "Plain", remind: "10m" })).status).toBe(400);
    expect((await post("/__board/event", { name: "Ship", remind: "10m" })).status).toBe(400);
    expect(readText(env.root, "Plain.md")).toBe("---\ntitle: Plain\n---\n");
    expect(readText(env.root, "Ship.md")).toBe("---\nkind: task\nstate: todo\n---\n");
  });

  it("keeps a CRLF file's line endings and its mark when it moves the event and sets the reminder", async () => {
    write(env.root, "Call.md", "﻿---\r\nkind: event\r\nstart: 2026-12-04T09:00Z\r\n---\r\nAgenda.\r\n");
    const res = await post("/__board/event", { name: "Call", start: "2026-12-05T09:00Z", remind: "1d" });
    expect(res.status).toBe(200);
    expect(res.body.event).toEqual({ start: "2026-12-05T09:00Z", remind: "1d" });
    const text = readText(env.root, "Call.md");
    expect(text).toContain("start: 2026-12-05T09:00Z");
    expect(text).toContain("remind: 1d");
  });

  it("is listed with the event, and a moved event keeps its reminder", async () => {
    write(env.root, "Dentist.md", "---\nkind: event\nstart: 2026-12-04T16:30Z\nremind: 30m\n---\n");
    expect((await get("/__board/list")).events.Dentist).toEqual({ start: "2026-12-04T16:30Z", remind: "30m" });
    await post("/__board/event", { name: "Dentist", start: "2026-12-05T10:00Z" });
    expect((await get("/__board/list")).events.Dentist).toEqual({ start: "2026-12-05T10:00Z", remind: "30m" });
  });
});

describe("a stale write", () => {
  it("is a 409 with the text that replaced it, and the file keeps the other writer's", async () => {
    write(env.root, "Dentist.md", "---\nkind: event\nstart: 2026-12-04\n---\n");
    const read = (await env.vault.read("Dentist", "note"))!;
    await post("/__board/event", { name: "Dentist", remind: "1d" });
    const res = await post("/__board/put?name=Dentist&kind=note", {
      text: "---\nkind: event\nstart: 2026-12-05\n---\n",
      base: read.base,
    });
    expect(res.status).toBe(409);
    expect(res.body.text).toBe("---\nkind: event\nstart: 2026-12-04\nremind: 1d\n---\n");
    expect(readText(env.root, "Dentist.md")).toBe(res.body.text);
  });
});

describe("MCP", () => {
  it("event_create writes a reminder after the event's lines, and event_list reports it", async () => {
    const c = await connect();
    const made = await call(c, "event_create", { title: "Standup", start: "2026-12-04T09:00Z", remind: "10m" });
    expect(made.data.event).toEqual({ start: "2026-12-04T09:00Z", end: "2026-12-04T10:00+00:00", remind: "10m" });
    const text = readText(env.root, `${made.data.name}.md`);
    expect(text).toMatch(/end: 2026-12-04T10:00\+00:00\nremind: 10m\n/);
    const listed = (await call(c, "event_list")).data.events;
    expect(listed[0].remind).toBe("10m");
  });

  it("event_create refuses a reminder that does not read, and writes nothing", async () => {
    const c = await connect();
    const got = await call(c, "event_create", { title: "Odd", start: "2026-12-04", remind: "half an hour" });
    expect(got.error).toMatch(/is not a time before the start/);
    expect(fs.existsSync(path.join(env.root, "Odd.md"))).toBe(false);
  });

  it("event_set sets a reminder, and `none` takes it out", async () => {
    write(env.root, "Dentist.md", "---\nkind: event\nstart: 2026-12-04\n---\n");
    const c = await connect();
    expect((await call(c, "event_set", { name: "Dentist", remind: "1d" })).data.event).toEqual({
      start: "2026-12-04",
      remind: "1d",
    });
    expect((await call(c, "event_set", { name: "Dentist", remind: "none" })).data.event).toEqual({ start: "2026-12-04" });
    expect(readText(env.root, "Dentist.md")).toBe("---\nkind: event\nstart: 2026-12-04\n---\n");
  });
});

describe("*this one*'s own reminder", () => {
  const series = "---\nkind: event\nstart: 2026-12-04T17:30+00:00\nrepeat: weekly\nremind: 30m\n---\n# Review\n";

  it("is the occurrence's file's, and the series keeps its own", async () => {
    write(env.root, "Review.md", series);
    const res = await post("/__board/event/occurrence", { name: "Review", date: "2026-12-11", remind: "1d" });
    expect(res.status).toBe(200);
    expect(res.body.occurrence).toMatchObject({ remind: "1d" });
    expect(res.body.event).toMatchObject({ remind: "30m", skip: ["2026-12-11"] });
    const c = await connect();
    const got = await call(c, "event_set", { name: "Review", scope: "this", date: "2026-12-18", remind: "none" });
    expect(got.data.occurrence).not.toHaveProperty("remind");
  });

  it("refuses a value that does not read, and writes nothing", async () => {
    write(env.root, "Review.md", series);
    const before = snapshot(env.root);
    const res = await post("/__board/event/occurrence", { name: "Review", date: "2026-12-11", remind: "soon" });
    expect(res.status).toBe(400);
    expect(snapshot(env.root)).toEqual(before);
  });
});

describe("opening a vault", () => {
  it("writes no byte of it, reminders that read and that do not included", async () => {
    write(env.root, "a.md", "---\nkind: event\nstart: 2026-12-02\nremind: 1d\n---\n");
    write(env.root, "b.md", "﻿---\r\nkind: event\r\nstart: 2026-12-02T09:00\r\nremind: 30m\r\n---\r\n");
    write(env.root, "c.md", "---\nkind: event\nstart: 2026-12-02\nremind: soon\n---\n");
    const before = snapshot(env.root);
    await get("/__board/list");
    const c = await connect();
    await call(c, "event_list");
    expect(snapshot(env.root)).toEqual(before);
  });
});
