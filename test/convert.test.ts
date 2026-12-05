import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { planConversion, type Source, textFor } from "../cli/convert";
import { convertNote, readOld } from "../src/note/convert";
import { eventOf } from "../src/note/event";
import { joinOf, projectOf } from "../src/note/project";
import { taskOf } from "../src/note/task";

/**
 * The conversion of the lines written before v0.2 (#722): one note at a time (`src/note/convert.ts`,
 * old text in, new text out), then the rules that take a whole vault (`cli/convert.ts`). The command
 * over a real vault is `test/server/convert.test.ts`.
 */

const note = (...front: string[]): string => `---\n${front.join("\n")}\n---\nBody.\n`;

describe("one note", () => {
  it("makes a plain task `kind: task` with its number and state, where the status was", () => {
    const old = note("title: Ship it", "status: in-progress", "priority: high", "due: 2026-10-03");
    const now = convertNote(old, { number: 4 });
    expect(now).toBe(
      note("title: Ship it", "kind: task", "number: 4", "state: in-progress", "priority: high", "due: 2026-10-03"),
    );
    expect(taskOf(now!)).toMatchObject({ state: "in-progress", number: 4, priority: "high" });
  });

  it("maps each of the three statuses, spelled as leniently as they were read", () => {
    for (const [written, state] of [
      ["todo", "todo"],
      ["To do", "todo"],
      ["to_do", "todo"],
      ["In Progress", "in-progress"],
      ["DONE", "done"],
    ])
      expect(taskOf(convertNote(note(`status: ${written}`), { number: 1 })!)?.state).toBe(state);
  });

  it("keeps a done task done, with its timed start left unread", () => {
    const old = note("status: done", "start: 2026-01-05T09:00+01:00");
    const now = convertNote(old, { number: 2 })!;
    expect(now).toBe(note("kind: task", "number: 2", "state: done", "start: 2026-01-05T09:00+01:00"));
    expect(eventOf(now)).toBeUndefined();
  });

  it("puts a task in the project it is given", () => {
    const now = convertNote(note("status: todo"), { number: 3, project: "Pricing: relaunch" })!;
    expect(now).toBe(note("kind: task", "number: 3", "state: todo", 'project: "Pricing: relaunch"'));
    expect(joinOf(now)).toEqual({ project: "Pricing: relaunch" });
  });

  it("keeps a task's own project line", () => {
    const now = convertNote(note("status: todo", "project: Elsewhere"), { number: 3, project: "Launch" })!;
    expect(joinOf(now)).toEqual({ project: "Elsewhere" });
  });

  it("makes a project note `kind: project`, with the state of the same word and no colour", () => {
    const old = note("title: Pricing", "project: paused", "hue: coral", "tags: [a]");
    const now = convertNote(old)!;
    expect(now).toBe(note("title: Pricing", "kind: project", "state: paused", "tags: [a]"));
    expect(projectOf(now)).toEqual({ state: "paused" });
  });

  it("gives an event its kind, above the start", () => {
    const old = note("title: Review", "start: 2026-10-12T09:00+02:00", "end: 2026-10-12T10:00+02:00");
    expect(convertNote(old)).toBe(
      note("title: Review", "kind: event", "start: 2026-10-12T09:00+02:00", "end: 2026-10-12T10:00+02:00"),
    );
  });

  it("reads a status that was never a task's as no task, and an event if it starts", () => {
    expect(readOld(note("status: confirmed", "start: 2026-10-12")).is).toBe("event");
    expect(readOld(note("status: draft"))).toMatchObject({ is: "left", why: expect.stringContaining("`draft`") });
    expect(convertNote(note("status: draft"))).toBeNull();
  });

  it("leaves a file that is no task, project or event", () => {
    for (const text of ["Just words.\n", note("title: A note"), note("due: 2026-10-03"), "---\n---\n", note("project: Launch")])
      expect([readOld(text).is, convertNote(text, { number: 1 })]).toEqual(["none", null]);
  });

  it("leaves a file already converted, and converts its own output to nothing", () => {
    const made = [
      note("kind: task", "number: 1", "state: todo"),
      note("kind: project", "state: active"),
      note("kind: event", "start: 2026-10-12"),
      /* A task turned into a note keeps its lines, and a status somebody left (T3.4). */
      note("kind: note", "state: done", "start: 2026-10-12T09:00Z"),
      note("kind: task", "status: todo"),
      ...[note("status: todo"), note("project: active", "hue: sky"), note("start: 2026-10-12")].map(
        (t) => convertNote(t, { number: 7 })!,
      ),
    ];
    for (const text of made) {
      expect(readOld(text).is).toBe("kinded");
      expect(convertNote(text, { number: 9 })).toBeNull();
    }
  });

  it.each([
    [note("status: todo", "kind: recipe"), "`kind:` line says `recipe`"],
    [note("status: todo", "state: Ohio"), "`state:` line says `Ohio`"],
    [note("status: todo", "number: 12"), "`number:` line says `12`"],
    [note("project: active", "state: broken"), "`state:` line says `broken`"],
    [note("start: 2026-10-12", "kind: meeting"), "still an event"],
    ["---\n{status: todo, title: x}\n---\n", "line writer cannot change"],
    ['---\n"status": todo\n---\n', "line writer cannot change"],
    ["---\nstatus: todo\n  bad: [\n---\n", "not YAML"],
  ])("leaves a line of the author's that is in the way: %s", (text, why) => {
    expect(readOld(text)).toMatchObject({ is: "left", why: expect.stringContaining(why) });
    expect(convertNote(text, { number: 1 })).toBeNull();
  });

  it("takes an empty line for no line, and keeps a state that already says the same", () => {
    expect(convertNote(note("kind:", "status: todo", "number:"), { number: 2 })).toBe(
      note("kind: task", "number: 2", "state: todo"),
    );
    expect(convertNote(note("state: done", "status: done"), { number: 2 })).toBe(note("state: done", "kind: task", "number: 2"));
  });

  it("keeps a byte-order mark and CRLF for the store to make canonical", () => {
    const now = convertNote("﻿---\r\nstatus: todo\r\n---\r\nBody.\r\n", { number: 1 });
    expect(now).toBe("﻿---\r\nkind: task\r\nnumber: 1\r\nstate: todo\r\n---\r\nBody.\r\n");
  });

  it("reads `project: active` as a membership where a project is called that", () => {
    const projects = new Set(["active"]);
    expect(readOld(note("project: Active"), projects)).toMatchObject({ is: "left" });
    expect(readOld(note("project: active", "status: todo"), projects).is).toBe("task");
  });

  it("makes a note that was a project and a task a project, and says so", () => {
    expect(readOld(note("project: active", "status: todo"))).toMatchObject({
      is: "project",
      notes: [expect.stringContaining("was a task too")],
    });
    expect(convertNote(note("project: active", "status: todo"))).toBe(note("kind: project", "state: active", "status: todo"));
  });
});

