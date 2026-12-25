/**
 * Generators for the file properties (PR11–PR21, #836): a **vault** — a folder of notes, boards,
 * tables and attachments, and the `.quiz.md` files an older version made (#1211), written the way a person, Obsidian, a Windows editor or an agent
 * left them: a byte-order mark or not, LF, CRLF or both, emptied properties, an `id:` or none, links
 * between them by name (`[[…]]`, `![[…]]`) and by id (`dag:…`), a board with a fence of every type.
 *
 * A file is bytes (`VFile`), because the properties are about bytes: a generated vault is written to a
 * folder as it is and then opened, so what the store does with the quirks is what is tested.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import fc from "fast-check";

import { frontId } from "../../server/ids";
import { noteText } from "./gen";

export type DocKind = "note" | "board" | "table" | "file";

/** A file of the vault: `path` relative to its root, `/`-separated. */
export interface VFile {
  path: string;
  bytes: Buffer;
}

/** A document the vault holds: the name it is called by, its file, and the id its file carries (or `null`). */
export interface Doc {
  name: string;
  kind: DocKind;
  path: string;
  id: string | null;
}

export interface Vault {
  files: VFile[];
  docs: Doc[];
}

/** The suffix a kind is stored under (`server/vault.ts`: a note is a bare `.md`). */
const SUFFIX: Record<Exclude<DocKind, "file">, string> = {
  note: ".md",
  board: ".board.md",
  table: ".table.md",
};

/** Names a person gives files: folders, spaces, capitals and unicode, never two that differ only by case. */
const NAMES = [
  "Plan",
  "plan b",
  "Café",
  "日本語",
  "Notes/Ideas",
  "Notes/Deep/Inbox",
  "Work/Q3 report",
  "Work/Plan",
  "a-b_c",
  "Ünï côdé",
  "Tasks/Ship it",
  "Archive/2025/old",
];

const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";
const id = fc.array(fc.constantFrom(...CROCKFORD), { minLength: 10, maxLength: 10 }).map((c) => c.join(""));

const ATTACH_TYPES = ["pdf", "png", "txt", "csv", "jpg"];

/** The ends a text is cut into lines with: all LF, all CRLF, or a mix a second editor left. */
type Eol = "lf" | "crlf" | "mixed";
const eol = fc.constantFrom<Eol>("lf", "crlf", "mixed");

/** `lines` joined as the file's endings say; a mixed file is CRLF on the lines `mask` marks. */
function joined(lines: string[], how: Eol, mask: boolean[], final: boolean): string {
  let out = "";
  lines.forEach((l, i) => {
    out += l;
    if (i < lines.length - 1 || final) out += how === "crlf" || (how === "mixed" && mask[i % mask.length]) ? "\r\n" : "\n";
  });
  return out;
}

/** The marks around a whole file: a BOM or not, the endings, and whether it ends with a break. */
const shape = fc.record({
  bom: fc.boolean(),
  eol,
  mask: fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
  final: fc.boolean(),
});

const dressed = (lines: string[], s: { bom: boolean; eol: Eol; mask: boolean[]; final: boolean }): string =>
  (s.bom ? "﻿" : "") + joined(lines, s.eol, s.mask, s.final);

/* -- links ------------------------------------------------------------------------------------- */

interface Target {
  name: string;
  id: string | null;
  kind: DocKind;
}

/** One link or embed to a document, in the ways a vault writes them. */
function linkTo(t: Target): fc.Arbitrary<string> {
  const leaf = t.name.split("/").pop()!;
  const named = [`[[${t.name}]]`, `[[${leaf}]]`, `[[${t.name}|an alias]]`, `![[${t.name}]]`, `[[${leaf}#A heading]]`];
  const byId = t.id ? [`[a link](dag:${t.id})`, `![an embed](dag:${t.id})`, `[[${t.name}]] and [x](dag:${t.id})`] : [];
  return fc.constantFrom(...named, ...byId);
}

/** A line of prose that may name some of the vault's documents, or nothing that is there. */
function prose(targets: Target[]): fc.Arbitrary<string> {
  const dangling = fc.constantFrom("See [[Nowhere]].", "![[missing.png]]", "[gone](dag:zzzzzzzzzz)", "A #31 and a #tag.");
  const plain = fc.constantFrom(
    "",
    "Some text with ünïcödé and 🎉.",
    "Trailing spaces   ",
    "> a quote",
    "- [ ] a box",
    "$e = mc^2$",
  );
  const links = targets.length ? [linkTo0(targets).map((l) => `Look at ${l}.`)] : [];
  return fc.oneof(plain, dangling, ...links);
}
const linkTo0 = (targets: Target[]): fc.Arbitrary<string> => fc.constantFrom(...targets.keys()).chain((i) => linkTo(targets[i]!));

