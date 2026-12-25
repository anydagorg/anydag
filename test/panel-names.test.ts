import { describe, expect, it } from "vitest";

import type { BoardItem } from "@/board/types";
import { SHAPE_KINDS } from "@/dsl/ir";
import { kindsOf } from "@/dsl/parse";
import { panelName, shapeName } from "@/edit/names";
import { loneShown } from "@/edit/Props";

/** What the panel is headed with (#1217): the thing a person drew, not the fence it is written in. */
const head = (type: BoardItem["type"], body: string) => panelName({ type }, loneShown({ type, body }));

describe("the panel's heading", () => {
  it("is the shape's name for a lone shape", () => {
    expect(head("sketch", 'box a "Box"')).toBe("Box");
    expect(head("sketch", 'ellipse a "Ellipse"')).toBe("Ellipse");
    expect(head("sketch", 'text a "A line"')).toBe("Text");
    expect(head("sketch", 'callout a "Hm"')).toBe("Speech bubble");
    expect(head("sketch", 'figure a "Home" icon=emoji:house')).toBe("Picture");
    expect(head("arch", 'service api "API"')).toBe("Service");
    expect(head("usecase", 'usecase u "Sign in"')).toBe("Use case");
  });

  it("follows `kind=`, which the parser reads after the word", () => {
    expect(head("sketch", 'box a "Box" kind=diamond')).toBe("Diamond");
  });

  it("is the kind of item for anything that is not one card", () => {
    expect(head("sketch", 'box a "A"\nbox b "B"')).toBe("Sketch");
    expect(head("md", "Why now.")).toBe("Text");
  });

  it("has a name with a capital for every shape and every kind of card", () => {
    for (const kind of [...SHAPE_KINDS, ...kindsOf("sketch")]) expect(shapeName("sketch", kind)).toMatch(/^[A-Z]/);
    for (const type of ["arch", "erd", "state", "flow", "activity", "class", "usecase", "c4"])
      for (const kind of kindsOf(type)) expect(shapeName(type, kind)).toMatch(/^[A-Z][a-z]/);
    expect(shapeName("c4", "extsystem")).toBe("External system");
  });
});
