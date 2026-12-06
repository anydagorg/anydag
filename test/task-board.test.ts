import { afterEach, describe, expect, it, vi } from "vitest";

import { setTask } from "@/board/useBoard";
import { STATES, type Task } from "@/note/task";
import { dueSentence } from "@/ui/TaskGlyph";
import { across, boardColumns, COLUMN_CAP, drawnCards, foldsByItself, isFolded, limitFor, withFold } from "@/ui/taskColumns";
import { placeKey, placeViewsOf } from "@/ui/taskLayout";
import { compareRows, type ViewRow } from "@/ui/taskView";

/**
 * The Tasks board's rules with no drawing in them (#732): the seven columns and their order, which
 * are folded, how many cards a long one draws, where Left and Right go, and what a place remembers.
 * Today is fixed at 2026-11-15 throughout.
 */

const NOW = "2026-11-15";
const row = (title: string, task: Partial<Task>): ViewRow => ({
  name: title.toLowerCase(),
  title,
  task: { state: "todo", ...task },
});

describe("the columns", () => {
  const rows = [
    row("Charlie", { due: "2026-11-20" }),
    row("Alpha", { due: "2026-11-30" }),
    row("Late", { due: "2026-11-01" }),
    row("Review", { state: "in-review" }),
    row("Idea", { state: "inbox" }),
  ];
  const columns = boardColumns(rows, compareRows({ by: "title", dir: "first" }, null), NOW);

  it("are the seven states, in the order the marks fill and the keys 1 to 7 pick them", () => {
    expect(columns.map((c) => c.state)).toEqual([...STATES]);
  });

  it("hold their state's tasks in the Order, the overdue one first whatever it says", () => {
    const titles = (state: string) => columns.find((c) => c.state === state)!.rows.map((r) => r.title);
    expect(titles("todo")).toEqual(["Late", "Alpha", "Charlie"]);
    expect(titles("in-review")).toEqual(["Review"]);
    expect(titles("done")).toEqual([]);
  });
});

describe("folding", () => {
  it("folds an empty column by itself, and Inbox and Cancelled even with tasks in them", () => {
    expect(STATES.filter((s) => foldsByItself(s, 0))).toEqual([...STATES]);
    expect(STATES.filter((s) => foldsByItself(s, 3))).toEqual(["inbox", "cancelled"]);
  });

  it("lets a hand say otherwise either way", () => {
    expect(isFolded("todo", 3, { todo: true })).toBe(true);
    expect(isFolded("done", 0, { done: false })).toBe(false);
    expect(isFolded("cancelled", 2, { cancelled: false })).toBe(false);
  });

  it("keeps only the choices that differ from what the column does by itself", () => {
    const folded = withFold({}, "todo", true, 3);
    expect(folded).toEqual({ todo: true });
    /* Opened again: nothing is remembered, and the column follows its count once more. */
    expect(withFold(folded, "todo", false, 3)).toEqual({});
    expect(withFold({}, "done", false, 0)).toEqual({ done: false });
    expect(withFold({ done: false }, "done", true, 0)).toEqual({});
    expect(withFold({ todo: true }, "cancelled", false, 1)).toEqual({ todo: true, cancelled: false });
  });
});

describe("a long column", () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({ name: `t${i}` }));

  it("draws its first cards and says how many more it holds", () => {
    const { cards, more } = drawnCards(rows, COLUMN_CAP, new Set());
    expect(cards).toHaveLength(COLUMN_CAP);
    expect(more).toBe(200 - COLUMN_CAP);
  });

  it("keeps drawn a card past the cap that has the focus, after the others", () => {
    const { cards, more } = drawnCards(rows, COLUMN_CAP, new Set(["t180"]));
    expect(cards.at(-1)).toEqual({ name: "t180" });
    expect(cards).toHaveLength(COLUMN_CAP + 1);
    expect(more).toBe(200 - COLUMN_CAP - 1);
  });

  it("draws in whole steps of the cap far enough to hold a card", () => {
    expect(limitFor(0)).toBe(COLUMN_CAP);
    expect(limitFor(COLUMN_CAP - 1)).toBe(COLUMN_CAP);
    expect(limitFor(COLUMN_CAP)).toBe(2 * COLUMN_CAP);
    expect(drawnCards(rows, limitFor(199), new Set()).more).toBe(0);
  });
});

