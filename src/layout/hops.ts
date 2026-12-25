import type { ThemeMetric } from "@/theme/contract";

import { pieceAt, pieceBetween, piecesOf, r1, writePiece, type Piece, type Point } from "./path";
import { labelBox } from "./route";
import type { Box, RoutedEdge } from "./types";

/**
 * A hop where two lines cross (#1216).
 *
 * Two lines drawn straight through each other do not say which one goes on where, and at a shallow
 * angle a crossing reads as two lines that bend. So the one drawn later steps over the earlier one in
 * a small arc, the way a wiring diagram draws it. It is drawing only: nothing about it is in the file.
 *
 * It is worked out here from the routed paths, after the router is done, so it knows nothing about
 * cards or sides and the router knows nothing about it. The answer is the same edges with a longer
 * `d`, in the same `M L C Q` every reader of a path already takes, so the hit stroke, the frame's
 * reach and the export follow it with nothing added to any of them.
 *
 * **A hop is drawn only where one can sit**, and a crossing anywhere else stays a plain one:
 *
 * - not within a hop's width of either line's end, where it would run into a card or an arrowhead;
 * - not within a hop's width of a label, or of another hop — three lines through one point are one
 *   hop, and a line crossing a bundle of close ones hops where it has the room;
 * - not where the two lines meet at less than `SHALLOW`: the line underneath would run along inside
 *   the arc rather than through it;
 * - not where the hopping line turns by more than that under the arc, which is a bend's corner or the
 *   tight end of a curve.
 *
 * Only the lines an author placed get one: the links between items and the edges of a fixed layout.
 * A diagram ELK lays out is its own drawing and is left alone.
 */

/** The least angle between two lines, and the most a line may turn under its own hop: 20 degrees. */
const SHALLOW = Math.PI / 9;

/** How many straight steps a curve is read in. A corner is `metric.edge.corner` long and needs few. */
const STEPS = { line: 1, corner: 6, curve: 32 };

/** A quarter of an ellipse as a cubic: how far along its tangents the control points sit. */
const QUARTER = 0.5523;

/** One straight step of a line: which piece it is on, from where to where, and how far along it starts. */
interface Step {
  line: Line;
  a: Point;
  b: Point;
  piece: number;
  t0: number;
  t1: number;
  from: number;
  length: number;
}

interface Line {
  pieces: Piece[];
  steps: Step[];
  length: number;
}

/** A crossing, by how far along the hopping line it is. */
interface Crossing {
  at: Point;
  along: number;
}

function read(d: string): Line {
  const line: Line = { pieces: piecesOf(d), steps: [], length: 0 };
  line.pieces.forEach((points, piece) => {
    const n = points.length === 2 ? STEPS.line : points.length === 3 ? STEPS.corner : STEPS.curve;
    let a = points[0]!;
    for (let i = 1; i <= n; i++) {
      const b = i === n ? points[points.length - 1]! : pieceAt(points, i / n);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length === 0) continue;
      line.steps.push({ line, a, b, piece, t0: (i - 1) / n, t1: i / n, from: line.length, length });
      line.length += length;
      a = b;
    }
  });
  return line;
}

/**
 * Things filed by the squares of the paper they touch, so a crossing is looked for among the lines that
 * pass nearby rather than among all of them: this runs again on every frame of a drag.
 */
class Squares<T> {
  private readonly held = new Map<number, { what: T; asked: number }[]>();
  private asked = 0;
  constructor(private readonly size: number) {}

  private each(a: Point, b: Point, by: number, visit: (key: number) => void): void {
    const x1 = Math.floor((Math.max(a.x, b.x) + by) / this.size);
    const y1 = Math.floor((Math.max(a.y, b.y) + by) / this.size);
    for (let x = Math.floor((Math.min(a.x, b.x) - by) / this.size); x <= x1; x++)
      for (let y = Math.floor((Math.min(a.y, b.y) - by) / this.size); y <= y1; y++) visit(x * 0x100000 + y);
  }

  add(a: Point, b: Point, what: T): void {
    const entry = { what, asked: 0 };
    this.each(a, b, 0, (key) => {
      const here = this.held.get(key);
      if (here) here.push(entry);
      else this.held.set(key, [entry]);
    });
  }

  /** Everything filed within `by` of the box from `a` to `b`, once each, and some of what is just outside. */
  near(a: Point, b: Point, by = 0): T[] {
    const out: T[] = [];
    this.asked++;
    this.each(a, b, by, (key) => {
      for (const entry of this.held.get(key) ?? []) {
        if (entry.asked === this.asked) continue;
        entry.asked = this.asked;
        out.push(entry.what);
      }
    });
    return out;
  }
}

/** Whether two directions are at least `SHALLOW` apart, whichever way along its line each one runs. */
function steep(ux: number, uy: number, vx: number, vy: number): boolean {
  return Math.abs(ux * vy - uy * vx) >= Math.sin(SHALLOW) * Math.hypot(ux, uy) * Math.hypot(vx, vy);
}

