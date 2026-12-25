/**
 * The path an edge is drawn as, read back as the curves it is made of.
 *
 * A `RoutedEdge` keeps the string the browser wants. Two readers in this layer need the geometry
 * again — `routeReach`, for how far a line goes, and `hops.ts`, for where two of them cross — and the
 * grammar they read is the router's own and closed: absolute `M`, `L`, `C` and `Q`, one subpath, every
 * coordinate rounded to a tenth. `src/quality/geometry.ts` reads it too and shares nothing with this,
 * because a scorer built on the layout's own arithmetic would score the layout by its own mistakes.
 */

export type Point = { x: number; y: number };

/** One command of the path as a Bézier's control points: two for a line, three for `Q`, four for `C`. */
export type Piece = Point[];

export const r1 = (n: number) => Math.round(n * 10) / 10;

const COMMAND = ["", "", "L", "Q", "C"] as const;

/** The path as pieces, each starting where the one before it stopped. */
export function piecesOf(d: string): Piece[] {
  const out: Piece[] = [];
  let cur: Point = { x: 0, y: 0 };
  for (const m of d.matchAll(/([MLCQ])([^MLCQ]*)/g)) {
    const n = m[2]!
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    const piece = [cur];
    for (let i = 0; i + 1 < n.length; i += 2) piece.push({ x: n[i]!, y: n[i + 1]! });
    cur = piece[piece.length - 1]!;
    if (m[1] !== "M") out.push(piece);
  }
  return out;
}

const between = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Cut a piece in two at `t`: de Casteljau, which is the same arithmetic for a line, a `Q` and a `C`. */
function cut(piece: Piece, t: number): [Piece, Piece] {
  const left: Piece = [];
  const right: Piece = [];
  for (let row = piece; row.length > 0; row = row.slice(1).map((p, i) => between(row[i]!, p, t))) {
    left.push(row[0]!);
    right.unshift(row[row.length - 1]!);
  }
  return [left, right];
}

/** The point at `t` along a piece. */
export function pieceAt(piece: Piece, t: number): Point {
  let row = piece;
  while (row.length > 1) row = row.slice(1).map((p, i) => between(row[i]!, p, t));
  return row[0]!;
}

/** The part of a piece from `t0` to `t1`. */
export function pieceBetween(piece: Piece, t0: number, t1: number): Piece {
  const head = t1 < 1 ? cut(piece, t1)[0] : piece;
  return t0 > 0 ? cut(head, t0 / t1)[1] : head;
}

/** A piece as the command that draws it from where the pen already is. */
export const writePiece = (piece: Piece): string =>
  `${COMMAND[piece.length]}${piece
    .slice(1)
    .map((p) => `${r1(p.x)},${r1(p.y)}`)
    .join(" ")}`;
