import { describe, expect, it } from "vitest";

import { foldedOf, foldedValue, SECTIONS, type SectionId } from "@/ui/sections";
import { TASK_PLACES } from "@/ui/taskPlaces";

/**
 * The sidebar's labelled sections and the preference that folds one to its label (#995). The stored
 * value is a comma list a person may hand-edit, so what is read is what the app knows and no more.
 */
describe("the sidebar's sections", () => {
  it("holds the labelled sections in the order the column draws them", () => {
    expect([...SECTIONS]).toEqual(["favourites", "files"]);
  });

  it("reads only the names it knows, in the list's order", () => {
    expect([...foldedOf(null)]).toEqual([]);
    expect([...foldedOf("")]).toEqual([]);
    expect([...foldedOf("files,favourites")]).toEqual(["favourites", "files"]);
    expect([...foldedOf("favourites,tools,files")]).toEqual(["favourites", "files"]);
    expect([...foldedOf("files,files")]).toEqual(["files"]);
  });

  it("lets go of a fold of the places, which have no label to open them with since #1206", () => {
    expect([...foldedOf("places")]).toEqual([]);
    expect(foldedValue(foldedOf("places,files"))).toBe("files");
  });

  it("stores what is folded, or nothing when every section is open", () => {
    expect(foldedValue(new Set<SectionId>())).toBeNull();
    expect(foldedValue(new Set<SectionId>(["files", "favourites"]))).toBe("favourites,files");
    expect(foldedValue(foldedOf("favourites"))).toBe("favourites");
  });

  it("gives every place inside Tasks a mark of its own, as every row of the column has one", () => {
    const marks = TASK_PLACES.map((p) => p.icon);
    expect(marks.every(Boolean)).toBe(true);
    expect(new Set(marks).size).toBe(marks.length);
  });
});
