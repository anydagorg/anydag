#!/usr/bin/env node
/**
 * `check:states`: **a component that catches a failed write says so in the one form, or keeps what
 * was typed** (#833, promises P6 and P7 of the QA bar in #814).
 *
 * `e2e/failure-states.spec.ts` checks the editors that exist, one failure at a time, in a browser.
 * This is the static half, for the component that does not exist yet: it reads every component in
 * `src/` and flags one that writes, handles the write failing, and nowhere in the file shows the
 * problem. It is a heuristic over the text of a file, not a type check, so it is written down here
 * and under *Gate* in `docs/architecture/gate-and-releases.md`, and kept fast: one read of each
 * file under `src/`, no parser, well under a second.
 *
 * **The heuristic**, per file:
 *
 * 1. **A write** is a `fetch` with a method that changes something (`POST`, `PUT`, `PATCH`,
 *    `DELETE`). A function in any module under `src/` that makes one, or calls a function of its own
 *    module that does, is a *write helper*; an exported one can be imported.
 * 2. **A component** is a `.tsx` file under `src/` (tests excluded). It *writes* when it makes a
 *    write itself, or calls a write helper it imports by name.
 * 3. **It catches a failed write** when it also has a failure branch: `.catch(`, a `catch` block,
 *    `"error" in`, `!<response>.ok`, or a `status` compared with a 4xx.
 * 4. **It shows the problem** when the file renders the one form or hands the problem to something
 *    that does: `<StateForm`, `<FileProblem`, a `Toast` with `tone="danger"`, the `dag:upload-problem`
 *    event (the board's toast, `src/files/UploadNotice.tsx`), or `refuseLocked(` (the lock's one form,
 *    the *Read only* pill).
 *
 * A component that does 1–3 and not 4 is flagged. **Keeping the text** cannot be read off a file,
 * so a component that keeps what was typed and says the problem in a way of its own is on the
 * allowlist below, with the reason. An allowlisted file that is no longer flagged is a failure too:
 * the line has outlived its reason, and the list stays the size of what is still true.
 *
 * What it does not see: a write whose failure is handled in a hook in another file (the hook is
 * checked where it renders), and a component that says a problem in words the heuristic does not
 * know. The matrix in `e2e/failure-states.spec.ts` is what holds each editor's behaviour.
 */
import fs from "node:fs";
import path from "node:path";

import { root } from "./lib/change.mjs";

/**
 * The components that catch a failed write without the one form, each with why that is accepted
 * today, and the issue that changes it where there is one. Paths are relative to the repository.
 */
const ALLOWED = {
  "src/edit/CardText.tsx":
    "a picture refused while a card's text is open is thrown to BlockNote's file panel, which says so; the card's text is not touched",
  "src/feedback/FeedbackCard.tsx":
    "Send feedback keeps the draft and says why it was not sent in the dialog's own line, beside Send",
  "src/main.tsx":
    "the entry point: the settings pull and the logs start before anything can be typed, and a failed pull leaves this browser's copy, which is what it shows",
  "src/settings/panes/Providers.tsx":
    "a key that was not saved stays in its field, and the provider's row says why in its test line, where the answer to Save is read",
  "src/ui/CalendarCard.tsx": "a refused change is said on the card it was made on (say), and the card keeps its fields",
  "src/ui/TaskLogLine.tsx":
    "the log dialog stays open with the line as typed and says, under it, which tasks it was not added to and to try again",
  "src/ui/quiz/GenerateCards.tsx": "the dialog goes back to its ask step with what was asked, and says the error there",
};

const SRC = path.join(root, "src");
const WRITE = /method:\s*["'`](?:POST|PUT|PATCH|DELETE)["'`]/;
const FAILURE = /\.catch\(|\bcatch\s*[({]|["']error["']\s+in\b|!\s*\w+\.ok\b|\.status\s*(?:===|!==|>=)\s*4\d\d/;
const SHOWN = /<StateForm\b|<FileProblem\b|tone="danger"|dag:upload-problem|refuseLocked\(/;

/** Every source file under `src/`, tests left out. */
function sources(dir = SRC, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) sources(at, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) out.push(at);
  }
  return out;
}

/**
 * The functions declared at the top of a module, each with the text up to the next one: close enough
 * to a body for "does it write", and no parser. `function name(`, `const name = (…) =>` and
 * `const name = async (…) =>`, exported or not.
 */
function functions(text) {
  const head =
    /^(export\s+)?(?:async\s+)?function\s+(\w+)|^(export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*(?::[^=]+)?=>/gm;
  const found = [];
  for (let m = head.exec(text); m; m = head.exec(text))
    found.push({ name: m[2] ?? m[4], exported: Boolean(m[1] ?? m[3]), at: m.index });
  return found.map((f, i) => ({ ...f, body: text.slice(f.at, found[i + 1]?.at ?? text.length) }));
}

/** The functions of a module that write, directly or through another of its own that does. */
function writers(text) {
  const fns = functions(text);
  const writes = new Set(fns.filter((f) => WRITE.test(f.body)).map((f) => f.name));
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of fns) {
      if (writes.has(f.name)) continue;
      if ([...writes].some((w) => new RegExp(`\\b${w}\\(`).test(f.body))) {
        writes.add(f.name);
        grew = true;
      }
    }
  }
  /* A hook is not a helper: calling `useBoard(…)` subscribes to a board, it does not write one, and
     the writes it makes are told where it makes them. */
  return fns.filter((f) => f.exported && writes.has(f.name) && !/^use[A-Z]/.test(f.name)).map((f) => f.name);
}

/** A module specifier from `file`, resolved to a source file when it is one of `src/`'s. */
function resolve(from, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"])
    if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext;
  return null;
}

/** The names a file imports, each with the module it comes from. */
function imports(file, text) {
  const out = [];
  const re = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const from = resolve(file, m[2]);
    if (!from) continue;
    for (const part of m[1].split(",")) {
      const words = part
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/);
      if (words[0]) out.push({ name: words[0], local: words[1] ?? words[0], from });
    }
  }
  return out;
}

const files = sources();
const texts = new Map(files.map((f) => [f, fs.readFileSync(f, "utf8")]));
const helpers = new Map(files.map((f) => [f, new Set(writers(texts.get(f)))]));

const flagged = [];
for (const file of files) {
  if (!file.endsWith(".tsx")) continue;
  const text = texts.get(file);
  const called = imports(file, text).filter((i) => helpers.get(i.from)?.has(i.name) && new RegExp(`\\b${i.local}\\(`).test(text));
  const writes = WRITE.test(text) || called.length > 0;
  if (!writes || !FAILURE.test(text) || SHOWN.test(text)) continue;
  flagged.push({ file: path.relative(root, file), through: called.map((c) => c.local) });
}

const problems = [];
for (const { file, through } of flagged)
  if (!(file in ALLOWED))
    problems.push(
      `${file}: catches a failed write${through.length ? ` (${through.join(", ")})` : ""} and shows no state form, danger toast or dag:upload-problem — say the problem in the one form and keep what was typed, or allowlist it in scripts/check-states.mjs with the reason`,
    );
const seen = new Set(flagged.map((f) => f.file));
for (const file of Object.keys(ALLOWED))
  if (!seen.has(file)) problems.push(`${file}: on check:states' allowlist but no longer flagged — take its line out`);

if (problems.length) {
  for (const p of problems) console.error(`check:states: ${p}`);
  process.exit(1);
}
console.log(`check:states: ${flagged.length} allowlisted, every other component that writes shows its failures`);