/* -- notes ------------------------------------------------------------------------------------- */

/**
 * A note as another app leaves one. Mostly `noteText` (BOM, CRLF, keys in any order, comments, block
 * lists, tasks, events), and the shapes Obsidian makes: properties emptied to `---\n---`, an `id:`
 * of its own or a foreign one, and links among the body's lines.
 */
function noteFile(own: string | null, targets: Target[], n = 1): fc.Arbitrary<string> {
  const linkLines = fc.array(prose(targets), { maxLength: 4 });
  const generated = fc.tuple(noteText, linkLines).map(([[t, spec], lines]) => {
    const e = spec.eol;
    const withId = own && /^﻿?---\r?\n/.test(t) ? t.replace(/^(﻿?---\r?\n)/, `$1id: ${own}${e}`) : t;
    const body = lines.length ? (withId.endsWith("\n") || !withId ? "" : e) + lines.join(e) + e : "";
    return withId + body;
  });
  const emptied = fc
    .tuple(shape, linkLines)
    .map(([s, lines]) =>
      dressed(["---", ...(own ? [`id: ${own}`] : []), "---", "# Meeting", "Agenda: budget", "", "---", "", ...lines], s),
    );
  const plain = fc
    .tuple(shape, linkLines)
    .map(([s, lines]) => dressed([...(own ? ["---", `id: ${own}`, "---"] : []), "# A note", "", ...lines], s));
  /* A task with a number of its own, an event on a day, a project: what the lists and the calendar are made of. */
  const idLine = own ? [`id: ${own}`] : [];
  const task = fc
    .tuple(
      shape,
      fc.constantFrom("todo", "inbox", "done", "in-progress"),
      fc.constantFrom("2026-12-07", "2026-12-14", "2027-01-05"),
      linkLines,
    )
    .map(([s, state, due, lines]) =>
      dressed(
        [
          "---",
          ...idLine,
          "kind: task",
          `number: ${n}`,
          `state: ${state}`,
          `due: ${due}`,
          "---",
          "A task description.",
          ...lines,
        ],
        s,
      ),
    );
  const event = fc
    .tuple(
      shape,
      fc.constantFrom("2026-12-07T09:00", "2026-12-10T14:30", "2027-01-05"),
      fc.constantFrom([], ["repeat: weekly"]),
      linkLines,
    )
    .map(([s, start, extra, lines]) =>
      dressed(["---", ...idLine, "kind: event", `start: ${start}`, ...extra, "---", "An event.", ...lines], s),
    );
  /* An `id:` that is somebody else's: Obsidian users have properties of that name that are no document's id. */
  const foreign = fc
    .tuple(shape, fc.constantFrom("12345", "my-note", '"two words"', "ABCDEFGHIJ", "k3f9x2m1q"))
    .map(([s, other]) => dressed(["---", `id: ${other}`, "title: Foreign", "---", "# Foreign", "", "Some text."], s));
  return fc.oneof(
    { weight: 4, arbitrary: generated },
    { weight: 2, arbitrary: task },
    event,
    emptied,
    plain,
    ...(own ? [] : [foreign]),
  );
}

/* -- boards ------------------------------------------------------------------------------------ */

/* `import.meta.url`, not `__dirname`: the e2e suite (ESM) imports this too. */
const GRAMMARS = fileURLToPath(new URL("../../spec/conformance/grammar", import.meta.url));

/** Diagram bodies per type, the spec's own cases that read with no diagnostic — real, valid DSL. */
const SAMPLES: Record<string, string[]> = {};
for (const type of fs.readdirSync(GRAMMARS)) {
  const dir = path.join(GRAMMARS, type);
  for (const c of fs.readdirSync(dir).sort()) {
    const src = path.join(dir, c, "input.dsl");
    const exp = path.join(dir, c, "expected.json");
    if (!fs.existsSync(src) || !fs.existsSync(exp)) continue;
    const said = (JSON.parse(fs.readFileSync(exp, "utf8")) as { diagnostics?: unknown[] }).diagnostics ?? [];
    const body = fs.readFileSync(src, "utf8").replace(/\r\n/g, "\n").replace(/\n+$/, "");
    if (said.length === 0 && body && !body.includes("```")) (SAMPLES[type] ??= []).push(body);
  }
}
const DIAGRAMS = Object.keys(SAMPLES).sort();

