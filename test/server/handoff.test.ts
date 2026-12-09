/**
 * A task handed over (#733), on a real server on a real port: an agent takes a task and hands it
 * back (`/__board/task/take`, `/__board/task/back`, and `task_take` / `task_log` / `task_hand_back`
 * over MCP), and the person hands one to the app's Assistant (`/__board/task/hand`), whose harness is
 * the scripted fake — so the chat, the turn, its end and the hand-back are the real ones. The file is
 * what every test reads: the in-app Assistant and an agent outside leave it reading the same, and a
 * turn cut short — stopped, failed, the app closed — leaves it In review saying why.
 */
import "./sqlite-shim";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import { serve, type ServerType } from "@hono/node-server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { fakeHarness } from "../../server/chat/fake";
import type { Harness } from "../../server/chat/harness";
import { Assistant } from "../../server/chat/live";
import type { ChatEvent, Provider, Turn } from "../../server/chat/types";
import { Session } from "../../server/context";
import { remote } from "../../server/mcp/backend";
import { NEVER_IN_CHAT } from "../../server/mcp/chat";
import { makeKit, TOOLS } from "../../server/mcp/tools";
import { logOf } from "../../src/note/log";
import { taskOf } from "../../src/note/task";
import { makeEnv, sweepTemps, write, type Env } from "./helpers";

const TOKEN = "t";
/**
 * No coding agent on this machine. With a harness that is not the scripted one, or with none, the
 * Assistant asks the installed `claude`, `opencode` and `codex` whether they can answer: five
 * processes one after another on the server's thread, which on a developer's busy machine outlasted a
 * test's five seconds (#1080). Told where each one is, and that it is not there, it starts none.
 */
const NO_CLIS = {
  ANYDAG_CLAUDE_BIN: "/nonexistent/claude",
  ANYDAG_OPENCODE_BIN: "/nonexistent/opencode",
  ANYDAG_CODEX_BIN: "/nonexistent/codex",
};
let env: Env;
let session: Session;
let assistant: Assistant;
let server: ServerType;
let port: number;

async function start(harnesses: Partial<Record<Provider, Harness>>): Promise<void> {
  session = new Session(env.home, env.vault, "test", { ...process.env, ...NO_CLIS });
  assistant = new Assistant({ session, token: TOKEN, harnesses, scratch: os.tmpdir() });
  const app = createApp({ session, token: TOKEN, page: null, assistant });
  await new Promise<void>((resolve) => {
    server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 }, () => resolve());
  });
  port = (server.address() as AddressInfo).port;
  assistant.listening(port);
}

const fakes = () => ({ claude: fakeHarness("claude"), opencode: fakeHarness("opencode"), codex: fakeHarness("codex") });

beforeEach(async () => {
  env = makeEnv();
  await start(fakes());
});

afterEach(async () => {
  await assistant.close();
  await new Promise<void>((r) => server.close(() => r()));
  await env.cleanup();
  sweepTemps();
});

