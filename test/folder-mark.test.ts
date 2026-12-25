import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FolderMark } from "@/ui/FolderMark";
import { spoken } from "@/ui/ProjectTwist";
import type { FileRow } from "@/ui/tree";

/** The folder the vault saves its tasks in, told from every other folder (#1219). */

const mark = (path: string, taskFolder: string, open = false) =>
  renderToStaticMarkup(createElement(FolderMark, { path, open, taskFolder }));
const says = (path: string, taskFolder: string) =>
  spoken({ type: "folder", path } as FileRow, path.split("/").at(-1)!, {}, taskFolder);

describe("the folder that stores tasks", () => {
  it("wears the Tasks place's mark, open or shut, and every other folder a folder's", () => {
    expect(mark("Tasks", "Tasks")).toContain("lucide-list-todo");
    expect(mark("Tasks", "Tasks", true)).toBe(mark("Tasks", "Tasks"));
    expect(mark("Work", "Tasks")).toMatch(/lucide-folder\b(?!-)/);
    expect(mark("Work", "Tasks", true)).toContain("lucide-folder-open");
  });

  it("is the one the setting names, by its whole path", () => {
    expect(mark("Work/Chores", "Work/Chores")).toContain("lucide-list-todo");
    for (const other of ["Tasks", "Chores", "Work", "Work/Chores/old", ""]) {
      expect(mark(other, "Work/Chores"), other).not.toContain("lucide-list-todo");
    }
  });

  it("is a shape in the row's own colour", () => {
    expect(mark("Tasks", "Tasks")).toContain('stroke="currentColor"');
    expect(mark("Tasks", "Tasks")).not.toMatch(/style=|--dag-/);
  });

  it("says what it is to a screen reader, and another folder says its name alone", () => {
    expect(says("Work/Chores", "Work/Chores")).toBe("Chores, the tasks folder");
    expect(says("Tasks", "Work/Chores")).toBe("Tasks");
  });
});