const attrsOf = (idv: string | null, rest: string[]): string => {
  const parts = [...(idv ? [`#${idv}`] : []), ...rest];
  return parts.length ? ` {${parts.join(" ")}}` : "";
};

const boardId = fc.constantFrom("a", "b", "c", "intro", "map", "k1", "k2", "x-1", "Ünï");

interface Block {
  /** Lines of the block, no trailing blank. */
  lines: string[];
}

/** One item of a board: a fence of one of the types, a text card, a link fence, or loose prose. */
function block(targets: Target[], ids: string[]): fc.Arbitrary<Block> {
  const place = fc.oneof(
    fc.constant([] as string[]),
    fc.tuple(fc.integer({ min: 0, max: 900 }), fc.integer({ min: 0, max: 900 })).map(([x, y]) => [`x=${x}`, `y=${y}`]),
    fc.tuple(fc.integer({ min: 0, max: 900 }), fc.integer({ min: 100, max: 700 })).map(([x, w]) => [`x=${x}`, "y=0", `w=${w}`]),
  );
  const named = fc.option(boardId, { nil: null });
  const diagram = fc
    .tuple(fc.constantFrom(...DIAGRAMS), named, place)
    .chain(([type, idv, at]) =>
      fc.constantFrom(...SAMPLES[type]!).map((b) => ({ lines: [`\`\`\`${type}${attrsOf(idv, at)}`, ...b.split("\n"), "```"] })),
    );
  const text = fc
    .tuple(fc.constantFrom("md", "note"), named, place, fc.array(prose(targets), { minLength: 1, maxLength: 3 }))
    .map(([type, idv, at, ps]) => ({ lines: [`\`\`\`${type}${attrsOf(idv, at)}`, ...ps, "```"] }));
  const edges = fc
    .constantFrom(...(ids.length > 1 ? ids : ["a", "b"]))
    .chain((from) =>
      fc.constantFrom(...(ids.length > 1 ? ids : ["a", "b"])).map((to) => ({ lines: ["```edges", `${from} --> ${to}`, "```"] })),
    );
  const loose = fc.array(prose(targets), { minLength: 1, maxLength: 2 }).map((ps) => ({ lines: ps.filter((p) => p !== "") }));
  const code = fc.constant<Block>({ lines: ["```", "just a code sample", "```"] });
  const unknown = fc.constant<Block>({ lines: ["```mermaid", "graph LR", "  A --> B", "```"] });
  return fc.oneof({ weight: 6, arbitrary: diagram }, { weight: 3, arbitrary: text }, edges, loose, code, unknown);
}

function boardFile(own: string | null, targets: Target[]): fc.Arbitrary<string> {
  const meta = fc
    .tuple(
      fc.boolean(),
      fc.constantFrom("Plan", "A: B", "日本語 board", "Q3 — review"),
      fc.constantFrom<string[]>([], ["pages: [one, two]"], ["x-obsidian: 1"]),
    )
    .map(([has, title, extra]) =>
      has || own || extra.length
        ? [
            "---",
            ...(has ? [`title: ${/[:#[\]]/.test(title) ? JSON.stringify(title) : title}`] : []),
            ...(own ? [`id: ${own}`] : []),
            ...extra,
            "---",
            "",
          ]
        : [],
    );
  return fc
    .tuple(meta, fc.array(block(targets, ["a", "b", "c", "intro"]), { minLength: 1, maxLength: 7 }), shape, fc.boolean())
    .map(([front, blocks, s, unclosed]) => {
      const lines = [...front];
      blocks.forEach((b, i) => {
        /* An unclosed last fence runs to the end of the file, as a half-written one does. */
        const ls =
          unclosed && i === blocks.length - 1 && b.lines.length > 1 && b.lines[b.lines.length - 1] === "```"
            ? b.lines.slice(0, -1)
            : b.lines;
        lines.push(...ls, "");
      });
      return dressed(lines.slice(0, -1), { ...s, final: s.final || lines.length < 2 });
    });
}

/* -- old quiz files and tables ------------------------------------------------------------------------ */