describe("Left and Right across the columns", () => {
  const columns = [["a", "b", "c"], [], ["d"], ["e", "f"]];

  it("goes to the card at the same height in the next column with one, or its last", () => {
    expect(across(columns, "a", 1)).toBe("d");
    expect(across(columns, "c", 1)).toBe("d");
    expect(across(columns, "f", -1)).toBe("d");
    expect(
      across(
        [
          ["a", "b"],
          ["c", "d"],
        ],
        "d",
        -1,
      ),
    ).toBe("b");
  });

  it("goes nowhere past either edge, or from a card in no open column", () => {
    expect(across(columns, "a", -1)).toBeUndefined();
    expect(across(columns, "e", 1)).toBeUndefined();
    expect(across(columns, "gone", 1)).toBeUndefined();
  });
});

describe("what a place remembers", () => {
  it("names All tasks, a project and a kept view apart", () => {
    expect(placeKey({ kind: "all" })).toBe("all");
    expect(placeKey({ kind: "project", id: "abc" })).toBe("project:abc");
    expect(placeKey({ kind: "view", id: "abc" })).toBe("view:abc");
  });

  it("reads each place's layout and folds, and drops what it cannot read", () => {
    expect(
      placeViewsOf(
        JSON.stringify({
          all: { layout: "board", folds: { done: true, nothing: true, todo: "yes" } },
          "project:abc": { layout: "list" },
          "project:def": { layout: "timeline" },
        }),
      ),
    ).toEqual({ all: { layout: "board", folds: { done: true } }, "project:abc": { layout: "list" } });
  });

  it("is empty for nothing stored, or a value nobody can read", () => {
    expect(placeViewsOf(null)).toEqual({});
    expect(placeViewsOf("board")).toEqual({});
    expect(placeViewsOf("[1]")).toEqual({});
  });
});

describe("a card's date, where no column says what it is", () => {
  it("says Due, the near days in lower case", () => {
    expect(dueSentence(NOW, NOW)).toBe("Due today");
    expect(dueSentence("2026-11-16", NOW)).toBe("Due tomorrow");
    expect(dueSentence("2027-03-01", NOW)).toMatch(/^Due .*2027/);
  });
});

describe("a drop the server refuses (`setTask`)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (status: number, body: object) =>
    vi.stubGlobal(
      "fetch",
      async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
    );

  it("hands the refusal's own words on, and writes nothing", async () => {
    /* The answer `recompute` gives when a note kept changing underneath a write (`server/http.ts`). */
    const said = "`Tasks/one` kept changing underneath that write; try again";
    answer(409, { error: said });
    const told: string[] = [];
    expect(await setTask("Tasks/one", { state: "done" }, (why) => told.push(why))).toBeUndefined();
    expect(told).toEqual([said]);
  });

  it("does not hand a server failure's body to a person, but says it could not", async () => {
    answer(500, { error: "ENOENT: no such file, open '/home/x/vault/Tasks/one.md'" });
    const told: string[] = [];
    await setTask("Tasks/one", { state: "done" }, (why) => told.push(why));
    expect(told).toEqual(["The server could not do that. Try again."]);
  });

  it("says nothing when the write lands", async () => {
    answer(200, { task: { state: "done" } });
    const told: string[] = [];
    expect(await setTask("Tasks/one", { state: "done" }, (why) => told.push(why))).toEqual({ state: "done" });
    expect(told).toEqual([]);
  });
});
