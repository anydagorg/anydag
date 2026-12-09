import { describe, expect, it } from "vitest";

import { contrast, labelOn } from "@/theme/contrast";
import type { Theme } from "@/theme/contract";
import neutralDark from "../themes/neutral-dark/theme.json";
import neutral from "../themes/neutral/theme.json";
import paperDark from "../themes/paper-dark/theme.json";
import paper from "../themes/paper/theme.json";

/**
 * A chart's share is drawn *inside* its wedge, so it must read against whatever fill the theme
 * gives that hue — including a light-grey wedge in Neutral Dark. `labelOn` picks the better of the
 * two text roles and paints the other as the halo; this holds the choice to the 4.5 floor for
 * every theme and every one of the ten hues.
 */

const THEMES = [paper, neutral, neutralDark, paperDark] as unknown as Theme[];

describe("an in-wedge chart label", () => {
  for (const theme of THEMES) {
    for (const [hue, fill] of Object.entries(theme.color.hues)) {
      it(`${theme.name}: ${hue} reads at 4.5:1`, () => {
        const { text, halo } = labelOn(theme, fill);
        expect(text).not.toBe(halo);
        expect(contrast(theme.color[text], fill), `${theme.name}/${hue} ${text}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme.color[text], fill)).toBeGreaterThanOrEqual(contrast(theme.color[halo], fill));
      });
    }
  }
});
