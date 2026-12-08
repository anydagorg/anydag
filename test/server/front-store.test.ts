/**
 * What each text's frontmatter says, kept in the app's home (#656): a server started again on the same
 * home lists from the stored fronts, re-reading only what moved while it was down, and answers
 * `/__board/list` and `/__board/index` byte for byte what reading every text answers.
 */
import "./sqlite-shim";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { loadFronts, saveFronts } from "../../server/front-store";
import { Home } from "../../server/home";
import type { Front } from "../../server/listing";
import { Vault } from "../../server/vault";
import { BOARD, NOTE, PDF, QUIZ, TABLE, makeEnv, sweepTemps, write, type Env } from "./helpers";

let env: Env;
beforeEach(() => {
  env = makeEnv();
});
afterEach(async () => {
  await env.cleanup();
  sweepTemps();
});

const at = (rel: string): string => path.join(env.root, ...rel.split("/"));

/** Every kind, every field a front holds, and the spellings a frontmatter comes in. */
function fill(): void {
  write(env.root, "plan.board.md", BOARD);
  write(env.root, "work/Onboarding.md", NOTE);
  write(env.root, "work/twice.md", "---\ntitle: The md one\n---\n");
  write(env.root, "work/twice.note.md", "---\ntitle: The note.md one\n---\n");
  write(
    env.root,
    "work/deep/task.md",
    "---\ntitle: Ship\nkind: task\nstate: in-progress\ndue: 2026-01-02\nstart: 2025-12-30\npriority: high\ntags: [launch, Q1]\n---\n- [x] one\n- [ ] two\n",
  );
  write(env.root, "work/deep/quick.md", "---\nkind: task\nstate: todo\n---\n");
  write(env.root, "work/deep/project.md", "---\nproject: active\nhue: coral\n---\n# P\n");
  write(env.root, "work/deep/event.md", "---\nstart: 2026-10-12T09:30\nend: 2026-10-12T11:00+02:00\n---\n# E\n");
  write(env.root, "Templates/Chore.md", "---\ntitle: Chore {{date}}\nkind: task\nstate: todo\n---\n");
  write(env.root, "drill.quiz.md", QUIZ);
  write(env.root, "empty.quiz.md", "---\ntitle: Nothing asked\n---\n");
  write(env.root, "deals.table.md", TABLE);
  write(env.root, "own-id.md", "---\nid: 0123456789\ntitle: Mine\n---\n");
  write(env.root, "bad-id.md", "---\nid: not an id!\n---\n");
  write(env.root, "crlf.md", "\uFEFF---\r\ntitle: Windows\r\ntags: [a]\r\n---\r\n#inline body\r\n");
  write(env.root, "unicode.md", '---\ntitle: "Café — 日本 😀 \\u00e9"\n---\n');
  write(env.root, "untitled.md", "no frontmatter at all\n");
  write(env.root, "blank.md", "");
  write(env.root, "attachments/spec.pdf", PDF);
  write(env.root, ".hidden/ignored.md", NOTE);
  fs.mkdirSync(at("empty"));
}

/** What a server on `home` answers `/__board/list` and `/__board/index`, as the bytes it sends. */
async function answers(e: Env): Promise<{ list: string; index: string }> {
  const app = createApp({ session: new Session(e.home, e.vault, "test"), token: "t", page: null });
  const ask = async (route: string): Promise<string> => {
    const res = await app.request(`http://127.0.0.1${route}`, { headers: { "x-anydag-token": "t", host: "127.0.0.1" } });
    expect(res.status).toBe(200);
    return res.text();
  };
  return { list: await ask("/__board/list"), index: await ask("/__board/index") };
}

/** The server stopped: nothing hears the vault until `start`. */
const stop = (): Promise<void> => env.vault.close();

/** The server started again on the same home: a new `Vault`, whose listing remembers nothing. */
function start(): void {
  env = env.reopen();
}

async function restart(): Promise<void> {
  await stop();
  start();
}