/** A `.quiz.md` an older version made, which is a note named `<name>.quiz` (#1211): opened, listed, never rewritten. */
function quizFile(own: string | null, targets: Target[]): fc.Arbitrary<string> {
  const option = fc.tuple(
    fc.boolean(),
    fc.constantFrom("yes", "no", "Dead tuples", "日本語", "an option with `code`", "x [[Plan]]"),
  );
  /* A question's id is its place in the quiz: two questions never share one. */
  const question = fc
    .tuple(
      fc.constantFrom("What?", "Why? 🎉", "Which one?", "Is [[Plan]] done?"),
      fc.boolean(),
      fc.array(option, { minLength: 2, maxLength: 4 }),
      prose(targets),
    )
    .map(([prompt, named, options, why]) => [
      `## ${prompt}${named ? " {#q-§}" : ""}`,
      "",
      ...options.map(([ok, t]) => `- [${ok ? "x" : " "}] ${t}`),
      ...(why ? ["", `> ${why}`] : []),
      "",
    ]);
  return fc
    .tuple(fc.constantFrom("Drill", "Drill: 2"), fc.array(question, { minLength: 1, maxLength: 3 }), shape)
    .map(([title, qs, s]) =>
      dressed(
        [
          "---",
          `title: ${title.includes(":") ? JSON.stringify(title) : title}`,
          ...(own ? [`id: ${own}`] : []),
          "---",
          "",
          "A description.",
          "",
          ...qs.flatMap((q, n) => q.map((l) => l.replace("§", String(n)))),
        ],
        {
          ...s,
          final: true,
        },
      ),
    );
}

