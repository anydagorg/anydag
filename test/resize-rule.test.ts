import { describe, expect, it } from "vitest";

import { parseBoard } from "../src/board/parseBoard";
import type { BoardItem } from "../src/board/types";
import type { LaidOut } from "../src/edit/build";
import { armShiftGesture } from "../src/edit/gesture";
import { boxOp, drawingOp, groupOf, holdOf, landing, memberOf, memberOps, minimum, pullBox, type Land } from "../src/edit/resize";
import type { Box } from "../src/edit/snap";

/**
 * The one resize rule (#1214): a side stretches one dimension, a corner keeps the proportions, and
 * Shift frees a corner — for a lone shape, a card, a drawing of several shapes and a group, through
 * the same functions the gesture calls, from the pull to what the file is given.
 */

const GRID = 8;
/** The grid and nothing else: no neighbour to snap to. */
const grid: Land = (_, at) => ({ at: Math.round(at / GRID) * GRID, hit: false, svg: "" });

const itemOf = (text: string): BoardItem => parseBoard("r", text).items[0]!;
const sketch = (body: string) => itemOf(`\`\`\`sketch {#s x=0 y=0}\n${body}\n\`\`\`\n`);
const one = (w: number, h: number): LaidOut => ({ nodes: { a: { x: 0, y: 0, w, h } }, groups: {} });

/** An item with one handle pulled, and the write its release makes. The frame is the drawing and 8px round it. */
function pull(item: BoardItem, laid: LaidOut, size: { w: number; h: number }, dir: string, x: number, y: number, free = false) {
  const from: Box = { x: 0, y: 0, w: size.w + 16, h: size.h + 16 };
  const hold = holdOf(item, from, laid, GRID);
  const { box } = pullBox(from, hold.inner, { ...hold, dir, by: { x, y }, free, land: grid });
  const op = drawingOp(item, hold.member!, from, box, laid, GRID) as { attrs: Record<string, unknown>; body?: string } | null;
  return { box, body: op?.body, attrs: op?.attrs };
}

describe("a lone shape", () => {
  const ellipse = sketch('ellipse a "E"');
  const size = { w: 176, h: 88 };
  const by = (dir: string, x: number, y: number, free = false) => pull(ellipse, one(176, 88), size, dir, x, y, free);

  it("a side writes its own dimension and never the other", () => {
    expect(by("e", 80, 40).body).toBe('ellipse a "E" w=256');
    expect(by("s", 80, 40).body).toBe('ellipse a "E" h=128');
  });

  it("a corner scales both by the same factor, whichever way the pointer went", () => {
    expect(by("se", 80, 40).body).toBe('ellipse a "E" w=256 h=128');
    expect(by("se", 40, 16).body).toBe('ellipse a "E" w=216 h=108');
    /* Straight along one axis is still a pull, in and out. */
    expect(by("se", -80, 0).body).toBe('ellipse a "E" w=112 h=56');
    expect(by("se", 80, 0).body).toBe('ellipse a "E" w=240 h=120');
  });

  it("Shift on a corner lets each follow the pointer", () => {
    expect(by("se", 40, 16, true).body).toBe('ellipse a "E" w=216 h=104');
    expect(by("se", 80, -32, true).body).toBe('ellipse a "E" w=256 h=56');
  });

  it("the opposite corner stays where it was", () => {
    const { box, attrs } = by("nw", -80, -40);
    expect(box).toEqual({ x: -80, y: -40, w: 272, h: 144 });
    expect(attrs).toEqual({ x: -80, y: -40 });
  });

  it("shrinks from any size without jumping to a minimum first, and stops in proportion", () => {
    const small = pull(ellipse, one(96, 48), { w: 96, h: 48 }, "se", -16, -8);
    expect(small.body).toBe('ellipse a "E" w=80 h=40');
    expect(by("se", -900, -900).body).toBe('ellipse a "E" w=64 h=32');
  });

  it("a stroke keeps its thin side as it is when the long one is pulled", () => {
    const ink = pull(sketch('ink a pts="0,0 0,160"'), one(8, 160), { w: 8, h: 160 }, "s", 0, 80);
    expect(ink.body).toBe('ink a pts="0,0 0,160" h=240');
  });
});

