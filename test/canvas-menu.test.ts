import { describe, expect, it } from "vitest";

import { parseBoard } from "@/board/parseBoard";
import type { BoardItem } from "@/board/types";
import { canvasEntries, insideOf, itemEntries, midGesture, type MenuEntry } from "@/edit/menuRows";
import { appLink } from "@/refs/link";
import { boardExport } from "@/ui/boardExport";

/** What the canvas's right-click menu offers for what is under it (#1222), with no pointer and no page. */

const itemOf = (text: string): BoardItem => parseBoard("t", text).items[0]!;
const MD = itemOf("```md {#one x=0 y=0}\nHello.\n```\n");
const ARCH = itemOf('```arch {#svc x=0 y=0}\nservice a "A"\nservice b "B"\na --> b\n```\n');
const BOX = itemOf('```sketch {#box x=0 y=0}\nellipse a "A" align=right\n```\n');

const labels = (entries: MenuEntry[]) => entries.map((e) => ("rule" in e ? "—" : "heading" in e ? `# ${e.heading}` : e.label));
const refused = (entries: MenuEntry[]) => entries.flatMap((e) => ("act" in e && e.refused ? [e.label] : []));
const menu = (items: BoardItem[], over: Partial<Parameters<typeof itemEntries>[0]> = {}) =>
  itemEntries({
    items,
    inside: null,
    locked: false,
    linkable: true,
    saves: boardExport(
      items.map((it) => it.id),
      2,
    ),
    ...over,
  });

describe("the empty canvas", () => {
  it("offers Paste, the library and Select all", () => {
    const rows = canvasEntries({ locked: false, library: "Space L" });
    expect(labels(rows)).toEqual(["Paste", "Add from the library", "—", "Select all"]);
    expect(refused(rows)).toEqual([]);
  });

  it("refuses what writes on a locked vault, and keeps every row", () => {
    const rows = canvasEntries({ locked: true });
    expect(labels(rows)).toHaveLength(4);
    expect(refused(rows)).toEqual(["Paste", "Add from the library"]);
  });
});

describe("an item", () => {
  it("offers what its selection bar does, and Copy link", () => {
    expect(labels(menu([ARCH]))).toEqual([
      "Edit",
      "Duplicate",
      "Copy link",
      "# Export 1 item",
      "SVG",
      "PNG (2×)",
      "Copy SVG source",
      "—",
      "Delete",
    ]);
  });

  it("offers the alignments where the bar shows them: a lone shape with words, the one drawn ticked", () => {
    const rows = menu([BOX]);
    expect(labels(rows)).toContain("# Text alignment");
    expect(rows.flatMap((e) => ("act" in e && e.checked !== undefined ? [[e.label, e.checked]] : []))).toEqual([
      ["Align left", false],
      ["Align centre", false],
      ["Align right", true],
    ]);
    for (const it of [MD, ARCH]) expect(labels(menu([it]))).not.toContain("# Text alignment");
  });

  it("leaves out what is about one item when several are selected", () => {
    const rows = labels(menu([MD, BOX]));
    expect(rows).toContain("# Export 2 items");
    for (const gone of ["Edit", "Copy link", "# Text alignment"]) expect(rows).not.toContain(gone);
    expect(rows).toEqual(expect.arrayContaining(["Duplicate", "Delete"]));
  });

  it("has no Copy link before the board has an id to name", () => {
    expect(labels(menu([MD], { linkable: false }))).not.toContain("Copy link");
  });

  it("names Enter for Edit only where Enter opens the panel", () => {
    const keys = (it: BoardItem) => menu([it]).flatMap((e) => ("act" in e && e.act.do === "edit" ? [e.keys] : []));
    expect(keys(ARCH)).toEqual(["Enter"]);
    expect(keys(MD)).toEqual([undefined]);
  });

  it("says what is picked inside a diagram, which is what its Delete takes", () => {
    const rows = labels(menu([ARCH], { inside: "card" }));
    expect(rows).toEqual(expect.arrayContaining(["Duplicate the picked card", "Delete the picked card"]));
    const line = labels(menu([ARCH], { inside: "line" }));
    expect(line).toEqual(expect.arrayContaining(["Duplicate", "Delete the picked line"]));
  });

  it("refuses what writes on a locked vault, and still exports and copies the link", () => {
    expect(refused(menu([BOX], { locked: true }))).toEqual([
      "Edit",
      "Duplicate",
      "Align left",
      "Align centre",
      "Align right",
      "Delete",
    ]);
  });
});

describe("what is picked inside a diagram", () => {
  const edge = { item: "s", id: "e1", line: 1, seg: 0 };
  it("is a card, a line, or a message and a run of them in a sequence", () => {
    expect(insideOf(null, null, "arch")).toBeNull();
    expect(insideOf({ item: "s", node: "a" }, null, "arch")).toBe("card");
    expect(insideOf(null, edge, "arch")).toBe("line");
    expect(insideOf(null, edge, "sequence")).toBe("message");
    expect(insideOf(null, { ...edge, to: "e3" }, "sequence")).toBe("messages");
  });
});

describe("a right click in the middle of a gesture", () => {
  it("is one with another button down, on the press or the release of its own", () => {
    expect(midGesture({ button: 2, buttons: 2, ctrlKey: false })).toBe(false);
    expect(midGesture({ button: 2, buttons: 0, ctrlKey: false })).toBe(false);
    expect(midGesture({ button: 2, buttons: 3, ctrlKey: false })).toBe(true);
    expect(midGesture({ button: 2, buttons: 1, ctrlKey: true })).toBe(true);
    expect(midGesture({ button: 2, buttons: 6, ctrlKey: false })).toBe(true);
  });

  it("is not macOS's ctrl-click, which is a right click made with the left button", () => {
    expect(midGesture({ button: 0, buttons: 1, ctrlKey: true })).toBe(false);
  });
});

describe("Copy link", () => {
  it("names the item in the hash, where the page that opens looks for it", () => {
    const had = Object.getOwnPropertyDescriptor(globalThis, "location");
    Object.defineProperty(globalThis, "location", { value: new URL("http://localhost:3500/"), configurable: true });
    try {
      expect(new URL(appLink("abc1234567", "two words")).hash).toBe("#two%20words");
      expect(new URL(appLink("abc1234567")).hash).toBe("");
      expect(new URL(appLink("abc1234567", "one")).searchParams.get("ref")).toBe("abc1234567");
    } finally {
      if (had) Object.defineProperty(globalThis, "location", had);
      else Reflect.deleteProperty(globalThis, "location");
    }
  });
});
