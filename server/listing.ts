/**
 * The vault's listing as the disk gives it: every document and folder, and what each text's
 * frontmatter says. Nothing here knows the index, ids or the watcher — `Vault.tree()` brings the
 * index into line with what this returns.
 *
 * **It runs on a thread of its own** (`server/list-worker.ts`): on 50,000 files the walk and the
 * frontmatter reads are 4 s of reading and YAML, and on the server's one thread that was every
 * request waiting behind the first listing, the board the person opened included (#283). Where no
 * worker is built beside the bundle — the unit suite runs the TypeScript — or
 * `ANYDAG_LIST_INLINE=1`, it runs inline, the same code.
 *
 * **The walk and the reads are the Rust core's when it is there** (`server/core.ts`, #640): the same
 * rules, the same order and the same numbers, so a listing is the same whichever side made it —
 * `test/server/core-listing.test.ts` holds the two to each other. What a frontmatter says is read
 * here in both cases (`frontOf`): the core hands over the text.
 *
 * Plain Node and pure `src/` imports only: it is bundled into the worker on its own.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

import { eventOfFront, type NoteEvent } from "../src/note/event";
import { readFront } from "../src/note/front";
import { joinOfFront, projectOfFront, type Joined, type Project } from "../src/note/project";
import { tagsOfFront } from "../src/note/tags";
import { indexedTaskOfFront, type Task } from "../src/note/task";
import { parseQuiz } from "../src/quiz/parse";
import { titleOfFront } from "../src/refs/extract";
import {
  core,
  coreFailed,
  FOLDER,
  FOUND,
  KIND_CODES,
  type NativeLister,
  type RawListing,
  type RawRead,
  type RawScan,
  type RawWalk,
} from "./core";
import { loadFronts, saveFronts } from "./front-store";
import { idOfFront } from "./ids";
import { classify, ignored, type Kind, refusal, type TextKind } from "./names";

export interface Listed {
  kind: Kind;
  name: string;
  /** The stored file, vault-relative and `/`-separated. */
  file: string;
}

/** What one text's frontmatter says, against the stat it was read at. */
export interface Front {
  stamp: string;
  id: string | null | false;
  title: string | undefined;
  task: Task | undefined;
  project: Project | undefined;
  /** The project a note says it is in (`project:`, #719), any note but a project; `undefined` for none. */
  joins?: Joined | undefined;
  event: NoteEvent | undefined;
  /** The frontmatter's `tags:`, every kind; `undefined` for none, which is most texts. */
  tags: string[] | undefined;
  asks: (string | null)[] | undefined;
}

/** What the listing read of one document: a text's frontmatter, a file's size, and when it was born. */
export interface Found {
  front: Front | null;
  size: number | null;
  /** Birth time, else modification time, in ms; `null` when the file went between the walk and the stat. */
  born: number | null;
}

export interface Listing extends Walked {
  /** One per doc, in `docs`' order. */
  found: Found[];
}

/**
 * What a document's frontmatter gives the listing's maps, by the map each goes under — the tree's and
 * the kept listing's (`server/kept.ts`) alike. A template gives none of them.
 */
export const FRONT_KEYS = [
  ["task", "tasks"],
  ["project", "projects"],
  ["joins", "joins"],
  ["event", "events"],
  ["tags", "tags"],
] as const;

/** What a note's change in the feed says it is, and the project it is in — all `null` for a template. */
export const noteChange = (f: Front, own: boolean) => ({
  task: (own && f.task) || null,
  project: (own && f.project) || null,
  joins: (own && f.joins) || null,
  event: (own && f.event) || null,
});

/**
 * What one text's frontmatter says. `changed` is the file's modified time, in ms, when the caller
 * has stat it — a task carries it as when it last changed, which is the file's and never a line in it.
 *
 * The block is found and its YAML parsed **once** (`readFront`), and each reader is handed that:
 * every reader parsing it again was five parses a note, and most of a cold listing of 50,000 (#655).
 */
