/**
 * `anydag tasks convert` (#722) over a real vault, through the real routes: the server in this
 * process, no socket. A dry run leaves the vault byte for byte, a run converts it without moving a
 * file, a second run changes nothing, and a file edited mid-run is skipped, named and left as the
 * other writer left it. One note's rules are `test/convert.test.ts`'s.
 */
import "./sqlite-shim";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Io } from "../../cli/context";
import { main, type Reach } from "../../cli/main";
import { connect } from "../../server/connect";

let root = "";
let home = "";
let env: NodeJS.ProcessEnv;

const FILES: Record<string, string> = {
  /* A folder that is a vault already: the first opening of one that is not writes this file, as any command would. */
  ".anydag/vault.json": '{\n "id": "k3f9x2m1qa"\n}\n',
  "Tasks/plain.md": "---\ntitle: Plain task\nstatus: todo\npriority: high\n---\nThe words.\n",
  "work/pricing/pricing.md": "---\ntitle: Pricing relaunch\nproject: active\nhue: coral\n---\nWhy.\n",
  "work/pricing/book.md": "---\ntitle: Book the room\nstatus: in-progress\ndue: 2026-10-03\n---\n",
  "work/pricing/sent.md": "﻿---\r\nstatus: done\r\n---\r\nSent.\r\n",
  "work/pricing/kickoff.md": "---\nstart: 2026-10-12T09:00+02:00\n---\n",
  "work/pricing/why.md": "---\ntitle: Why\n---\nSee [[Book the room]].\n",
  "new.md": "---\nkind: task\nnumber: 5\nstate: backlog\n---\n",
  "post.md": "---\nstatus: draft\n---\nA post.\n",
  "words.md": "No frontmatter.\n",
  "plan.board.md": "```md {#a}\nstatus: todo\n```\n",
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-convert-vault-"));
  home = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-convert-home-"));
  env = { ANYDAG_HOME: home, ANYDAG_VAULT: root };
  for (const [name, text] of Object.entries(FILES)) put(name, text);
});
afterEach(() => {
  for (const p of [root, home]) fs.rmSync(p, { recursive: true, force: true });
});

function put(name: string, text: string) {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const read = (name: string): string => fs.readFileSync(path.join(root, name), "utf8");

/** Every file and folder of the vault, a file with its bytes. */
function everything(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of fs.readdirSync(root, { recursive: true, encoding: "utf8" }).sort()) {
    const at = path.join(root, name);
    out[name] = fs.statSync(at).isDirectory() ? "/" : fs.readFileSync(at).toString("base64");
  }
  return out;
}

/** One command; `before` is told each request as it is sent, for a writer that gets in between. */
async function anydag(argv: string[], before?: (method: string, url: URL) => void) {
  const out: string[] = [];
  const err: string[] = [];
  const sent: string[] = [];
  const io: Io = {
    out: (l) => out.push(`${l}\n`),
    err: (l) => err.push(`${l}\n`),
    write: (c) => out.push(String(c)),
    stdinIsTTY: false,
    stdoutIsTTY: false,
    readStdin: async () => "",
    ask: async () => "",
  };
  const reach: Reach = async (opts) => {
    const conn = await connect(opts);
    return {
      ...conn,
      fetch: (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        sent.push(`${method} ${url.pathname}`);
        before?.(method, url);
        return conn.fetch(input, init);
      },
    };
  };
  const code = await main(argv, io, env, reach);
  return { code, out: out.join(""), err: err.join(""), sent };
}

const writing = (method: string, url: URL, name: string): boolean =>
  method === "POST" && url.pathname === "/__board/put" && url.searchParams.get("name") === name;

const numberIn = (name: string): number => Number(/^number: (\d+)$/m.exec(read(name))![1]);

