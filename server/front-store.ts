/**
 * What each text's frontmatter says, **kept on disk in the app's home** (#656): `<home>/fronts.sqlite`,
 * a row per text of each vault folder listed, holding the stamp it was read at (`${mtimeMs}:${size}:${ino}`)
 * and its `Front`. It is what lets a server started again list a vault by `stat`ing it: the `Lister`
 * (`server/listing.ts`) starts from the stored fronts, takes one for a text whose stamp still matches,
 * and reads only the texts that moved while it was down — on 50,000 files the first listing after a
 * restart was as slow as a cold one, every frontmatter read and parsed again although nothing changed.
 *
 * **A cache, and only that.** A front is what a text's bytes say, and the stamp is what says the bytes
 * are the ones it was read from — the test the listing's memory has always made. A row another build
 * cut is not trusted (`codeOf`: a new build may read a frontmatter differently), a row whose stamp
 * moved is read again, a file of another shape is emptied, and with the file deleted the next listing
 * reads every text again. It is never in the vault, so opening a vault still writes nothing to it.
 *
 * Its own file beside `anydag.sqlite` rather than a table in it, as `parse.sqlite` is: the listing's
 * worker writes it on a connection of its own, and a cold listing's 50,000 rows held in one write there
 * would keep the server's thread — whose `Home` writes the index synchronously — waiting on the lock.
 *
 * **Its connection stays open between listings** (#1045). Closing the last connection to a database
 * checkpoints its log, syncs both files and deletes the log, and the next commit syncs a new one: opened
 * and closed around each write, a listing that changed one front waited on the disk several times — most
 * of what a write to a task cost, and seconds of it while another program was writing to the same disk.
 * One connection per thread, to the home it was last asked for; a file deleted or replaced under it is
 * opened again.
 *
 * Plain Node only: it is bundled into the listing's worker.
 */

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { hashOf } from "./code-hash";
import type { Front } from "./listing";

/** The shape of the file this code writes; a file of any other is emptied and made again — it is a cache. */
const SCHEMA = 1;

/**
 * The code that reads a front: the listing's worker beside this bundle, which the server's own bundle
 * names too when it lists inline — so the two take each other's rows rather than emptying them in turn —
 * else the file this is in (the unit suite's TypeScript).
 */
let code: string | undefined;
function codeOf(): string {
  if (code === undefined) {
    const here = fileURLToPath(import.meta.url);
    const worker = path.join(path.dirname(here), "list-worker.mjs");
    code = hashOf(fs.existsSync(worker) ? worker : here);
  }
  return code;
}

/** A front as it is stored: every field but the stamp, which has a column of its own. */
type Stored = Omit<Front, "stamp">;

/** The connection kept open: its database file, and which file on disk that was when it was opened. */
let held: { file: string; at: string; db: DatabaseSync } | null = null;

/** The file `file` names now — its device and inode — or `null` for none. */
function identity(file: string): string | null {
  const st = fs.statSync(file, { throwIfNoEntry: false });
  return st ? `${st.dev}:${st.ino}` : null;
}

/** Close the connection kept, if there is one: the next question opens its file again. */
function shut(): void {
  const was = held;
  held = null;
  try {
    was?.db.close();
  } catch {
    /* closed already */
  }
}

/** The connection to `home`'s `fronts.sqlite`: the one kept, while it is still that file, else one opened now. */
function connect(home: string): DatabaseSync {
  const file = path.join(home, "fronts.sqlite");
  if (held && held.file === file && held.at === identity(file)) return held.db;
  shut();
  const db = open(home, file);
  held = { file, at: identity(file)!, db };
  return db;
}

