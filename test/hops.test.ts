import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { BoardLink } from "@/board/types";
import { routeLinks } from "@/layout/boardRoute";
import { parseDiagram } from "@/dsl/parse";
import { layoutGraph } from "@/layout/elk";
import { withHops } from "@/layout/hops";
import { pieceAt, piecesOf, type Point } from "@/layout/path";
import { sizeGraph, sizeLabels } from "@/layout/size";
import type { Box, RoutedEdge } from "@/layout/types";
import { crossingCount, flatten } from "@/quality/geometry";
import type { Theme } from "@/theme/contract";

import theme from "../themes/paper/theme.json";

const T = theme as unknown as Theme;
const R = T.metric.edge.hop;

/**
 * A hop where two lines cross (#1216).
 *
 * The paths are written here as the router writes them, so each case is the crossing it names and
 * nothing the router decided. The last block goes through the two callers.
 */

const edge = (id: string, d: string, extra: Partial<RoutedEdge> = {}): RoutedEdge => ({
  id,
  d,
  dash: false,
  quiet: false,
  danger: false,
  ...extra,
});

const across = edge("across", "M0,100 L200,100");
const down = edge("down", "M100,0 L100,200");

const hop = (edges: RoutedEdge[], input: Partial<Parameters<typeof withHops>[1]> = {}) =>
  withHops(edges, { labels: {}, metric: T.metric, ...input });

/** The arcs in a path that was straight before: the only cubics in it, two to a hop. */
const arcs = (e: RoutedEdge) => piecesOf(e.d).filter((p) => p.length === 4).length / 2;

/** The top of each arc, which is the joint of its two halves. */
const tops = (e: RoutedEdge) =>
  piecesOf(e.d)
    .filter((p) => p.length === 4)
    .flatMap((p, i) => (i % 2 === 0 ? [p[3]!] : []));

const link = (from: string, to: string): BoardLink => ({
  id: `${from}-${to}`,
  fence: "links",
  from: { item: from },
  to: { item: to },
  dash: false,
  head: "chevron",
  tail: "none",
  line: 1,
});

