import { describe, expect, it } from "vitest";

import type { Joined, Project } from "@/note/project";
import type { Task } from "@/note/task";
import { filterByKind, type ShownKind } from "@/ui/filter";
import { live, LIVE_SHOWN, moreWords, numberOf, underProjects, wayTo, type TaskListing } from "@/ui/projectRows";
import { bareWords, emptyFolders, followFold, foldOf, projectFold, rows, tree, type Entry, type Row } from "@/ui/tree";

/** Which tasks a project's row holds in *Files*, and what is left out of the tree (#1171). */

const TODAY = "2026-12-12";
const PROJECT: Project = { state: "active", milestones: [] } as unknown as Project;

/** A vault of notes: `project` names the project a task is in, by its title. */
function vault(
  notes: Record<string, { title?: string; task?: Task; project?: string; isProject?: boolean }>,
  templates: string | null = null,
) {
  const at = { tasks: {}, projects: {}, titles: {}, joins: {}, templates } as {
    tasks: Record<string, Task>;
    projects: Record<string, Project>;
    titles: Record<string, string>;
    joins: Record<string, Joined>;
    templates: string | null;
  };
  for (const [name, n] of Object.entries(notes)) {
    if (n.title) at.titles[name] = n.title;
    if (n.task) at.tasks[name] = n.task;
    if (n.project) at.joins[name] = { project: n.project };
    if (n.isProject) at.projects[name] = PROJECT;
  }
  const entries: Entry[] = Object.keys(notes).map((name) => ({ kind: "note", name, title: at.titles[name] }));
  return { at: at as TaskListing, entries };
}

/** The rows as somebody reads them: indented, a project's with its count, the last line in words. */
function drawn(
  { at, entries }: ReturnType<typeof vault>,
  { opened = [], hidden = [], open = null }: { opened?: string[]; hidden?: ShownKind[]; open?: string | null } = {},
): string[] {
  const all = tree(entries, []);
  const hide = new Set(hidden);
  const shown = filterByKind(all, hide, { tasks: at.tasks, projects: at.projects, events: {} }, open);
  const placed = underProjects(all, shown, entries, at, hide, open, TODAY);
  const say = (r: Row): string => {
    const pad = "  ".repeat(r.depth);
    if (r.type === "more") return `${pad}${moreWords(r.n, r.project, r.alone)}`;
    if (r.type === "folder") return `${pad}${r.name}/${bareWords(r) ? ` (${bareWords(r)})` : ""}`;
    const number = numberOf(r.entry, at.tasks);
    return `${pad}${number ? `${number} ` : ""}${r.entry.title ?? r.entry.name}${r.fold ? ` [${r.fold.unfinished}]` : ""}`;
  };
  return rows(placed.tree, new Set(opened), 0, [], emptyFolders(all), placed).map(say);
}

const doing = (number: number, over: Partial<Task> = {}): Task => ({ state: "in-progress", number, ...over }) as Task;

