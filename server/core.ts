/**
 * The Rust core's Node binding (`core/anydag-core-node`, #640), found and loaded once — or not, and
 * then the TypeScript does the work, as it always has. See `docs/architecture/core.md`.
 *
 * **Where it is looked for**: `anydag-core.<platform>-<arch>.node` beside the bundle this module is
 * in (`server/dist/`, `cli/dist/`; `scripts/core.mjs` builds it and `server/build.mjs` puts it
 * there). Run from source — the unit suite — it is not looked for unless `ANYDAG_CORE=on`, and then
 * in the checkout's `core/dist/` too, so a test that means the TypeScript gets the TypeScript.
 *
 * **`ANYDAG_CORE`**: `off` never loads it; `on` loads it from the checkout as well and says so when
 * there is none; unset loads it when it is beside the bundle. Not on Windows yet: its stamps have not
 * been held to Node's there (`core/anydag-core/src/stat.rs`).
 *
 * Plain Node only: the listing's worker bundles this on its own.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** One folder's entries in its order: a document's kind code and suffix length, or `FOLDER`. */
export interface RawScan {
  mark: number | null | undefined;
  kinds: Uint8Array;
  suffixes: Uint8Array;
  paths: string[];
}

export interface RawWalk {
  kinds: Uint8Array;
  suffixes: Uint8Array;
  files: string[];
  folders: string[];
  markDirs: string[];
  markTimes: Float64Array;
}

export interface RawListing {
  walk: RawWalk;
  /** One `FOUND` code per document: gone, file, kept or stale. */
  found: Uint8Array;
  /** Four per document: mtime, size, inode, birth time (else mtime), in ms. */
  numbers: Float64Array;
}

/** The next stale texts read: one `FOUND` code each — text, bare or unread — and each text's text. */
export interface RawRead {
  found: Uint8Array;
  texts: string[];
}

export interface NativeLister {
  list(types: string[]): RawListing;
  /** Stale texts of the last listing, read in the order named: each one's file and kind code. */
  read(files: string[], kinds: Uint8Array): RawRead;
}

/** Each text's reference candidates, one text after another (`markdown_refs`, `server/markdown.ts`). */
interface RawCandidates {
  /** Per text, how many; `FAILED` for one the core declined or whose read panicked. */
  counts: Uint32Array;
  /** Per candidate: 0 a link, 1 an image, 2 a run of text. */
  kinds: Uint8Array;
  /** A link's or an image's URL, or the run. */
  a: string[];
  /** A link's words or an image's alt; empty for a run. */
  b: string[];
  /** Per text, how many ranges of code or math; three per range: UTF-16 start and end, and kind. */
  codeCounts: Uint32Array;
  code: Uint32Array;
}

/** Each note body's blocks and carriers, one after another (`markdown_blocks`, `server/markdown.ts`). */
interface RawBlocks {
  /** Per text, how many blocks; `FAILED` for one the core declined or whose read panicked. */
  blockCounts: Uint32Array;
  carrierCounts: Uint32Array;
  /** Per block: its kind code, 1-based line, UTF-16 start and end, and words. */
  kinds: Uint8Array;
  lines: Uint32Array;
  starts: Uint32Array;
  ends: Uint32Array;
  plains: string[];
  /** Three per carrier: start, end and line. */
  carriers: Uint32Array;
  /** Per text, how many ranges of code or math; three per range: UTF-16 start and end, and kind. */
  codeCounts: Uint32Array;
  code: Uint32Array;
}

export interface Native {
  scan(root: string, rel: string, types: string[]): RawScan;
  walk(root: string, types: string[], from: string): RawWalk;
  Lister: new (root: string) => NativeLister;
  /** Absent in a binding built before #1183. */
  markdownRefs?(texts: string[]): RawCandidates;
  markdownBlocks?(texts: string[]): RawBlocks;
  version(): string;
}

/** A text's count when the binding could not read it (`FAILED` in the binding). */
export const FAILED = 0xffffffff;

/** A document's kind by its code (`kind_code` in the binding); `FOLDER` is a folder. */
export const KIND_CODES = ["board", "note", "quiz", "table", "file"] as const;
export const FOLDER = 255;

/** What a document's stat says, and what reading a stale text found (`found_code`, `read_code`). */
export const FOUND = { gone: 0, file: 1, kept: 2, stale: 3, text: 4, bare: 5, unread: 6 } as const;

/** The binding's file name for a platform, as `scripts/core.mjs` writes it. */
export const coreBinary = (platform: string = process.platform, arch: string = process.arch): string =>
  `anydag-core.${platform}-${arch}.node`;

let override: string | null | undefined;
let loaded: Native | null | undefined;

/** Load the binding from `file`, or `null` for the TypeScript; `undefined` goes back to looking. For a test. */
export function useCore(file: string | null | undefined): void {
  override = file;
  loaded = undefined;
}

/** The binding, or `null` when the TypeScript does the work. */
export function core(): Native | null {
  if (loaded === undefined) loaded = load(override !== undefined ? override : coreFile());
  return loaded;
}

/** A call into the binding threw: say so once, and do the work in TypeScript from then on. */
export function coreFailed(e: unknown): void {
  console.warn(`anydag: the Rust core failed, the TypeScript listing runs from now on: ${(e as Error)?.message ?? e}`);
  loaded = null;
}

function load(file: string | null): Native | null {
  if (!file) return null;
  try {
    return createRequire(import.meta.url)(file) as Native;
  } catch (e) {
    console.warn(`anydag: the Rust core at ${file} did not load, the TypeScript listing runs: ${(e as Error)?.message ?? e}`);
    return null;
  }
}

function coreFile(): string | null {
  const mode = process.env.ANYDAG_CORE;
  if (mode === "off" || process.platform === "win32") return null;
  let here: string;
  try {
    here = path.dirname(fileURLToPath(import.meta.url));
  } catch {
    return null;
  }
  const places = [path.join(here, coreBinary())];
  if (mode === "on") places.push(path.join(here, "..", "core", "dist", coreBinary()));
  const found = places.find((f) => fs.existsSync(f)) ?? null;
  if (!found && mode === "on")
    console.warn(`anydag: ANYDAG_CORE=on, but there is no ${coreBinary()} — run \`npm run core:build\``);
  return found;
}
