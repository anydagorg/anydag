import type { Theme } from "./contract";

/**
 * A theme drawn in an accent somebody chose (#1207).
 *
 * The presets are the theme's (`accents` in its `theme.json`), and what is kept for the person is only
 * a preset's name, so the same choice is one blue in Paper and another in Paper Dark. A theme with no
 * presets, a name it does not have and no name at all are the theme as it was written, and so is the
 * first preset, which is the theme's own accent.
 *
 * The answer is kept per theme and name: a theme's identity is what `useTheme` repaints on.
 */
const made = new WeakMap<Theme, Map<string, Theme>>();

export function withAccent(theme: Theme, name: string | null): Theme {
  const at = theme.accents?.findIndex((a) => a.name === name) ?? -1;
  if (at <= 0) return theme;
  const { name: key, accent, accentSoft } = theme.accents![at]!;
  const known = made.get(theme) ?? new Map<string, Theme>();
  made.set(theme, known);
  const drawn = known.get(key) ?? { ...theme, color: { ...theme.color, accent, accentSoft } };
  known.set(key, drawn);
  return drawn;
}