async function api(method: string, route: string, body?: unknown): Promise<{ status: number; json: any }> {
  const sep = route.includes("?") ? "&" : "?";
  const res = await fetch(`http://127.0.0.1:${port}${route}${sep}vault=${encodeURIComponent(env.vault.id)}`, {
    method,
    headers: { "x-anydag-token": TOKEN, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, json };
}

const bytes = (name: string) => fs.readFileSync(path.join(env.root, `${name}.md`), "utf8");
const task = (name: string) => taskOf(bytes(name))!;
const log = (name: string) => (logOf(bytes(name)) ?? []).map((e) => e.text);
/** The file with its stamps and the agent's name taken out: what "reads the same" compares. */
const shape = (text: string, who: string) =>
  text
    .replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/g, "<at>")
    .replaceAll(who, "<who>")
    .replace(/^number: \d+$/m, "number: <n>");

const brief = (body: string) => `---\ntitle: Draft the pricing page\nkind: task\nnumber: 28\nstate: todo\n---\n${body}`;

/** Hand `name` to the Assistant and wait for the turn it starts to end. */
async function handed(name: string, extra: Record<string, unknown> = {}): Promise<{ turn: Turn; json: any }> {
  let resolve!: (t: Turn) => void;
  const ended = new Promise<Turn>((r) => (resolve = r));
  const off = assistant.listen("*", (e: ChatEvent) => {
    if (e.type === "end") resolve(e.turn);
  });
  const r = await api("POST", "/__board/task/hand", { name, ...extra });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  const turn = await ended;
  off();
  return { turn, json: r.json };
}

describe("an agent takes a task, reports, and hands it back", () => {
  it("writes who and In progress, then the line, In review and no who", async () => {
    write(env.root, "Pricing.md", brief("Three sections.\n"));
    const took = await api("POST", "/__board/task/take", { name: "Pricing", who: "claude-code" });
    expect(took.status, JSON.stringify(took.json)).toBe(200);
    expect(task("Pricing")).toMatchObject({ who: "claude-code", state: "in-progress" });
    expect(log("Pricing")).toEqual(["Todo to In progress", "Handed to claude-code"]);
    expect(bytes("Pricing")).toContain("Three sections.\n\n## Log\n");

    expect((await api("POST", "/__board/task/log", { name: "Pricing", text: "Drafted two." })).status).toBe(200);
    const back = await api("POST", "/__board/task/back", { name: "Pricing", text: "Three sections drafted." });
    expect(back.status).toBe(200);
    expect(back.json.task).toMatchObject({ state: "in-review" });
    expect(task("Pricing").who).toBeUndefined();
    expect(log("Pricing")).toEqual([
      "Todo to In progress",
      "Handed to claude-code",
      "Drafted two.",
      "Three sections drafted.",
      "In progress to In review",
      "Back from claude-code",
    ]);
  });

  it("refuses a task another agent holds, the Assistant's name, and a task nobody holds", async () => {
    write(env.root, "Pricing.md", brief(""));
    await api("POST", "/__board/task/take", { name: "Pricing", who: "codex" });
    const held = await api("POST", "/__board/task/take", { name: "Pricing", who: "claude-code" });
    expect(held.status).toBe(409);
    expect(held.json.code).toBe("held");
    expect(held.json.error).toMatch(/#28 is with codex/);
    const mine = await api("POST", "/__board/task/take", { name: "Pricing", who: "Assistant" });
    expect(mine.status).toBe(400);
    expect(mine.json.code).toBe("assistant");
    await api("POST", "/__board/task/back", { name: "Pricing" });
    const again = await api("POST", "/__board/task/back", { name: "Pricing" });
    expect(again.status).toBe(409);
    expect(again.json.code).toBe("not-handed");
  });

  it("a stale base is a 409 with the text that won, and nothing is written", async () => {
    write(env.root, "Pricing.md", brief("One.\n"));
    const stale = await api("POST", "/__board/task/take", { name: "Pricing", who: "codex", base: "0".repeat(40) });
    expect(stale.status).toBe(409);
    expect(stale.json.text).toBe(brief("One.\n"));
    expect(bytes("Pricing")).toBe(brief("One.\n"));
    const got = await api("GET", "/__board/get?name=Pricing&kind=note");
    expect((await api("POST", "/__board/task/take", { name: "Pricing", who: "codex", base: got.json.base })).status).toBe(200);
  });

  it("a task finished while it was handed stays finished", async () => {
    write(env.root, "Pricing.md", brief(""));
    await api("POST", "/__board/task/take", { name: "Pricing", who: "codex" });
    await api("POST", "/__board/task", { name: "Pricing", state: "done" });
    await api("POST", "/__board/task/back", { name: "Pricing", text: "Nothing left." });
    expect(task("Pricing")).toMatchObject({ state: "done" });
    expect(log("Pricing").slice(-2)).toEqual(["Nothing left.", "Back from codex"]);
  });

  it("through MCP: task_take, task_log, task_hand_back, and task_list finds it by who", async () => {
    write(env.root, "Pricing.md", brief("Three sections.\n"));
    const kit = makeKit(remote(port, TOKEN), false, env.vault.id);
    const run = (name: string, args: Record<string, unknown>) => TOOLS.find((t) => t.name === name)!.run(args, kit);
    await run("task_take", { name: "Pricing", who: "codex" });
    const mine = (await run("task_list", { who: "Codex" })) as { tasks: { name: string; who: string }[] };
    expect(mine.tasks.map((t) => t.name)).toEqual(["Pricing"]);
    expect(((await run("task_list", { who: "none" })) as { tasks: unknown[] }).tasks).toEqual([]);
    await run("task_log", { name: "Pricing", text: "Drafted two." });
    await run("task_hand_back", { name: "Pricing", text: "Three sections drafted." });
    expect(task("Pricing")).toMatchObject({ state: "in-review" });
    expect(log("Pricing").slice(-3)).toEqual(["Three sections drafted.", "In progress to In review", "Back from codex"]);
    expect(() => run("task_hand_back", { name: "Pricing", text: " " })).toThrow(/say what you did/);
  });

  it("neither tool is offered to a chat: the turn's end hands a task back", () => {
    expect(NEVER_IN_CHAT.has("task_take")).toBe(true);
    expect(NEVER_IN_CHAT.has("task_hand_back")).toBe(true);
  });
});

describe("a task handed to the Assistant", () => {
  it("works it in a chat tied to the task, writes what it did, and comes back In review", async () => {
    write(env.root, "Pricing.md", brief("Three sections.\n"));
    const { turn, json } = await handed("Pricing");
    expect(json.chat.task).toBe(true);
    expect(json.chat.subject).toMatchObject({ name: "Pricing", kind: "note" });
    /* The task's text is the brief: its number and title, then its description. */
    expect(turn.text).toBe("#28 Draft the pricing page\n\nThree sections.");
    expect(turn.status).toBe("done");
    expect(task("Pricing")).toMatchObject({ state: "in-review" });
    expect(task("Pricing").who).toBeUndefined();
    const lines = log("Pricing");
    expect(lines.slice(0, 2)).toEqual(["Todo to In progress", "Handed to assistant"]);
    /* The reply's last paragraph, on one line: the fake says back each line it was given. */
    expect(lines[2]).toBe("You said: #28 Draft the pricing page You said: Three sections.");
    expect(lines.slice(3)).toEqual(["In progress to In review", "Back from assistant"]);
    /* The chat's row names the task it works. */
    const rows = (await api("GET", "/__board/chats")).json.chats;
    expect(rows).toEqual([expect.objectContaining({ id: json.chat.id, task: "Pricing", running: false })]);
  });

  it("the file reads the same as an agent's through MCP that did the same", async () => {
    write(env.root, "Pricing.md", brief("Three sections.\n"));
    write(env.root, "Other.md", brief("Three sections.\n"));
    await handed("Pricing");
    const kit = makeKit(remote(port, TOKEN), false, env.vault.id);
    const run = (name: string, args: Record<string, unknown>) => TOOLS.find((t) => t.name === name)!.run(args, kit);
    await run("task_take", { name: "Other", who: "codex" });
    await run("task_hand_back", { name: "Other", text: log("Pricing")[2]! });
    expect(shape(bytes("Other"), "codex")).toBe(shape(bytes("Pricing"), "assistant"));
  });

  it("sent back with a line: the line in the log, then the same chat's next message", async () => {
    write(env.root, "Pricing.md", brief("Three sections.\n"));
    const first = await handed("Pricing");
    const again = await handed("Pricing", { text: "Shorter, please" });
    expect(again.json.chat.id).toBe(first.json.chat.id);
    expect(again.turn.text).toBe("Shorter, please");
    const lines = log("Pricing");
    expect(lines.slice(5, 8)).toEqual(["Shorter, please", "In review to In progress", "Handed to assistant"]);
    expect(lines.slice(-2)).toEqual(["In progress to In review", "Back from assistant"]);
    expect(task("Pricing")).toMatchObject({ state: "in-review" });
  });

  it("stopped mid-work, it comes back In review saying so", async () => {
    write(env.root, "Pricing.md", brief("wait\n"));
    const ended = new Promise<Turn>((r) => assistant.listen("*", (e) => e.type === "end" && r(e.turn)));
    const r = await api("POST", "/__board/task/hand", { name: "Pricing" });
    expect(r.status).toBe(200);
    expect(task("Pricing")).toMatchObject({ who: "assistant", state: "in-progress" });
    await api("POST", "/__board/chat/stop", { id: r.json.chat.id });
    expect((await ended).status).toBe("stopped");
    expect(task("Pricing")).toMatchObject({ state: "in-review" });
    expect(log("Pricing").slice(-3)).toEqual(["Stopped before it finished", "In progress to In review", "Back from assistant"]);
  });

  it("a turn that fails hands it back with why", async () => {
    write(env.root, "Pricing.md", brief("fail the model is overloaded\n"));
    const { turn } = await handed("Pricing");
    expect(turn.status).toBe("failed");
    expect(log("Pricing").slice(-3)).toEqual([
      "Stopped before it finished: the model is overloaded",
      "In progress to In review",
      "Back from assistant",
    ]);
  });

  it("taken back by the person, the turn stops and nothing more is written", async () => {
    write(env.root, "Pricing.md", brief("wait\n"));
    const ended = new Promise<Turn>((r) => assistant.listen("*", (e) => e.type === "end" && r(e.turn)));
    expect((await api("POST", "/__board/task/hand", { name: "Pricing" })).status).toBe(200);
    expect((await api("POST", "/__board/task/back", { name: "Pricing" })).status).toBe(200);
    expect((await ended).status).toBe("stopped");
    expect(task("Pricing")).toMatchObject({ state: "in-review" });
    expect(log("Pricing")).toEqual([
      "Todo to In progress",
      "Handed to assistant",
      "In progress to In review",
      "Back from assistant",
    ]);
  });

  it("closing the app mid-work hands it back before it goes", async () => {
    write(env.root, "Pricing.md", brief("wait\n"));
    expect((await api("POST", "/__board/task/hand", { name: "Pricing" })).status).toBe(200);
    await assistant.close();
    expect(task("Pricing")).toMatchObject({ state: "in-review" });
    expect(log("Pricing").slice(-3)).toEqual(["Stopped before it finished", "In progress to In review", "Back from assistant"]);
  });

  it("a task the app quit on mid-work is handed back when the app starts again", async () => {
    write(env.root, "Pricing.md", brief(""));
    await api("POST", "/__board/task/take", { name: "Pricing", who: "codex" });
    await api("POST", "/__board/task/back", { name: "Pricing" });
    /* What a crash leaves: the task the Assistant's, and the home's record of the turn working it, in
       a process that is gone. */
    write(env.root, "Pricing.md", bytes("Pricing").replace("state: in-review", "state: in-progress\nwho: assistant"));
    env.home.set("chat-task-hands", JSON.stringify({ c0: { vault: env.vault.id, name: "Pricing", id: null, pid: 2 ** 22 + 7 } }));
    /* One running in another live process is that process's, and is left alone. */
    write(env.root, "Live.md", brief("").replace("state: todo", "state: in-progress\nwho: assistant"));
    env.home.set(
      "chat-task-hands",
      JSON.stringify({
        ...JSON.parse(env.home.get("chat-task-hands")!),
        c1: { vault: env.vault.id, name: "Live", id: null, pid: process.ppid },
      }),
    );
    await assistant.close();
    await new Promise<void>((r) => server.close(() => r()));
    await start(fakes());
    await assistant.recover();
    expect(task("Pricing")).toMatchObject({ state: "in-review" });
    expect(log("Pricing").slice(-3)).toEqual([
      "Stopped before it finished: the app was closed while it worked",
      "In progress to In review",
      "Back from assistant",
    ]);
    expect(task("Live")).toMatchObject({ state: "in-progress", who: "assistant" });
    expect(Object.keys(JSON.parse(env.home.get("chat-task-hands")!))).toEqual(["c1"]);
  });

  it("with no model set up, says what is missing and changes nothing", async () => {
    write(env.root, "Pricing.md", brief("Three sections.\n"));
    await assistant.close();
    await new Promise<void>((r) => server.close(() => r()));
    await start({});
    const r = await api("POST", "/__board/task/hand", { name: "Pricing" });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("no-model");
    /* The why is this file's own, not whatever the machine running it has installed. */
    expect(r.json.error).toMatch(/^No model is set up: ANYDAG_CLAUDE_BIN .* is not an executable\./);
    expect(bytes("Pricing")).toBe(brief("Three sections.\n"));
    expect((await api("GET", "/__board/chats")).json.chats).toEqual([]);
  });

  it("refuses a second hand while it works, and a note that is no task", async () => {
    write(env.root, "Pricing.md", brief("wait\n"));
    write(env.root, "Plain.md", "---\ntitle: Plain\n---\nHi.\n");
    expect((await api("POST", "/__board/task/hand", { name: "Plain" })).status).toBe(400);
    const ended = new Promise<Turn>((r) => assistant.listen("*", (e) => e.type === "end" && r(e.turn)));
    const first = await api("POST", "/__board/task/hand", { name: "Pricing" });
    const second = await api("POST", "/__board/task/hand", { name: "Pricing" });
    expect(second.status).toBe(409);
    expect(second.json.code).toBe("running");
    await api("POST", "/__board/chat/stop", { id: first.json.chat.id });
    await ended;
  });
});
