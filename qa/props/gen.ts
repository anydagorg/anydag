/**
 * Generators for the file-format properties: a note-shaped text with frontmatter that a person or
 * another app could have written — a byte-order mark or not, LF or CRLF, keys in any order, comments,
 * block lists, unicode, and a body that holds `---` and lines that look like keys.
 */
import fc from "fast-check";

const STATES = ["inbox", "backlog", "todo", "in-progress", "in-review", "done", "cancelled"];

const word = fc.constantFrom("Plan", "launch", "Café", "日本語", "🎉 party", "a: b", "#31", "[[Link]]", "x—y", "ümlaut", "Ω");
const title = fc.array(word, { minLength: 1, maxLength: 4 }).map((w) => w.join(" "));
const yamlTitle = title.map((t) => (/[:#[\]]/.test(t) || /^[^a-zA-Z]/.test(t) ? JSON.stringify(t) : t));
const day = fc
  .date({ min: new Date("2025-01-01T00:00:00Z"), max: new Date("2028-12-31T00:00:00Z"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));
const moment = fc
  .tuple(day, fc.integer({ min: 0, max: 23 }), fc.constantFrom("00", "30"), fc.constantFrom("Z", "+01:00", "-05:00", ""))
  .map(([d, h, m, z]) => `${d}T${String(h).padStart(2, "0")}:${m}${z}`);

/** One frontmatter key and the line or lines it is written as. */
const keyLine: Record<string, fc.Arbitrary<readonly string[]>> = {
  title: yamlTitle.map((t) => [`title: ${t}`]),
  number: fc.integer({ min: 1, max: 9999 }).map((n) => [`number: ${n}`]),
  state: fc.constantFrom(...STATES, "active", "paused", "Doing").map((s) => [`state: ${s}`]),
  priority: fc.constantFrom("urgent", "high", "medium", "low", "p1").map((s) => [`priority: ${s}`]),
  week: fc.constantFrom("2026-W49", "2026-W01", "2027-W52").map((s) => [`week: ${s}`]),
  day: day.map((d) => [`day: ${d}`]),
  due: day.map((d) => [`due: ${d}`]),
  start: fc.oneof(day, moment).map((d) => [`start: ${d}`]),
  end: moment.map((d) => [`end: ${d}`]),
  where: title.map((t) => [`where: ${JSON.stringify(t)}`]),
  repeat: fc.constantFrom("daily", "weekly", "monthly", "yearly", "every 2 weeks").map((s) => [`repeat: ${s}`]),
  tags: fc.oneof(
    fc.constant(["tags: [work, home]"]),
    fc.constant(["tags:", "- work", "- home"]),
    fc.constant(["tags:", "  - deep"]),
  ),
  project: title.map((t) => [`project: ${JSON.stringify(t)}`]),
  parent: fc.integer({ min: 1, max: 99 }).map((n) => [`parent: ${n}`]),
  custom: fc.constantFrom(["x-custom: 1"], ["aliases: [a]"], ["cssclass: wide"]),
  comment: fc.constantFrom(["# a comment"], ["# kind: task"]),
  blank: fc.constant([""]),
};

export interface Spec {
  bom: boolean;
  eol: "\n" | "\r\n";
  keys: string[];
  kind?: string;
  front: boolean;
  body: string[];
}

const bodyLine = fc.constantFrom(
  "",
  "# Heading",
  "Some text with ünïcödé and 🎉.",
  "---",
  "kind: task",
  "state: done",
  "- [ ] a box",
  "- [x] done box",
  "$e = mc^2$",
  "```",
  "> quote",
  "Line with trailing spaces   ",
  "#31 and [[Other]]",
);

const kindValue = fc.constantFrom("task", "event", "project", "note", "recipe", "Task", "TASK");

/** A note-shaped text: `[text, spec]`. */
export const noteText = fc
  .record({
    bom: fc.boolean(),
    eol: fc.constantFrom<"\n" | "\r\n">("\n", "\r\n"),
    front: fc.boolean(),
    kind: fc.option(kindValue, { nil: undefined }),
    keys: fc.uniqueArray(fc.constantFrom(...Object.keys(keyLine)), { maxLength: 9 }),
    body: fc.array(bodyLine, { maxLength: 6 }),
  })
  .chain((spec) =>
    fc.tuple(fc.constant(spec as Spec), fc.tuple(...spec.keys.map((k) => keyLine[k]!)), fc.boolean()).map(([s, lines, endNl]) => {
      const front: string[] = [];
      if (s.front || s.kind !== undefined) {
        const inner = lines.flat();
        if (s.kind !== undefined) inner.unshift(`kind: ${s.kind}`);
        front.push("---", ...inner, "---");
      }
      const all = [...front, ...s.body];
      let text = all.join(s.eol);
      if (endNl || s.body.length === 0) text += s.eol;
      return [(s.bom ? "﻿" : "") + text, s] as const;
    }),
  );

/** The text behind its mark and its frontmatter block — what no frontmatter writer may touch. */
export function bodyOf(text: string, block: RegExpExecArray | null): string {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (!block) return t;
  const len = block[0].length - (block[0].charCodeAt(0) === 0xfeff ? 1 : 0);
  return t.slice(len);
}
