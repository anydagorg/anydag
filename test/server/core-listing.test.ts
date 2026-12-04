/**
 * The Rust core's listing is the TypeScript's (#640): the walk, each folder's scan and the listing
 * with every document's stat and frontmatter, run both ways over the same fixtures — CRLF, a BOM,
 * mixed case, hidden files, links, names that sort differently as UTF-16 and as UTF-8, files that
 * cannot be read — and held equal to the byte, then `/__board/list` and `/__board/index` too.
 *
 * Needs the binding built (`npm run core:build`); without it this file is skipped, except under
 * `ANYDAG_CORE=on`, which is how CI's `core` job runs it, where a missing binding is a failure.
 */
import "./sqlite-shim";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Worker } from "node:worker_threads";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { core, coreBinary, coreFailed, useCore } from "../../server/core";
import { Lister, listVault, scanDir, useListWorker, walk } from "../../server/listing";
import { BOARD, makeEnv, NOTE, PDF, QUIZ, sweepTemps, TABLE, write, type Env } from "./helpers";

const BINARY = path.resolve(__dirname, "../../core/dist", coreBinary());
const built = fs.existsSync(BINARY);
const required = process.env.ANYDAG_CORE === "on";
const root0 = typeof process.getuid === "function" && process.getuid() === 0;
const TYPES: ReadonlySet<string> = new Set(["pdf", "png"]);

/** `f` run on the TypeScript and then on the core, each with its own state. */
function both<T>(f: () => T): { ts: T; rust: T } {
  useCore(null);
  const ts = f();
  useCore(BINARY);
  expect(core()).not.toBeNull();
  const rust = f();
  return { ts, rust };
}

/** Equal to the byte as JSON (which is what crosses the wire), and as values. */
function same<T>({ ts, rust }: { ts: T; rust: T }): void {
  expect(JSON.stringify(rust)).toBe(JSON.stringify(ts));
  expect(rust).toEqual(ts);
}

/** What the acceptance names — CRLF, a BOM, mixed case, hidden files, links — and the rest of the walk's rules. */
function fill(root: string, elsewhere: string): void {
  write(root, "plan.board.md", BOARD);
  write(root, "Plan B.BOARD.MD", BOARD.replace("title: t", "title: Shouting"));
  write(root, "Notes/Meeting notes.MD", NOTE);
  write(root, "crlf.md", "---\r\ntitle: Windows\r\nstatus: todo\r\ndue: 2026-01-02\r\n---\r\n- [ ] a\r\n- [x] b\r\n");
  write(root, "bom.md", "﻿---\ntitle: Marked\ntags: [one, Two]\n---\nbody\n");
  write(root, "bom-crlf.board.md", "﻿---\r\ntitle: Both\r\nid: b0mcrlf0\r\n---\r\n\r\n```md {#one}\r\nhi\r\n```\r\n");
  write(root, "mixed.md", "---\ntitle: Mixed\r\ntags: [a, b]\n---\r\nbody\n");
  write(root, "no-front.md", "just text, no frontmatter\n");
  write(root, "bom-only.md", "﻿just text behind a mark\n");
  write(root, "not-a-mapping.md", "---\nA sentence, not YAML.\n---\nbody\n");
  write(root, "broken.md", "---\ntitle: [unclosed\n---\n");
  write(root, "empty.md", "");
  write(root, "drill.quiz.md", QUIZ);
  write(root, "bare.quiz.md", "## One? {#q1}\n- [x] y\n- [ ] n\n");
  write(root, "deals.table.md", TABLE);
  write(
    root,
    "work/deep/task.md",
    "---\ntitle: Ship\nstatus: in-progress\npriority: high\n---\n```\n- [ ] not an item\n```\n- [x] done\n",
  );
  write(root, "work/deep/project.md", "---\nproject: active\nhue: coral\n---\n# P\n");
  write(root, "work/deep/event.md", "---\nstart: 2026-10-12T09:00\nend: 2026-10-12T10:00\n---\n# E\n");
  write(root, "twice.md", "---\ntitle: The md one\n---\n");
  write(root, "twice.note.md", "---\ntitle: The note.md one\n---\n");
  write(root, "Case.md", "---\ntitle: Upper\n---\n");
  write(root, "case.board.md", BOARD);
  write(root, "attachments/spec.pdf", PDF);
  write(root, "attachments/Photo.PNG", PDF);
  write(root, "attachments/notes.txt", "not a listed type");
  write(root, "attachments/.pdf", PDF);
  write(root, "Écoles.md", "---\ntitle: Écoles\n---\n");
  write(root, "～wave.md", "---\ntitle: Wave\n---\n");
  write(root, "😀smile.md", "---\ntitle: Smile\n---\n");
  write(root, "ΟΔΟΣ.md", "---\ntitle: Road\n---\n");
  write(root, "zz/日本.md", "---\ntitle: Nihon\n---\n");
  write(root, "2024/jan.md", NOTE);
  write(root, "10/x.md", NOTE);
  write(root, "deep/er/est/n.md", NOTE);
  fs.mkdirSync(path.join(root, "empty"));
  // Hidden and refused: never listed, never entered.
  write(root, ".hidden/ignored.md", NOTE);
  write(root, ".dot.md", NOTE);
  write(root, "node_modules/x.md", NOTE);
  write(root, "pics.assets/a.md", NOTE);
  write(root, "a.sync-conflict-20260101.md", NOTE);
  write(root, "b.icloud", NOTE);
  write(root, "con.md", NOTE);
  write(root, "LPT1.board.md", BOARD);
  write(root, "trail .md", NOTE);
  write(root, "dots..md", NOTE);
  write(root, "a:b.md", NOTE);
  write(root, "Aux/inside.md", NOTE);
  // Links: never followed, never listed.
  const outside = path.join(elsewhere, "outside");
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(outside, "secret.md"), "---\ntitle: Secret\n---\n");
  fs.symlinkSync(path.join(outside, "secret.md"), path.join(root, "link.md"));
  fs.symlinkSync(outside, path.join(root, "linked-folder"));
  fs.symlinkSync(path.join(root, "plan.board.md"), path.join(root, "inner-link.board.md"));
  fs.symlinkSync(root, path.join(root, "loop"));
}