describe("anydag tasks convert", () => {
  it("opening and listing a vault converts nothing", async () => {
    const was = everything();
    const listed = await anydag(["ls", "--json"]);
    expect(listed.code, listed.err).toBe(0);
    expect(Object.keys(JSON.parse(listed.out).tasks)).toEqual(["new"]);
    expect(everything()).toEqual(was);
  });

  it("dry run prints every file and line, sends no write, and leaves the vault byte for byte", async () => {
    const was = everything();
    const dry = await anydag(["tasks", "convert", "--dry-run"]);
    expect(dry.code, dry.err).toBe(0);
    expect(everything()).toEqual(was);
    expect(dry.sent.filter((s) => !s.startsWith("GET "))).toEqual([]);
    expect(dry.out).toContain("Tasks/plain  (task)\n  - status: todo\n  + kind: task\n  + number: ");
    expect(dry.out).toContain(
      "work/pricing/pricing  (project)\n  - project: active\n  - hue: coral\n  + kind: project\n  + state: active\n",
    );
    expect(dry.out).toContain("  + project: Pricing relaunch\n");
    expect(dry.out).toContain("work/pricing/kickoff  (event)\n  + kind: event\n");
    expect(dry.out).toContain("its line endings become LF");
    expect(dry.out).toContain('.anydag/tasks.json  (the vault\'s task count)\n  - "last": 0\n  + "last": 8\n');
    expect(dry.out).toContain("Would convert 3 tasks, 1 project and 1 event. Nothing was written.");
    expect(dry.out).toContain("post — its `status:` is `draft`");
  });

  it("converts the vault where it is, with the numbers the dry run said, and a second run changes nothing", async () => {
    const was = everything();
    const dry = JSON.parse((await anydag(["tasks", "convert", "--dry-run", "--json"])).out);
    const run = await anydag(["tasks", "convert"]);
    expect(run.code, run.err).toBe(0);
    expect(run.out).toContain("Converted 3 tasks, 1 project and 1 event.");
    expect(run.out).toContain("Left alone:\n  post — ");

    /* No file moved or renamed: the same names, and the vault's task count beside them. */
    const documents = (all: Record<string, string>) => Object.keys(all).filter((n) => !n.startsWith(".anydag"));
    expect(documents(everything())).toEqual(documents(was));
    for (const file of dry.files) if (file.number) expect(numberIn(`${file.name}.md`)).toBe(file.number);
    const numbers = ["Tasks/plain.md", "work/pricing/book.md", "work/pricing/sent.md"].map(numberIn);
    expect(numbers.sort()).toEqual([6, 7, 8]);
    expect(JSON.parse(read(".anydag/tasks.json"))).toEqual({ last: 8 });

    /* LF, no mark; the colour gone; nothing else of the author's touched. */
    expect(read("work/pricing/sent.md")).toMatch(
      /^---\nkind: task\nnumber: \d\nstate: done\nproject: Pricing relaunch\n(id: \w+\n)?---\nSent\.\n$/,
    );
    expect(read("work/pricing/pricing.md")).toBe("---\ntitle: Pricing relaunch\nkind: project\nstate: active\n---\nWhy.\n");
    expect(read("work/pricing/kickoff.md")).toBe("---\nkind: event\nstart: 2026-10-12T09:00+02:00\n---\n");
    for (const name of ["work/pricing/why.md", "new.md", "post.md", "words.md", "plan.board.md"])
      expect(read(name)).toBe(FILES[name]);

    const listed = JSON.parse((await anydag(["ls", "--json"])).out);
    expect(Object.keys(listed.tasks).sort()).toEqual(["Tasks/plain", "new", "work/pricing/book", "work/pricing/sent"]);
    expect(listed.projects).toEqual({ "work/pricing/pricing": { state: "active" } });
    expect(listed.joins).toEqual({
      "work/pricing/book": { project: "Pricing relaunch" },
      "work/pricing/sent": { project: "Pricing relaunch" },
    });

    const converted = everything();
    const again = await anydag(["tasks", "convert"]);
    expect(again.code, again.err).toBe(0);
    expect(again.out).toContain("Converted 0 tasks, 0 projects and 0 events.");
    expect(again.sent.filter((s) => !s.startsWith("GET "))).toEqual([]);
    expect(everything()).toEqual(converted);
  });

  it("skips and names a file edited mid-run, holds its project back, and finishes both on the next run", async () => {
    const theirs = "---\ntitle: Book the room\nstatus: done\n---\nBooked.\n";
    let edited = false;
    const run = await anydag(["tasks", "convert"], (method, url) => {
      if (edited || !writing(method, url, "work/pricing/book")) return;
      edited = true;
      put("work/pricing/book.md", theirs);
    });
    expect(run.code, run.err).toBe(3);
    expect(read("work/pricing/book.md")).toBe(theirs);
    expect(run.out).toContain("work/pricing/book — it changed while the command ran, and was not overwritten");
    expect(run.out).toContain("work/pricing/pricing — not converted yet: work/pricing/book in its folder was skipped");
    expect(read("work/pricing/pricing.md")).toBe(FILES["work/pricing/pricing.md"]);
    expect(run.sent.filter((s) => s === "POST /__board/put")).toHaveLength(4);
    expect(read("Tasks/plain.md")).toContain("kind: task");

    const again = await anydag(["tasks", "convert"]);
    expect(again.code, again.err).toBe(0);
    expect(again.out).toContain("Converted 1 task, 1 project and 0 events.");
    expect(read("work/pricing/book.md")).toMatch(/kind: task\nnumber: \d+\nstate: done\nproject: Pricing relaunch\n/);
    expect(read("work/pricing/pricing.md")).toContain("kind: project");
  });

  it("skips and names a project note edited mid-run", async () => {
    const theirs = "---\ntitle: Pricing relaunch\nproject: paused\n---\n";
    const run = await anydag(["tasks", "convert"], (method, url) => {
      if (writing(method, url, "work/pricing/pricing")) put("work/pricing/pricing.md", theirs);
    });
    expect(run.code, run.err).toBe(3);
    expect(read("work/pricing/pricing.md")).toBe(theirs);
    expect(run.out).toContain("work/pricing/pricing — it changed while the command ran, and was not overwritten");
    expect((await anydag(["tasks", "convert"])).code).toBe(0);
    expect(read("work/pricing/pricing.md")).toContain("kind: project\nstate: paused\n");
  });
});