describe("a shape that is square", () => {
  it("stays square on a side, both sides written", () => {
    const circle = sketch('circle a "C"');
    expect(pull(circle, one(120, 120), { w: 120, h: 120 }, "e", 40, 0).body).toBe('circle a "C" w=160 h=160');
    expect(pull(circle, one(120, 120), { w: 120, h: 120 }, "s", 0, 40).body).toBe('circle a "C" w=160 h=160');
  });

  it("is freed by Shift on a corner, and its sides stretch it from then on", () => {
    const circle = sketch('circle a "C"');
    expect(pull(circle, one(120, 120), { w: 120, h: 120 }, "se", 40, 0, true).body).toBe('circle a "C" w=160 h=120');
    const oval = sketch('circle a "C" w=160 h=120');
    expect(pull(oval, one(160, 120), { w: 160, h: 120 }, "e", 40, 0).body).toBe('circle a "C" w=200 h=120');
  });

  it("a box that happens to be as wide as it is tall is not one", () => {
    expect(pull(sketch('box a "B"'), one(80, 80), { w: 80, h: 80 }, "e", 40, 0).body).toBe('box a "B" w=120');
  });
});

describe("a card", () => {
  const card = itemOf("```md {#s x=0 y=0 w=320 h=160}\nA card.\n```\n");
  const from: Box = { x: 0, y: 0, w: 320, h: 160 };
  const hold = holdOf(card, from, null, GRID);
  const by = (dir: string, x: number, y: number, free: boolean) =>
    pullBox(from, hold.inner, { ...hold, dir, by: { x, y }, free, land: grid }).box;

  it("follows the same three rules with its own box", () => {
    expect(hold.member).toBeNull();
    expect(by("e", 80, 40, false)).toEqual({ x: 0, y: 0, w: 400, h: 160 });
    expect(by("se", 80, 40, false)).toEqual({ x: 0, y: 0, w: 400, h: 200 });
    expect(by("se", 80, 0, true)).toEqual({ x: 0, y: 0, w: 400, h: 160 });
  });
});

describe("what a pulled box writes", () => {
  const from: Box = { x: 8, y: 16, w: 320, h: 160 };

  it("a width alone, a height with the place it hangs from, and nothing for nothing", () => {
    expect(boxOp("n", from, { ...from, w: 400 }, false)).toEqual({ id: "n", attrs: { w: 400 } });
    expect(boxOp("n", from, { ...from, h: 200 }, false)).toEqual({ id: "n", attrs: { h: 200, x: 8, y: 16 } });
    expect(boxOp("n", from, from, false)).toBeNull();
  });

  it("the shape to fold towards for a diagram the layout sizes, and no size", () => {
    expect(boxOp("d", from, { ...from, w: 400 }, true)).toEqual({ id: "d", attrs: { aspect: 2.5, w: null } });
  });
});

const DRAWING = `box a "One" x=0 y=0 w=160 h=80
circle c "Two" x=200 y=0
ink i pts="0,0 160,0" x=0 y=120`;
const LAID: LaidOut = {
  nodes: { a: { x: 0, y: 0, w: 160, h: 80 }, c: { x: 200, y: 0, w: 120, h: 120 }, i: { x: 0, y: 120, w: 160, h: 8 } },
  groups: {},
};

describe("a drawing of several shapes", () => {
  const by = (dir: string, x: number, y: number, free = false) =>
    pull(sketch(DRAWING), LAID, { w: 320, h: 128 }, dir, x, y, free).body?.split("\n");

  it("a side widens it and leaves every height alone, a circle's too", () => {
    expect(by("e", 320, 40)).toEqual([
      'box a "One" y=0 h=80 x=0 w=320',
      'circle c "Two" y=0 x=400 w=240 h=120',
      'ink i pts="0,0 160,0" y=120 x=0 w=320',
    ]);
  });

  it("a corner scales positions and sizes by one factor on both axes", () => {
    expect(by("se", 160, 64)).toEqual([
      'box a "One" x=0 y=0 w=240 h=120',
      'circle c "Two" x=300 y=0 w=180 h=180',
      'ink i pts="0,0 160,0" x=0 y=180 w=240 h=12',
    ]);
  });

  it("shrinks in proportion with a line in it that is one grid step thin already", () => {
    expect(by("se", -160, -64)).toEqual([
      'box a "One" x=0 y=0 w=80 h=40',
      'circle c "Two" x=100 y=0 w=60 h=60',
      'ink i pts="0,0 160,0" x=0 y=60 w=80 h=4',
    ]);
  });

  it("Shift frees the corner", () => {
    expect(by("se", 320, 0, true)?.[0]).toBe('box a "One" y=0 h=80 x=0 w=320');
  });

  it("stops where its smallest shape would go under the grid, both axes together", () => {
    const body = 'box a "A" x=0 y=0 w=16 h=80\nbox b "B" x=40 y=0 w=280 h=160';
    const laid = { nodes: { a: { x: 0, y: 0, w: 16, h: 80 }, b: { x: 40, y: 0, w: 280, h: 160 } }, groups: {} };
    expect(pull(sketch(body), laid, { w: 320, h: 160 }, "se", -900, -900).body).toBe(
      'box a "A" x=0 y=0 w=8 h=40\nbox b "B" x=20 y=0 w=140 h=80',
    );
  });
});

