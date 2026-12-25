import { describe, expect, it } from "vitest";

import { FLOW_DEFAULT, FLOW_RANGE } from "@/board/settings";
import { refused } from "@/ui/BoardDetails";
import { boardSubject } from "@/ui/details";

/**
 * A board's layout in Details (#670): the two numbers it writes, and the sentence its line says
 * instead of writing one that is out of range. The write itself is `Editor.setMeta`, held by
 * `board-settings.spec.ts` in a browser.
 */
describe("a board's layout in Details", () => {
  const ok = { width: String(FLOW_DEFAULT.width), gap: String(FLOW_DEFAULT.gap) };

  it("writes two numbers in range", () => {
    expect(refused(ok)).toBeNull();
    expect(refused({ width: String(FLOW_RANGE.width.min), gap: String(FLOW_RANGE.gap.max) })).toBeNull();
  });

  it("says which line is wrong, and its range, for an empty, a word or a number out of range", () => {
    expect(refused({ ...ok, width: "" })).toEqual({
      row: "width",
      text: `Row width has to be ${FLOW_RANGE.width.min}–${FLOW_RANGE.width.max} px.`,
    });
    expect(refused({ ...ok, width: "wide" })?.row).toBe("width");
    expect(refused({ ...ok, width: String(FLOW_RANGE.width.max + 1) })?.row).toBe("width");
    expect(refused({ ...ok, gap: String(FLOW_RANGE.gap.min - 1) })).toEqual({
      row: "gap",
      text: `Spacing has to be ${FLOW_RANGE.gap.min}–${FLOW_RANGE.gap.max} px.`,
    });
  });

  it("says the width first when both are wrong", () => {
    expect(refused({ width: "x", gap: "y" })?.row).toBe("width");
  });
});

/** What a board's Details is about (#1217): the item selected or the board, never one under the other. */
describe("what a board's Details draws", () => {
  const at = { open: true, editing: null, selected: new Set<string>(), link: false, locked: false };
  const of = (...ids: string[]) => new Set(ids);

  it("is nothing while it is shut", () => {
    expect(boardSubject({ ...at, open: false })).toBeNull();
    expect(boardSubject({ ...at, open: false, selected: of("a") })).toBeNull();
  });

  it("is the board with nothing selected, however it was opened", () => {
    expect(boardSubject(at)).toEqual({ on: "board" });
    /* Escape let go of the item and left its panel docked. */
    expect(boardSubject({ ...at, open: false, editing: "a" })).toEqual({ on: "board" });
  });

  it("is the one item selected, and follows the selection", () => {
    expect(boardSubject({ ...at, selected: of("a") })).toEqual({ on: "item", id: "a" });
    expect(boardSubject({ ...at, open: false, editing: "a", selected: of("b") })).toEqual({ on: "item", id: "b" });
  });

  it("is a picked link's fence, whose pick empties the selection", () => {
    expect(boardSubject({ ...at, editing: "links", link: true })).toEqual({ on: "item", id: "links" });
    expect(boardSubject({ ...at, link: true })).toEqual({ on: "board" });
  });

  it("has no board property under several items, or under one the lock keeps from changing", () => {
    expect(boardSubject({ ...at, selected: of("a", "b") })).toEqual({ on: "none", count: 2, locked: false });
    expect(boardSubject({ ...at, selected: of("a"), locked: true })).toEqual({ on: "none", count: 1, locked: true });
    expect(boardSubject({ ...at, locked: true })).toEqual({ on: "board" });
    /* The lock takes a panel opened on an item, as it always did. */
    expect(boardSubject({ ...at, open: false, editing: "a", selected: of("a"), locked: true })).toBeNull();
  });
});
