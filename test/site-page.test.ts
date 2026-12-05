import fs from "node:fs";

import { describe, expect, it } from "vitest";

import {
  colourBlock,
  fieldOf,
  problems,
  spliceBlock,
  strayColours,
  // @ts-expect-error — a plain `.mjs` with no types, as every script beside it
} from "../scripts/site-colours.mjs";

/**
 * **The landing page** (#259). `site/` has no build, so nothing else notices a colour that drifted
 * from a theme, a word added to the agreed 281, or a picture nobody's script drew. What needs a
 * browser (the first screen at 1280 × 800, nothing sideways at 390 px, no request to another host)
 * is `scripts/site-check.mjs`, run by hand.
 */
const read = (file: string) => fs.readFileSync(file, "utf8");
const css = read("site/styles.css");
const html = read("site/index.html");
const light = JSON.parse(read("themes/paper/theme.json")).color;
const dark = JSON.parse(read("themes/paper-dark/theme.json")).color;
const field = fieldOf(read("scripts/site-pictures.mjs"));
const page = { css, html, light, dark, field };

describe("the page's colours", () => {
  it("are the themes' own, with nothing typed outside the block", () => {
    expect(problems(page)).toEqual([]);
  });

  it("fail when a theme's value and the page's differ", () => {
    const drifted = { ...light, accent: "#2F6BF0" };
    const css2 = spliceBlock(css, colourBlock(drifted, dark, field));
    const found = problems({ ...page, css: css2 });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/--accent: #2F6BF0/);
  });

  it("fail when the field drifts from the picture script's", () => {
    const found = problems({ ...page, field: { field: "2f6bf0", marks: "ffffff" } });
    expect(found.join("\n")).toMatch(/site-colours block differs/);
  });

  it("fail on a colour typed outside the block, in any notation", () => {
    for (const value of ["#2f6bf0", "rgb(0 0 0 / 10%)", "hsl(220 80% 50%)", "white"]) {
      const found = problems({ ...page, css: `${css}\n.x {\n  color: ${value};\n}\n` });
      expect(found).toHaveLength(1);
      expect(found[0]).toContain(`color: ${value}`);
    }
  });

  it("read a selector, a comment, a url fragment or a var() as no colour", () => {
    const css2 = `a:hover { color: var(--accent); }\n/* #fff white */\n.y { background: url("x.svg#red"); }\n#main { color: color-mix(in srgb, var(--ink) 90%, var(--paper)); }`;
    expect(strayColours(css2)).toEqual([]);
  });

  it("fail when a theme-color tag is not its theme's ground", () => {
    const html2 = html.replace(`content="${light.paper}"`, `content="#FFFFFF"`);
    expect(problems({ ...page, html: html2 })).toEqual(["site/index.html: a theme-color tag is not its theme's paper"]);
  });

  /* WCAG 2 relative luminance and contrast. */
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const rgb = (hex: string) => [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const contrast = (a: number[], b: number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };

  it("give the heading and the sentence on the Graph's field 4.5:1 or more (L5.1)", () => {
    const ground = rgb(field.field);
    const marks = rgb(field.marks);
    /* The sentence is the marks at 90% over the field, as `.field p` mixes them. */
    const sentence = marks.map((c, i) => Math.round(c * 0.9 + ground[i]! * 0.1));
    expect(contrast(marks, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(sentence, ground)).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain("color: color-mix(in srgb, var(--on-field) 90%, var(--field));");
  });
});

/** The text of an element's inside with its tags gone and its spaces folded. */
const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

describe("the page's words", () => {
  const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));

  /* The words table of SECTIONS.md: section, heading, the sentence under it. */
  const sections = read("docs/design-refresh/landing/04-sections/SECTIONS.md");
  const table = sections.slice(sections.indexOf("## The words"), sections.indexOf("## The pictures"));
  const rows = [...table.matchAll(/^\| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)]
    .map((m) => m.slice(1).map((cell) => cell.trim()))
    .filter(([section]) => section !== "Section" && !section!.startsWith("-"));

  it("are the agreed ones, each heading with its sentence", () => {
    expect(rows.map(([section]) => section)).toEqual([
      "First screen",
      "Write",
      "Connect",
      "Map",
      "Remember",
      "Plan",
      "Yours",
      "Your agent",
      "Download",
    ]);
    const headings = [...main.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)].map((m) => text(m[1]!));
    const paragraphs = [...main.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]!));
    expect(headings).toEqual(rows.map(([, heading]) => heading));
    for (const [, , under] of rows) {
      /* Yours names the table of promises, which is a list beside it, and one more line. */
      for (const sentence of under!.split(/ With the table of promises, and: /)) expect(paragraphs).toContain(sentence);
    }
  });

  it("number no more than 300, buttons, links and the text inside pictures aside", () => {
    const prose = main
      .replace(/<pre[\s\S]*?<\/pre>/g, "")
      .replace(/<dl[\s\S]*?<\/dl>/g, "")
      .replace(/<div class="downloads"[\s\S]*?<\/div>/g, "")
      .replace(/<p class="links">[\s\S]*?<\/p>/g, "")
      .replace(/<!--[\s\S]*?-->/g, "");
    const words = text(prose).split(" ").filter(Boolean);
    /* The 281 of SECTIONS.md, and the line under Yours. */
    expect(words.length).toBe(294);
    expect(words.length).toBeLessThanOrEqual(300);
  });

  it("put no label above a heading", () => {
    expect(html).not.toMatch(/eyebrow|kicker/);
  });
});

describe("the page's pictures", () => {
  const sources = [...html.matchAll(/(?:src|srcset)="([^"\s]+)/g)].map((m) => m[1]!);

  it("all come from the picture script, and every one exists", () => {
    const pictures = sources.filter((src) => !src.startsWith("assets/wordmark-") && !src.endsWith(".js"));
    expect(pictures.length).toBeGreaterThan(0);
    for (const src of pictures) {
      expect(src).toMatch(/^assets\/pictures\/[a-z-]+\.webp$/);
      expect(fs.existsSync(`site/${src}`)).toBe(true);
    }
    expect(read("site/main.js")).toContain('"assets/pictures/graph-settling.webm"');
  });

  it("each have a phone crop, and the Graph's recording never loops", () => {
    for (const desktop of sources.filter((src) => src.endsWith("-desktop.webp"))) {
      expect(sources).toContain(desktop.replace("-desktop.webp", "-phone.webp"));
    }
    expect(read("site/main.js")).not.toMatch(/\bloop\b\s*=\s*true|autoplay/);
  });

  it("are readable where they stand: no lightbox, and no picture is a link", () => {
    expect(html).not.toMatch(/lightbox|<dialog/);
    expect(html).not.toMatch(/<a [^>]*>\s*<picture/);
  });

  it("load nothing from another host", () => {
    const fetched = [
      ...html.matchAll(
        /<(?:img|source|script|video)[^>]*\s(?:src|srcset)="([^"]+)"|<link[^>]*rel="(?:stylesheet|preload|icon|apple-touch-icon)"[^>]*href="([^"]+)"/g,
      ),
    ]
      .map((m) => m[1] ?? m[2]!)
      .filter(Boolean);
    expect(fetched.length).toBeGreaterThan(0);
    for (const url of fetched) expect(url).not.toMatch(/^(?:https?:)?\/\//);
    expect(css).not.toMatch(/url\(\s*["']?(?:https?:)?\/\//);
  });
});
