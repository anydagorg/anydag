import { afterEach, describe, expect, it } from "vitest";

import { forgetGuesses, guess, guessed, tick } from "@/board/guess";
import { treeOf } from "@/board/useBoard";
import { projectProblems, projectNames } from "@/note/project";
import { listedProjects } from "@/ui/projectModel";

/**
 * The page reads `/__board/list`'s JSON, whose maps are by document name: a name `Object.prototype`
 * has is a name like any other (#1118).
 */

const NAMES = ["constructor", "valueOf", "__proto__"];

/* As text, so `__proto__` is a key here as it is off the wire. */
const entry = (name: string, value: unknown) => `${JSON.stringify(name)}:${JSON.stringify(value)}`;
const map = (names: string[], value: (name: string) => unknown) => `{${names.map((n) => entry(n, value(n))).join(",")}}`;

const listing = (more: string) => treeOf(JSON.parse(`{"notes":${JSON.stringify([...NAMES, "Plan"])},${more}}`), true);

const TREE = listing(
  [
    `"titles":${map([...NAMES, "Plan"], (n) => (n === "Plan" ? "toString" : n))}`,
    `"tasks":${map(NAMES, () => ({ state: "todo" }))}`,
    `"projects":${map(["Plan"], () => ({ state: "active" }))}`,
  ].join(","),
);

afterEach(forgetGuesses);

describe("the page's listing", () => {
  it("finds nothing under a name no document has", () => {
    const empty = listing('"titles":{}');
    for (const name of [...NAMES, "toString"])
      for (const field of ["titles", "tasks", "projects", "joins", "events", "tags", "created", "ids", "sizes"] as const) {
        expect(empty[field][name], `${field}.${name}`).toBeUndefined();
        expect(name in empty[field], `${name} in ${field}`).toBe(false);
      }
  });

  it("draws tasks called that, in no project, beside a project titled one", () => {
    const [plan, ...others] = listedProjects(TREE.projects, TREE.titles, TREE.tasks, TREE.joins);
    expect([plan!.title, plan!.progress.total, others]).toEqual(["toString", 0, []]);
    const names = projectNames(TREE.projects, TREE.titles);
    expect(projectProblems("Plan", names, TREE.projects, TREE.titles, TREE.joins)).toEqual([]);
  });

  it("keeps an entry called `__proto__`", () => {
    expect(Object.keys(TREE.tasks)).toEqual(NAMES);
    expect(TREE.titles[NAMES[2]!]).toBe("__proto__");
  });

  it("stays that way under a guess", () => {
    const stamp = tick();
    guess({ op: "move", kind: "note", from: "__proto__", to: "moved" });
    guess({ op: "add", kind: "note", name: "new", title: "New", task: { state: "inbox" } });
    const t = guessed(TREE, stamp);
    expect([t.titles.moved, t.tasks.moved?.state, t.tasks.new?.state]).toEqual(["__proto__", "todo", "inbox"]);
    expect([t.titles.toString, t.tasks.toString, t.titles[NAMES[2]!]]).toEqual([undefined, undefined, undefined]);
  });
});
