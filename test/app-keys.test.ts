import { describe, expect, it } from "vitest";

import { APP_CHORDS, appChordOf, chordCaps, chordName, isAppChord, sheetKey, type KeyLike } from "@/ui/appKeys";
import { ESCAPE_LAYERS, ESCAPE_ORDER, escapeStep, type EscapeLayer } from "@/ui/escape";
import { REGIONS, nextRegion, type Region } from "@/ui/regions";

/**
 * The keys every page shares (#681, decisions 6.0, 6.2 and 6.3): the chords, the order Escape
 * closes things in, and the order F6 walks the window's regions — each held as data, here.
 */
const press = (key: string, over: Partial<KeyLike> = {}): KeyLike => ({
  key,
  code: "",
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...over,
});
const ctrl = (key: string, over: Partial<KeyLike> = {}) => press(key, { ctrlKey: true, ...over });

describe("the chords every page shares", () => {
  it("are Ctrl/⌘+K, Ctrl/⌘+Shift+\\, Ctrl/⌘+J, F6 and Shift+F6", () => {
    expect(appChordOf(ctrl("k"))).toBe("find");
    expect(appChordOf(press("k", { metaKey: true }))).toBe("find");
    expect(appChordOf(ctrl("K"))).toBe("find");
    expect(appChordOf(ctrl("|", { shiftKey: true, code: "Backslash" }))).toBe("details");
    expect(appChordOf(ctrl("\\", { shiftKey: true, code: "Backslash" }))).toBe("details");
    expect(appChordOf(ctrl("j"))).toBe("assistant");
    expect(appChordOf(press("F6", { code: "F6" }))).toBe("nextRegion");
    expect(appChordOf(press("F6", { code: "F6", shiftKey: true }))).toBe("previousRegion");
  });

  it("leave the sidebar's and Settings' chords, and the board's, to their own handlers", () => {
    expect(appChordOf(ctrl("\\", { code: "Backslash" }))).toBeNull();
    expect(appChordOf(ctrl(","))).toBeNull();
    /* `Ctrl/⌘+Shift+K` keeps a selection as a component on a board. */
    expect(appChordOf(ctrl("K", { shiftKey: true }))).toBeNull();
    expect(appChordOf(press("k"))).toBeNull();
    expect(appChordOf(press(" "))).toBeNull();
    expect(appChordOf(ctrl("k", { altKey: true }))).toBeNull();
    expect(appChordOf(ctrl("F6", { code: "F6" }))).toBeNull();
  });

  it("leave Ctrl/⌘+Enter to find and run, which asks for it by name", () => {
    expect(appChordOf(ctrl("Enter", { code: "Enter" }))).toBeNull();
    expect(isAppChord(ctrl("Enter", { code: "Enter" }), "newTask")).toBe(true);
    expect(isAppChord(press("Enter", { code: "Enter", metaKey: true }), "newTask")).toBe(true);
    expect(isAppChord(ctrl("Enter", { code: "NumpadEnter" }), "newTask")).toBe(true);
    expect(isAppChord(press("Enter", { code: "Enter" }), "newTask")).toBe(false);
    expect(isAppChord(ctrl("Enter", { code: "Enter", shiftKey: true }), "newTask")).toBe(false);
    expect(chordName("newTask", false)).toBe("Ctrl+Enter");
    expect(chordName("newTask", true)).toBe("⌘Enter");
    expect(sheetKey("newTask")).toBe("⌃Enter");
  });

  it("are found by the key where a layout writes no Latin letter on it", () => {
    expect(appChordOf(ctrl("л", { code: "KeyK" }))).toBe("find");
    expect(appChordOf(ctrl("о", { code: "KeyJ" }))).toBe("assistant");
    /* …and by the letter where it does, wherever the layout puts it. */
    expect(appChordOf(ctrl("k", { code: "KeyV" }))).toBe("find");
    expect(appChordOf(ctrl("v", { code: "KeyK" }))).toBeNull();
  });

  it("are written the way each system labels its keys", () => {
    expect(chordName("find", false)).toBe("Ctrl+K");
    expect(chordName("details", false)).toBe("Ctrl+Shift+\\");
    expect(chordName("assistant", false)).toBe("Ctrl+J");
    expect(chordName("sidebar", false)).toBe("Ctrl+\\");
    expect(chordName("settings", false)).toBe("Ctrl+,");
    expect(chordName("previousRegion", false)).toBe("Shift+F6");
    expect(chordName("find", true)).toBe("⌘K");
    expect(chordName("details", true)).toBe("⌘⇧\\");
    expect(chordCaps("find", false)).toEqual(["Ctrl", "K"]);
    expect(chordCaps("find", true)).toEqual(["⌘K"]);
    expect(sheetKey("details")).toBe("⌃⇧\\");
    expect(sheetKey("nextRegion")).toBe("F6");
  });

  it("each say what they do", () => {
    for (const c of Object.values(APP_CHORDS)) expect(c.label.length).toBeGreaterThan(3);
  });
});

