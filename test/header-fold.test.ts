import { describe, expect, it } from "vitest";

import { foldHeader, needed, type HeaderParts } from "../src/ui/headerFold";

/* The Tasks header the drawing folds at 1024px (components.html, section 7): every part a page can have. */
const TASKS: HeaderParts = {
  width: 0,
  padding: 32,
  gap: 8,
  folders: 90,
  title: 60,
  views: 170,
  others: 110,
  display: 70,
  displayFolded: 70,
  action: 90,
  actionVerb: 50,
  end: 40,
};

const at = (width: number, parts: Partial<HeaderParts> = {}) => foldHeader({ ...TASKS, ...parts, width });

describe("the page header's fold (#667)", () => {
  it("gives nothing up while everything fits", () => {
    const full = needed(TASKS, 0);
    expect(at(full)).toEqual({ level: 0, verb: false, intoDisplay: false, noFolders: false });
    expect(at(full + 400).level).toBe(0);
  });

  it("gives things up in the fixed order, one step at a time", () => {
    /* A pixel short of each level's need takes the next step, and only that one. */
    expect(at(needed(TASKS, 0) - 1)).toEqual({ level: 1, verb: true, intoDisplay: false, noFolders: false });
    expect(at(needed(TASKS, 1) - 1)).toEqual({ level: 2, verb: true, intoDisplay: true, noFolders: false });
    expect(at(needed(TASKS, 2) - 1)).toEqual({ level: 3, verb: true, intoDisplay: true, noFolders: true });
  });

  it("takes them back in the reverse order as it widens", () => {
    const levels = [200, needed(TASKS, 3), needed(TASKS, 2), needed(TASKS, 1), needed(TASKS, 0)].map((w) => at(w).level);
    expect(levels).toEqual([3, 3, 2, 1, 0]);
  });

  it("frees width at every step, so each level needs less than the one before", () => {
    expect(needed(TASKS, 1)).toBeLessThan(needed(TASKS, 0));
    expect(needed(TASKS, 2)).toBeLessThan(needed(TASKS, 1));
    expect(needed(TASKS, 3)).toBeLessThan(needed(TASKS, 2));
  });

  it("keeps every step taken when nothing is enough, and leaves the rest to the title's ellipsis", () => {
    expect(at(40)).toEqual({ level: 3, verb: true, intoDisplay: true, noFolders: true });
  });

  it("counts a Display drawn only to hold the other controls", () => {
    const parts = { ...TASKS, display: 0, displayFolded: 70 };
    /* With no Display of its own, moving two controls into a new one frees their width less Display's. */
    expect(needed(parts, 2)).toBe(needed(parts, 1) - TASKS.others + 70);
  });

  it("does not say it folded what the page does not have", () => {
    /* A board or a note: no views, no main action, no other controls — the folders go first. */
    const board: Partial<HeaderParts> = { views: 0, others: 0, display: 0, displayFolded: 0, action: 0, actionVerb: 0 };
    const wide = needed({ ...TASKS, ...board }, 0);
    expect(at(wide, board)).toEqual({ level: 0, verb: false, intoDisplay: false, noFolders: false });
    expect(at(wide - 1, board)).toEqual({ level: 3, verb: false, intoDisplay: false, noFolders: true });
    /* A file at the vault's top has no folders to drop. */
    expect(at(100, { ...board, folders: 0 }).noFolders).toBe(false);
  });

  it("takes every step under 720px, whatever the width", () => {
    expect(foldHeader({ ...TASKS, width: 5000 }, true)).toEqual({ level: 3, verb: true, intoDisplay: true, noFolders: true });
  });

  it("counts a gap between each two parts it draws, and none for a part it does not", () => {
    const two: HeaderParts = {
      ...TASKS,
      folders: 0,
      views: 0,
      others: 0,
      display: 0,
      displayFolded: 0,
      action: 0,
      actionVerb: 0,
    };
    expect(needed(two, 0)).toBe(32 + 60 + 40 + 8);
  });
});
