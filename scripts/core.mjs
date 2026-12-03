#!/usr/bin/env node
/**
 * Build the Rust core's Node binding (`core/`, #640) for this machine, and put it where the server's
 * bundles find it. See `docs/architecture/core.md`.
 *
 *   node scripts/core.mjs [--target <rust triple>] [--debug] [--require]
 *
 * Writes `core/dist/anydag-core.<platform>-<arch>.node` — the name `server/core.ts` looks for —
 * from `cargo build --release -p anydag-core-node`. `server/build.mjs` and `cli/build.mjs` run it
 * and then copy every binding in `core/dist/` beside their bundle (`shipCore`), so `npm run dev`,
 * `anydag serve` and the desktop package each carry the one for their platform; the macOS desktop
 * job builds the second architecture's first with `--target x86_64-apple-darwin`.
 *
 * **No Rust toolchain is not a failure**: a machine without `cargo` gets one line saying the
 * TypeScript listing runs, and exits 0, as does Windows (not built yet: `core.md` says why) and
 * `ANYDAG_CORE_BUILD=off`. `--require` makes each of those a failure — the CI job that holds the
 * two listings to each other passes it.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The Cargo workspace. */
const CRATES = fileURLToPath(new URL("../core", import.meta.url));
const CORE_DIST = path.join(CRATES, "dist");

/** The binding's file name for a Node platform and architecture (`coreBinary` in `server/core.ts`). */
const coreBinary = (platform = process.platform, arch = process.arch) => `anydag-core.${platform}-${arch}.node`;

/** A Rust target triple's Node platform and architecture, for the few this builds. */
function nodeOf(triple) {
  const arch = triple.startsWith("x86_64") ? "x64" : triple.startsWith("aarch64") ? "arm64" : null;
  const platform = triple.includes("apple-darwin") ? "darwin" : triple.includes("linux") ? "linux" : null;
  if (!arch || !platform) throw new Error(`scripts/core.mjs: no Node platform for the target ${triple}`);
  return { platform, arch };
}

/** `cargo`, on the PATH or where rustup puts it; `null` when there is none. */
function findCargo() {
  const home = process.env.CARGO_HOME ?? path.join(os.homedir(), ".cargo");
  for (const cargo of ["cargo", path.join(home, "bin", "cargo")]) {
    const r = spawnSync(cargo, ["--version"], { stdio: "ignore" });
    if (r.status === 0) return cargo;
  }
  return null;
}

/**
 * Build the binding; the path written, or `null` with a line saying why not when this machine
 * builds none. `require` turns that `null` into a throw.
 */
export function buildCore({ target = null, debug = false, require = false } = {}) {
  const skip = (why) => {
    if (require) throw new Error(`anydag-core: ${why}`);
    console.log(`anydag-core: ${why} — the TypeScript listing runs (docs/architecture/core.md)`);
    return null;
  };
  if (process.env.ANYDAG_CORE_BUILD === "off") return skip("ANYDAG_CORE_BUILD=off");
  if (!target && process.platform === "win32") return skip("not built for Windows yet");
  const cargo = findCargo();
  if (!cargo) return skip("no Rust toolchain (cargo)");
  const args = ["build", "-p", "anydag-core-node", ...(debug ? [] : ["--release"]), ...(target ? ["--target", target] : [])];
  const r = spawnSync(cargo, args, { cwd: CRATES, stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error(`anydag-core: \`cargo ${args.join(" ")}\` failed (${r.status ?? r.signal})`);
  const { platform, arch } = target ? nodeOf(target) : { platform: process.platform, arch: process.arch };
  const lib = platform === "darwin" ? "libanydag_core_node.dylib" : "libanydag_core_node.so";
  const built = path.join(CRATES, "target", ...(target ? [target] : []), debug ? "debug" : "release", lib);
  const out = path.join(CORE_DIST, coreBinary(platform, arch));
  fs.mkdirSync(CORE_DIST, { recursive: true });
  // A copy, never the build's own file: a running server holds the one it loaded.
  fs.rmSync(out, { force: true });
  fs.copyFileSync(built, out);
  return out;
}

/**
 * Put every binding `core/dist/` holds beside a bundle in `outdir`, replacing what an older build
 * left: none there means the bundle lists in TypeScript.
 */
export function shipCore(outdir) {
  for (const f of fs.existsSync(outdir) ? fs.readdirSync(outdir) : [])
    if (/^anydag-core\..+\.node$/.test(f)) fs.rmSync(path.join(outdir, f), { force: true });
  if (!fs.existsSync(CORE_DIST)) return [];
  const shipped = fs.readdirSync(CORE_DIST).filter((f) => /^anydag-core\..+\.node$/.test(f));
  fs.mkdirSync(outdir, { recursive: true });
  for (const f of shipped) fs.copyFileSync(path.join(CORE_DIST, f), path.join(outdir, f));
  return shipped;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const argv = process.argv.slice(2);
  const target = argv.includes("--target") ? argv[argv.indexOf("--target") + 1] : null;
  try {
    const out = buildCore({ target, debug: argv.includes("--debug"), require: argv.includes("--require") });
    if (out) console.log(path.relative(process.cwd(), out));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