/** Where a line crosses the ones already filed, far enough from the ends of both and steeply enough to hop. */
function crossings(over: Line, earlier: Squares<Step>, width: number): Crossing[] {
  const out: Crossing[] = [];
  const clearOfEnds = (line: Line, along: number) => along >= width && line.length - along >= width;
  for (const p of over.steps) {
    const ux = p.b.x - p.a.x;
    const uy = p.b.y - p.a.y;
    for (const q of earlier.near(p.a, p.b)) {
      const vx = q.b.x - q.a.x;
      const vy = q.b.y - q.a.y;
      const turn = ux * vy - uy * vx;
      if (turn === 0) continue;
      const wx = q.a.x - p.a.x;
      const wy = q.a.y - p.a.y;
      const s = (wx * vy - wy * vx) / turn;
      const t = (wx * uy - wy * ux) / turn;
      /* Half open, so a crossing on the joint of two steps is one crossing and not two or none. */
      if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
      const along = p.from + s * p.length;
      if (!clearOfEnds(over, along) || !clearOfEnds(q.line, q.from + t * q.length)) continue;
      if (steep(ux, uy, vx, vy)) out.push({ at: { x: p.a.x + ux * s, y: p.a.y + uy * s }, along });
    }
  }
  return out.sort((a, b) => a.along - b.along);
}

/** The step a distance along the line falls on. */
const stepAt = (line: Line, along: number): Step =>
  line.steps.find((s) => along <= s.from + s.length) ?? line.steps[line.steps.length - 1]!;

/** Which piece a distance along the line falls on, and where on it. */
function placeAt(line: Line, along: number): { piece: number; t: number; at: Point } {
  const s = stepAt(line, along);
  const t = s.t0 + ((along - s.from) / s.length) * (s.t1 - s.t0);
  return { piece: s.piece, t, at: pieceAt(line.pieces[s.piece]!, t) };
}

/** Whether the line runs near enough straight from `from` to `to` for an arc to stand on it. */
function straight(line: Line, from: number, to: number): boolean {
  const a = placeAt(line, from).at;
  const b = placeAt(line, to).at;
  const x = b.x - a.x;
  const y = b.y - a.y;
  return line.steps.every((s) => {
    if (s.from + s.length <= from || s.from >= to) return true;
    const ux = s.b.x - s.a.x;
    const uy = s.b.y - s.a.y;
    return ux * x + uy * y > 0 && !steep(ux, uy, x, y);
  });
}

/**
 * Half an ellipse from `a` to `b`, standing `height` off the line: above a line that runs across and
 * right of one that runs down, whichever way its arrow points. That is the side `labelFor` puts a label
 * on, and it means two lines in one direction hop the same way.
 */
function arc(a: Point, b: Point, height: number): Piece[] {
  const half = { x: (b.x - a.x) / 2, y: (b.y - a.y) / 2 };
  const long = Math.hypot(half.x, half.y);
  const across = Math.abs(half.x) >= Math.abs(half.y);
  const side = (across ? half.x : half.y) > 0 ? 1 : -1;
  const up = { x: (side * half.y * height) / long, y: (-side * half.x * height) / long };
  const top = { x: a.x + half.x + up.x, y: a.y + half.y + up.y };
  const rise = (p: Point): Point => ({ x: p.x + up.x * QUARTER, y: p.y + up.y * QUARTER });
  const run = (sign: 1 | -1): Point => ({ x: top.x + sign * half.x * QUARTER, y: top.y + sign * half.y * QUARTER });
  return [
    [a, rise(a), run(-1), top],
    [top, run(1), rise(b), b],
  ];
}

/** The line's path with an arc in place of the stretch around each distance in `hops`, in order. */
function redraw(line: Line, hops: readonly number[], radius: number): string {
  const start = line.pieces[0]![0]!;
  const out: string[] = [`M${r1(start.x)},${r1(start.y)}`];
  let pen = { piece: 0, t: 0 };
  const run = (to: { piece: number; t: number }) => {
    for (let i = pen.piece; i <= to.piece; i++) {
      const t0 = i === pen.piece ? pen.t : 0;
      const t1 = i === to.piece ? to.t : 1;
      if (t1 > t0) out.push(writePiece(pieceBetween(line.pieces[i]!, t0, t1)));
    }
    pen = to;
  };
  for (const along of hops) {
    const from = placeAt(line, along - radius);
    const to = placeAt(line, along + radius);
    run(from);
    out.push(...arc(from.at, to.at, radius).map(writePiece));
    pen = to;
  }
  run({ piece: line.pieces.length - 1, t: 1 });
  return out.join(" ");
}

const near = (p: Point, b: Box, by: number) =>
  Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h)) < by;

/**
 * The edges with every hop drawn into the later line of each crossing. Drawing order is array order.
 *
 * `labels` is what each label measured, by edge, as every layout takes it; `clear` is anything else
 * standing on a line that a hop must keep off, which is the text cards links carry.
 */
export function withHops(
  edges: RoutedEdge[],
  {
    labels,
    clear = [],
    metric,
  }: { labels: Record<string, { w: number; h: number }>; clear?: readonly Box[]; metric: ThemeMetric },
): RoutedEdge[] {
  if (edges.length < 2) return edges;
  const radius = metric.edge.hop;
  const width = radius * 2;
  const words = [...clear, ...edges.flatMap((e) => (e.label && labels[e.id] ? [labelBox(e.label, labels[e.id]!)] : []))];
  const earlier = new Squares<Step>(metric.edge.reach.min);
  const drawn = new Squares<Point>(width);

  return edges.map((e) => {
    const line = read(e.d);
    const hops: number[] = [];
    for (const { at, along } of crossings(line, earlier, width)) {
      if (drawn.near(at, at, width).some((p) => Math.hypot(p.x - at.x, p.y - at.y) < width)) continue;
      if (words.some((b) => near(at, b, width))) continue;
      if (!straight(line, along - radius, along + radius)) continue;
      drawn.add(at, at, at);
      hops.push(along);
    }
    for (const s of line.steps) earlier.add(s.a, s.b, s);
    return hops.length === 0 ? e : { ...e, d: redraw(line, hops, radius) };
  });
}
