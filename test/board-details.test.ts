import { describe, expect, it } from "vitest";

import { FLOW_DEFAULT, FLOW_RANGE } from "@/board/settings";
import { refused } from "@/ui/BoardDetails";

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
