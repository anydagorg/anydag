#!/usr/bin/env node
/**
 * File the QA ledger as GitHub issues (#829): the deterministic half of the `qa-ledger` skill
 * (`.claude/skills/qa-ledger/`). The agent does the judgement — which flags are the same, which
 * journey and which rule — and writes it as a plan; this does everything that must not vary from one
 * run to the next: reading the ledger, refusing a secret or a path outside the vault, the shape of the
 * issue, the labels, the milestone, the pictures, and moving the bullets.
 *
 *     node scripts/qa-ledger.mjs parse <ledger> [--vault <dir>]      the *New* bullets, as JSON
 *     node scripts/qa-ledger.mjs scrub [--vault <dir>]               stdin → stdout, or exit 2
 *     node scripts/qa-ledger.mjs file <ledger> <plan.json> [--vault <dir>] [--dry-run]
 *
 * **The ledger** is the maintainer's own file (`boards/local/QA ledger.md`, local and untracked). It is
 * read and rewritten here and nowhere else, and only by `file` without `--dry-run`: one top-level
 * bullet per flag under a heading *New*, a picture under a bullet as `![[name.png]]` or `![](path)`,
 * and a heading *Filed* where a bullet goes once it has an issue number.
 *
 * **A flag is never filed with a secret or a path outside the vault** (the third acceptance criterion
 * of #829): every word that reaches GitHub — a title, a body, a comment — goes through {@link scrub}
 * first, and a picture is uploaded only from inside the vault. Exit codes: 0 done, 1 an error, 2 a
 * plan, a ledger or some text that was refused (the message says which field, never the secret).
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MILESTONE = "QA baseline";
export const SEVERITIES = ["critical", "major", "minor", "cosmetic"];
export const AGENTS = ["light", "standard", "deep"];
/** The refs the pictures go to: outside `refs/heads`, so no clone fetches them and no workflow runs. */
export const PICTURE_REF = "refs/qa-ledger/pictures";
const PICTURE_TYPES = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);

/* ── Reading the ledger ─────────────────────────────────────────────────────────────────────── */

const sha = (text, n) => crypto.createHash("sha1").update(text).digest("hex").slice(0, n);
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^[-*+]\s+/;
const IMAGE = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/**
 * The ledger's *New* and *Filed* sections. A bullet is a top-level `- ` line and the lines under it
 * up to the next bullet or heading; its `id` is a hash of its words, so it survives the maintainer
 * adding a flag above it, and two flags typed twice get one id (the second is `dupe`).
 */
export function parseLedger(text, { vault = null, ledgerDir = null } = {}) {
  const bom = text.startsWith("\uFEFF");
  const body = bom ? text.slice(1) : text;
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  const lines = body.split(/\r?\n/);
  let section = null;
  let fence = false;
  const sections = { new: false, filed: false };
  const bullets = [];
  let current = null;
  const close = (end) => {
    if (!current) return;
    // Blank lines after a bullet belong to the gap, not to it.
    let last = end;
    while (last > current.start + 1 && lines[last - 1].trim() === "") last--;
    current.end = last;
    current.lines = lines.slice(current.start, last);
    bullets.push(current);
    current = null;
  };
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = !fence && HEADING.exec(line);
    if (h) {
      close(i);
      const name = h[2].toLowerCase();
      section = /^new\b/.test(name) ? "new" : /^filed\b/.test(name) ? "filed" : null;
      if (section) sections[section] = true;
      return;
    }
    if (!section) return;
    if (!fence && BULLET.test(line)) {
      close(i);
      current = { section, start: i };
    }
  });
  close(lines.length);
  const seen = new Set();
  const out = bullets.map((b) => {
    const first = b.lines[0].replace(BULLET, "");
    const words = b.lines
      .join("\n")
      .replace(IMAGE, "")
      .replace(/\s+/g, " ")
      .replace(/^[-*+]\s+/, "")
      .trim()
      .toLowerCase();
    const id = sha(words, 8);
    const dupe = seen.has(id);
    seen.add(id);
    const images = [];
    for (const m of b.lines.join("\n").matchAll(IMAGE)) images.push(resolveImage(m[1] ?? m[2], { vault, ledgerDir }));
    return { id, section: b.section, start: b.start, end: b.end, text: stripImages(b.lines).trim(), first, images, dupe };
  });
  return { bom, eol, lines, sections, bullets: out };
}