export function frontOf(kind: TextKind, text: string, stamp: string, changed: number | null = null): Front {
  let asks: (string | null)[] | undefined;
  if (kind === "quiz") {
    try {
      asks = parseQuiz(text).questions.map((q) => q.id ?? null);
    } catch {
      asks = [];
    }
  }
  const front = readFront(text);
  const tags = tagsOfFront(front);
  return {
    stamp,
    id: idOfFront(front),
    title: titleOfFront(front),
    task: kind === "note" ? indexedTaskOfFront(text, front, changed) : undefined,
    project: kind === "note" ? projectOfFront(front) : undefined,
    joins: kind === "note" ? joinOfFront(front) : undefined,
    event: kind === "note" ? eventOfFront(front) : undefined,
    tags: tags.length ? tags : undefined,
    asks,
  };
}

/** One folder's own documents and folders, and its mtime read before them — `null` when it is gone. */
export interface Scanned {
  docs: Listed[];
  folders: string[];
  /** Both, in the folder's sorted order: a folder is a string. */
  order: (Listed | string)[];
  mark: number | null;
}

/**
 * What one folder holds directly, by the walk's rules: sorted, nothing ignored or refused, no link
 * followed, and `plan.md` beside `plan.note.md` listed once. Its mtime is read **before** its entries,
 * so a change landing between the two moves it again and is not missed by whoever compares it.
 */
export function scanDir(root: string, rel: string, types: ReadonlySet<string>): Scanned {
  const c = core();
  if (c) {
    try {
      return scannedOf(c.scan(root, rel, [...types]));
    } catch (e) {
      coreFailed(e);
    }
  }
  return scanDirTs(root, rel, types);
}

