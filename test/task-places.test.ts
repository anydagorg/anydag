import { describe, expect, it } from "vitest";

import { PLAIN_VIEW } from "@/note/keptview";
import type { Task } from "@/note/task";
import type { PlanNow } from "@/note/plan";
import {
  TASK_HOME,
  keptIdOf,
  keptPlace,
  TASK_PLACES,
  TASK_PLACES_SHOWN,
  TASKS_QUERY,
  taskPageOf,
  taskPlaceCount,
  taskPlaceLabel,
  tasksPlaceOf,
} from "@/ui/taskPlaces";

/**
 * The places inside Tasks (#724, decision T4.1): the order, the address each is opened by, and the
 * count beside Inbox and This week — with no drawing in it. Today is Friday 4 December 2026.
 */

const NOW: PlanNow = { today: "2026-12-04", weekStart: 1 };
const task = (state: Task["state"], more: Partial<Task> = {}): Task => ({ state, ...more });
const tasks = (...list: Task[]): Record<string, Task> => Object.fromEntries(list.map((t, i) => [`t${i}`, t]));

describe("the places", () => {
  it("runs Inbox, This week, All tasks and Projects in the order the sidebar draws them", () => {
    expect(TASK_PLACES.map((p) => p.id)).toEqual(["inbox", "week", "all", "projects"]);
    expect(TASK_PLACES.map((p) => p.label)).toEqual(["Inbox", "This week", "All tasks", "Projects"]);
  });

  it("draws every place, each with a page of its own, and opens the module on This week", () => {
    expect(TASK_PLACES_SHOWN.map((p) => p.id)).toEqual(["inbox", "week", "all", "projects"]);
    expect(TASK_HOME).toBe("week");
    expect(TASKS_QUERY).toEqual({ inbox: "inbox", week: "week", all: "1", projects: "projects" });
    expect(taskPageOf("inbox")).toBe("inbox");
    expect(taskPageOf("week")).toBe("week");
    expect(taskPageOf("projects")).toBe("projects");
    expect(taskPageOf("all")).toBe("1");
  });
});

describe("an address", () => {
  it("names the place it draws, and nothing when it names no Tasks page", () => {
    expect(tasksPlaceOf("tasks=week")).toBe("week");
    expect(tasksPlaceOf("tasks=1")).toBe("all");
    expect(tasksPlaceOf("tasks=1&project=launch")).toBe("all");
    expect(tasksPlaceOf("tasks=inbox")).toBe("inbox");
    expect(tasksPlaceOf("tasks=projects")).toBe("projects");
    expect(tasksPlaceOf("tasks=nowhere")).toBeNull();
    expect(tasksPlaceOf("note=ideas")).toBeNull();
    expect(tasksPlaceOf("")).toBeNull();
  });

  it("names a kept view by its id, and nothing for one no id could be", () => {
    expect(tasksPlaceOf("tasks=kept-ab12")).toBe("kept-ab12");
    expect(tasksPlaceOf("tasks=kept-")).toBeNull();
    expect(tasksPlaceOf("tasks=kept-a/b")).toBeNull();
    expect(taskPageOf("kept-ab12")).toBe("kept-ab12");
    expect(keptIdOf(keptPlace("ab12"))).toBe("ab12");
    expect(keptIdOf("all")).toBeNull();
    /* A click handed to `openTasks` as it is brings an event, and the module opens on This week. */
    expect(keptIdOf({ type: "click" } as never)).toBeNull();
    expect(taskPageOf({ type: "click" } as never)).toBe(TASKS_QUERY.week);
    expect(taskPlaceLabel("kept-ab12", [{ id: "ab12", name: "Launch, high", view: PLAIN_VIEW }])).toBe("Launch, high");
    expect(taskPlaceLabel("kept-ab12")).toBe("Kept view");
  });

  it("is called by its name, and All tasks for anything unknown", () => {
    expect(taskPlaceLabel("week")).toBe("This week");
    expect(taskPlaceLabel("all")).toBe("All tasks");
    expect(taskPlaceLabel("inbox")).toBe("Inbox");
    expect(taskPlaceLabel("projects")).toBe("Projects");
    expect(taskPlaceLabel(null)).toBe("All tasks");
  });
});

describe("the counts", () => {
  it("counts Inbox's tasks whatever their date or priority", () => {
    expect(
      taskPlaceCount(
        "inbox",
        tasks(task("inbox"), task("inbox", { due: "2026-12-01", priority: "urgent" }), task("todo"), task("done")),
        NOW,
      ),
    ).toBe(2);
    expect(taskPlaceCount("inbox", {}, NOW)).toBe(0);
  });

  it("counts what this week holds and is not finished, the carried ones included", () => {
    expect(
      taskPlaceCount(
        "week",
        tasks(
          task("todo", { week: "2026-W49" }),
          task("in-progress", { week: "2026-W49", day: "2026-12-04" }),
          task("done", { week: "2026-W49" }),
          task("cancelled", { week: "2026-W49" }),
          /* Carried into this week: planned for one that ended, and not finished. */
          task("todo", { week: "2026-W48" }),
          /* Some other week, and none. */
          task("todo", { week: "2026-W50" }),
          task("todo"),
        ),
        NOW,
      ),
    ).toBe(3);
  });

  it("says no number for a place that has none", () => {
    expect(taskPlaceCount("all", tasks(task("todo")), NOW)).toBeNull();
    expect(taskPlaceCount("projects", tasks(task("todo")), NOW)).toBeNull();
  });
});
