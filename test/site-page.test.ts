// @vitest-environment jsdom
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

/**
 * The page as a browser reads it: parsed, not matched with expressions, so a comment, an attribute
 * holding a `>` or a tag split over lines counts the way it renders.
 */
const doc = new DOMParser().parseFromString(html, "text/html");
const main = doc.querySelector("main")!;

/** An element's text with its spaces folded. */
const text = (node: Node) => (node.textContent ?? "").replace(/\s+/g, " ").trim();

describe("the page's words", () => {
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
      "Plan",
      "Yours",
      "Your agent",
      "Download",
    ]);
    const headings = [...main.querySelectorAll("h1, h2")].map(text);
    const paragraphs = [...main.querySelectorAll("p")].map(text);
    expect(headings).toEqual(rows.map(([, heading]) => heading));
    for (const [, , under] of rows) {
      /* Yours names the table of promises, which is a list beside it, and one more line. */
      for (const sentence of under!.split(/ With the table of promises, and: /)) expect(paragraphs).toContain(sentence);
    }
  });

  it("number no more than 300, buttons, links and the text inside pictures aside", () => {
    const prose = main.cloneNode(true) as HTMLElement;
    for (const aside of prose.querySelectorAll("pre, dl, .downloads, .links")) aside.remove();
    /* `textContent` leaves out comments, and nothing else on the page is hidden text. */
    const words = text(prose).split(" ").filter(Boolean);
    /* The 281 of SECTIONS.md less the 29 of *Remember* (#1211), the line under Yours, and that Windows and macOS are coming (#1021). */
    expect(words.length).toBe(268);
    expect(words.length).toBeLessThanOrEqual(300);
  });

  it("put no label above a heading", () => {
    expect(doc.querySelector(".eyebrow, .kicker")).toBeNull();
  });
});

describe("the page's pictures", () => {
  const sources = [...doc.querySelectorAll("img, source")].flatMap((el) =>
    [el.getAttribute("src"), el.getAttribute("srcset")?.split(/\s+/)[0]].filter((url): url is string => Boolean(url)),
  );

  it("all come from the picture script, and every one exists", () => {
    const pictures = [...new Set(sources)].filter((src) => !src.startsWith("assets/wordmark-"));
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
    expect(doc.querySelector("video")).toBeNull();
    expect(read("site/main.js")).not.toMatch(/\bloop\b\s*=\s*true|autoplay/);
  });

  it("are readable where they stand: no lightbox, and no picture is a link", () => {
    expect(doc.querySelector("dialog, .lightbox")).toBeNull();
    expect(doc.querySelector("a picture")).toBeNull();
  });

  it("load nothing from another host", () => {
    const fetched = [
      ...[...doc.querySelectorAll("img, source, script, video")].flatMap((el) =>
        [
          el.getAttribute("src"),
          ...(el.getAttribute("srcset") ?? "").split(",").map((part) => part.trim().split(/\s+/)[0]),
        ].filter((url): url is string => Boolean(url)),
      ),
      ...[
        ...doc.querySelectorAll(
          'link[rel~="stylesheet"], link[rel~="preload"], link[rel~="icon"], link[rel~="apple-touch-icon"]',
        ),
      ].map((el) => el.getAttribute("href") ?? ""),
    ];
    expect(fetched.length).toBeGreaterThan(0);
    for (const url of fetched) expect(url).not.toMatch(/^(?:https?:)?\/\//);
    expect(css).not.toMatch(/url\(\s*["']?(?:https?:)?\/\//);
  });
});
