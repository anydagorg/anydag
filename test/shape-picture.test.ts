import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LIBRARY, render } from "@/board/library";
import { SHAPE_KINDS } from "@/dsl/ir";
import { parseDiagram } from "@/dsl/parse";
import { outlineOf, SQUARE_SHAPES } from "@/layout/shapes";
import { ShapePicture } from "@/render/ShapePicture";
import { THEMES } from "@/theme/useTheme";

/**
 * A shape's tile in the library is the shape (#1213). Ellipse was an egg and Stadium a tilted
 * capsule, because each tile named a glyph out of an icon set; what is held here is that the path on
 * a tile is `outlineOf`'s own, at the tile's size and in the board's proportions, for every kind.
 */

const MAX = { w: 44, h: 28 };
const theme = THEMES.paper!;

const draw = (id: string) => {
  const component = LIBRARY.find((c) => c.id === `part-sketch-${id}`)!;
  const graph = parseDiagram("sketch", render(component))!;
  return renderToStaticMarkup(createElement(ShapePicture, { graph, maxW: MAX.w, maxH: MAX.h, line: 1, theme }));
};
const sizeOf = (markup: string) => {
  const [, w, h] = /width:([\d.]+)px;height:([\d.]+)px/.exec(markup)!;
  return { w: Number(w), h: Number(h) };
};

describe("a shape's picture", () => {
  it.each(SHAPE_KINDS)("draws %s from its own outline, inside the tile", (kind) => {
    const markup = draw(kind);
    const { w, h } = sizeOf(markup);
    expect(w).toBeLessThanOrEqual(MAX.w);
    expect(h).toBeLessThanOrEqual(MAX.h);
    const m = theme.metric.sketch;
    expect(w / h).toBeCloseTo(SQUARE_SHAPES.has(kind) ? 1 : m.shapeW / m.shapeH, 5);
    const outline = outlineOf(kind, w, h);
    expect(markup).toContain(`<path class="dag-sketch__fill" d="${outline.d}"`);
    if (outline.detail) expect(markup).toContain(`<path class="dag-sketch__rim" d="${outline.detail}"`);
  });

  it.each(["box", "button", "input", "img", "sticky", "text"])("draws the wireframe's %s in the board's own class", (kind) => {
    const markup = draw(kind);
    expect(markup).toContain(`class="dag-sketch dag-sketch--${kind}"`);
    expect(sizeOf(markup).w).toBeLessThanOrEqual(MAX.w);
  });

  it("draws the frame upright, a sticky in the hue the parser gives it, and a picture's cross", () => {
    const frame = draw("frame");
    expect(frame).toContain("dag-group--sketch");
    expect(sizeOf(frame).h).toBeGreaterThan(sizeOf(frame).w);
    expect(draw("sticky")).toContain("--dag-h:var(--dag-color-hues-ochre)");
    expect(draw("img")).toContain("dag-sketch__cross");
  });

  it("carries none of the board's hooks, so nothing looking for a node finds a tile", () => {
    for (const kind of [...SHAPE_KINDS, "box", "text", "frame"]) expect(draw(kind)).not.toMatch(/data-dag-/);
  });
});