/** `file`, `home`'s `fronts.sqlite`, made — or emptied and made again, when another shape — if it must be. */
function open(home: string, file: string): DatabaseSync {
  fs.mkdirSync(home, { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "pragma journal_mode = wal; pragma busy_timeout = 5000; pragma synchronous = normal; pragma journal_size_limit = 8388608;",
    );
    const shape = (): number => Number((db.prepare("pragma user_version").get() as { user_version: number }).user_version);
    if (shape() !== SCHEMA) {
      tx(db, () => {
        if (shape() === SCHEMA) return; // another process made it meanwhile
        db.exec("drop table if exists fronts; drop table if exists roots;");
        /* One row per vault folder: the build whose rows it holds. */
        db.exec("create table roots (id integer primary key, root text not null unique, code text not null)");
        /* One row per text: its path in the folder, the stamp it was read at, and its front as JSON. */
        db.exec(`create table fronts (
          root_id integer not null,
          path text not null,
          stamp text not null,
          front text not null,
          primary key (root_id, path)
        ) without rowid`);
        db.exec(`pragma user_version = ${SCHEMA}`);
      });
    }
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}

function tx(db: DatabaseSync, run: () => void): void {
  db.exec("begin immediate");
  try {
    run();
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}

/** The id of `root`'s rows — made if there are none, and emptied and taken for this build when another build cut them. */
function rootOf(db: DatabaseSync, root: string): number {
  const code = codeOf();
  const row = db.prepare("select id, code from roots where root = ?").get(root) as { id: number; code: string } | undefined;
  if (row && row.code === code) return Number(row.id);
  if (row) {
    tx(db, () => {
      db.prepare("delete from fronts where root_id = ?").run(row.id);
      db.prepare("update roots set code = ? where id = ?").run(code, row.id);
    });
    return Number(row.id);
  }
  return Number(db.prepare("insert into roots (root, code) values (?, ?) returning id").get(root, code)!.id);
}

/**
 * `run` on `home`'s store; what goes wrong is said and is `fallback` — the store is a cache. A connection
 * something went wrong on is closed, so no statement or transaction of it is left behind.
 */
function using<T>(home: string, what: string, fallback: T, run: (db: DatabaseSync) => T): T {
  try {
    return run(connect(home));
  } catch (e) {
    console.warn(`anydag: ${what}: ${(e as Error)?.message ?? e}`);
    shut();
    return fallback;
  }
}

/** Every front kept for `root` by this build, by path; empty when there is none, or when it cannot be read. */
export function loadFronts(home: string, root: string): Map<string, Front> {
  return using(home, `reading every frontmatter of ${root} again`, new Map<string, Front>(), (db) => {
    const id = rootOf(db, root);
    const out = new Map<string, Front>();
    const rows = db.prepare("select path, stamp, front from fronts where root_id = ?").iterate(id) as Iterable<{
      path: string;
      stamp: string;
      front: string;
    }>;
    for (const r of rows) {
      const o = JSON.parse(r.front) as Stored;
      // Every field of `frontOf`'s, in its order: one it left `undefined` is not in the JSON.
      out.set(r.path, {
        stamp: r.stamp,
        id: o.id,
        title: o.title,
        task: o.task,
        project: o.project,
        joins: o.joins,
        event: o.event,
        tags: o.tags,
        asks: o.asks,
      });
    }
    return out;
  });
}

/**
 * One listing's changes to `root`'s rows, in one transaction: the fronts read again (`put`) and the
 * paths it no longer holds (`drop`). A write that fails leaves the rows as they were — a start after
 * it reads those texts again — and never fails the listing.
 */
export function saveFronts(
  home: string,
  root: string,
  put: readonly (readonly [string, Front])[],
  drop: readonly string[],
): void {
  using(home, `keeping what each frontmatter of ${root} says`, undefined, (db) => {
    const id = rootOf(db, root);
    const upsert = db.prepare(
      `insert into fronts (root_id, path, stamp, front) values (?, ?, ?, ?)
       on conflict (root_id, path) do update set stamp = excluded.stamp, front = excluded.front`,
    );
    const remove = db.prepare("delete from fronts where root_id = ? and path = ?");
    tx(db, () => {
      for (const [file, { stamp, ...rest }] of put) upsert.run(id, file, stamp, JSON.stringify(rest satisfies Stored));
      for (const file of drop) remove.run(id, file);
    });
  });
}
