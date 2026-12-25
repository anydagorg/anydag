import { describe, expect, it } from "vitest";

import { BINDINGS } from "../src/edit/bindings";
import { leaderCommands } from "../src/ui/commands";
import { boardExport, exportCommands } from "../src/ui/boardExport";
import { best, fileHay, folderOf, foldText, labelHay, rankOf, termsOf } from "../src/ui/findMatch";
import type { Entry } from "../src/ui/tree";

/** Find and run (#676): what it matches in memory, and in what order. */

const entry = (name: string, title?: string, kind: Entry["kind"] = "note"): Entry => ({ kind, name, title });
const names = (found: Entry[]) => found.map((e) => e.name);

describe("terms", () => {
  it("folds accents and case, and splits on space", () => {
    expect(termsOf("  Café  Exp ")).toEqual(["cafe", "exp"]);
    expect(foldText("Ünïcode")).toBe("unicode");
  });
  it("nothing typed is no words", () => {
    expect(termsOf("   ")).toEqual([]);
  });
});

describe("matching files", () => {
  const hay = [
    entry("Fix the export"),
    entry("reference/export-old-final", undefined, "board"),
    entry("Field notes"),
    entry("launch/Write the copy"),
    entry("x/ideas", "Expenses"),
  ].map(fileHay);

  it("every word must match, in the title or the path", () => {
    expect(names(best(hay, termsOf("exp"), 10))).toEqual(["x/ideas", "reference/export-old-final", "Fix the export"]);
    expect(names(best(hay, termsOf("launch copy"), 10))).toEqual(["launch/Write the copy"]);
    expect(best(hay, termsOf("nothing"), 10)).toEqual([]);
  });

  it("a label that starts with the word comes first, then a word that starts with it, then anywhere", () => {
    const [starts, word, inside] = [fileHay(entry("Export plan")), fileHay(entry("Fix the export")), fileHay(entry("reexport"))];
    expect(rankOf(starts, ["exp"])).toBe(0);
    expect(rankOf(word, ["exp"])).toBe(1);
    expect(rankOf(inside, ["exp"])).toBe(2);
    expect(rankOf(inside, ["zzz"])).toBe(-1);
  });

  it("the empty field matches nothing: it shows the recent files, not the vault", () => {
    expect(best(hay, [], 10)).toEqual([]);
  });

  it("keeps the best few", () => {
    expect(best(hay, termsOf("e"), 2)).toHaveLength(2);
  });

  it("answers ten thousand names well inside a frame", () => {
    const many = Array.from({ length: 10_000 }, (_, i) => fileHay(entry(`folder-${i % 50}/note ${i}`, `Note number ${i}`)));
    const at = performance.now();
    for (const q of ["n", "no", "not", "note", "note 9", "note 99"]) best(many, termsOf(q), 6);
    /* Six keys; a frame is 16 ms. The bound is loose so a loaded machine does not fail it. */
    expect((performance.now() - at) / 6).toBeLessThan(50);
  });

  it("says a file's folder, and nothing at the top", () => {
    expect(folderOf("launch/Write the copy")).toBe("launch");
    expect(folderOf("Fix the export")).toBe("");
  });
});

describe("commands", () => {
  it("are matched by their label", () => {
    const hay = [labelHay("svg", "Export board as SVG"), labelHay("settings", "Settings")];
    expect(best(hay, termsOf("exp"), 6)).toEqual(["svg"]);
  });

  it("an export says what it saves and as what, though its menu row says only the format", () => {
    const said = (ids: string[]) => exportCommands(boardExport(ids, 2), async () => undefined).map((c) => c.label);
    expect(said([])).toEqual([
      "Export board as SVG",
      "Export board as PNG (2×)",
      "Export board as a board file (.board.md)",
      "Export board to the clipboard as SVG source",
    ]);
    expect(said(["one", "two"])[0]).toBe("Export 2 items as SVG");
  });

  it("a board's leader chords are its commands, but not find and run itself", () => {
    const ran: string[] = [];
    const list = leaderCommands(
      () => true,
      (c) => ran.push(c),
      true,
    );
    expect(list.map((c) => c.id)).not.toContain("board:boards");
    /* The Assistant and New from a template are the shell's, on every page. */
    expect(list.map((c) => c.id)).not.toContain("board:assistant");
    expect(list.find((c) => c.id === "board:links")?.keys).toBe("Space K");
    expect(list.length).toBe(BINDINGS.length - 3);
    list.find((c) => c.id === "board:links")!.run();
    expect(ran).toEqual(["links"]);
  });

  it("an AI feature that is off takes its command with it, as it takes its chord", () => {
    const list = leaderCommands(
      (f) => f !== "prompts",
      () => undefined,
      true,
    );
    expect(list.map((c) => c.id)).not.toContain("board:prompt");
  });

  it("says why when the board cannot run one", () => {
    expect(
      leaderCommands(
        () => true,
        () => undefined,
        false,
      ).every((c) => c.refused),
    ).toBe(true);
  });
});
