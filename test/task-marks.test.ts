import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { STATES, type TaskState } from "@/note/task";
import { TaskGlyph } from "@/ui/TaskGlyph";

/**
 * The seven state marks (#723, decision T5.0 of the design refresh): dotted for Inbox, dashed for
 * Backlog, open for Todo, half for In progress, three quarters for In review, full for Done, struck
 * for Cancelled. **Told apart by shape only**, so what is held here is the shape — the ring's line,
 * how much of the core is filled, the strike — and that nothing in a mark is a colour: every paint
 * is `currentColor` or none, so the seven read the same in greyscale as in colour. `e2e/tasks.spec.ts`
 * looks at the drawn marks, at a row's size, with the colour taken out.
 */

const markup = (state: TaskState, size = 14) => renderToStaticMarkup(createElement(TaskGlyph, { state, size }));

/** What a mark is, read off its SVG with no colour in it: the ring's line, the core, the strike. */
function shapeOf(state: TaskState) {
  const m = markup(state);
  const ring = /data-dag-task-glyph-ring="([a-z]+)"/.exec(m)?.[1];
  const core = /<(circle|path)[^>]*data-dag-task-glyph-core=""[^>]*>/.exec(m);
  let fill: string = "none";
  if (core?.[1] === "circle") fill = "full";
  else if (core) fill = / 1 1 /.test(core[0]) ? "three-quarters" : "half";
  return { ring, fill, struck: m.includes("data-dag-task-glyph-strike") };
}

describe("the seven state marks", () => {
  it("draws each state by its own shape", () => {
    expect(Object.fromEntries(STATES.map((s) => [s, shapeOf(s)]))).toEqual({
      inbox: { ring: "dotted", fill: "none", struck: false },
      backlog: { ring: "dashed", fill: "none", struck: false },
      todo: { ring: "solid", fill: "none", struck: false },
      "in-progress": { ring: "solid", fill: "half", struck: false },
      "in-review": { ring: "solid", fill: "three-quarters", struck: false },
      done: { ring: "solid", fill: "full", struck: false },
      cancelled: { ring: "solid", fill: "none", struck: true },
    });
  });

  it("tells every state from the other six by shape alone", () => {
    const shapes = STATES.map((s) => JSON.stringify(shapeOf(s)));
    expect(new Set(shapes).size).toBe(STATES.length);
    /* And the markup with the state's name taken out still differs, so nothing but the drawing tells them. */
    const drawn = STATES.map((s) => markup(s).replace(/data-status="[^"]+"/, ""));
    expect(new Set(drawn).size).toBe(STATES.length);
  });

  it("paints in currentColor and nothing else, so a mark has no hue of its own", () => {
    for (const s of STATES) {
      const paints = [...markup(s).matchAll(/(?:fill|stroke)="([^"]+)"/g)].map((m) => m[1]);
      expect(
        paints.every((p) => p === "currentColor" || p === "none"),
        s,
      ).toBe(true);
      expect(markup(s)).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    }
  });

  it("is drawn at the row's size, hidden from a screen reader, with its state as a hook", () => {
    const m = markup("in-review");
    expect(m).toMatch(/^<svg width="14" height="14" viewBox="0 0 16 16"/);
    expect(m).toContain('aria-hidden="true"');
    expect(m).toContain('data-status="in-review"');
  });
});