/**
 * What a home with the same index and no stored fronts answers — every text read: a copy of
 * `anydag.sqlite` alone, so the ids and created dates are the ones `env`'s home holds.
 */
async function readingEverything(): Promise<{ list: string; index: string }> {
  await stop();
  env.home.db.exec("pragma wal_checkpoint(truncate)");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-home-"));
  try {
    fs.copyFileSync(path.join(env.homeDir, "anydag.sqlite"), path.join(dir, "anydag.sqlite"));
    const home = new Home(dir);
    const vault = new Vault(env.root, home);
    const other: Env = { ...env, homeDir: dir, home, vault };
    try {
      return await answers(other);
    } finally {
      await vault.close();
      home.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    start();
  }
}

/** Every file under `root` and its bytes, dot-folders included: what opening must not change. */
function bytesOf(root: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const abs = path.join(e.parentPath, e.name);
    out.set(path.relative(root, abs), fs.readFileSync(abs, "base64"));
  }
  return out;
}

/** The stored fronts' file in `env`'s home, opened to read or change a row. */
function stored<T>(run: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(path.join(env.homeDir, "fronts.sqlite"));
  try {
    return run(db);
  } finally {
    db.close();
  }
}

/** A stored front's title set to `title`, its stamp left: what says the row, not the file, answered. */
function storeTitle(file: string, title: string): void {
  stored((db) => {
    const row = db.prepare("select front from fronts where path = ?").get(file) as { front: string } | undefined;
    expect(row).toBeDefined();
    db.prepare("update fronts set front = ? where path = ?").run(JSON.stringify({ ...JSON.parse(row!.front), title }), file);
  });
}

