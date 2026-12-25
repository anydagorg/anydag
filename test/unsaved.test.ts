import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { dropUnsaved, forgetUnsaved, keepUnsaved, settleUnsaved, takeUnsaved, type Unsaved, unsavedNow } from "@/ui/unsaved";
import { scopedKey } from "@/vault/current";

/* What a page left unsaved (#923): held until the file is opened again, said once it is known not to
   be on disk, and written to this browser's storage only then. */

const entry = (said: boolean, text = "a\nmine\n"): Unsaved => ({
  kind: "note",
  name: "Plans/today",
  text,
  from: { text: "a\n", base: "b1" },
  said,
});
let store: Record<string, string> = {};
const stored = () => JSON.parse(store[scopedKey("dag:unsaved")] ?? "[]") as Unsaved[];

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
});

afterEach(() => {
  forgetUnsaved();
  Reflect.deleteProperty(globalThis, "localStorage");
});

describe("unsaved", () => {
  it("keeps a write still on its way quietly, and drops it when it lands", () => {
    const e = entry(false);
    keepUnsaved(e);
    expect(unsavedNow()).toEqual([e]);
    expect(stored()).toEqual([]);
    settleUnsaved(e, null);
    expect(unsavedNow()).toEqual([]);
  });

  it("says, and stores, what did not land", () => {
    const e = entry(false);
    keepUnsaved(e);
    settleUnsaved(e, { ...e, said: true });
    expect(stored()).toEqual([{ ...e, said: true }]);
    /* A window opened later reads it back, and the page that opens the file takes it. */
    forgetUnsaved();
    expect(takeUnsaved("note", "Plans/today")).toEqual({ ...e, said: true });
    expect(stored()).toEqual([]);
  });

  it("gives what an older version kept of a quiz to its note", () => {
    store[scopedKey("dag:unsaved")] = JSON.stringify([{ ...entry(true), kind: "quiz", name: "Learning/deck" }]);
    forgetUnsaved();
    expect(takeUnsaved("note", "Learning/deck.quiz")).toEqual({ ...entry(true), name: "Learning/deck.quiz" });
  });

  it("reads back nothing it cannot read", () => {
    store[scopedKey("dag:unsaved")] = "{not json";
    forgetUnsaved();
    expect(unsavedNow()).toEqual([]);
  });

  it("is taken once, by the page that opens the file, and an answer after that puts nothing back", () => {
    const e = entry(false);
    keepUnsaved(e);
    expect(takeUnsaved("note", "Plans/today")).toBe(e);
    expect(takeUnsaved("note", "Plans/today")).toBeNull();
    settleUnsaved(e, { ...e, said: true });
    expect(unsavedNow()).toEqual([]);
  });

  it("is given up by Discard", () => {
    keepUnsaved(entry(true));
    dropUnsaved("note", "Plans/today");
    expect(unsavedNow()).toEqual([]);
    expect(stored()).toEqual([]);
  });
});