describe("a project's tasks in Files", () => {
  const work = () =>
    vault({
      AnyDag: { isProject: true },
      "Tasks/one": { title: "Backlog", task: doing(8, { state: "backlog" }), project: "AnyDag" },
      "Tasks/two": { title: "Import", task: doing(9), project: "AnyDag" },
      "Tasks/three": { title: "Kickoff", task: doing(3, { state: "in-review" }), project: "AnyDag" },
      "Tasks/four": { title: "Shipped", task: doing(2, { state: "done" }), project: "AnyDag" },
      "Tasks/five": { title: "Alone", task: doing(11) },
      idea: {},
    });

  it("are under the project's row and in no folder, the live ones first, each starting with its number", () => {
    expect(drawn(work(), { opened: [projectFold("AnyDag"), "Tasks"] })).toEqual([
      "Tasks/ (Only tasks, listed in Tasks)",
      "AnyDag [3]",
      "  #9 Import",
      "  #3 Kickoff",
      "  1 more in AnyDag",
      "idea",
    ]);
  });

  it("are away while the project is folded, and the row still says how many there are to do", () => {
    expect(drawn(work())).toEqual(["Tasks/", "AnyDag [3]", "idea"]);
  });

  it("are never more than five, however many there are", () => {
    const many = Object.fromEntries(
      Array.from({ length: 500 }, (_, i) => [`Tasks/t${i}`, { title: `T${i}`, task: doing(i + 1), project: "Big" }]),
    );
    const got = drawn(vault({ Big: { isProject: true }, ...many }), { opened: [projectFold("Big")] });
    expect(got).toHaveLength(2 + LIVE_SHOWN + 1);
    expect(got.at(-1)).toBe("  495 more in Big");
  });

  it("show the open one even when it is not live, and even when it is done", () => {
    const at = { opened: [projectFold("AnyDag")] };
    expect(drawn(work(), { ...at, open: "note:Tasks/one" })).toContain("  #8 Backlog");
    expect(drawn(work(), { ...at, open: "note:Tasks/one" })).not.toContain("  1 more in AnyDag");
    expect(drawn(work(), { ...at, open: "note:Tasks/four" })).toEqual(
      expect.arrayContaining(["  #2 Shipped", "  1 more in AnyDag"]),
    );
  });

  it("leave a task with no project out, but for the open one, which stays in its folder", () => {
    expect(drawn(work(), { opened: ["Tasks"] }).join()).not.toContain("Alone");
    expect(drawn(work(), { opened: ["Tasks"], open: "note:Tasks/five" })).toEqual([
      "Tasks/",
      "  #11 Alone",
      "AnyDag [3]",
      "idea",
    ]);
  });

  it("say how many there are when none is live, and nothing folds when none is left to do", () => {
    const one = vault({ P: { isProject: true }, a: { task: doing(1, { state: "todo" }), project: "P" } });
    expect(drawn(one, { opened: [projectFold("P")] })).toEqual(["P [1]", "  1 task in P"]);
    const done = vault({ P: { isProject: true }, a: { task: doing(1, { state: "done" }), project: "P" } });
    expect(drawn(done, { opened: [projectFold("P")] })).toEqual(["P"]);
  });

  it("follow the kinds that are hidden: no tasks under a project, and no project to be under", () => {
    const opened = [projectFold("AnyDag")];
    expect(drawn(work(), { opened, hidden: ["task"] })).toEqual(["Tasks/", "AnyDag", "idea"]);
    expect(drawn(work(), { opened, hidden: ["project"] })).toEqual(["Tasks/", "idea"]);
    /* The open task is drawn whatever is hidden: under its project, or in its folder with no project's row there. */
    expect(drawn(work(), { opened, hidden: ["task"], open: "note:Tasks/two" })).toContain("  #9 Import");
    expect(drawn(work(), { opened: ["Tasks"], hidden: ["project"], open: "note:Tasks/two" })).toContain("  #9 Import");
  });

  it("leave a template with a status where it is", () => {
    const v = vault({ P: { isProject: true }, "Templates/Bug": { task: doing(1), project: "P" } }, "Templates");
    expect(drawn(v, { opened: ["Templates"] })).toEqual(["Templates/", "  #1 Templates/Bug", "P"]);
  });

  it("keep a folder a project has in common with its name apart from the project", () => {
    const v = vault({ P: { isProject: true }, "P/a": { task: doing(1), project: "P" }, "P/b": {} });
    expect(drawn(v, { opened: ["P"] })).toEqual(["P/", "  P/b", "P [1]"]);
  });
});

describe("a live task", () => {
  it("is under way, overdue or due within a week, and never finished", () => {
    const todo = (due?: string) => doing(1, { state: "todo", ...(due ? { due } : {}) });
    expect(live(doing(1), TODAY)).toBe(true);
    expect(live(doing(1, { state: "in-review" }), TODAY)).toBe(true);
    expect(live(todo(), TODAY)).toBe(false);
    expect(live(todo("2026-12-01"), TODAY)).toBe(true);
    expect(live(todo("2026-12-19"), TODAY)).toBe(true);
    expect(live(todo("2026-12-20"), TODAY)).toBe(false);
    expect(live(doing(1, { state: "done", due: "2026-12-12" }), TODAY)).toBe(false);
  });
});

describe("the way to a file's row", () => {
  const { at } = vault({
    "Work/AnyDag": { title: "AnyDag", isProject: true },
    "Tasks/one": { task: doing(1), project: "anydag" },
    "Tasks/two": { task: doing(2) },
  });

  it("is its folders, or the project it is under", () => {
    expect(wayTo("Tasks/one", at)).toEqual(["Work", "Work/AnyDag.md"]);
    expect(wayTo("Tasks/two", at)).toEqual(["Tasks"]);
    expect(wayTo("Work/AnyDag", at)).toEqual(["Work"]);
  });
});

describe("an unfolded project", () => {
  it("stays unfolded when its note is renamed or moved, and is let go of when it is gone", () => {
    const open = new Set(["Work", "Work/AnyDag.md"]);
    const change = (to: string | null) => ({ kind: "file", file: "note", from: "Work/AnyDag", to }) as const;
    expect([...followFold(open, change("Old/Dag"))]).toEqual(["Work", "Old/Dag.md"]);
    expect([...followFold(open, change(null))]).toEqual(["Work"]);
    expect(followFold(open, { kind: "file", file: "note", from: "idea", to: "x" })).toBe(open);
  });

  it("is what an arrow key folds, as a folder is", () => {
    const { entries } = vault({ P: { isProject: true } });
    const [row] = rows(tree(entries, []), new Set(), 0, [], undefined, {
      under: new Map([["P", { tasks: [], more: 2, unfinished: 2 }]]),
      onlyTasks: new Set(),
    });
    expect(foldOf(row!)).toEqual({ key: "P.md", open: false });
  });
});
