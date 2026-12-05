/**
 * The Graph on a field (#706): the landing page's picture script names two colours in the address
 * and the page paints with them, only under `?snapshot=1` and only when both are six hex digits.
 */
import { describe, expect, it } from "vitest";

import { resolveTheme } from "@/theme/resolve";
import type { Theme } from "@/theme/contract";
import { lookOf, onField } from "@/ui/graph/look";

import paper from "../themes/paper/theme.json";

const look = lookOf(resolveTheme(paper as unknown as Theme));
const near = (got: readonly number[], want: number[]) => want.forEach((w, i) => expect(got[i]).toBeCloseTo(w, 5));

describe("onField", () => {
  it("paints the paper the field and every file, link and name the marks", () => {
    const on = onField(look, "?graph=1&snapshot=1&field=235edf&marks=ffffff");
    near(on.paint.paper, [0x23 / 255, 0x5e / 255, 0xdf / 255]);
    for (let i = 0; i < on.paint.palette.length; i += 3) near(Array.from(on.paint.palette.subarray(i, i + 3)), [1, 1, 1]);
    near(on.paint.edge, [1, 1, 1]);
    near(on.paint.accent, [1, 1, 1]);
    expect(on.labels).toMatchObject({ paper: "#235edf", ink: "#ffffff", slate: "#ffffff" });
    /* What is not a colour is the theme's: sizes, the links' opacity, the type. */
    expect(on.sizes).toEqual(look.sizes);
    expect(on.paint.edgeAlpha).toBe(look.paint.edgeAlpha);
    expect(on.labels.font).toBe(look.labels.font);
  });

  it("is the theme's look without `?snapshot=1`, or without two colours it can read", () => {
    for (const search of [
      "?graph=1&field=235edf&marks=ffffff",
      "?graph=1&snapshot=1",
      "?graph=1&snapshot=1&field=235edf",
      "?graph=1&snapshot=1&field=blue&marks=ffffff",
      "?graph=1&snapshot=1&field=%23235edf&marks=ffffff",
      "?graph=1&snapshot=1&field=235edf&marks=fff",
    ])
      expect(onField(look, search)).toBe(look);
  });
});