describe("where a hop is drawn", () => {
  it("draws one at a right angle, on the later line, and leaves the earlier one alone", () => {
    const [a, b] = hop([across, down]);
    expect(a).toBe(across);
    expect(b!.d).toBe("M100,0 L100,91 C105,91 109,95 109,100 C109,105 105,109 100,109 L100,200");
    /* The other way round it is the other line, which is what "later" means. */
    const [c, d] = hop([down, across]);
    expect(c).toBe(down);
    expect(tops(d!)).toEqual([{ x: 100, y: 100 - R }]);
  });

  it("stands above a line across and right of a line down, whichever way the arrow points", () => {
    expect(tops(hop([down, edge("e", "M200,100 L0,100")])[1]!)).toEqual([{ x: 100, y: 100 - R }]);
    expect(tops(hop([across, edge("e", "M100,200 L100,0")])[1]!)).toEqual([{ x: 100 + R, y: 100 }]);
  });

  it("hops each of several lines it crosses", () => {
    const [, , , last] = hop([down, edge("b", "M60,0 L60,200"), edge("c", "M150,0 L150,200"), across]);
    expect(tops(last!).map((p) => p.x)).toEqual([60, 100, 150]);
  });

  it("hops on a curve, and the rest of the curve is the one it was", () => {
    const curve = edge("curve", "M0,0 C80,0 120,200 200,200");
    const [, b] = hop([across, curve]);
    expect(piecesOf(b!.d)).toHaveLength(4);
    /* Every joint of the new path that is not an arc's top is on the old curve. */
    const old = flatten(curve.d, 400).map((s) => s.b);
    const off = (p: { x: number; y: number }) => Math.min(...old.map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
    const [first, , , rest] = piecesOf(b!.d);
    expect(off(first![3]!)).toBeLessThan(0.5);
    expect(off(rest![0]!)).toBeLessThan(0.5);
    expect(rest![3]).toEqual({ x: 200, y: 200 });
    /* And it still crosses the other line once: the arc goes over it, not round it. */
    expect(crossingCount(flatten(across.d), flatten(b!.d))).toBe(1);
  });

  it("hops on the straight run of a line with a corner", () => {
    const [, b] = hop([down, edge("bent", "M0,100 L176,100 Q200,100 200,124 L200,200")]);
    expect(tops(b!)).toEqual([{ x: 100, y: 100 - R }]);
    expect(b!.d).toContain("Q200,100 200,124");
  });
});

describe("where a crossing stays plain", () => {
  const plain = (edges: RoutedEdge[], input?: Parameters<typeof hop>[1]) =>
    expect(hop(edges, input).map((e) => e.d)).toEqual(edges.map((e) => e.d));

  it("two lines that do not cross", () => plain([across, edge("e", "M0,120 L200,120")]));

  it("two lines that meet at less than about 20 degrees", () => {
    const at = (deg: number) => {
      const dy = 100 * Math.tan((deg * Math.PI) / 180);
      return edge("e", `M0,${100 - dy} L200,${100 + dy}`);
    };
    plain([across, at(19)]);
    expect(arcs(hop([across, at(21)])[1]!)).toBe(1);
  });

  it("within a hop's width of an end of either line", () => {
    const short = (y: number) => edge("e", `M100,${y} L100,200`);
    plain([across, short(100 - R * 2 + 1)]);
    plain([short(100 - R * 2 + 1), across]);
    expect(arcs(hop([across, short(100 - R * 2 - 1)])[1]!)).toBe(1);
  });

  it("within a hop's width of a label, or of anything else to keep clear of", () => {
    const words = (x: number): RoutedEdge => ({
      ...across,
      label: { x, y: 100, text: "reads", anchor: "start", surface: "paper" },
    });
    const labels = { across: { w: 30, h: 12 } };
    plain([words(100 + R * 2 - 1), down], { labels });
    expect(arcs(hop([words(100 + R * 2 + 1), down], { labels })[1]!)).toBe(1);
    plain([across, down], { clear: [{ x: 80, y: 80, w: 40, h: 40 }] });
  });

  it("within a hop's width of another hop, on this line or on another", () => {
    const beside = edge("b", `M${100 + R * 2 - 1},0 L${100 + R * 2 - 1},200`);
    expect(tops(hop([down, beside, across])[2]!)).toHaveLength(1);
    /* Three lines through one point: one hop, on the second. */
    const [, second, third] = hop([across, down, edge("c", "M0,0 L200,200")]);
    expect(arcs(second!)).toBe(1);
    expect(arcs(third!)).toBe(0);
  });

  it("on a corner, where the line turns under the arc", () => {
    plain([edge("e", "M80,80 L140,140"), edge("bent", "M0,100 L84,100 Q100,100 100,116 L100,200")]);
  });
});

describe("the links between items", () => {
  const route = (boxes: Record<string, Box>, links = [link("w", "e"), link("n", "s")]) =>
    routeLinks({ links, boxes: new Map(Object.entries(boxes)), nodeBoxes: new Map(), metric: T.metric });

  /* A cross: west to east, then north to south. */
  const CROSS = {
    w: { x: 0, y: 360, w: 80, h: 80 },
    e: { x: 720, y: 360, w: 80, h: 80 },
    n: { x: 360, y: 0, w: 80, h: 80 },
    s: { x: 360, y: 720, w: 80, h: 80 },
  };
  const hops = (r: ReturnType<typeof route>) => r.edges.map((e) => (piecesOf(e.d).length - 1) / 3);

  it("hops once at a right angle, on the later link", () => {
    expect(hops(route(CROSS))).toEqual([0, 1]);
  });

  it("puts the hop where the lines cross now, and takes it off when they no longer do", () => {
    const joint = (r: ReturnType<typeof route>) => piecesOf(r.edges[1]!.d)[1]![3]!.y + r.origin.y;
    const moved = route({ ...CROSS, w: { ...CROSS.w, y: 260 }, e: { ...CROSS.e, y: 260 } });
    expect(joint(route(CROSS)) - joint(moved)).toBeCloseTo(100, 0);
    expect(hops(route({ ...CROSS, w: { ...CROSS.w, y: 900 }, e: { ...CROSS.e, y: 900 } }))).toEqual([0, 0]);
  });
});

/**
 * The board the shape was judged on: nine boxes in three columns and the curves between them, which
 * cross on a slant. A hop there has to be a half-circle standing on the line, and the line on both sides
 * of it the curve the router drew.
 */
describe("a hop on a routed curve", () => {
  const src = fs.readFileSync(path.resolve(__dirname, "../boards/local/reference/crossings.board.md"), "utf8");
  const boxes = new Map(
    [...src.matchAll(/\{#(\w+) x=(\d+) y=(\d+)\}/g)].map((m) => [m[1]!, { x: Number(m[2]), y: Number(m[3]), w: 170, h: 76 }]),
  );
  const links = [...src.matchAll(/^(\w+) --> (\w+)$/gm)].map((m) => link(m[1]!, m[2]!));
  const routed = (hop: number) =>
    routeLinks({ links, boxes, nodeBoxes: new Map(), metric: { ...T.metric, edge: { ...T.metric.edge, hop } } }).edges;
  /* No line is long enough for a hop this wide, so these are the router's own curves. */
  const plain = routed(10_000);

  const sub = (p: Point, q: Point): Point => ({ x: p.x - q.x, y: p.y - q.y });
  const size = (p: Point) => Math.hypot(p.x, p.y);
  const degrees = (p: Point, q: Point) => (Math.acos((p.x * q.x + p.y * q.y) / size(p) / size(q)) * 180) / Math.PI;

  /** Each hop: where it leaves the line and comes back, its top, and the way the line runs on each side. */
  const hops = routed(R).flatMap((e, i) => {
    const ps = piecesOf(e.d);
    const old = piecesOf(plain[i]!.d)[0]!;
    return ps.flatMap((p, k) =>
      k % 3 === 1
        ? [
            {
              old,
              a: p[0]!,
              top: p[3]!,
              b: ps[k + 1]![3]!,
              before: sub(ps[k - 1]![3]!, ps[k - 1]![2]!),
              after: sub(ps[k + 2]![1]!, ps[k + 2]![0]!),
            },
          ]
        : [],
    );
  });

  /** The nearest point of a curve, and the way the curve runs there. */
  const nearest = (curve: Point[], p: Point) => {
    let best = { off: Infinity, along: { x: 0, y: 0 } };
    const n = 4000;
    for (let i = 1; i < n; i++) {
      const off = size(sub(pieceAt(curve, i / n), p));
      if (off < best.off) best = { off, along: sub(pieceAt(curve, (i + 1) / n), pieceAt(curve, (i - 1) / n)) };
    }
    return best;
  };

  it("is drawn at every crossing of the board", () => expect(hops).toHaveLength(12));

  it("leaves the line and comes back to it on the curve the router drew", () => {
    for (const h of hops) for (const p of [h.a, h.b]) expect(nearest(h.old, p).off).toBeLessThan(0.15);
  });

  it("keeps the line on both sides running the way that curve runs there", () => {
    for (const h of hops) {
      expect(degrees(h.before, nearest(h.old, h.a).along)).toBeLessThan(1);
      expect(degrees(h.after, nearest(h.old, h.b).along)).toBeLessThan(1);
      /* And straight across the gap: neither side is stepped sideways from the other. */
      expect(degrees(h.before, sub(h.b, h.a))).toBeLessThan(6);
      expect(degrees(h.after, sub(h.b, h.a))).toBeLessThan(6);
    }
  });

  it("is a half-circle on the chord between them", () => {
    for (const h of hops) {
      const middle = { x: (h.a.x + h.b.x) / 2, y: (h.a.y + h.b.y) / 2 };
      expect(Math.abs(size(sub(h.b, h.a)) - R * 2)).toBeLessThan(0.3);
      expect(Math.abs(size(sub(h.top, middle)) - R)).toBeLessThan(0.15);
      expect(Math.abs(degrees(sub(h.top, middle), sub(h.b, h.a)) - 90)).toBeLessThan(1);
    }
  });
});

describe("a fixed layout", () => {
  const lay = (type: string, src: string, layout?: "fixed") => {
    const g = parseDiagram(type, src, undefined, undefined, layout)!;
    return layoutGraph(g, sizeGraph(g, T), sizeLabels(g, T), T.metric);
  };
  const hops = (p: { edges: RoutedEdge[] }) => p.edges.map((e) => (piecesOf(e.d).length - 1) / 3);
  const cross = (kind: string) =>
    `box w "W" x=0 y=200 w=80 h=80
box e "E" x=480 y=200 w=80 h=80
box n "N" x=240 y=0 w=80 h=80
box s "S" x=240 y=400 w=80 h=80
w --> e
n --> s`.replaceAll("box", kind);

  it("hops in a sketch", async () => {
    expect(hops(await lay("sketch", cross("box")))).toEqual([0, 1]);
  });

  it("hops in any fence whose cards the author placed", async () => {
    expect(hops(await lay("arch", cross("service"), "fixed"))).toEqual([0, 1]);
  });
});
