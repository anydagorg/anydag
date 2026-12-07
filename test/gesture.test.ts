import { describe, expect, it } from "vitest";

import { armGesture, onRelease, type GestureEnd } from "../src/edit/gesture";

/* A gesture armed on its own target, and every way it ended. */
function armed() {
  const on = new EventTarget();
  const ends: GestureEnd[] = [];
  let moves = 0;
  const stop = armGesture(
    () => moves++,
    (how) => ends.push(how),
    on,
  );
  return { on, ends, stop, moves: () => moves };
}

const key = (k: string) => Object.assign(new Event("keydown", { cancelable: true }), { key: k });

describe("armGesture (#598)", () => {
  it("a release ends the gesture as a release", () => {
    const g = armed();
    g.on.dispatchEvent(new Event("pointermove"));
    g.on.dispatchEvent(new Event("pointerup"));
    expect(g.moves()).toBe(1);
    expect(g.ends).toEqual(["release"]);
  });

  it("a pointercancel ends it as a cancel, never as a release", () => {
    const g = armed();
    g.on.dispatchEvent(new Event("pointermove"));
    g.on.dispatchEvent(new Event("pointercancel"));
    expect(g.ends).toEqual(["cancel"]);
  });

  it("Escape abandons it, and other keys do not", () => {
    const g = armed();
    g.on.dispatchEvent(key("a"));
    expect(g.ends).toEqual([]);
    const esc = key("Escape");
    g.on.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    expect(g.ends).toEqual(["escape"]);
  });

  it("ends once, and nothing it listened to is heard after", () => {
    const g = armed();
    g.on.dispatchEvent(new Event("pointercancel"));
    g.on.dispatchEvent(new Event("pointerup"));
    g.on.dispatchEvent(new Event("pointermove"));
    g.on.dispatchEvent(key("Escape"));
    expect(g.ends).toEqual(["cancel"]);
    expect(g.moves()).toBe(0);
  });

  it("ended from outside, it is a cancel, and the release after it writes nothing", () => {
    const g = armed();
    g.stop();
    g.on.dispatchEvent(new Event("pointerup"));
    expect(g.ends).toEqual(["cancel"]);
  });

  it("onRelease commits on a release and only puts back otherwise", () => {
    const seen: string[] = [];
    const end = onRelease(
      () => seen.push("commit"),
      () => seen.push("back"),
    );
    end("release", null);
    end("escape", null);
    end("cancel", null);
    expect(seen).toEqual(["commit", "back", "back"]);
  });
});
