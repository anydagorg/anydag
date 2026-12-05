/**
 * The Graph page's look, read from the theme (#459): every colour a uniform from `theme.color.*`,
 * every size that decides the look from `theme.metric.graph`. A file carries a palette slot
 * (`src/graph/palette.ts`), never a colour; this resolves the slots' tokens for the theme drawn in,
 * so a theme switch is a new set of uniforms and nothing else.
 */
import { SLOT_TOKENS } from "@/graph/palette";
import type { Theme } from "@/theme/contract";

import type { Look } from "./scene";

/** The value a theme gives a colour token: `slate` is `color.slate`, `hues-indigo` is `color.hues.indigo`. */
function tokenValue(theme: Theme, token: string): string {
  let at: unknown = theme.color;
  for (const part of token.split("-")) at = at && typeof at === "object" ? (at as Record<string, unknown>)[part] : undefined;
  return typeof at === "string" ? at : theme.color.slate;
}

/** A theme's `#rrggbb` or `#rrggbbaa` as three channels from 0 to 1. */
function channels(hex: string): [number, number, number] {
  const h = hex.trim().replace(/^#/, "");
  const full = h.length === 3 || h.length === 4 ? [...h.slice(0, 3)].map((c) => c + c).join("") : h.slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n) || full.length !== 6) return [0.5, 0.5, 0.5];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** The CSS colour a palette slot is drawn in, for the legend's dots: the theme's own variable. */
export const slotColour = (slot: number): string => `var(--dag-color-${SLOT_TOKENS[slot] ?? "slate"})`;

/** Six hex digits, no `#`: how the address names a colour for {@link onField}. */
const HEX6 = /^[0-9a-f]{6}$/i;

/**
 * The Graph drawn on a field of one colour, for the landing page's picture (#706).
 *
 * `scripts/site-pictures.mjs` draws the vault in one colour of marks on a field of another, a palette
 * no theme has (decision L5.1 of the design refresh), and names both in the address:
 * `?snapshot=1&field=<rrggbb>&marks=<rrggbb>`. The paper becomes the field, and every file, link and
 * name the marks' colour, so the kinds are not told apart and a hub is told by its size alone. Read
 * only with `?snapshot=1`, which reads no preference either: the colours are the script's, never a
 * choice a person makes, and without them the page is drawn in its theme as always.
 */
export function onField(look: Look, search: string): Look {
  const q = new URLSearchParams(search);
  const field = q.get("field") ?? "";
  const marks = q.get("marks") ?? "";
  if (q.get("snapshot") !== "1" || !HEX6.test(field) || !HEX6.test(marks)) return look;
  const ink = channels(marks);
  const palette = new Float32Array(look.paint.palette.length);
  for (let i = 0; i < palette.length; i += 3) palette.set(ink, i);
  return {
    ...look,
    paint: { ...look.paint, palette, paper: channels(field), accent: ink, edge: ink },
    labels: { ...look.labels, paper: `#${field}`, ink: `#${marks}`, slate: `#${marks}` },
  };
}

export function lookOf(theme: Theme): Look {
  const c = theme.color;
  const m = theme.metric.graph;
  const palette = new Float32Array(3 * SLOT_TOKENS.length);
  SLOT_TOKENS.forEach((token, i) => palette.set(channels(tokenValue(theme, token)), 3 * i));
  return {
    paint: {
      palette,
      paper: channels(c.paper),
      accent: channels(c.accent),
      edge: channels(c.muted),
      edgeAlpha: c.opacity.edgeQuiet,
    },
    sizes: {
      dot: m.dot,
      dotGrow: m.dotGrow,
      dotMax: m.dotMax,
      dotMin: m.dotMin,
      ring: m.ring,
      halo: m.halo,
      link: m.link,
      hit: m.hit,
    },
    labels: {
      font: theme.fonts.sans,
      regular: theme.ui.weight.regular,
      strong: theme.ui.weight.strong,
      size: m.label,
      gap: m.labelGap,
      halo: m.labelHalo,
      from: m.labelFrom,
      groupSize: m.groupLabel,
      groupHalo: m.groupHalo,
      paper: c.paper,
      ink: c.ink,
      slate: c.slate,
    },
  };
}