function stripImages(lines) {
  return lines
    .map((l, i) => (i === 0 ? l.replace(BULLET, "") : l.trim()))
    .map((l) => l.replace(IMAGE, "").trimEnd())
    .filter((l) => l.trim() !== "")
    .join("\n");
}

/** Where a picture named in the ledger is, and whether it is inside the vault. Never throws. */
export function resolveImage(ref, { vault, ledgerDir }) {
  const name = decodeURIComponent(ref.trim());
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(name))
    return { ref: name, file: null, inVault: false, why: "a URL, not a file of the vault" };
  if (!vault) return { ref: name, file: null, inVault: false, why: "no vault was given" };
  const root = realOrSelf(vault);
  const candidates = path.isAbsolute(name) ? [name] : [path.resolve(ledgerDir ?? vault, name), path.resolve(vault, name)];
  // A wikilink names a file anywhere in the vault: look for its basename when it is not where it says.
  for (const c of candidates) {
    const real = realOrSelf(c);
    if (fs.existsSync(real)) return inside(root, real, name);
  }
  if (!/[\\/]/.test(name)) {
    const found = findByName(root, name);
    if (found) return inside(root, found, name);
  }
  return { ref: name, file: null, inVault: candidates.every((c) => within(root, path.resolve(c))), why: "no such file" };
}

const realOrSelf = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};
const within = (root, p) => p === root || p.startsWith(root + path.sep);
function inside(root, real, ref) {
  if (!within(root, real)) return { ref, file: null, inVault: false, why: "outside the vault" };
  if (!PICTURE_TYPES.has(path.extname(real).toLowerCase())) return { ref, file: null, inVault: true, why: "not a picture" };
  return { ref, file: real, inVault: true };
}
function findByName(root, name) {
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".git" || e.name === "node_modules" || e.name.startsWith(".")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.name === name) return full;
    }
  }
  return null;
}

/* ── Refusing a secret or a path outside the vault ──────────────────────────────────────────── */