function tableFile(own: string | null, targets: Target[]): fc.Arbitrary<string> {
  const cell = fc.oneof(
    fc.constantFrom("Acme", "Beta", "1,200", "3.5", "2026-12-01", "Lead", "", "日本語", "x"),
    prose(targets).map((p) => p.replace(/\|/g, "/")),
  );
  const types = fc.constantFrom<string[]>([], ["number"], ["select", 'options="Lead,Won,Lost"'], ["date"], ["checkbox"]);
  const column = fc.tuple(fc.constantFrom("Name", "Amount", "Stage", "Due", "Ünï"), types);
  return fc
    .tuple(
      fc.uniqueArray(column, { minLength: 1, maxLength: 4, selector: (c) => c[0] }),
      fc.nat({ max: 4 }),
      shape,
      fc.array(id, { minLength: 12, maxLength: 12 }),
    )
    .chain(([cols, nrows, s, ids]) =>
      fc
        .array(fc.array(cell, { minLength: cols.length, maxLength: cols.length }), { minLength: nrows, maxLength: nrows })
        .map((rows) =>
          dressed(
            [
              "---",
              "title: Deals",
              ...(own ? [`id: ${own}`] : []),
              "---",
              "",
              "## Deals {#deals}",
              "",
              `| ${cols.map(([n, t], i) => `${n} {#c${i}${t.length ? ` ${t.join(" ")}` : ""}}`).join(" | ")} |`,
              `| ${cols.map(() => "---").join(" | ")} |`,
              ...rows.map((r, ri) => `| ${r.map((c, i) => (i === 0 ? `${c} {#r${ids[ri]!.slice(0, 4)}}` : c)).join(" | ")} |`),
            ],
            { ...s, final: true },
          ),
        ),
    );
}

/* -- attachments ------------------------------------------------------------------------------- */

const bytes = fc.uint8Array({ minLength: 0, maxLength: 64 }).map((a) => Buffer.from(a));

/* -- the vault --------------------------------------------------------------------------------- */

/** What a file called `base` is named and stored as: an old quiz is the note `<base>.quiz`. */
function named(base: string, made: DocKind | "quiz", ext: string): Omit<Doc, "id"> {
  if (made === "file") return { name: `${base}.${ext}`, kind: made, path: `${base}.${ext}` };
  const kind = made === "quiz" ? "note" : made;
  const name = made === "quiz" ? `${base}.quiz` : base;
  return { name, kind, path: name + SUFFIX[kind] };
}

/** What a file of the vault holds; an old quiz's text is a quiz's, though the file is a note. */
function contentOf(d: Doc, quiz: boolean, others: Target[], number: number): fc.Arbitrary<string> {
  switch (d.kind) {
    case "note":
      return quiz ? quizFile(d.id, others) : noteFile(d.id, others, number);
    case "board":
      return boardFile(d.id, others);
    case "table":
      return tableFile(d.id, others);
    case "file":
      return bytes.map((b) => b.toString("latin1"));
  }
}

/**
 * A vault of two to `max` documents, every kind among them. A document may carry an id of its own in
 * its file (the app minted one, or it was synced from another machine) or none (an Obsidian vault the
 * app has only opened), and any may link to any other. Also what an Obsidian vault holds that is not
 * a document: `.obsidian/` settings and a stray `.DS_Store`.
 *
 * `copies` lets a document carry the id of another, as a copy made in a file manager does. The store
 * gives the copy a new id in the index only, so opening writes nothing (F-31, #900): the opening
 * properties turn it on (`qa/server/opening.test.ts`); the others leave it off.
 */
export function vault(max = 7, opts: { copies?: boolean } = {}): fc.Arbitrary<Vault> {
  return fc
    .tuple(
      fc.uniqueArray(fc.constantFrom(...NAMES), { minLength: 2, maxLength: max, selector: (n) => n.toLowerCase() }),
      fc.uniqueArray(id, { minLength: max, maxLength: max }),
    )
    .chain(([names, ids]) =>
      fc
        .tuple(
          fc.tuple(
            ...names.map(() => fc.constantFrom<DocKind | "quiz">("note", "note", "board", "board", "quiz", "table", "file")),
          ),
          fc.tuple(...names.map(() => fc.boolean())),
          fc.tuple(...names.map(() => fc.constantFrom(...ATTACH_TYPES))),
          /* A copy made in a file manager carries the id of the original. */
          fc.tuple(...names.map(() => fc.integer({ min: 0, max: 9 }))),
        )
        .chain(([kinds, ided, exts, copied]) => {
          const docs: Doc[] = names.map((base, i) => {
            const { name, kind, path: stored } = named(base, kinds[i]!, exts[i]!);
            const first = kinds.findIndex((k, j) => j < i && k !== "file" && ided[j]);
            const dup = opts.copies === true && kind !== "file" && copied[i] === 0 && first >= 0;
            return { name, kind, path: stored, id: ided[i] ? (dup ? ids[first]! : ids[i]!) : null };
          });
          const targets: Target[] = docs.map((d) => ({ name: d.name, id: d.id, kind: d.kind }));
          const content = docs.map((d, at) =>
            contentOf(
              d,
              kinds[at] === "quiz",
              targets.filter((t) => t.name !== d.name),
              at + 1,
            ),
          );
          return fc.tuple(...content).map((texts) => {
            /* A document's id is the one its file carries: a text that has no frontmatter to hold one has none. */
            docs.forEach((d, i) => {
              if (d.kind !== "file") {
                const own = frontId(texts[i]!);
                d.id = typeof own === "string" ? own : null;
              }
            });
            const files: VFile[] = docs.map((d, i) => ({
              path: d.path,
              bytes: d.kind === "file" ? Buffer.from(texts[i]!, "latin1") : Buffer.from(texts[i]!, "utf8"),
            }));
            /* An attachment with an id keeps it in `.anydag/files/<id>.json` (`docs/architecture/attachments.md`). */
            for (const d of docs)
              if (d.kind === "file" && d.id)
                files.push({
                  path: `.anydag/files/${d.id}.json`,
                  bytes: Buffer.from(`${JSON.stringify({ path: d.path, title: d.name })}\n`),
                });
            files.push(
              { path: ".obsidian/app.json", bytes: Buffer.from('{\r\n  "legacyEditor": false\r\n}\r\n') },
              { path: ".obsidian/workspace.json", bytes: Buffer.from("{}") },
              { path: "Notes/.DS_Store", bytes: Buffer.from([0, 0, 0, 1, 66, 117, 100, 49]) },
            );
            return { files, docs };
          });
        }),
    );
}

/** Write a generated vault's files under `root`, byte for byte. */
export function writeVault(root: string, v: Vault): void {
  for (const f of v.files) {
    const abs = path.join(root, ...f.path.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, f.bytes);
  }
}

/** A single document of a kind, for the properties that run on one file. */
export function docText(kind: Exclude<DocKind, "file">, own: string | null = null, targets: Target[] = []): fc.Arbitrary<string> {
  switch (kind) {
    case "note":
      return noteFile(own, targets);
    case "board":
      return boardFile(own, targets);
    case "table":
      return tableFile(own, targets);
  }
}

export type { Target };
