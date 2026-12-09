import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  LOCKED,
  LOCK_CHANGED,
  LOCK_HINT,
  LOCK_KEYS,
  LOCK_REFUSED,
  beforeLock,
  isLocked,
  lockedAffordance,
  mayEdit,
  refuseLocked,
  setLocked,
  toggleLock,
} from "@/settings/lock";

/**
 * The lock's state: one key this browser keeps, and the two events every page hears it by.
 *
 * Node has no `window`, so its three parts are stood in for here — a store, an address, and an
 * `EventTarget` for the global `addEventListener`/`dispatchEvent` the module calls bare — and taken
 * back after each test, which `isolate: false` in `vitest.config.ts` asks of every file.
 */
let store: Record<string, string>;
let heard: string[];
const target = new EventTarget();
const record = (e: Event) => heard.push(e.type);

beforeEach(() => {
  store = {};
  heard = [];
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    },
  });
  Object.defineProperty(globalThis, "location", { configurable: true, value: { search: "?board=demo" } });
  Object.defineProperty(globalThis, "dispatchEvent", { configurable: true, value: (e: Event) => target.dispatchEvent(e) });
  Object.defineProperty(globalThis, "addEventListener", {
    configurable: true,
    value: (type: string, f: EventListener) => target.addEventListener(type, f),
  });
  Object.defineProperty(globalThis, "removeEventListener", {
    configurable: true,
    value: (type: string, f: EventListener) => target.removeEventListener(type, f),
  });
  target.addEventListener(LOCK_CHANGED, record);
  target.addEventListener(LOCK_REFUSED, record);
});

afterEach(() => {
  target.removeEventListener(LOCK_CHANGED, record);
  target.removeEventListener(LOCK_REFUSED, record);
  Reflect.deleteProperty(globalThis, "localStorage");
  Reflect.deleteProperty(globalThis, "location");
  Reflect.deleteProperty(globalThis, "dispatchEvent");
  Reflect.deleteProperty(globalThis, "addEventListener");
  Reflect.deleteProperty(globalThis, "removeEventListener");
});

describe("the lock", () => {
  it("is off until somebody locks, and kept as one key this browser holds", () => {
    expect(isLocked()).toBe(false);
    setLocked(true);
    expect(isLocked()).toBe(true);
    expect(store[LOCKED]).toBe("1");
    setLocked(false);
    expect(isLocked()).toBe(false);
    /* Absent, not "0": unlocked is the default, and a browser never locked carries nothing. */
    expect(LOCKED in store).toBe(false);
  });

  it("says so when it changes, and only when it does", () => {
    setLocked(true);
    setLocked(true);
    toggleLock();
    expect(heard).toEqual([LOCK_CHANGED, LOCK_CHANGED]);
    expect(isLocked()).toBe(false);
  });

  it("refuses a write while locked, says so, and lets one through otherwise", () => {
    expect(mayEdit()).toBe(true);
    expect(heard).toEqual([]);
    setLocked(true);
    heard = [];
    expect(mayEdit()).toBe(false);
    expect(refuseLocked()).toBe(false);
    expect(heard).toEqual([LOCK_REFUSED, LOCK_REFUSED]);
  });

  it("is never read under ?snapshot=1, where a page is photographed rather than used", () => {
    store[LOCKED] = "1";
    expect(isLocked()).toBe(true);
    Object.defineProperty(globalThis, "location", { configurable: true, value: { search: "?board=demo&snapshot=1" } });
    expect(isLocked()).toBe(false);
  });

  it("gives a control that writes the one hover sentence and the disabled hook, and nothing unlocked", () => {
    expect(LOCK_HINT).toBe(`Read only — unlock (${LOCK_KEYS})`);
    expect(LOCK_HINT).toBe("Read only — unlock (Ctrl+Shift+L)");
    expect(lockedAffordance(false)).toEqual({});
    expect(lockedAffordance(true)).toEqual({
      "aria-disabled": true,
      "data-dag-readonly-blocked": "",
      title: "Read only — unlock (Ctrl+Shift+L)",
    });
  });
});

/**
 * What was being typed when the lock arrives is written, not dropped (#848): each editor that holds
 * a draft registers how to finish it, and is called before the page hears the lock — with the lock
 * still off as far as a write is concerned, so the write the person started goes.
 */
describe("what was typed before the lock", () => {
  /** Another tab of this browser locks: its key, and the `storage` event this tab hears it by. */
  const otherTab = (on: boolean) => {
    if (on) store[LOCKED] = "1";
    else delete store[LOCKED];
    target.dispatchEvent(Object.assign(new Event("storage"), { key: LOCKED }));
  };

  it("is finished when this tab locks, before anything hears it, while a write still goes", () => {
    const seen: string[] = [];
    const record = () => seen.push("heard");
    target.addEventListener(LOCK_CHANGED, record);
    const stop = beforeLock(() => seen.push(`finished, locked: ${isLocked()}, may edit: ${mayEdit()}`));
    setLocked(true);
    stop();
    target.removeEventListener(LOCK_CHANGED, record);
    expect(seen).toEqual(["finished, locked: false, may edit: true", "heard"]);
    expect(isLocked()).toBe(true);
  });

  it("is finished when another tab locks, once, and not when it unlocks or locks again unheard", () => {
    let finished = 0;
    let locked: boolean | null = null;
    const stop = beforeLock(() => {
      finished += 1;
      locked = isLocked();
    });
    otherTab(true);
    otherTab(true);
    expect(finished).toBe(1);
    expect(locked).toBe(false);
    expect(isLocked()).toBe(true);
    otherTab(false);
    expect(finished).toBe(1);
    otherTab(true);
    expect(finished).toBe(2);
    stop();
    otherTab(false);
    otherTab(true);
    expect(finished).toBe(2);
  });

  it("is not called for a lock that was on when the editor opened", () => {
    store[LOCKED] = "1";
    let finished = 0;
    const stop = beforeLock(() => {
      finished += 1;
    });
    otherTab(true);
    stop();
    expect(finished).toBe(0);
  });

  it("lets the lock happen, and the other editors finish, when one of them throws", () => {
    const thrown: unknown[] = [];
    const queue = globalThis.queueMicrotask;
    globalThis.queueMicrotask = (f) => {
      try {
        f();
      } catch (e) {
        thrown.push(e);
      }
    };
    let finished = false;
    const a = beforeLock(() => {
      throw new Error("broken");
    });
    const b = beforeLock(() => {
      finished = true;
    });
    try {
      setLocked(true);
    } finally {
      a();
      b();
      globalThis.queueMicrotask = queue;
    }
    expect(finished).toBe(true);
    expect(isLocked()).toBe(true);
    expect(thrown).toHaveLength(1);
  });
});