/* -- a vault ----------------------------------------------------------------------------------- */

const source = (name: string, text: string, created = "2026-01-01T00:00:00Z", template = false): Source => ({
  name,
  text,
  base: "b",
  title: /^title: (.*)$/m.exec(text)?.[1] ?? name.slice(name.lastIndexOf("/") + 1),
  created,
  template,
});

const plan = (sources: Source[], existing: [string, string][] = []) => planConversion(sources, new Map(existing));
const shape = (p: ReturnType<typeof plan>) =>
  p.steps.map((s) => `${s.source.name} ${s.what}${s.project ? ` in ${s.project}` : ""}${s.numbered ? " #" : ""}`);

describe("a vault", () => {
  const project = (title: string) => note(`title: ${title}`, "project: active");

  it("numbers the oldest task first and writes the project notes last", () => {
    const p = plan([
      source("work/work", project("Work")),
      source("work/b", note("status: todo"), "2026-03-01T00:00:00Z"),
      source("a", note("status: todo"), "2026-04-01T00:00:00Z"),
      source("work/deep/c", note("status: done"), "2026-02-01T00:00:00Z"),
    ]);
    expect(shape(p)).toEqual(["work/deep/c task in Work #", "work/b task in Work #", "a task #", "work/work project"]);
  });

  it("puts a task in the innermost folder's project, and nothing else in one", () => {
    const p = plan([
      source("o/o", project("Outer")),
      source("o/i/i", project("Inner")),
      source("o/i/t", note("status: todo")),
      source("o/words", "Words.\n"),
      source("o/meet", note("start: 2026-10-12")),
    ]);
    expect(shape(p)).toContain("o/i/t task in Inner #");
    expect(shape(p)).toContain("o/meet event");
    expect(p.others).toBe(2);
    expect(textFor(p, p.steps.find((s) => s.source.name === "o/meet")!, undefined)).not.toContain("project:");
  });

  it("names a folder's project after the first project note in it, and converts the others without tasks", () => {
    const p = plan([source("f/b", project("Second")), source("f/a", project("First")), source("f/t", note("status: todo"))]);
    expect(shape(p)).toEqual(["f/t task in First #", "f/a project", "f/b project"]);
  });

  it("makes nothing a member of a project note at the top level", () => {
    expect(shape(plan([source("roadmap", project("Roadmap")), source("t", note("status: todo"))]))).toEqual([
      "t task #",
      "roadmap project",
    ]);
  });

  it("gives a task already new the line of the folder it is in, once", () => {
    const p = plan([source("f/p", project("P")), source("f/t", note("kind: task", "number: 1", "state: todo"))]);
    expect(shape(p)).toEqual(["f/t member in P", "f/p project"]);
    const after = plan(
      p.steps.map((s) => source(s.source.name, textFor(p, s, undefined))),
      [["p", "f/p"]],
    );
    expect(after.steps).toEqual([]);
    expect(after.left).toEqual([]);
  });

  it("leaves a second project of one name, and one named as a project the vault has", () => {
    const p = plan(
      [
        source("a/p", project("Same")),
        source("b/p", project("same")),
        source("b/t", note("status: todo")),
        source("c/p", project("Taken")),
      ],
      [["taken", "taken-note"]],
    );
    expect(shape(p)).toEqual(["b/t task #", "a/p project"]);
    expect(p.left.map((l) => l.name)).toEqual(["b/p", "c/p"]);
    expect(p.left[0]!.why).toContain("a/p");
  });

  it("tells a task it leaves alone which project it was in", () => {
    const p = plan([source("f/p", project("P")), source("f/t", note("status: todo", "number: 3"))]);
    expect(p.left).toEqual([{ name: "f/t", why: expect.stringContaining("`project: P`") }]);
  });

  it("converts a template with no number, in no project and making no project of its folder", () => {
    const p = plan([
      source("Templates/bug", note("status: todo"), undefined, true),
      source("Templates/p", project("Templated"), undefined, true),
      source("Templates/x", note("kind: task"), undefined, true),
    ]);
    expect(shape(p)).toEqual(["Templates/bug task", "Templates/p project"]);
    expect(textFor(p, p.steps[0]!, undefined)).toBe(note("kind: task", "state: todo"));
  });
});

describe("the old lines", () => {
  it("are read by the command alone: nothing the app runs imports the converter", () => {
    const root = path.resolve(import.meta.dirname, "..");
    const importers: string[] = [];
    for (const dir of ["src", "server", "api", "desktop", "cli"])
      for (const file of fs.readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })) {
        if (!/\.tsx?$/.test(file) || /(^|\/)(node_modules|dist)\//.test(file)) continue;
        /* By its path from anywhere, and as a neighbour inside `src/note/`. */
        const named = `${dir}/${file}`.startsWith("src/note/") ? /"\.\/convert"/ : /note\/convert"/;
        if (named.test(fs.readFileSync(path.join(root, dir, file), "utf8"))) importers.push(`${dir}/${file}`);
      }
    expect(importers).toEqual(["cli/convert.ts"]);
  });
});
