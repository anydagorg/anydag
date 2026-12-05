import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ListRow, type ListRowProps } from "@/ui/ListRow";
import { DueLabel, overdueText } from "@/ui/TaskGlyph";

/**
 * The one list row (#664). What is held here is its contract with the stylesheet and the e2e
 * suite: each state is an attribute of its own on the row's root, so two can be true at once; a
 * selected row carries its tick and a refused one its reason in words; and every other attribute
 * passes through, so a list keeps its own hooks. How each state looks is the stylesheet's, and
 * `check-design.mjs` holds that none of them is a colour alone.
 */

const render = (props: Partial<ListRowProps> = {}) =>
  renderToStaticMarkup(createElement(ListRow, { name: "Field notes", ...props }));
/** The row's opening tag, where its attributes are. */
const root = (markup: string) => markup.match(/^<[a-z]+[^>]*>/)?.[0] ?? "";

describe("ListRow", () => {
  it("is a div with the name in its slot, and no state at rest", () => {
    const m = render();
    expect(root(m)).toBe('<div class="dag-listrow">');
    expect(m).toContain('<span class="dag-listrow__name">Field notes</span>');
    expect(m).not.toContain("dag-listrow__tick");
  });

  it("draws its four slots in order: mark, name, facts, end", () => {
    const m = render({ mark: "M", facts: "note", end: "Tue 1 Dec" });
    const at = (cls: string) => m.indexOf(cls);
    expect(at("dag-listrow__mark")).toBeLessThan(at("dag-listrow__name"));
    expect(at("dag-listrow__name")).toBeLessThan(at("dag-listrow__facts"));
    expect(at("dag-listrow__facts")).toBeLessThan(at("dag-listrow__end"));
    expect(m).toContain('class="dag-listrow__facts dag-voice-fact"');
  });

  it("gives each state an attribute of its own, so every pair can show together", () => {
    const t = root(render({ current: true, selected: true, needs: true, done: true, refused: "Read only" }));
    for (const a of ["data-current", "data-selected", "data-needs", "data-done", "data-refused"]) expect(t).toContain(`${a}=""`);
    expect(t).toContain('aria-current="true"');
  });

  it("ticks a selected row", () => {
    expect(render({ selected: true })).toContain('data-dag-listrow-tick=""');
  });

  it("says why a refused row is refused, in words", () => {
    const m = render({ refused: "Read only" });
    expect(m).toMatch(/data-dag-listrow-refused="">Read only<\/span>/);
  });

  it("passes every other attribute through, and is a li when asked", () => {
    const t = root(render({ as: "li", className: "dag-trash__row", "data-dag-trash-entry": "plan" } as Partial<ListRowProps>));
    expect(t).toMatch(/^<li /);
    expect(t).toContain('class="dag-listrow dag-trash__row"');
    expect(t).toContain('data-dag-trash-entry="plan"');
  });
});

describe("an overdue date says so in words", () => {
  it("names the day it was due", () => {
    expect(overdueText("2026-12-01", "2026-12-05")).toMatch(/^Overdue, /);
    expect(overdueText("2026-12-01", "2026-12-05")).not.toBe("Overdue, ");
    expect(overdueText("2026-12-04", "2026-12-05")).toBe("Overdue, yesterday");
  });

  it("in a list row, and not where the line already says due", () => {
    const late = { state: "todo", due: "2020-01-02" } as Parameters<typeof DueLabel>[0]["task"];
    expect(renderToStaticMarkup(createElement(DueLabel, { task: late, said: true }))).toContain(">Overdue, ");
    expect(renderToStaticMarkup(createElement(DueLabel, { task: late }))).not.toContain(">Overdue");
    const done = { ...late, state: "done" } as typeof late;
    const cancelled = { ...late, state: "cancelled" } as typeof late;
    expect(renderToStaticMarkup(createElement(DueLabel, { task: cancelled, said: true }))).not.toContain(">Overdue");
    expect(renderToStaticMarkup(createElement(DueLabel, { task: done, said: true }))).not.toContain(">Overdue");
  });
});
