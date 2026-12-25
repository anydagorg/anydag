import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SIDEBAR_SPLIT, storageKey } from "@/settings/prefs";
import { clampAbove, rememberAbove, stepAbove, storedAbove } from "@/ui/sidebarRoom";

/**
 * Where the line above *Files* may go (#1209): what a drag and the arrow keys settle to, and what this
 * computer reads back. `localStorage` and `location` are stubbed as `side-panel-width.test.ts` does.
 */
let store: Record<string, string> = {};
const search = (value: string) => Object.defineProperty(globalThis, "location", { configurable: true, value: { search: value } });

beforeEach(() => {
  store = {};
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    },
  });
  search("?board=demo");
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
  Reflect.deleteProperty(globalThis, "location");
});

const ROW = 30;
const room = { total: 700, least: 102 };

describe("the line above Files", () => {
  it("goes where it is put, in whole pixels", () => {
    expect(clampAbove(300, room)).toBe(300);
    expect(clampAbove(300.6, room)).toBe(301);
  });

  it("leaves three rows on each side", () => {
    expect(clampAbove(0, room)).toBe(102);
    expect(clampAbove(-500, room)).toBe(102);
    expect(clampAbove(5000, room)).toBe(700 - 102);
  });

  it("follows the row: a taller one moves both floors", () => {
    expect(clampAbove(0, { total: 700, least: 120 })).toBe(120);
    expect(clampAbove(5000, { total: 700, least: 120 })).toBe(580);
  });

  it("keeps the side above at its floor in a column too short for both, and never writes NaN", () => {
    expect(clampAbove(150, { total: 160, least: 102 })).toBe(102);
    expect(clampAbove(Number.NaN, room)).toBe(102);
  });

  it("moves by a row for an arrow and four with Shift, and stops at the floors", () => {
    expect(stepAbove(300, "ArrowUp", false, ROW, room)).toBe(270);
    expect(stepAbove(300, "ArrowDown", false, ROW, room)).toBe(330);
    expect(stepAbove(300, "ArrowUp", true, ROW, room)).toBe(180);
    expect(stepAbove(110, "ArrowUp", false, ROW, room)).toBe(102);
    expect(stepAbove(590, "ArrowDown", true, ROW, room)).toBe(598);
  });

  it("leaves every other key alone", () => {
    for (const key of ["ArrowLeft", "ArrowRight", "Enter", " ", "Tab"]) expect(stepAbove(300, key, false, ROW, room)).toBeNull();
  });
});

describe("where the line is kept", () => {
  it("is nowhere until somebody moves it, and nowhere again once it is put back", () => {
    expect(storedAbove()).toBeNull();
    rememberAbove(240);
    expect(store).toEqual({ [SIDEBAR_SPLIT]: "240" });
    expect(storedAbove()).toBe(240);
    rememberAbove(null);
    expect(store).toEqual({});
    expect(storedAbove()).toBeNull();
  });

  it("is this computer's: one position for every vault, and no clock of the sync's moves", () => {
    expect(storageKey(SIDEBAR_SPLIT)).toBe(SIDEBAR_SPLIT);
    rememberAbove(240);
    expect(Object.keys(store)).toEqual([SIDEBAR_SPLIT]);
  });

  it("reads a value that is not a height as no position", () => {
    for (const bad of ["", "wide", "-40", "0", "Infinity"]) {
      store[SIDEBAR_SPLIT] = bad;
      expect(storedAbove(), bad).toBeNull();
    }
  });

  it("is not read or written by a snapshot", () => {
    store[SIDEBAR_SPLIT] = "240";
    search("?board=demo&snapshot=1");
    expect(storedAbove()).toBeNull();
    rememberAbove(300);
    expect(store[SIDEBAR_SPLIT]).toBe("240");
  });
});
