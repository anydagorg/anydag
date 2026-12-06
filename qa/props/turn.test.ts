/**
 * J-CONVERT — *Turn into* (`src/note/turn.ts`, docs/architecture/tasks-projects-calendar.md *Turn into*).
 * The promises, held over generated files:
 *  P1 only the kind changes: the body behind the frontmatter is the same bytes, the mark stays first;
 *  P2 a task (event, project) turned into a note and back is the same file, byte for byte;
 *  P3 the result is the kind asked for, and turning it again into that kind changes nothing;
 *  P4 every frontmatter line the original had, that the conversion does not own, is still there.
 */
import { finding } from "../finding";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { frontBlock, readFront } from "../../src/note/front";
import { kindNow, TURN_KINDS, turnInto, type TurnContext } from "../../src/note/turn";
import { bodyOf, noteText as anyText } from "./gen";
import { projectText } from "../../src/note/project";
import { LIMIT, runs } from "../runs";

/* F-02 (a block left holding only a comment stops being frontmatter) is held below; the properties skip it. */
/* F-05 (an empty block `---\n---` is not read as one) is held in front.test.ts; the properties skip it. */
const noteText = anyText.filter(([t]) => !/^# a comment$|^# kind: task$/m.test(t) && !/^\uFEFF?---\r?\n---/.test(t));

const ctx: TurnContext = { now: Date.UTC(2026, 11, 5, 10, 20), zone: "UTC", weekStart: 1, number: 77 };
const kindArb = fc.constantFrom(...TURN_KINDS);
const OWNED = /^(kind|state|number|day|week|start|end)\s*:/;

describe("turn into", () => {
  it(
    "P1 never changes a byte behind the frontmatter, and keeps the mark first",
    () => {
      fc.assert(
        fc.property(noteText, kindArb, ([text, spec], to) => {
          fc.pre(spec.body[0] !== "---"); // F-02b
          const out = turnInto(text, to, ctx);
          expect(out.startsWith("﻿")).toBe(text.startsWith("﻿"));
          expect(bodyOf(out, frontBlock(out))).toBe(bodyOf(text, frontBlock(text)));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "P2 a task turned into a note and back is the same file",
    () => {
      /* A task as the app writes one — kind, then number, then state — with anything else around it. */
      const task = noteText
        .filter(([t]) => frontBlock(t) !== null && readFront(t).data !== undefined)
        .map(([t, spec]) => {
          const lines = t.split(spec.eol);
          const at = lines[0] === "---" || lines[0] === "\uFEFF---" ? 1 : 0;
          const kept = lines.filter((l, i) => i < at || !/^(kind|number|state)\s*:/.test(l));
          kept.splice(at, 0, "kind: task", "number: 12", "state: todo");
          return kept.join(spec.eol);
        })
        .filter((t) => kindNow(t) === "task");
      fc.assert(
        fc.property(task, (text) => {
          expect(turnInto(turnInto(text, "note", ctx), "task", ctx)).toBe(text);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "P3 the result is the kind asked for, and a second turn into it changes nothing",
    () => {
      fc.assert(
        fc.property(noteText, kindArb, ([text], to) => {
          fc.pre(!frontBlock(text) || readFront(text).data !== undefined); // F-03: YAML that does not read
          const out = turnInto(text, to, ctx);
          expect(kindNow(out)).toBe(to);
          expect(turnInto(out, to, ctx)).toBe(out);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "P4 keeps every frontmatter line the conversion does not own, in order",
    () => {
      fc.assert(
        fc.property(noteText, kindArb, ([text], to) => {
          const linesOf = (t: string) => {
            const m = frontBlock(t);
            return m ? m[1]!.split(/\r?\n/).filter((l) => !OWNED.test(l) && /^\S/.test(l)) : [];
          };
          const out = turnInto(text, to, ctx);
          expect(linesOf(out)).toEqual(linesOf(text));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

describe("findings", () => {
  finding("F-01", 824, "a project the app made, turned into a note and back, is the same file", () => {
    const made = projectText("Launch", { target: "2027-01-01" }, "Goal");
    expect(turnInto(turnInto(made, "note", ctx), "project", ctx)).toBe(made);
  });

  finding("F-01b", 824, "a hand-written task whose kind line is not right above number: comes back the same", () => {
    const task = "---\nkind: task\nstate: todo\nnumber: 4\n---\n";
    expect(turnInto(turnInto(task, "note", ctx), "task", ctx)).toBe(task);
  });

  finding("F-02", 822, "a task whose block also holds a comment, turned into a note, keeps its frontmatter", () => {
    const task = "---\nkind: task\n# from my template\n---\nBody\n";
    /* Actual: `---\n# from my template\n---\nBody` — no longer a block, so the comment is a heading in the note. */
    expect(frontBlock(turnInto(task, "note", ctx))).not.toBeNull();
  });
});

describe("more findings", () => {
  finding("F-02b", 822, "a task whose body opens with a rule, turned into a note, keeps its body as body", () => {
    const task = "---\nkind: task\n---\n---\nkey: value\n---\nText\n";
    /* Actual: the emptied block goes, and the body's `---` pair is read as frontmatter: `key: value` is hidden. */
    expect(readFront(turnInto(task, "note", ctx)).data).toBeUndefined();
  });

  finding("F-03", 815, "Turn into a task on a note whose frontmatter YAML does not read makes a task, or refuses", () => {
    const note = "---\ntitle: Budget: Q1\n---\nNumbers.\n";
    /* Actual: the kind lines are written, and the file still reads as a note. */
    expect(kindNow(turnInto(note, "task", ctx))).toBe("task");
  });
});