/** What is never written into an issue. Each one has a name, so a refusal says what, not the value. */
const SECRETS = [
  ["a GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  [
    "an API key",
    /\b(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,})/,
  ],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["a JSON web token", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/],
  ["a bearer token", /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/i],
  ["a credential in a URL", /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i],
  ["a token in a URL", /[?&;](?:token|access_token|api_key|apikey|key|secret|sig|signature)=[^\s&#)]{6,}/i],
  // The browser on `anydag serve` is given a per-launch secret path (`/s/<secret>/`, #339).
  ["the server's secret path", /\/s\/[A-Za-z0-9_-]{16,}(?:\/|\b)/],
  [
    "a secret assigned a value",
    /\b(?:pass(?:word|wd)?|secret|token|api[_-]?key|auth(?:orization)?|client[_-]?secret)["']?\s*[:=]\s*["']?(?![\s"'<{$(])[^\s"',;]{6,}/i,
  ],
  ["a long random string", /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[a-z])(?=[A-Za-z0-9_-]*[A-Z])[A-Za-z0-9_-]{32,}\b/],
];

/** Absolute paths of this machine: a home, a temp folder, a drive, a share, `file://`. A route (`/api/files`) is none. */
const PATH_ROOTS = "home|Users|root|tmp|var|etc|opt|usr|mnt|media|srv|private|Volumes|run|proc|snap|nix|Library|Applications|dev";
const PATHS = [
  ["a file: URL", /\bfile:\/\/\S*/i],
  ["a Windows path", /(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s"'`)\]]*/],
  ["a network share", /(?<![\w\\])\\\\[\w.$-]+\\[^\s"'`)\]]*/],
  ["a home folder", /(?<![\w./-])~(?:[A-Za-z0-9_-]*)?\/[^\s"'`)\]]*/],
  ["an absolute path", new RegExp(`(?<![\\w./:@~-])/(?:${PATH_ROOTS})(?:/[^\\s"'\`)\\]]*)?(?![\\w-])`)],
  ["an environment path", /\$\{?(?:HOME|USERPROFILE|TMPDIR|PWD|XDG_[A-Z_]+)\}?(?:[\\/][^\s"'`)\]]*)?/],
];

/**
 * `text` with every path inside `vault` made relative to it, or the list of what was refused
 * (`{ kind, line }`, never the value). A path in the vault is allowed: it is a file the issue is
 * about, and it is written the way the sidebar shows it.
 */
export function scrub(text, { vault = null } = {}) {
  const found = [];
  const root = vault ? realOrSelf(vault) : null;
  const lines = text.split("\n");
  const out = lines.map((line, i) => {
    let rewritten = line;
    for (const [kind, re] of PATHS) {
      const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
      rewritten = rewritten.replace(g, (hit) => {
        const rel = root ? relativeInVault(root, hit) : null;
        if (rel !== null) return rel;
        found.push({ kind: `${kind} outside the vault`, line: i + 1 });
        return hit;
      });
    }
    // After the paths, so the random folder name of a vault is not read as a key.
    for (const [kind, re] of SECRETS) {
      const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
      if (g.test(rewritten)) found.push({ kind, line: i + 1 });
    }
    return rewritten;
  });
  return { text: out.join("\n"), found };
}

function relativeInVault(root, hit) {
  const bare = hit.replace(/[.,;:!?]+$/, "");
  if (!path.isAbsolute(bare)) return null;
  const resolved = path.resolve(bare);
  if (!within(root, resolved) && !within(root, realOrSelf(resolved))) return null;
  const rel = path.relative(root, resolved).split(path.sep).join("/");
  return (rel === "" ? "." : rel) + hit.slice(bare.length);
}

/* ── The plan, and the issue it makes ───────────────────────────────────────────────────────── */

const TEXT_FIELDS = ["wrong", "where", "expected"];

/** The problems in a plan, as sentences naming the entry and the field. Empty when it can be run. */
export function checkPlan(plan, ledger, { areas = null } = {}) {
  if (!Array.isArray(plan) || plan.length === 0) return ["the plan must be a list with at least one entry"];
  const byId = new Map(ledger.bullets.filter((b) => b.section === "new").map((b) => [b.id, b]));
  const used = new Set();
  const problems = plan.flatMap((e, i) => checkEntry(e, `entry ${i + 1}`, { byId, used, areas }));
  for (const id of byId.keys())
    if (!used.has(id)) problems.push(`bullet "${id}" is in no entry: every bullet of New is filed, or the run stops`);
  return problems;
}

const blank = (v) => typeof v !== "string" || !v.trim();

function checkBullets(bullets, at, { byId, used }) {
  if (!Array.isArray(bullets) || bullets.length === 0) return [`${at}.bullets must name at least one bullet id`];
  const problems = [];
  for (const id of bullets) {
    if (!byId.has(id)) problems.push(`${at}.bullets: no bullet "${id}" in the New section`);
    if (used.has(id)) problems.push(`${at}.bullets: "${id}" is in two entries`);
    used.add(id);
  }
  return problems;
}

function checkEntry(e, at, { byId, used, areas }) {
  const problems = [];
  problems.push(...checkBullets(e.bullets, at, { byId, used }));
  for (const f of TEXT_FIELDS) if (blank(e[f])) problems.push(`${at}.${f} is missing`);
  if (typeof e.journey !== "string" || !/^J-[A-Z]+$/.test(e.journey))
    problems.push(`${at}.journey must be a journey of qa/workflows.md, such as J-SHELL`);
  if (e.rule != null && (blank(e.rule.source) || blank(e.rule.text)))
    problems.push(`${at}.rule must be null, or { source, text }`);
  if (e.pictures !== undefined && !Array.isArray(e.pictures)) problems.push(`${at}.pictures must be a list`);
  if (e.commentOn == null) problems.push(...checkNewIssue(e, at, areas));
  else if (!Number.isInteger(e.commentOn) || e.commentOn < 1) problems.push(`${at}.commentOn must be an issue number`);
  return problems;
}

/** What an entry that opens an issue needs, and a comment does not. */
function checkNewIssue(e, at, areas) {
  const problems = [];
  if (!/^(fix|chore)\([a-z0-9-]+\): \S.{4,}$/.test(e.title ?? ""))
    problems.push(`${at}.title must read "fix(<area>): what is wrong", as the findings do`);
  if (!SEVERITIES.includes(e.severity)) problems.push(`${at}.severity must be one of ${SEVERITIES.join(", ")}`);
  if (!AGENTS.includes(e.agent)) problems.push(`${at}.agent must be one of ${AGENTS.join(", ")}`);
  if (blank(e.area)) problems.push(`${at}.area is missing`);
  else if (areas && !areas.includes(e.area)) problems.push(`${at}.area "${e.area}" is not a label (${areas.join(", ")})`);
  if (!Array.isArray(e.acceptance) || e.acceptance.length === 0 || e.acceptance.some(blank))
    problems.push(`${at}.acceptance must be a list of criteria`);
  return problems;
}

/**
 * The body of an issue, in the shape of the findings (#815): what is wrong, where, expected, the
 * rule, acceptance criteria. A flag with no rule says so, and is filed anyway.
 */
export function renderBody(e, { pictures = [], flags = [] } = {}) {
  const out = [`Found in the QA ledger, journey **${e.journey}**, as part of the QA baseline (#814).`, ""];
  out.push("## What is wrong", "", e.wrong.trim(), "");
  if (flags.length) out.push("The maintainer's words:", "", ...flags.map((f) => `> ${f.replace(/\n/g, "\n> ")}`), "");
  out.push("## Where", "", e.where.trim(), "");
  out.push("## Expected", "", e.expected.trim(), "");
  out.push("## The rule", "");
  out.push(
    e.rule
      ? `${e.rule.source.trim()}: ${e.rule.text.trim()}`
      : "No rule matches this flag: none of `DESIGN.md`, `docs/design-refresh/DECISIONS.md`, `PRODUCT.md` or `qa/promises.md` says what it should be. The maintainer decides which one is missing a line.",
    "",
  );
  if (pictures.length) out.push("## Screenshots", "", ...pictures.map((p) => `![${p.name}](${p.url})`), "");
  if (e.acceptance?.length) out.push("## Acceptance criteria", "", ...e.acceptance.map((a) => `- [ ] ${a.trim()}`), "");
  return `${out.join("\n").trimEnd()}\n`;
}

/** The comment a flag becomes on an issue that already covers it. */
export function renderComment(e, { pictures = [], flags = [] } = {}) {
  const out = [`The QA ledger flagged this again (journey **${e.journey}**).`, "", e.wrong.trim(), ""];
  if (flags.length) out.push("The maintainer's words:", "", ...flags.map((f) => `> ${f.replace(/\n/g, "\n> ")}`), "");
  out.push(`**Where:** ${e.where.trim()}`, "", `**Expected:** ${e.expected.trim()}`, "");
  out.push(`**The rule:** ${e.rule ? `${e.rule.source.trim()}: ${e.rule.text.trim()}` : "none matches this flag."}`, "");
  if (pictures.length) out.push(...pictures.map((p) => `![${p.name}](${p.url})`), "");
  return `${out.join("\n").trimEnd()}\n`;
}

export function labelsOf(e) {
  return ["type: bug", "qa: baseline", `severity: ${e.severity}`, `area: ${e.area}`, `agent: ${e.agent}`, "status: triage"];
}

/* ── Moving the bullets ─────────────────────────────────────────────────────────────────────── */

/**
 * The ledger's text with each bullet of `filed` (`{ id: { issue, comment } }`) taken out of *New* and
 * put in *Filed*, its first line starting `#<issue> · `. *Filed* is made at the end when there is none.
 * Everything else is the maintainer's bytes: other bullets, prose, the line endings and the BOM.
 */
export function moveBullets(parsed, filed) {
  const { lines, eol, bom } = parsed;
  const take = parsed.bullets.filter((b) => b.section === "new" && filed[b.id]);
  const drop = new Set();
  const moved = take.map((b) => {
    for (let i = b.start; i < b.end; i++) drop.add(i);
    const f = filed[b.id];
    const tag = `#${f.issue}${f.comment ? " (comment)" : ""} · `;
    const own = lines.slice(b.start, b.end);
    own[0] = own[0].replace(BULLET, (m) => `${m}${tag}`);
    return own;
  });
  // A bullet taken from between two blank lines takes one of them, so *New* does not gain a gap.
  let result = [];
  lines.forEach((line, i) => {
    if (drop.has(i)) return;
    const gap = line.trim() === "" && drop.has(i - 1) && result.length > 0 && result[result.length - 1].trim() === "";
    if (!gap) result.push(line);
  });
  if (moved.length) {
    const flat = moved.flat();
    const at = filedInsertPoint(result, sectionHeadingIn(result));
    if (at === null) result = [...trimEnd(result), "", "## Filed", "", ...flat, ""];
    else result = [...result.slice(0, at), ...flat, ...result.slice(at)];
  }
  return (bom ? "\uFEFF" : "") + result.join(eol);
}

const trimEnd = (lines) => {
  const out = [...lines];
  while (out.length && out[out.length - 1].trim() === "") out.pop();
  return out;
};
/** The line index of the *Filed* heading in `lines`, or null. */
function sectionHeadingIn(lines) {
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
    const h = !fence && HEADING.exec(lines[i]);
    if (h && /^filed\b/i.test(h[2])) return i;
  }
  return null;
}
/** Where a bullet goes in the *Filed* section: after its last bullet, else under its heading. */
function filedInsertPoint(lines, heading) {
  if (heading === null) return null;
  let at = heading + 1;
  if (lines[at]?.trim() === "") at++;
  let i = heading + 1;
  let fence = false;
  for (; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
    if (!fence && HEADING.test(lines[i])) break;
    if (!fence && BULLET.test(lines[i])) {
      // The bullet runs to the next bullet, heading or blank line followed by one.
      let j = i + 1;
      while (j < lines.length && !BULLET.test(lines[j]) && !HEADING.test(lines[j]) && lines[j].trim() !== "") j++;
      at = j;
      i = j - 1;
    }
  }
  return at;
}

/* ── Git and GitHub ─────────────────────────────────────────────────────────────────────────── */

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
const git = (args, opts = {}) => run("git", args, opts).trim();
const gh = (args, input) => run("gh", args, { input, stdio: ["pipe", "pipe", "inherit"] });
const say = (msg) => console.error(`[qa-ledger] ${msg}`);

function repoOf() {
  const { owner, name } = JSON.parse(gh(["repo", "view", "--json", "owner,name"]));
  return { owner: owner.login, name };
}

/** The pictures as one commit chained on {@link PICTURE_REF}; returns the commit's sha. */
function pushPictures(files, key) {
  let parent = null;
  try {
    git(["fetch", "--quiet", "origin", `+${PICTURE_REF}:${PICTURE_REF}`], { stdio: "pipe" });
    parent = git(["rev-parse", PICTURE_REF]);
  } catch {
    /* The first run. */
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-qa-ledger-"));
  const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, "index") };
  try {
    for (const f of files) {
      const blob = git(["hash-object", "-w", f.file]);
      git(["update-index", "--add", "--cacheinfo", `100644,${blob},${f.path}`], { env });
    }
    const tree = git(["write-tree"], { env });
    // A commit of pictures needs a name on it; when this checkout has none, it is the script's own.
    let named = {};
    try {
      git(["config", "user.email"], { stdio: "pipe" });
    } catch {
      named = {
        GIT_AUTHOR_NAME: "qa-ledger",
        GIT_AUTHOR_EMAIL: "qa-ledger@users.noreply.github.com",
        GIT_COMMITTER_NAME: "qa-ledger",
        GIT_COMMITTER_EMAIL: "qa-ledger@users.noreply.github.com",
      };
    }
    const commit = git(["commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", `qa ledger pictures for ${key}`], {
      env: { ...env, ...named },
    });
    git(["push", "--quiet", "origin", `${commit}:${PICTURE_REF}`], {
      env: { ...process.env, ANYDAG_NO_HOOK: "1" },
      stdio: "pipe",
    });
    return commit;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/* ── file ───────────────────────────────────────────────────────────────────────────────────── */

class Refused extends Error {}

/** Every string of an entry, scrubbed, with what was refused collected in `refused` (never the value). */
function scrubEntry(e, at, vault, refused) {
  const check = (what, text) => {
    const { text: clean, found } = scrub(text, { vault });
    for (const f of found) refused.push(`${at}${what}, line ${f.line}: ${f.kind}`);
    return clean;
  };
  const out = { ...e };
  for (const [k, v] of Object.entries(e)) {
    if (k === "bullets" || k === "pictures") continue;
    if (typeof v === "string") out[k] = check(`.${k}`, v);
    else if (Array.isArray(v)) out[k] = v.map((x) => (typeof x === "string" ? check(`.${k}`, x) : x));
  }
  if (e.rule) out.rule = { source: check(".rule.source", e.rule.source), text: check(".rule.text", e.rule.text) };
  return { entry: out, check };
}

/** The pictures an entry asked for that can be uploaded; a picture that cannot is said so and left out. */
function picturesOf(e, bullets, at) {
  const wanted = new Set(e.pictures ?? []);
  for (const w of wanted)
    if (!bullets.some((b) => b.images.some((img) => img.ref === w)))
      throw new Refused(`${at}.pictures: "${w}" is under none of its bullets`);
  const pictures = [];
  for (const img of bullets.flatMap((b) => b.images).filter((img) => wanted.has(img.ref))) {
    if (img.file) pictures.push({ name: path.basename(img.file), file: img.file });
    else say(`${at}: "${img.ref}" is not uploaded (${img.why})`);
  }
  return pictures;
}

/** Everything that will be written, scrubbed, before anything is sent. */
function prepare(plan, parsed, vault) {
  const byId = new Map(parsed.bullets.map((b) => [b.id, b]));
  const refused = [];
  const work = plan.map((e, i) => {
    const at = `entry ${i + 1}`;
    const bullets = e.bullets.map((id) => byId.get(id));
    const { entry, check } = scrubEntry(e, at, vault, refused);
    const flags = bullets.map((b) => check(", the flag", b.text));
    const pictures = picturesOf(e, bullets, at);
    for (const p of pictures) check(", a picture's name", p.name);
    return { e: entry, ids: e.bullets, flags, pictures };
  });
  if (refused.length)
    throw new Refused(`refused, nothing was sent (a secret, or a path outside the vault):\n- ${refused.join("\n- ")}`);
  return work;
}

/** A comment goes only on an issue that is open: a closed one is a fix that did not hold, and is filed anew. */
function readTargets(work) {
  for (const w of work.filter((x) => x.e.commentOn)) {
    const issue = JSON.parse(gh(["issue", "view", String(w.e.commentOn), "--json", "number,state,title"]));
    if (issue.state !== "OPEN")
      throw new Refused(
        `#${w.e.commentOn} is ${issue.state.toLowerCase()}: a flag it matches is filed as a new issue that names it`,
      );
    w.target = issue.title;
  }
}

/** Where the pictures will be shown: they are pushed first, so the body can link them; never on a dry run. */
function placePictures(work, dryRun) {
  const all = work.flatMap((w) => w.pictures);
  for (const p of all) p.path = `${sha(fs.readFileSync(p.file).toString("latin1"), 10)}/${p.name.replace(/[^\w.-]+/g, "-")}`;
  const commit = all.length && !dryRun ? pushPictures(all, new Date().toISOString()) : null;
  const repo = repoOf();
  return (p) => `https://github.com/${repo.owner}/${repo.name}/raw/${commit ?? "<commit>"}/${p.path}`;
}

/** Makes the issue or the comment of one entry (or says what it would make): its report, and its issue number. */
function send({ e, flags, pictures, target }, i, urlOf, dryRun) {
  const shown = pictures.map((p) => ({ name: p.name, url: urlOf(p) }));
  if (e.commentOn) {
    const body = renderComment(e, { pictures: shown, flags });
    const url = dryRun ? null : gh(["issue", "comment", String(e.commentOn), "--body-file", "-"], body).trim();
    return { issue: e.commentOn, comment: true, report: { action: "comment", issue: e.commentOn, on: target, body, url } };
  }
  const body = renderBody(e, { pictures: shown, flags });
  const labels = labelsOf(e);
  const report = { action: "create", title: e.title, labels, milestone: MILESTONE, pictures: pictures.map((p) => p.path) };
  if (dryRun) return { issue: `<new ${i + 1}>`, report: { ...report, body } };
  const args = ["issue", "create", "--title", e.title, "--body-file", "-", "--milestone", MILESTONE];
  const url = gh([...args, ...labels.flatMap((l) => ["--label", l])], body).trim();
  const issue = Number(url.match(/\/issues\/(\d+)/)?.[1]);
  if (!issue) throw new Error(`gh did not answer an issue URL: ${url}`);
  return { issue, report: { action: "create", issue, url, title: e.title } };
}

/** What a dry run says it would do, in the words of what it would write. */
function describe(report, next) {
  for (const r of report) {
    console.log(r.action === "create" ? `── would create: ${r.title}` : `── would comment on #${r.issue} (${r.on})`);
    if (r.labels) console.log(`labels: ${r.labels.join(", ")}\nmilestone: ${r.milestone}`);
    if (r.pictures?.length) console.log(`pictures pushed to ${PICTURE_REF}: ${r.pictures.join(", ")}`);
    console.log(`\n${r.body}`);
  }
  console.log("── the ledger would become:\n");
  console.log(next);
}

function file(ledgerPath, planPath, { vault, dryRun }) {
  const ledgerDir = path.dirname(path.resolve(ledgerPath));
  vault = path.resolve(vault ?? ledgerDir);
  const read = () => parseLedger(fs.readFileSync(ledgerPath, "utf8"), { vault, ledgerDir });
  const parsed = read();
  const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
  const labels = JSON.parse(gh(["label", "list", "--limit", "200", "--json", "name"])).map((l) => l.name);
  const areas = labels.filter((n) => n.startsWith("area: ")).map((n) => n.slice(6));
  const problems = checkPlan(plan, parsed, { areas });
  if (problems.length) throw new Refused(`the plan cannot be run:\n- ${problems.join("\n- ")}`);

  const work = prepare(plan, parsed, vault);
  readTargets(work);
  const urlOf = placePictures(work, dryRun);
  const filed = {};
  const report = work.map((w, i) => {
    const sent = send(w, i, urlOf, dryRun);
    for (const id of w.ids) filed[id] = { issue: sent.issue, comment: sent.comment };
    return sent.report;
  });
  if (dryRun) {
    describe(report, moveBullets(parsed, filed));
    return 0;
  }
  // The ledger is the maintainer's, open in the app while this ran: read it again, move the bullets by
  // their words, and write beside it and rename, so a reader never sees half of it.
  const tmp = `${ledgerPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, moveBullets(read(), filed));
  fs.renameSync(tmp, ledgerPath);
  console.log(JSON.stringify({ filed: report, moved: Object.keys(filed).length }, null, 2));
  return 0;
}

/* ── Arguments ──────────────────────────────────────────────────────────────────────────────── */

const USAGE = `usage:
  node scripts/qa-ledger.mjs parse <ledger> [--vault <dir>]                  the New bullets, as JSON
  node scripts/qa-ledger.mjs scrub [--vault <dir>]                           stdin to stdout, or exit 2
  node scripts/qa-ledger.mjs file <ledger> <plan.json> [--vault <dir>] [--dry-run]`;

/** `parse`: the *New* bullets, for the agent to read. */
function parseCommand(ledgerPath, vault) {
  const ledgerDir = path.dirname(path.resolve(ledgerPath));
  const p = parseLedger(fs.readFileSync(ledgerPath, "utf8"), { vault: path.resolve(vault ?? ledgerDir), ledgerDir });
  const show = (b) => ({
    id: b.id,
    text: b.text,
    sameWordsAsEarlier: b.dupe,
    pictures: b.images.map(({ ref, file, why }) => ({ ref, file, ...(why ? { notUploaded: why } : {}) })),
  });
  const fresh = p.bullets.filter((b) => b.section === "new").map(show);
  const filed = p.bullets.filter((b) => b.section === "filed").length;
  console.log(JSON.stringify({ new: fresh, filed, hasFiledSection: p.sections.filed }, null, 2));
  return 0;
}

/** `scrub`: stdin to stdout with the vault's own paths made relative, or the refusal and exit 2. */
function scrubCommand(vault) {
  const { text, found } = scrub(fs.readFileSync(0, "utf8"), { vault: vault ? path.resolve(vault) : null });
  if (found.length) return refuse(found.map((f) => `refused: line ${f.line}: ${f.kind}`).join("\n"));
  process.stdout.write(text);
  return 0;
}

function main(argv) {
  const args = [];
  const opts = { vault: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--vault") opts.vault = argv[++i];
    else if (argv[i] === "--dry-run") opts.dryRun = true;
    else args.push(argv[i]);
  }
  try {
    if (args[0] === "parse" && args[1]) return parseCommand(args[1], opts.vault);
    if (args[0] === "scrub") return scrubCommand(opts.vault);
    if (args[0] === "file" && args[1] && args[2]) return file(args[1], args[2], opts);
  } catch (e) {
    if (e instanceof Refused) return refuse(e.message);
    console.error(e instanceof Error ? e.message : String(e));
    return 1;
  }
  return refuse(USAGE);
}

/** Says why on stderr and answers exit code 2: a wrong argument, or a plan or text that was refused. */
function refuse(message) {
  console.error(message);
  return 2;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
