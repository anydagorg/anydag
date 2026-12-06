import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

import { BOARDS } from "./boards";
import { expect, test } from "./fixture";
import { suiteVault } from "./vault";

/**
 * **J-AGENT: an agent drives the app, through MCP** (`qa/workflows.md`, B1 of #839).
 *
 * The interface is `anydag mcp` over stdio, spoken by a real MCP client — the one Claude Code and
 * Claude Desktop are — never the CLI, which is an admin tool (`docs/architecture/cli.md`). The agent
 * finds the running server the way a terminal does, through `server.json` in the app's home. It
 * checks a draft, makes a board, patches one item of it, and makes and finishes a task; the page
 * draws what it wrote; and the files on disk are the answer at the end.
 *
 * The tools' own contract (every route, bad input refused with a 400) is `test/parity.test.ts` and
 * `qa/server/`; this is the one journey, end to end, through the process an agent would start.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const HOME = process.env.ANYDAG_HOME || path.join(ROOT, ".dev-home");

const STACK = '```arch {#stack x=0 y=0}\nservice api "Orders API"\ndb cache "Cache"\napi --> cache\n```\n';

/** What a tool answered, as the JSON its first text part holds. */
async function call(client: Client, name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const out = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: { type: string; text?: string }[];
  };
  const text = out.content.find((c) => c.type === "text")?.text ?? "null";
  expect(out.isError, `${name}: ${text}`).not.toBe(true);
  return JSON.parse(text) as Record<string, unknown>;
}

test(
  "an agent checks a draft, makes a board, patches an item and finishes a task through MCP, and the page and the files agree",
  {
    tag: ["@smoke", "@J-AGENT"],
  },
  async ({ page, request }, info) => {
    const vault = await suiteVault(request);
    const stem = `e2e-agent-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
    const title = `Agent ${stem}`;
    const made: string[] = [];

    const client = new Client({ name: "e2e-agent", version: "1.0.0" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [path.join(ROOT, "cli", "anydag.mjs"), "mcp"],
        env: { ...(process.env as Record<string, string>), ANYDAG_HOME: HOME, ANYDAG_VAULT: "" },
        stderr: "pipe",
      }),
    );
    try {
      /* It sees the vault's tools: the page's whole surface, not a copy of the CLI's. */
      const tools = (await client.listTools()).tools.map((t) => t.name);
      for (const t of ["board_diagnose", "board_create", "board_patch", "task_create", "task_set", "vault_list"])
        expect(tools, t).toContain(t);
      const listed = (await call(client, "vault_list", {})).vaults as { id: string; open: boolean }[];
      expect(listed.some((v) => v.id === vault && v.open)).toBe(true);

      /* A draft is checked before anything is written: a link to a card that is not there says so, by
       code, and no file appears. */
      const bad = await call(client, "board_diagnose", { text: `${STACK.replace("api --> cache", "api --> ghost")}`, vault });
      expect(JSON.stringify(bad)).toMatch(/"(E|W)_[A-Z_]+"/);
      expect(fs.existsSync(path.join(BOARDS, `${stem}.board.md`))).toBe(false);

      /* The board is made, and the file is what was sent, with the id stamped. */
      const board = await call(client, "board_create", { name: stem, text: STACK, vault });
      expect(board.name).toBe(stem);
      const file = path.join(BOARDS, `${stem}.board.md`);
      made.push(file);
      expect(fs.readFileSync(file, "utf8")).toContain('service api "Orders API"');

      /* The page draws it. */
      await page.goto(`/?board=${stem}&snapshot=1`);
      await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
      await expect(page.locator('[data-dag-item="stack"] [data-dag-node="api"]')).toContainText("Orders API");

      /* One item is patched, and the rest of the file is the bytes it was. */
      const before = fs.readFileSync(file, "utf8");
      await call(client, "board_patch", {
        name: stem,
        ops: [{ id: "stack", body: 'service api "Orders service"\ndb cache "Cache"\napi --> cache' }],
        vault,
      });
      await expect.poll(() => fs.readFileSync(file, "utf8")).toBe(before.replace('"Orders API"', '"Orders service"'));
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
      await expect(page.locator('[data-dag-item="stack"] [data-dag-node="api"]')).toContainText("Orders service");

      /* A task is made and finished: a note whose lines are the answer. */
      const task = await call(client, "task_create", { title, folder: stem, state: "todo", vault });
      const taskName = String(task.name);
      const taskFile = path.join(BOARDS, `${taskName}.md`);
      made.push(taskFile);
      await expect.poll(() => fs.existsSync(taskFile)).toBe(true);
      expect(fs.readFileSync(taskFile, "utf8")).toMatch(/\nkind: task\n[^]*\nstate: todo\n/);
      await call(client, "task_set", { name: taskName, state: "done", vault });
      await expect.poll(() => fs.readFileSync(taskFile, "utf8")).toMatch(/\nstate: done\n/);
      /* The title is the file's name, and the change is a line of its log. */
      expect(taskName).toBe(`${stem}/${title}`);
      expect(fs.readFileSync(taskFile, "utf8")).toMatch(/## Log\n- [\d-]+ [\d:]+ {2}Todo to Done\n$/);
    } finally {
      await client.close();
      for (const f of made) fs.rmSync(f, { force: true });
      /* The folder the task was made in is this test's own, named in full. */
      if (stem.length > 8) fs.rmSync(path.join(BOARDS, stem), { recursive: true, force: true });
    }
  },
);