describe("Escape's order", () => {
  it("is a menu, popover or tooltip; find and run or a dialog; the dock's tray; a drawer; then what is selected", () => {
    expect(ESCAPE_ORDER).toEqual(["menu", "dialog", "tray", "drawer", "selection"]);
    expect(ESCAPE_ORDER.map((l) => ESCAPE_LAYERS[l].what)).toEqual([
      "a menu, popover or tooltip",
      "find and run or a dialog",
      "the dock's tray",
      "the side panel, when it is a drawer",
      "what is selected",
    ]);
  });

  it("closes the innermost thing open, and only it", () => {
    const open =
      (...layers: EscapeLayer[]) =>
      (l: EscapeLayer) =>
        layers.includes(l);
    expect(escapeStep(open())).toBe("selection");
    expect(escapeStep(open("menu", "dialog", "tray", "drawer"))).toBe("menu");
    expect(escapeStep(open("dialog", "tray", "drawer"))).toBe("dialog");
    expect(escapeStep(open("tray", "drawer"))).toBe("tray");
    expect(escapeStep(open("drawer"))).toBe("drawer");
    expect(escapeStep(open("menu", "drawer"))).toBe("menu");
  });

  it("closes one thing per press, walking outwards", () => {
    const left = new Set<EscapeLayer>(["menu", "dialog", "tray", "drawer"]);
    const closed: EscapeLayer[] = [];
    for (let i = 0; i < 5; i++) {
      const layer = escapeStep((l) => left.has(l));
      closed.push(layer);
      left.delete(layer);
    }
    expect(closed).toEqual(["menu", "dialog", "tray", "drawer", "selection"]);
  });

  it("never names a docked side panel: only a drawer is a layer", () => {
    expect(ESCAPE_ORDER).not.toContain("panel" as EscapeLayer);
    expect(ESCAPE_LAYERS.drawer.what).toMatch(/drawer/);
  });
});

describe("F6's regions", () => {
  const all: Region[] = [...REGIONS];

  it("are in reading order: sidebar, window row, the page's controls, page, side panel", () => {
    expect(REGIONS).toEqual(["sidebar", "window", "controls", "page", "panel"]);
  });

  it("are walked forwards with F6 and back with Shift+F6, round the end", () => {
    const walk = (from: Region | null, back: boolean, n: number) => {
      const out: (Region | null)[] = [];
      let at = from;
      for (let i = 0; i < n; i++) out.push((at = nextRegion(all, at, back)));
      return out;
    };
    expect(walk("page", false, 5)).toEqual(["panel", "sidebar", "window", "controls", "page"]);
    expect(walk("page", true, 5)).toEqual(["controls", "window", "sidebar", "panel", "page"]);
  });

  it("skip a closed region", () => {
    const open: Region[] = ["window", "controls", "page"];
    expect(nextRegion(open, "page", false)).toBe("window");
    expect(nextRegion(open, "window", true)).toBe("page");
    expect(nextRegion(["sidebar", "page"], "sidebar", false)).toBe("page");
  });

  it("start at the first region from nowhere, and the last going back", () => {
    expect(nextRegion(all, null, false)).toBe("sidebar");
    expect(nextRegion(all, null, true)).toBe("panel");
    expect(nextRegion(["window", "page"], null, false)).toBe("window");
  });

  it("go on from a region that has just closed to the next one open", () => {
    expect(nextRegion(["sidebar", "window", "controls", "page"], "panel", false)).toBe("sidebar");
    expect(nextRegion(["sidebar", "page"], "window", false)).toBe("page");
    expect(nextRegion(["sidebar", "page"], "window", true)).toBe("sidebar");
  });

  it("stay where they are with one region open, and go nowhere with none", () => {
    expect(nextRegion(["panel"], "panel", false)).toBe("panel");
    expect(nextRegion([], "page", false)).toBeNull();
  });
});
