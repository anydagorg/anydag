import { describe, expect, it } from "vitest";

import type { Theme } from "@/theme/contract";
import neutralDark from "../themes/neutral-dark/theme.json";
import neutral from "../themes/neutral/theme.json";
import paperDark from "../themes/paper-dark/theme.json";

/**
 * The two Neutrals are monochrome (#708, decisions 8.0 to 8.2).
 *
 * A note-taking app should sometimes get out of the way with its colours. In `neutral` and
 * `neutral-dark` the accent is ink, the ten hues are greys, and danger, warning and success are
 * the only hues in the window. The dark scheme is the light one turned over, so a kind is told by
 * shade, size and label in both.
 */

const LIGHT = neutral as unknown as Theme;
const DARK = neutralDark as unknown as Theme;

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** A hue is a grey when its three channels agree: no blue, no warmth. */
const isGrey = (hex: string): boolean => {
  const n = Number.parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) === ((n >> 8) & 255) && ((n >> 8) & 255) === (n & 255);
};

describe("the monochrome themes", () => {
  it("makes the accent ink, so the primary action is the darkest or lightest shape", () => {
    expect(LIGHT.color.accent).toBe(LIGHT.color.ink);
    expect(DARK.color.accent).toBe(DARK.color.ink);
  });

  it("keeps danger, warning and success: Neutral's in light, Paper Dark's in dark", () => {
    expect(LIGHT.color.danger).toBe("#C8384B");
    expect(LIGHT.color.warning).toBe("#C77A00");
    expect(LIGHT.color.success).toBe("#1E9E63");
    for (const role of ["danger", "warning", "success"] as const) {
      expect(DARK.color[role]).toBe(paperDark.color[role]);
    }
  });

  it("draws every hue as a grey without a blue cast", () => {
    for (const [name, theme] of [
      [LIGHT.name, LIGHT],
      [DARK.name, DARK],
    ] as const) {
      for (const [hue, value] of Object.entries(theme.color.hues)) {
        expect(isGrey(value), `${name}: ${hue} ${value} is not a grey`).toBe(true);
      }
    }
  });

  it("lets every grey hue identify a series on the dark card at 3:1", () => {
    for (const [hue, value] of Object.entries(DARK.color.hues)) {
      expect(contrast(value, DARK.color.card), `${hue} ${value}`).toBeGreaterThanOrEqual(3);
    }
  });
});
