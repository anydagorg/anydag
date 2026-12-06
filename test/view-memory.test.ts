import { describe, expect, it } from "vitest";

import { PLAIN_VIEW, viewFields, type ViewSpec } from "@/note/keptview";
import { DEFAULT_DISPLAY, NO_FILTERS } from "@/note/taskview";
import { addressOfView, idsAsKept, keptAsIds, linked, rememberedIn, rememberingIn, startingView } from "@/ui/viewMemory";

/**
 * What a Tasks place remembers (#731, decision T4.3), with no drawing in it: the stored value, what
 * a place nobody left anything in opens as, a project told by its id here and by its title in a kept
 * view, and what All tasks' address says.
 */

const view = (patch: Partial<ViewSpec> = {}): ViewSpec => ({ ...PLAIN_VIEW, ...patch });
const project = (...project: string[]) => view({ filters: { ...NO_FILTERS, project } });

const LIST = {
  ids: { "work/launch": "id-launch", "work/site": "id-site" },
  titles: { "work/launch": "Launch", "work/site": "Website" },
  projects: { "work/launch": { state: "active" as const }, "work/site": { state: "active" as const } },
};

describe("what is stored", () => {
  it("keeps each place its own view, beside the kept view it was made over", () => {
    const board = view({ layout: "board", text: "csv" });
    const first = rememberingIn(null, "all", { view: board, over: "" });
    const both = rememberingIn(first, "kept-ab", { view: view({ group: "priority" }), over: "as-kept" });
    expect(rememberedIn(both, "all")).toEqual({ view: board, over: "" });
    expect(rememberedIn(both, "kept-ab")).toEqual({ view: view({ group: "priority" }), over: "as-kept" });
    expect(rememberedIn(both, "week")).toBeNull();
  });

  it("stores nothing once the last place is forgotten, and reads anything unreadable as nothing", () => {
    const one = rememberingIn(null, "all", { view: PLAIN_VIEW, over: "" });
    expect(rememberingIn(one, "all", null)).toBeNull();
    for (const raw of [null, "", "{not json", "[1]", '{"all":3}']) expect(rememberedIn(raw, "all")).toBeNull();
  });

  it("opens a place nobody left anything in as the one view every place shared before", () => {
    expect(startingView(null, null)).toEqual(view({ tie: DEFAULT_DISPLAY.tie }));
    const had = startingView(JSON.stringify({ group: "priority", hidden: ["items"] }), "board");
    expect(had).toMatchObject({ layout: "board", group: "priority", hide: ["items"] });
  });
});

describe("a project", () => {
  it("is a title in a kept view and an id on this device", () => {
    const kept = project("Launch", "");
    const here = keptAsIds(kept, LIST);
    expect(here.filters.project).toEqual(["id-launch", ""]);
    expect(viewFields(idsAsKept(here, LIST))).toEqual(viewFields(kept));
  });

  it("keeps the title of one no note here has, rather than dropping the filter", () => {
    const here = keptAsIds(project("Elsewhere"), LIST);
    expect(here.filters.project).toHaveLength(1);
    expect(idsAsKept(here, LIST).filters.project).toEqual(["Elsewhere"]);
  });

  it("is let go of when the note an id names is gone", () => {
    expect(idsAsKept(project("id-gone", "id-site"), LIST).filters.project).toEqual(["Website"]);
  });
});

describe("All tasks' address", () => {
  it("says one project and one tag, and nothing for more than one", () => {
    expect(addressOfView(PLAIN_VIEW)).toEqual({ project: null, tag: null });
    expect(addressOfView(project("id-launch")).project).toBe("id-launch");
    expect(addressOfView(project("id-launch", "id-site")).project).toBeNull();
    expect(addressOfView(view({ tag: "ux" })).tag).toBe("ux");
  });

  it("is drawn, as a link, with the place's order and display and narrowed by the link alone", () => {
    const mine = view({ layout: "board", text: "csv", filters: { ...NO_FILTERS, priority: ["high"] } });
    const shown = linked(mine, { project: "id-site", tag: null });
    expect(shown).toMatchObject({ layout: "board", text: "", tag: null });
    expect(shown.filters).toEqual({ ...NO_FILTERS, project: ["id-site"] });
    expect(addressOfView(shown)).toEqual({ project: "id-site", tag: null });
    for (const at of [
      { project: null, tag: "ux" },
      { project: "id-site", tag: "ux" },
    ])
      expect(addressOfView(linked(mine, at))).toEqual(at);
  });
});