/** What Linux allows and the rest refuse: a name that is not UTF-8, and text that is not either. */
function fillBytes(root: string): void {
  write(root, "latin1.md", Buffer.from("---\ntitle: caf\xe9\n---\nna\xefve\n", "latin1"));
  try {
    fs.writeFileSync(Buffer.from([...Buffer.from(root), 0x2f, 0x62, 0xff, 0x2e, 0x6d, 0x64]), NOTE);
    fs.writeFileSync(Buffer.from([...Buffer.from(root), 0x2f, 0x62, 0xfe, 0x2e, 0x6d, 0x64]), NOTE);
  } catch {
    /* a file system that stores names as UTF-8 only (APFS) */
  }
}

const locked: string[] = [];

/** A file and a folder nobody may read — which root can, so not under root. */
function lock(root: string): void {
  if (root0) return;
  const file = write(root, "locked.md", NOTE);
  const dir = path.dirname(write(root, "shut/inside.md", NOTE));
  for (const p of [file, dir]) {
    fs.chmodSync(p, 0);
    locked.push(p);
  }
}

describe.skipIf(!built && !required)("the core's listing against the TypeScript's", () => {
  let env: Env;
  beforeAll(() => {
    expect(built, `${BINARY} — run \`npm run core:build\``).toBe(true);
  });
  beforeEach(() => {
    env = makeEnv({ types: [...TYPES] });
    fill(env.root, env.homeDir);
  });
  afterEach(async () => {
    for (const p of locked.splice(0)) fs.chmodSync(p, 0o755);
    useCore(undefined);
    await env.cleanup();
    sweepTemps();
  });
  afterAll(() => {
    useCore(undefined);
  });

  it("walks the same documents, folders and marks, from the root and from a folder", () => {
    fillBytes(env.root);
    lock(env.root);
    same(both(() => walk(env.root, TYPES)));
    same(both(() => walk(env.root, TYPES, "work")));
    same(both(() => walk(env.root, TYPES, "no-such-folder")));
  });

  it("scans every folder the same, a gone one included", () => {
    fillBytes(env.root);
    lock(env.root);
    const { folders } = walk(env.root, TYPES);
    for (const rel of ["", ...folders, "no-such-folder", "plan.board.md"]) same(both(() => scanDir(env.root, rel, TYPES)));
  });

  it("lists the same stats and frontmatter, and again after the vault moved", () => {
    fillBytes(env.root);
    lock(env.root);
    const ts = new Lister(env.root);
    const rust = new Lister(env.root);
    const round = () => {
      useCore(null);
      const a = ts.list(TYPES);
      useCore(BINARY);
      const b = rust.list(TYPES);
      same({ ts: a, rust: b });
      return b;
    };
    const first = round();
    expect(first.docs.length).toBeGreaterThan(30);
    // Something changed, something went, something came, and something was only touched.
    write(env.root, "crlf.md", "---\r\ntitle: Windows, again\r\nstatus: done\r\n---\r\n");
    fs.rmSync(path.join(env.root, "twice.md"));
    write(env.root, "work/new.quiz.md", QUIZ);
    const later = new Date(Date.now() + 5_000);
    fs.utimesSync(path.join(env.root, "bom.md"), later, later);
    const second = round();
    // The texts that did not move kept the frontmatter read the first time.
    const at = (l: typeof first, file: string) => l.found[l.docs.findIndex((d) => d.file === file)]!.front;
    expect(at(second, "plan.board.md")).toBe(at(first, "plan.board.md"));
    expect(at(second, "crlf.md")?.title).toBe("Windows, again");
  });

  it("reads a text again itself when the core kept one this lister holds nothing for", () => {
    const rust = new Lister(env.root);
    useCore(BINARY);
    rust.list(TYPES);
    (rust as unknown as { fronts: Map<string, unknown> }).fronts = new Map();
    const again = rust.list(TYPES);
    useCore(null);
    same({ ts: new Lister(env.root).list(TYPES), rust: again });
  });

  it("answers /__board/list and /__board/index with the same bodies", async () => {
    const bodies = async (e: Env): Promise<string[]> => {
      const app = createApp({ session: new Session(e.home, e.vault, "test"), token: "t", page: null });
      const headers = { "x-anydag-token": "t", host: "127.0.0.1" };
      const at = (p: string) => `http://127.0.0.1${p}?vault=${e.vault.id}`;
      return [
        await (await app.request(at("/__board/list"), { headers })).text(),
        await (await app.request(at("/__board/index"), { headers })).text(),
      ];
    };
    // One home, so a text with no id keeps the provisional one it was given the first time.
    useCore(null);
    const off = await bodies(env);
    env = env.reopen();
    useCore(BINARY);
    const on = await bodies(env);
    expect(on[0]).toBe(off[0]);
    expect(on[1]).toBe(off[1]);
    expect(JSON.parse(on[0]!).titles["Plan B"]).toBe("Shouting");
    // And the other way round, from a home of its own.
    env = env.reopen({ freshHome: true });
    const on2 = await bodies(env);
    env = env.reopen();
    useCore(null);
    const off2 = await bodies(env);
    expect(on2).toEqual(off2);
  });
});

