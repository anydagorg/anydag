import type { Theme } from "./contract";

/**
 * WCAG 2 contrast, for a label painted on a fill that is not the theme's paper.
 *
 * The one place the renderer has to know whether a fill is light or dark: a chart's share sits
 * *inside* its wedge, which may be any of the ten hues. The rule is the theme's, not the
 * component's — the two roles below are the only candidates — but which one a particular fill
 * takes is arithmetic, so it lives here rather than inline in the view.
 */

/** WCAG 2 relative luminance of an opaque `#rrggbb` colour. */
function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG 2 contrast ratio between two opaque colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/**
 * The role a label on `fill` wears, and the role its halo wears.
 *
 * `card` and `ink` are the two text-on-a-fill roles; whichever measures more against the fill is
 * the label, and the other is the halo painted out from under it (`paint-order: stroke`). A light
 * wedge therefore takes dark `card` text with an `ink` halo, and a dark wedge the reverse. The
 * halo is never a third colour: it is the role the label is *not*, which is what keeps the rule a
 * theme decision and holds in every theme.
 */
export function labelOn(theme: Theme, fill: string): { text: "card" | "ink"; halo: "card" | "ink" } {
  return contrast(theme.color.card, fill) >= contrast(theme.color.ink, fill)
    ? { text: "card", halo: "ink" }
    : { text: "ink", halo: "card" };
}