describe("the stored fronts", () => {
  it("a server started again answers what the first one did, byte for byte, writing nothing to the vault", async () => {
    fill();
    const first = await answers(env);
    expect(fs.existsSync(path.join(env.homeDir, "fronts.sqlite"))).toBe(true);
    expect(stored((db) => (db.prepare("select count(*) n from fronts").get() as { n: number }).n)).toBeGreaterThan(15);
    await restart();
    const vault = bytesOf(env.root);
    const again = await answers(env);
    expect(again.list).toBe(first.list);
    expect(again.index).toBe(first.index);
    expect(bytesOf(env.root)).toEqual(vault);
    expect(await readingEverything()).toEqual(first);
  });

  it("a stored front whose stamp still matches is taken, and the file is not read", async () => {
    fill();
    await env.vault.tree();
    await restart();
    storeTitle("work/Onboarding.md", "From the store");
    expect((await env.vault.tree()).titles["work/Onboarding"]).toBe("From the store");
  });

  it("files changed while the server was down are read again; the rest is taken as it was", async () => {
    fill();
    write(env.root, "a.md", "---\ntitle: AAAA\n---\n");
    write(env.root, "b.md", "---\ntitle: BBBB\n---\n");
    const when = new Date("2026-01-01T00:00:00Z");
    for (const f of ["a.md", "b.md"]) fs.utimesSync(at(f), when, when);
    await env.vault.tree();
    await stop();

    // A text edited; one touched, its bytes the same; one rewritten to the same size at the same mtime,
    // as a new file renamed over it; two of one size and one mtime swapped; one deleted, one moved, one made.
    write(env.root, "work/Onboarding.md", "---\ntitle: Onboarding, edited\n---\n");
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(at("untitled.md"), later, later);
    const st = fs.statSync(at("plan.board.md"));
    const same = BOARD.replace("title: t", "title: u");
    expect(same.length).toBe(BOARD.length);
    fs.writeFileSync(at("plan.board.tmp"), same);
    fs.utimesSync(at("plan.board.tmp"), st.atime, st.mtime);
    fs.renameSync(at("plan.board.tmp"), at("plan.board.md"));
    fs.renameSync(at("a.md"), at("swap.tmp"));
    fs.renameSync(at("b.md"), at("a.md"));
    fs.renameSync(at("swap.tmp"), at("b.md"));
    fs.rmSync(at("drill.quiz.md"));
    fs.renameSync(at("work/deep/task.md"), at("moved-task.md"));
    write(env.root, "work/made.md", "---\ntitle: Made\nkind: task\nstate: done\n---\n");
    start();

    const again = await answers(env);
    const tree = JSON.parse(again.list) as { titles: Record<string, string>; tasks: Record<string, unknown> };
    expect(tree.titles["work/Onboarding"]).toBe("Onboarding, edited");
    expect(tree.titles.plan).toBe("u");
    expect(tree.titles.a).toBe("BBBB");
    expect(tree.titles.b).toBe("AAAA");
    expect(tree.titles["moved-task"]).toBe("Ship");
    expect(tree.tasks["work/made"]).toMatchObject({ state: "done" });
    expect(again).toEqual(await readingEverything());

    // And the rows now hold what was read: a third start answers the same again.
    await restart();
    expect(await answers(env)).toEqual(again);
    const paths = stored((db) => (db.prepare("select path from fronts").all() as { path: string }[]).map((r) => r.path));
    expect(paths).toContain("moved-task.md");
    expect(paths).not.toContain("work/deep/task.md");
    expect(paths).not.toContain("drill.quiz.md");
  });

  it("a write goes on the connection the last one left open, and a file deleted under it is made again", () => {
    // The store asked directly, on a home no vault lists: a watched vault answers from its kept listing.
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-home-"));
    const log = path.join(home, "fronts.sqlite-wal");
    const save = (file: string): void => saveFronts(home, env.root, [[file, { stamp: "1:1:1" } as Front]], []);
    try {
      save("a.md");
      // Closing the last connection checkpoints the log and deletes it, syncing the disk each time (#1045).
      expect(fs.existsSync(log)).toBe(true);
      save("b.md");
      expect(fs.existsSync(log)).toBe(true);
      expect([...loadFronts(home, env.root).keys()].sort()).toEqual(["a.md", "b.md"]);

      for (const f of fs.readdirSync(home)) fs.rmSync(path.join(home, f));
      save("c.md");
      expect(fs.existsSync(path.join(home, "fronts.sqlite"))).toBe(true);
      expect([...loadFronts(home, env.root).keys()]).toEqual(["c.md"]);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it("a row another build cut is not trusted", async () => {
    fill();
    await env.vault.tree();
    await restart();
    storeTitle("work/Onboarding.md", "From another build");
    stored((db) => db.prepare("update roots set code = 'another build'").run());
    expect((await env.vault.tree()).titles["work/Onboarding"]).toBe("Onboarding");
    // Taken for this build, and filled again.
    expect(stored((db) => db.prepare("select code from roots").get() as { code: string }).code).not.toBe("another build");
    expect(stored((db) => (db.prepare("select count(*) n from fronts").get() as { n: number }).n)).toBeGreaterThan(15);
  });

  it("a file of another shape is emptied and made again; one that cannot be opened is a listing from the disk", async () => {
    fill();
    await stop();
    stored((db) => {
      db.exec("create table fronts (junk text); insert into fronts values ('x'); pragma user_version = 99;");
    });
    start();
    const t = await env.vault.tree();
    expect(t.titles["work/Onboarding"]).toBe("Onboarding");
    expect(stored((db) => (db.prepare("pragma user_version").get() as { user_version: number }).user_version)).toBe(1);

    await restart();
    const before = await answers(env);
    await stop();
    for (const f of fs.readdirSync(env.homeDir)) if (f.startsWith("fronts.sqlite")) fs.rmSync(path.join(env.homeDir, f));
    fs.mkdirSync(path.join(env.homeDir, "fronts.sqlite"));
    start();
    const warned: unknown[] = [];
    const warn = console.warn;
    console.warn = (...a: unknown[]) => warned.push(a);
    try {
      expect(await answers(env)).toEqual(before);
    } finally {
      console.warn = warn;
    }
    expect(warned.length).toBeGreaterThan(0);
  });
});
