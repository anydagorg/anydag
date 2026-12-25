import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { applyPatch } from "@/board/patch";
import { parseBoard } from "@/board/parseBoard";
import type { BoardItem } from "@/board/types";
import { ownAlign, SHAPE_KINDS, type Align } from "@/dsl/ir";
import { kindsOf, parseDiagram } from "@/dsl/parse";
import { alignShape, alignShown, grow } from "@/edit/build";
import { sizeNode } from "@/layout/size";
import { SketchBox, SketchShape } from "@/render/nodes/Sketch";
import { THEMES } from "@/theme/useTheme";

/** `align=`: where a sketch shape's words stand (#1212). */

const theme = THEMES.paper!;
const parse = (body: string) => parseDiagram("sketch", body, undefined)!;
const only = (body: string) => parse(body).nodes[0]!;
const itemOf = (text: string): BoardItem => parseBoard("t", text).items[0]!;
const fence = (body: string, attrs = "x=0 y=0") => `\`\`\`sketch {#s ${attrs}}\n${body}\n\`\`\`\n`;
const CHOICES: Align[] = ["left", "center", "right"];

describe("reading align=", () => {
  it.each(CHOICES)("reads %s on every shape that holds words, clean", (to) => {
    for (const kind of kindsOf("sketch").filter((k) => ownAlign(k))) {
      const g = parse(`${kind} a "A" align=${to}`);
      expect(g.nodes[0]!.align, kind).toBe(to);
      expect(g.diagnostics, kind).toEqual([]);
    }
  });

  it("is absent when the line does not say it: the default is where it is drawn, not in the model", () => {
    expect(only('box a "A"').align).toBeUndefined();
    expect(ownAlign("box")).toBe("left");
    for (const kind of SHAPE_KINDS) expect(ownAlign(kind)).toBe("center");
  });

  it("warns at the value's column, names the near one, and still draws the shape", () => {
    const g = parse('box a "A" align=centre');
    expect(g.nodes[0]!.align).toBeUndefined();
    expect(g.diagnostics).toMatchObject([{ line: 1, col: 17, code: "W_UNKNOWN_ATTR", severity: "warn" }]);
    expect(g.diagnostics[0]!.message).toContain("Did you mean `center`?");
  });

  it("warns at the key where the words have one place, or there are none", () => {
    for (const body of ['button a "A" align=left', 'group a "A" align=left {\n}', 'box a\nbox b\na --> b "x" align=left']) {
      const g = parse(body);
      expect(g.diagnostics, body).toMatchObject([{ code: "W_UNKNOWN_ATTR", severity: "warn" }]);
      const { line, col } = g.diagnostics[0]!;
      expect(body.split("\n")[line - 1]!.slice(col! - 1), body).toMatch(/^align=/);
    }
  });

  it("means nothing outside a sketch", () => {
    const g = parseDiagram("arch", 'service a "A" align=left', undefined)!;
    expect(g.nodes[0]!.align).toBeUndefined();
    expect(g.diagnostics.map((d) => d.code)).toEqual(["W_UNKNOWN_ATTR"]);
  });
});

describe("the action", () => {
  it("answers for a lone shape with words, and for nothing else", () => {
    const shown = (body: string, attrs?: string) => alignShown(itemOf(fence(body, attrs)));
    expect(shown('box a "A"')).toBe("left");
    expect(shown('circle a "A"')).toBe("center");
    expect(shown('circle a "A" align=right')).toBe("right");
    expect(shown('button a "A"')).toBeNull();
    expect(shown('box a "A"\nbox b "B"')).toBeNull();
    expect(shown('box a "A"', 'title="A drawing"')).toBeNull();
    expect(alignShown(itemOf("```arch {#s}\nservice a\n```\n"))).toBeNull();
    expect(alignShape(itemOf(fence('button a "A"')), "left")).toBeNull();
  });

  /* The store writes LF with no BOM whatever it was given; what is held is that the write lands on the
     shape's line in each of them. */
  it.each([
    ["LF", (s: string) => s],
    ["CRLF", (s: string) => s.replaceAll("\n", "\r\n")],
    ["a BOM", (s: string) => `\uFEFF${s}`],
    ["CRLF and a BOM", (s: string) => `\uFEFF${s.replaceAll("\n", "\r\n")}`],
  ])("writes one line of a file with %s, and reads back what it wrote", (_, as) => {
    let text = as(fence('%% kept\n  box a "A"  x=8 y=0 %% why'));
    for (const to of CHOICES) {
      const body = alignShape(itemOf(text), to)!;
      const out = applyPatch(text, [{ id: "s", body }]);
      if (!out.ok) throw new Error(out.error);
      text = out.text;
      expect(alignShown(itemOf(text))).toBe(to);
      expect(text.replaceAll("\r\n", "\n").replace("\uFEFF", "")).toBe(fence(`%% kept\n  box a "A"  x=8 y=0 align=${to} %% why`));
    }
  });

  it("a box grown with the + is centred, and another shape says nothing", () => {
    const from = (body: string) => grow("sketch", body, undefined, "a", { side: "e", edge: true, at: { x: 200, y: 0 } })!.body;
    expect(from('box a "A" x=0 y=0')).toContain('box box2 "New box" align=center x=200 y=0');
    expect(from('circle a "A" x=0 y=0')).not.toContain("align=");
  });
});

describe("drawing it", () => {
  const box = { x: 0, y: 0, w: 160, h: 64 };

  it("marks the shape only when the line says so", () => {
    const draw = (body: string) => renderToStaticMarkup(createElement(SketchBox, { node: only(body), box }));
    expect(draw('box a "A"')).not.toContain("data-dag-align");
    expect(draw('box a "A" align=right')).toContain('data-dag-align="right"');
    const node = only('circle a "A" align=left');
    expect(renderToStaticMarkup(createElement(SketchShape, { node, box, kind: "circle" }))).toContain('data-dag-align="left"');
  });

  it("never changes a shape's size", () => {
    for (const kind of kindsOf("sketch").filter((k) => ownAlign(k))) {
      const size = (align: string) => sizeNode(only(`${kind} a "Some words" "a meta"${align}`), theme, "sketch");
      for (const to of CHOICES) expect(size(` align=${to}`), kind).toEqual(size(""));
    }
  });

  it("says words are cut off by where they start: centred ones have the padding on both sides to spill into", () => {
    const bare = sizeNode(only('box a "A title that is long"'), theme, "sketch").w;
    const tight = Math.ceil(bare - theme.metric.sketch.padX - theme.metric.line.hair * 2 - 4);
    const clipped = (align: string) => sizeNode(only(`box a "A title that is long" w=${tight}${align}`), theme, "sketch").clipped;
    expect(clipped("")).toBe(true);
    expect(clipped(" align=left")).toBe(true);
    expect(clipped(" align=right")).toBe(true);
    expect(clipped(" align=center")).toBeUndefined();
  });
});
