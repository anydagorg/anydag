import { describe, expect, it } from "vitest";

import { ACCENT, ACCOUNT_PREF_KEYS, VAULT_PREF_KEYS } from "@/settings/prefs";
import { withAccent } from "@/theme/accent";
import { THEMES, paperTheme } from "@/theme/useTheme";
import { lookOf } from "@/ui/graph/look";

/** The accent a person chose (#1207): a preset's name, laid over the theme that is drawn. */

const paper = THEMES.paper!;
const dark = THEMES["paper-dark"]!;
const preset = (theme: typeof paper, name: string) => theme.accents!.find((a) => a.name === name)!;

describe("a chosen accent", () => {
  it("is the person's, in every vault", () => {
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain(ACCENT);
    expect(VAULT_PREF_KEYS as readonly string[]).not.toContain(ACCENT);
  });

  it("replaces the two accent roles, and nothing else", () => {
    const teal = withAccent(paper, "teal");
    const { accent, accentSoft } = preset(paper, "teal");
    expect(teal).toEqual({ ...paper, color: { ...paper.color, accent, accentSoft } });
    expect(paper.color.accent, "the theme itself is not written on").not.toBe(accent);
  });

  it("is each theme's own value for the one name", () => {
    expect(withAccent(dark, "teal").color.accent).toBe(preset(dark, "teal").accent);
    expect(preset(dark, "teal").accent).not.toBe(preset(paper, "teal").accent);
  });

  it("is the same object each time, so a page does not repaint for nothing", () => {
    expect(withAccent(paper, "green")).toBe(withAccent(paper, "green"));
  });

  it("is the theme as written for no choice, its own accent, a name it has not, and a Neutral", () => {
    for (const name of [null, "blue", "chartreuse", ""]) expect(withAccent(paper, name)).toBe(paper);
    expect(withAccent(THEMES.neutral!, "teal")).toBe(THEMES.neutral);
    expect(withAccent(THEMES["neutral-dark"]!, "teal")).toBe(THEMES["neutral-dark"]);
  });

  it("does not reach what is printed", () => {
    expect(paperTheme(withAccent(paper, "teal"))).toBe(paper);
    expect(paperTheme(withAccent(dark, "teal"))).toBe(paper);
  });

  it("reaches the graph, which is drawn from numbers and not from the stylesheet", () => {
    expect(lookOf(withAccent(paper, "teal")).paint.accent).not.toEqual(lookOf(paper).paint.accent);
  });
});