describe.skipIf(!built && !required)("the core on the listing's worker", () => {
  /* A folder, not `makeEnv`'s vault: a vault watched from the start (`ANYDAG_TEST_WATCH`) lists on
     the worker, and switching the worker under a listing in flight leaves it waiting for good. */
  let root: string;
  let elsewhere: string;
  let dir: string;
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-core-worker-"));
    const { build } = await import("esbuild");
    await build({
      entryPoints: { "list-worker": path.resolve(__dirname, "../../server/list-worker.ts") },
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      outdir: dir,
      outExtension: { ".js": ".mjs" },
      banner: { js: "import{createRequire as __acr}from'node:module';const require=__acr(import.meta.url);" },
      logLevel: "warning",
    });
    // Beside the worker, where `server/core.ts` looks from a bundle — as `server/build.mjs` puts it.
    fs.copyFileSync(BINARY, path.join(dir, coreBinary()));
  });
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-core-vault-"));
    elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-core-elsewhere-"));
    fill(root, elsewhere);
  });
  afterEach(() => {
    useListWorker(undefined);
    useCore(undefined);
    for (const p of [root, elsewhere]) fs.rmSync(p, { recursive: true, force: true });
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("loads on a worker thread, which a binding must be built to allow", async () => {
    const code = `const { parentPort, workerData } = require("node:worker_threads");
      const c = require(workerData.binary);
      parentPort.postMessage(c.walk(workerData.root, ["pdf"], "").files.length);`;
    const w = new Worker(code, { eval: true, workerData: { binary: BINARY, root: root } });
    const n = await new Promise((ok, no) => {
      w.once("message", ok);
      w.once("error", no);
    });
    await w.terminate();
    expect(n).toBeGreaterThan(20);
  });

  it("answers on the worker what the TypeScript answers inline", async () => {
    useListWorker(path.join(dir, "list-worker.mjs"));
    const onWorker = await listVault(new Lister(root), TYPES);
    useListWorker(null);
    useCore(null);
    same({ ts: new Lister(root).list(TYPES), rust: onWorker });
  });
});

describe("the core's loader", () => {
  afterEach(() => {
    useCore(undefined);
  });

  it("lists in TypeScript, and says so once, when the binding will not load", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad = path.join(os.tmpdir(), `anydag-core-bad-${process.pid}.node`);
    fs.writeFileSync(bad, "not a shared library");
    try {
      useCore(bad);
      expect(core()).toBeNull();
      expect(core()).toBeNull();
      expect(warned).toHaveBeenCalledTimes(1);
    } finally {
      warned.mockRestore();
      fs.rmSync(bad, { force: true });
    }
  });

  it.skipIf(!built)("goes back to the TypeScript for good when a call into the binding throws", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      useCore(BINARY);
      expect(core()).not.toBeNull();
      coreFailed(new Error("boom"));
      expect(core()).toBeNull();
      expect(warned).toHaveBeenCalledTimes(1);
    } finally {
      warned.mockRestore();
    }
  });

  it("is not looked for from the source unless ANYDAG_CORE=on", () => {
    expect(process.env.ANYDAG_CORE === "on" || core() === null).toBe(true);
  });
});