function scanDirTs(root: string, rel: string, types: ReadonlySet<string>): Scanned {
  const dir = rel ? path.join(root, ...rel.split("/")) : root;
  const prefix = rel ? `${rel}/` : "";
  let mark: number;
  let entries: fs.Dirent[];
  try {
    mark = fs.statSync(dir).mtimeMs;
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { docs: [], folders: [], order: [], mark: null }; // a folder listed a moment ago and gone now: the disk's other writer
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const docs: Listed[] = [];
  const folders: string[] = [];
  const order: (Listed | string)[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    if (ignored(e.name)) continue;
    const at = prefix + e.name;
    if (e.isDirectory()) {
      if (!refusal(at)) {
        folders.push(at);
        order.push(at);
      }
      continue;
    }
    if (!e.isFile()) continue;
    const found = classify(at, types);
    if (!found || refusal(found.name)) continue;
    // `plan.md` beside `plan.note.md` is one name twice; the `.md` is the note.
    const key = `${found.kind === "file" ? "file" : "text"}:${found.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const d: Listed = { kind: found.kind, name: found.name, file: at };
    docs.push(d);
    order.push(d);
  }
  return { docs, folders, order, mark };
}

/** What a walk found: every document and folder, and each folder's mtime (`""` is the root's). */
export interface Walked {
  docs: Listed[];
  folders: string[];
  marks: Record<string, number>;
}

/** Every document of every kind under `from` (the root when empty), and every folder, sorted. Never follows a link. */
export function walk(root: string, types: ReadonlySet<string>, from = ""): Walked {
  const c = core();
  if (c) {
    try {
      return walkedOf(c.walk(root, [...types], from));
    } catch (e) {
      coreFailed(e);
    }
  }
  return walkTs(root, types, from);
}

function walkTs(root: string, types: ReadonlySet<string>, from: string): Walked {
  const docs: Listed[] = [];
  const folders: string[] = [];
  const marks: Record<string, number> = {};
  const into = (rel: string): void => {
    const s = scanDirTs(root, rel, types);
    if (s.mark === null) return;
    marks[rel] = s.mark;
    for (const x of s.order) {
      if (typeof x !== "string") docs.push(x);
      else {
        folders.push(x);
        into(x);
      }
    }
  };
  into(from);
  return { docs, folders, marks };
}

/**
 * One document's stat and, for a text, its frontmatter — `had` again when the stat has not moved,
 * read otherwise. A path that is a link, or that leads out of the vault (a folder swapped for a link
 * after the walk), is not read: the walk never follows one, and neither does this.
 */
export function readFound(root: string, d: Listed, had: Front | undefined, inside: (abs: string) => boolean): Found {
  const none: Found = { front: null, size: null, born: null };
  const abs = path.join(root, ...d.file.split("/"));
  let st: fs.Stats;
  try {
    st = fs.lstatSync(abs);
    if (!st.isFile() || !inside(abs)) return none;
  } catch {
    return none;
  }
  const born = st.birthtimeMs || st.mtimeMs;
  if (d.kind === "file") return { front: null, size: st.size, born };
  const stamp = stampOf(st);
  if (had?.stamp === stamp) return { front: had, size: null, born };
  let text: string;
  try {
    text = fs.readFileSync(abs, "utf8");
  } catch {
    return { ...none, born };
  }
  return { front: frontOf(d.kind, text, stamp, st.mtimeMs), size: null, born };
}

/** What says a text has not changed since it was read: its mtime, size and inode. */
const stampOf = (st: fs.Stats): string => `${st.mtimeMs}:${st.size}:${st.ino}`;

/**
 * The listing of one folder, keeping each text's frontmatter against the stat it was read at, so a
 * second listing reads only what changed. One per vault, on whichever thread lists it.
 *
 * With a `home`, what it keeps is also kept there (`server/front-store.ts`, #656): its first listing
 * starts from the fronts the home holds for the folder, so a server started again reads only the
 * texts whose stamp moved while it was down, and each listing writes what it read again and what went.
 */
export class Lister {
  private fronts = new Map<string, Front>();
  /** The core's lister of this folder, which keeps its own stamps (`core/anydag-core/src/listing.rs`). */
  private native: NativeLister | null = null;
  /** Whether `fronts` has been started from the home's: on the first listing, once. */
  private loaded = false;

  constructor(
    readonly root: string,
    readonly home: string | null = null,
  ) {}

  list(types: ReadonlySet<string>): Listing {
    if (!this.loaded) {
      this.loaded = true;
      if (this.home !== null && !this.fronts.size) this.fronts = loadFronts(this.home, this.root);
    }
    const had = this.fronts;
    const listing = this.fromCore(types, had) ?? this.fromTs(types, had);
    const kept = new Map<string, Front>();
    const put: [string, Front][] = [];
    listing.docs.forEach((d, i) => {
      const front = listing.found[i]!.front;
      if (!front) return;
      kept.set(d.file, front);
      if (front !== had.get(d.file)) put.push([d.file, front]);
    });
    this.fronts = kept;
    if (this.home !== null) {
      const drop: string[] = [];
      for (const file of had.keys()) if (!kept.has(file)) drop.push(file);
      if (put.length || drop.length) saveFronts(this.home, this.root, put, drop);
    }
    return listing;
  }

  /** The listing in TypeScript: the walk, then each document's stat and, when it moved, its read. */
  private fromTs(types: ReadonlySet<string>, had: Map<string, Front>): Listing {
    const { docs, folders, marks } = walkTs(this.root, types, "");
    const inside = insideOf(this.root);
    const found = docs.map((d) => readFound(this.root, d, had.get(d.file), inside));
    return { docs, folders, marks, found };
  }

  /** The listing in the core, when it is there and has not failed; `null` sends it to `fromTs`. */
  private fromCore(types: ReadonlySet<string>, had: Map<string, Front>): Listing | null {
    const c = core();
    if (!c) return null;
    try {
      this.native ??= new c.Lister(this.root);
      return this.listed(this.native, this.native.list([...types]), had);
    } catch (e) {
      coreFailed(e);
      return null;
    }
  }

  /**
   * The core's listing made this one: each stale text, read in its batch, turned into its
   * frontmatter here and dropped before the next batch crosses — as the TypeScript reads one at a time.
   */
  private listed(native: NativeLister, raw: RawListing, had: Map<string, Front>): Listing {
    const { docs, folders, marks } = walkedOf(raw.walk);
    const next = reader(native, docs, raw.found);
    let inside: ((abs: string) => boolean) | undefined;
    const found = docs.map((d, i) => {
      const was = had.get(d.file);
      return foundOf(raw, i, d, was, next) ?? readFound(this.root, d, was, (inside ??= insideOf(this.root)));
    });
    return { docs, folders, marks, found };
  }
}

/* -- what the core answers, as this file's types -------------------------------------------- */

function listedOf(kinds: Uint8Array, suffixes: Uint8Array, files: string[], i: number): Listed {
  const file = files[i]!;
  const cut = suffixes[i]!;
  return { kind: KIND_CODES[kinds[i]!]!, name: cut ? file.slice(0, -cut) : file, file };
}

function walkedOf(raw: RawWalk): Walked {
  const docs = raw.files.map((_, i) => listedOf(raw.kinds, raw.suffixes, raw.files, i));
  const marks: Record<string, number> = {};
  raw.markDirs.forEach((dir, i) => {
    marks[dir] = raw.markTimes[i]!;
  });
  return { docs, folders: raw.folders, marks };
}

function scannedOf(raw: RawScan): Scanned {
  const docs: Listed[] = [];
  const folders: string[] = [];
  const order: (Listed | string)[] = [];
  raw.paths.forEach((p, i) => {
    if (raw.kinds[i] === FOLDER) {
      folders.push(p);
      order.push(p);
    } else {
      const d = listedOf(raw.kinds, raw.suffixes, raw.paths, i);
      docs.push(d);
      order.push(d);
    }
  });
  return { docs, folders, order, mark: raw.mark ?? null };
}

/** How many stale texts cross the binding at a time: enough to read side by side, few enough to hold. */
const READ_BATCH = 256;

/**
 * The listing's stale texts, read one after another as `{ code, text }`, in the listing's order; each
 * batch is asked for, by its files, when the last runs out.
 */
function reader(native: NativeLister, docs: Listed[], found: Uint8Array): () => { code: number; text: string } {
  const stale = docs.filter((_, i) => found[i] === FOUND.stale);
  let from = 0;
  let batch: RawRead = { found: new Uint8Array(0), texts: [] };
  let at = 0;
  let text = 0;
  return () => {
    if (at >= batch.found.length) {
      const part = stale.slice(from, (from += READ_BATCH));
      batch = native.read(
        part.map((d) => d.file),
        Uint8Array.from(part, (d) => KIND_CODES.indexOf(d.kind)),
      );
      at = 0;
      text = 0;
    }
    const code = batch.found[at++]!;
    return { code, text: code === FOUND.text ? batch.texts[text++]! : "" };
  };
}

/**
 * What the core found of document `i`, as `readFound` would have said it — or `null` when the core
 * kept a text this lister holds no frontmatter for at that stamp, which `readFound` then reads.
 */
function foundOf(raw: RawListing, i: number, d: Listed, had: Front | undefined, next: ReturnType<typeof reader>): Found | null {
  const n = raw.numbers;
  const at = i * 4;
  const born = n[at + 3]!;
  const code = raw.found[i];
  if (code === FOUND.gone) return { front: null, size: null, born: null };
  if (code === FOUND.file) return { front: null, size: n[at + 1]!, born };
  const stamp = `${n[at]}:${n[at + 1]}:${n[at + 2]}`;
  // A stale text's read is taken whatever this lister holds, so the next one is the next text's.
  const read = code === FOUND.stale ? next() : null;
  if (had?.stamp === stamp) return { front: had, size: null, born };
  if (!read) return null;
  if (read.code === FOUND.unread) return { front: null, size: null, born };
  return { front: frontOf(d.kind as TextKind, read.text, stamp, n[at]), size: null, born };
}

/**
 * Whether a regular file (`readFound` has `lstat`ed it) is inside `root`: its folder's real path is.
 * A file that is not a link leads nowhere its folder does not, so each folder is resolved once —
 * resolving every file was 250 ms of a listing of 50,000.
 */
export function insideOf(root: string): (abs: string) => boolean {
  let real: string | null = null;
  const dirs = new Map<string, boolean>();
  return (abs) => {
    real ??= fs.realpathSync(root);
    const dir = path.dirname(abs);
    let ok = dirs.get(dir);
    if (ok === undefined) {
      const resolved = fs.realpathSync(dir);
      ok = resolved === real || resolved.startsWith(real + path.sep);
      dirs.set(dir, ok);
    }
    return ok;
  };
}

/* -- the thread ----------------------------------------------------------------------------- */

/**
 * What goes to the worker — a listing, the next part of one, a vault closed — and what comes back. A
 * listing's `home` is the app's home, whose `fronts.sqlite` keeps what each text's frontmatter says;
 * `null` keeps it in memory only.
 */
export type ListAsk =
  | { id: number; root: string; home: string | null; types: string[]; walkOnly: boolean }
  | { next: number }
  | { forget: string };
/**
 * A listing comes back in parts of `PART` documents and then its folders, **each part asked for
 * after the last was read**: one message of 50,000 documents took 120 ms to read on the thread that
 * receives it, and so did 25 small ones sent together, because a thread reads every message waiting
 * for it in one go.
 */
export type ListAnswer =
  | { id: number; docs: Listed[]; found: Found[] }
  | { id: number; folders: string[]; marks: Record<string, number> }
  | { id: number; error: string };

const PART = 2000;

/** A listing as the messages that carry it. */
export function* parts(id: number, l: Listing): Generator<ListAnswer> {
  for (let i = 0; i < l.docs.length; i += PART) yield { id, docs: l.docs.slice(i, i + PART), found: l.found.slice(i, i + PART) };
  yield { id, folders: l.folders, marks: l.marks };
}

let workerOverride: string | null | undefined;

/** Point the listing at a built worker, or `null` for inline — for a test that builds one. */
export function useListWorker(file: string | null | undefined): void {
  workerOverride = file;
  thread?.stop();
  thread = undefined;
}

/** The built worker beside this bundle, or none — the unit suite runs the TypeScript, and lists inline. */
function workerFile(): string | null {
  if (workerOverride !== undefined) return workerOverride;
  if (process.env.ANYDAG_LIST_INLINE === "1") return null;
  try {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "list-worker.mjs");
    return fs.existsSync(file) ? file : null;
  } catch {
    return null;
  }
}

class Thread {
  private worker: Worker | null = null;
  private next = 1;
  private waiting = new Map<number, { ok: (l: Listing) => void; no: (e: Error) => void; docs: Listed[]; found: Found[] }>();

  constructor(private readonly file: string) {}

  private start(): Worker {
    const w = new Worker(this.file);
    w.on("message", (m: ListAnswer) => {
      const at = this.waiting.get(m.id);
      if (!at) return;
      if ("docs" in m) {
        for (const d of m.docs) at.docs.push(d);
        for (const f of m.found) at.found.push(f);
        // The next part once whatever else is waiting on this thread has had its turn.
        setImmediate(() => w.postMessage({ next: m.id } satisfies ListAsk));
        return;
      }
      this.waiting.delete(m.id);
      if (!this.waiting.size) w.unref();
      if ("error" in m) at.no(new Error(m.error));
      else at.ok({ docs: at.docs, folders: m.folders, marks: m.marks, found: at.found });
    });
    // A worker that died takes its questions with it; the next one starts a new worker.
    const gone = (e: Error) => {
      if (this.worker !== w) return;
      this.worker = null;
      for (const at of this.waiting.values()) at.no(e);
      this.waiting.clear();
    };
    w.on("error", gone);
    w.on("exit", (code) => gone(new Error(`the listing's worker stopped (${code})`)));
    w.unref();
    return w;
  }

  ask(root: string, home: string | null, types: ReadonlySet<string>, walkOnly: boolean): Promise<Listing> {
    const w = (this.worker ??= this.start());
    const id = this.next++;
    return new Promise((ok, no) => {
      this.waiting.set(id, { ok, no, docs: [], found: [] });
      // An idle worker does not hold the process open; one with a question out does.
      w.ref();
      w.postMessage({ id, root, home, types: [...types], walkOnly } satisfies ListAsk);
    });
  }

  forget(root: string): void {
    this.worker?.postMessage({ forget: root } satisfies ListAsk);
  }

  stop(): void {
    const w = this.worker;
    this.worker = null;
    void w?.terminate();
  }
}

let thread: Thread | null | undefined;

function theThread(): Thread | null {
  if (thread === undefined) {
    const file = workerFile();
    thread = file ? new Thread(file) : null;
  }
  return thread;
}

/**
 * The listing of `lister`'s folder, on the worker when there is one. `walkOnly` leaves `found`
 * empty: the documents and folders, nothing read. A worker that failed lists inline instead.
 */
export async function listVault(lister: Lister, types: ReadonlySet<string>, walkOnly = false): Promise<Listing> {
  const t = theThread();
  if (t) {
    try {
      return await t.ask(lister.root, lister.home, types, walkOnly);
    } catch (e) {
      console.warn(`anydag: listing ${lister.root} inline: ${(e as Error)?.message ?? e}`);
    }
  }
  return walkOnly ? { ...walk(lister.root, types), found: [] } : lister.list(types);
}

/** A vault closed: let the worker drop what it kept of it. */
export function forgetVault(root: string): void {
  thread?.forget(root);
}