describe("a group", () => {
  const items = parseBoard(
    "g",
    '```md {#n x=0 y=0 w=200 h=80 group=g}\nA note.\n```\n\n```sketch {#s x=232 y=-8 group=g}\ncircle a "C"\n```\n',
  ).items;
  const laid: Record<string, LaidOut | null> = { n: null, s: one(80, 80) };
  const members = [
    memberOf(items[0]!, { x: 0, y: 0, w: 200, h: 80 }, null),
    memberOf(items[1]!, { x: 232, y: -8, w: 96, h: 96 }, laid.s!),
  ];
  const g0 = groupOf(members);
  const by = (dir: string, x: number, y: number, free = false) => {
    const { box } = pullBox(g0, g0, { dir, by: { x, y }, free, least: minimum(members, g0, GRID), land: grid });
    return members.map((m, i) => memberOps(items[i]!, m, g0, box, laid[m.id]!, GRID));
  };

  it("a side stretches every member along one axis", () => {
    expect(g0).toEqual({ x: 0, y: 0, w: 320, h: 80 });
    expect(by("e", 320, 40)).toEqual([
      { id: "n", attrs: { w: 400 } },
      { id: "s", attrs: { x: 472, y: -8 }, body: 'circle a "C" w=160 h=80' },
    ]);
  });

  it("a corner scales every member by one factor", () => {
    expect(by("se", 320, 80)).toEqual([
      { id: "n", attrs: { w: 400, h: 160 } },
      { id: "s", attrs: { x: 472, y: -8 }, body: 'circle a "C" w=160 h=160' },
    ]);
  });

  it("Shift frees the corner", () => {
    expect(by("se", 320, 40, true)).toEqual([
      { id: "n", attrs: { w: 400, h: 120 } },
      { id: "s", attrs: { x: 472, y: -8 }, body: 'circle a "C" w=160 h=120' },
    ]);
  });
});

describe("where a corner that keeps its proportions lands", () => {
  const from: Box = { x: 0, y: 0, w: 160, h: 80 };
  const land = (others: Box[], off = false) => landing(from, others, 8, GRID, off);
  const by = (others: Box[], x: number, y: number, off = false) =>
    pullBox(from, from, { dir: "se", by: { x, y }, free: false, least: { w: 32, h: 32 }, land: land(others, off) });

  it("on a neighbour's edge, with the other side following it", () => {
    const { box, svg } = by([{ x: 245, y: 400, w: 100, h: 40 }], 80, 40);
    expect(box).toEqual({ x: 0, y: 0, w: 245, h: 122.5 });
    expect(svg).toContain("dag-guide");
  });

  it("on the grid with alt held, whatever is near", () => {
    const { box, svg } = by([{ x: 245, y: 400, w: 100, h: 40 }], 80, 40, true);
    expect(box).toEqual({ x: 0, y: 0, w: 240, h: 120 });
    expect(svg).toBe("");
  });
});

describe("Shift in the middle of a drag", () => {
  it("repaints at once from where the pointer is, and is not heard once the drag is over", () => {
    const on = new EventTarget();
    const seen: Array<[number, boolean]> = [];
    const shift = (type: string) => on.dispatchEvent(Object.assign(new Event(type), { key: "Shift" }));
    const move = (n: number, shiftKey = false) =>
      on.dispatchEvent(Object.assign(new Event("pointermove"), { clientX: n, shiftKey }));
    armShiftGesture(
      (e, free) => seen.push([e.clientX, free]),
      () => {},
      on,
    );
    /* Before the first move there is nothing painted to repaint. */
    shift("keydown");
    move(1, true);
    shift("keyup");
    move(2);
    shift("keydown");
    on.dispatchEvent(new Event("pointerup"));
    shift("keyup");
    expect(seen).toEqual([
      [1, true],
      [1, false],
      [2, false],
      [2, true],
    ]);
  });
});
