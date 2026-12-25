import type { AttrValue } from "@/board/attrs";
import type { PatchOp } from "@/board/patch";
import { resizeOfItem, type BoardItem } from "@/board/types";
import { replaceLine, setGeometry } from "@/dsl/restate";
import { union } from "@/layout/boardRoute";

import { boxesOf, fixedGraph, isSquareKind, loneShape, oneSideDecides, scaleFixed, type LaidOut } from "./build";
import { guidesToSvg, snapBox, type Box } from "./snap";

/**
 * What a resize handle means, with no pointer in it: `useEditor.resize`, `resizeGroup` and the text
 * of a link all ask `pullBox`, so there is one rule for all three (#1214).
 *
 * - **A side stretches one dimension.** The other is not touched, on the page or in the file.
 * - **A corner keeps the proportions**: both dimensions by one factor.
 * - **Shift on a corner frees it**: each dimension follows the pointer.
 *
 * The factor is the pointer's place along the box's own diagonal rather than the larger of the two
 * axes: that one jumps when the pointer crosses from one axis leading to the other, and pulling a
 * corner straight in along one of them would do nothing at all.
 */
interface Pull {
  /** The handle: `e` for a side, `se` for a corner. */
  dir: string;
  /** How far the pointer went, in the board's units. */
  by: { x: number; y: number };
  /** Shift is held: a corner stretches both dimensions. */
  free: boolean;
  /** This keeps its proportions on a side handle too: `keepsSquare`. */
  square?: boolean;
  /** The smallest the box may be. One that is smaller already holds its size instead of jumping to it. */
  least: { w: number; h: number };
  /** Where an edge asked for at `at` lands. */
  land: Land;
}

/** One edge on one axis: where it lands, whether a neighbour's edge took it, and the guide that says so. */
export type Land = (axis: "x" | "y", at: number) => { at: number; hit: boolean; svg: string };

/** `1` when the handle pulls the far edge of an axis (`e`, `s`), `-1` the near one, `0` when it pulls neither. */
const way = (dir: string, far: string, near: string): number => (dir.includes(far) ? 1 : dir.includes(near) ? -1 : 0);

/**
 * The box a pull asks for, and the guides that say why.
 *
 * `inner` is what is scaled, when that is less than the box: a drawing sits in its frame with a
 * padding that does not scale, so a factor read off the frame would not be the shape's own.
 */
export function pullBox(from: Box, inner: { w: number; h: number }, p: Pull): { box: Box; svg: string } {
  const px = way(p.dir, "e", "w");
  const py = way(p.dir, "s", "n");
  const least = { w: Math.min(p.least.w, from.w), h: Math.min(p.least.h, from.h) };
  /* The far side holds still, whichever way the size was come by. */
  const sized = (w: number, h: number): Box => ({
    x: px < 0 ? from.x + from.w - w : from.x,
    y: py < 0 ? from.y + from.h - h : from.y,
    w,
    h,
  });
  /** An axis pulled by `d`, as the edge it moves lands: the size's own change, not the edge's. */
  const landed: Landed = (axis, d) => {
    const [at, len, sign] = axis === "x" ? [from.x, from.w, px] : [from.y, from.h, py];
    if (sign === 0) return { d: 0, hit: false, svg: "" };
    const edge = sign > 0 ? at + len : at;
    const r = p.land(axis, edge + sign * d);
    return { d: sign * (r.at - edge), hit: r.hit, svg: r.svg };
  };

  const corner = px !== 0 && py !== 0;
  const together = corner ? !p.free : p.square;
  if (together && inner.w > 0 && inner.h > 0) {
    const { by, svg } = factorOf(inner, { x: px * p.by.x, y: py * p.by.y }, { x: px !== 0, y: py !== 0 }, landed);
    /* The floor is on the factor, so it is the same one for both. */
    const floor = Math.max((least.w - from.w) / inner.w, (least.h - from.h) / inner.h);
    const grew = Math.max(floor, by);
    return { box: sized(from.w + inner.w * grew, from.h + inner.h * grew), svg: grew === by ? svg : "" };
  }
  const x = landed("x", px * p.by.x);
  const y = landed("y", py * p.by.y);
  return { box: sized(Math.max(least.w, from.w + x.d), Math.max(least.h, from.h + y.d)), svg: x.svg + y.svg };
}

/** How much a size changes on one axis once the edge that was pulled has landed. */
type Landed = (axis: "x" | "y", d: number) => { d: number; hit: boolean; svg: string };

/**
 * How much longer both dimensions become, as a share of themselves: how far the pointer went along
 * the diagonal of what the handle pulls. One edge can then be put somewhere exactly, and the other
 * follows it: a neighbour's edge before the grid, the nearer of two, and on the grid the longer
 * side, whose step moves the other by less than one.
 */
function factorOf(
  inner: { w: number; h: number },
  out: { x: number; y: number },
  pulls: { x: boolean; y: boolean },
  landed: Landed,
): { by: number; svg: string } {
  const along = pulls.x ? inner.w : 0;
  const down = pulls.y ? inner.h : 0;
  const by = (out.x * along + out.y * down) / (along * along + down * down);
  const end = (axis: "x" | "y", size: number) => {
    const { d, hit, svg } = landed(axis, by * size);
    return { by: d / size, off: Math.abs(d / size - by), hit, svg, size };
  };
  const ends = [...(pulls.x ? [end("x", inner.w)] : []), ...(pulls.y ? [end("y", inner.h)] : [])];
  const near = ends.filter((e) => e.hit).sort((a, b) => a.off - b.off)[0];
  return near ?? ends.sort((a, b) => b.size - a.size)[0]!;
}

/**
 * How an edge lands while `box` is pulled: on a neighbour's edge within `threshold`, else on the
 * grid. It is offered to `snapBox` as a zero-sized box on that edge. `off` is alt held: the grid alone.
 */
export const landing =
  (box: Box, others: Box[], threshold: number, grid: number, off: boolean): Land =>
  (axis, at) => {
    const probe: Box = axis === "x" ? { x: at, y: box.y, w: 0, h: box.h } : { x: box.x, y: at, w: box.w, h: 0 };
    const sn = off ? null : snapBox(probe, others, threshold);
    const hit = axis === "x" ? sn?.x : sn?.y;
    if (!sn || hit === null || hit === undefined) return { at: Math.round(at / grid) * grid, hit: false, svg: "" };
    const guides = sn.guides.filter((q) => q.axis === axis && q.kind === "align");
    return { at: hit, hit: true, svg: guidesToSvg(guides, 0) };
  };

/**
 * Whether this item stays square on a **side** handle: one circle, triangle, pentagon, octagon or
 * star standing alone, while it is square. Being square wins over "a side stretches one dimension",
 * as it does in the grammar, where `circle c w=200` is 200 both ways. Shift on a corner is how one is
 * made an oval on purpose, and from then on its sides stretch it like anything else. In a drawing or
 * a group the axis wins: there a side makes the whole wider, and nothing in it may get taller.
 */
function keepsSquare(item: BoardItem, m: Member): boolean {
  const lone = loneShape(item);
  return lone !== null && isSquareKind(lone.kind) && m.inner !== undefined && Math.abs(m.inner.w - m.inner.h) < 1;
}

/**
 * Resizing a group as one thing: what the eight handles on a group's dashed box do to each member.
 * An item on its own is a group of one, so its handles write through here too.
 *
 * A group is a `group=` shared by fence lines and nothing else, so resizing one is resizing every
 * member **by the same factor, about the same corner**: the box around them goes from `g0` to
 * `g1`, and each member keeps its place in the arrangement — a stroke that touched the one beside
 * it still touches it, which is the whole of what somebody grouping a drawing wants from this.
 * What each member does to follow depends on what its own handles would have done, and there are
 * three answers:
 *
 * - **Its box scales** — a note, an image, a chart, a prompt card: the author's `w=`/`h=`, exactly
 *   what the item's own handles write. A note's text does not scale, it reflows; `h=` is a minimum
 *   and the note is as tall as its words need.
 * - **Its drawing scales** — a lone shape or pen stroke, a `sketch`, anything opened
 *   `layout=fixed`: the shapes' own sizes, as `loneShape`'s and `scaleFixed`'s branches of the
 *   single resize write them. The factor is applied to the **drawing**, not to the frame around it:
 *   a frame is the drawing plus a constant padding, and scaling the padding would slide every stroke
 *   in a grouped sketch a few pixels off the one it met — exactly the drawing this was asked for.
 * - **It slides** — a diagram ELK lays out, or one of the five house layouts: its box is the
 *   layout's answer and no factor can be written onto it (`aspect` refolds, it does not scale). It
 *   keeps its size and moves so that it holds the same place in the space around it: one against
 *   the left edge stays against it, one centred stays centred.
 */

/** How one member follows the group's box. */
type Follows = "box" | "drawing" | "slide";

export interface Member {
  id: string;
  /** The member's box on the board when the gesture began. */
  from: Box;
  follows: Follows;
  /**
   * For a drawing: where it sits inside the frame, and how big it is — read off the layout, so the
   * padding is whatever the renderer actually drew rather than a theme number restated here.
   */
  inner?: { left: number; top: number; w: number; h: number };
  /** For a drawing of several shapes: each one's size, which is what a factor may not shrink away. */
  parts?: readonly { w: number; h: number }[];
}

/** What each member follows with, decided once when the gesture begins and read on every move. */
export function memberOf(item: BoardItem, from: Box, laid: LaidOut | null): Member {
  const mode = resizeOfItem(item);
  if (mode !== "box") return { id: item.id, from, follows: "slide" };
  const lone = loneShape(item);
  const node = lone ? laid?.nodes[lone.id] : undefined;
  if (lone && node) {
    /* A bare frame is its one shape plus the same padding all round. */
    return {
      id: item.id,
      from,
      follows: "drawing",
      inner: { left: (from.w - node.w) / 2, top: (from.h - node.h) / 2, w: node.w, h: node.h },
    };
  }
  const content = laid && fixedGraph(item) ? boxesOf(laid) : null;
  if (laid && content && content.w > 0 && content.h > 0) {
    /* The padding is the same on three sides round what the layout drew; a header, if the author
       asked for one, is above. What it drew is the boxes and any line or label reaching past them
, so the boxes sit in from it by their corner — `size` says how big it was, and a
       page from before that field had no lines outside the boxes. */
    const drawn = laid.size ?? { w: content.x + content.w, h: content.y + content.h };
    const pad = (from.w - drawn.w) / 2;
    const head = from.h - drawn.h - pad;
    const inner = { left: pad + content.x, top: head + content.y, w: content.w, h: content.h };
    return { id: item.id, from, follows: "drawing", inner, parts: [...Object.values(laid.nodes), ...Object.values(laid.groups)] };
  }
  return { id: item.id, from, follows: "box" };
}

/** What a member draws: a drawing's shapes without the frame's padding, anything else its box. */
const contentOf = (m: Member): Box =>
  m.follows === "drawing" && m.inner
    ? { x: m.from.x + m.inner.left, y: m.from.y + m.inner.top, w: m.inner.w, h: m.inner.h }
    : m.from;

/**
 * The box the group is scaled about: the union of what its members **draw**, not of their frames.
 * A bare frame is padding nobody can see, so a stroke on the far side of a pull that was anchored
 * to its frame's corner still moved by the padding times the factor less one — the corner that
 * held still was eight pixels outside anything drawn. Anchored to the drawing, it does not move.
 */
export const groupOf = (members: readonly Member[]): Box => union(members.map(contentOf));

/** What an item's own handles pull, decided once when the gesture begins. */
interface Hold {
  /** The item as a group of one, when its handles mean what it draws and not its box. */
  member: Member | null;
  inner: Box;
  least: { w: number; h: number };
  square: boolean;
}

/** `item` is left out when its box is the layout's: that pull reads the frame and writes no size. */
export function holdOf(item: BoardItem | undefined, from: Box, laid: LaidOut | null, grid: number): Hold {
  const member = item ? memberOf(item, from, laid) : null;
  if (!item || member?.follows !== "drawing") {
    return { member: null, inner: from, least: { w: grid * 20, h: grid * 4 }, square: false };
  }
  const inner = contentOf(member);
  const least = minimum([member], inner, grid);
  return {
    member,
    inner,
    least: { w: least.w + from.w - inner.w, h: least.h + from.h - inner.h },
    square: keepsSquare(item, member),
  };
}

/**
 * The write for a drawing whose frame was pulled from `from` to `box`: what a group writes for such a
 * member. The padding round it is constant, so the frame's change is the drawing's.
 */
export function drawingOp(item: BoardItem, m: Member, from: Box, box: Box, laid: LaidOut | null, grid: number): PatchOp | null {
  const g0 = contentOf(m);
  /* The change is worked out first: an axis nobody pulled must come out exactly as it was. */
  const g1: Box = {
    x: g0.x + (box.x - from.x),
    y: g0.y + (box.y - from.y),
    w: g0.w + (box.w - from.w),
    h: g0.h + (box.h - from.h),
  };
  return memberOps(item, m, g0, g1, laid, grid);
}

/**
 * The write for an item whose own box was pulled from `from` to `box`, or none. `aspect` is a diagram
 * the layout sizes: it is given the shape to fold towards, and `w=` goes with it, since a frame width
 * left over from before would keep it in its old rectangle however the content folds.
 */
export function boxOp(id: string, from: Box, box: Box, aspect: boolean): PatchOp | null {
  const attrs: Record<string, AttrValue | null> = {};
  if (box.w !== from.w) {
    if (aspect) attrs.aspect = Math.round((box.w / Math.max(1, box.h)) * 100) / 100;
    attrs.w = aspect ? null : Math.round(box.w);
  }
  if (!aspect && box.h !== from.h) attrs.h = Math.round(box.h);
  /* A height is only meaningful with a position to hang it on: an unpinned item that is resized is
     pinned where it flows, so the box stays the box. */
  if (attrs.h !== undefined || box.x !== from.x || box.y !== from.y) {
    attrs.x = Math.round(box.x);
    attrs.y = Math.round(box.y);
  }
  return Object.keys(attrs).length === 0 ? null : { id, attrs };
}

/** What the page shows of a write until the file comes back: the place and the box it spells, and no size a layout answers. */
export function shownOf(op: PatchOp): Partial<Box> {
  const attrs = "attrs" in op ? (op.attrs ?? {}) : {};
  const shown: Partial<Box> = {};
  for (const k of ["x", "y", "w", "h"] as const) {
    const v = attrs[k];
    if (typeof v === "number") shown[k] = v;
  }
  return shown;
}

/** Where the dashed box goes: around every member's frame as `place` puts it — what `App` draws from the places after. */
export const framesOf = (members: readonly Member[], g0: Box, g1: Box): Box => union(members.map((m) => place(m, g0, g1)));

/**
 * The smallest the group's box may be pulled to, per axis.
 *
 * **The clamp is on the factor, never on a member** — `scaleFixed`'s rule, one level up: flooring
 * one member at a minimum while the rest keep shrinking is the arrangement quietly changing shape.
 * So no factor is ever small enough to take any member that scales under one grid step (a stroke
 * already that thin, a flat line's degenerate axis, is left out of the question: it has nothing to
 * lose), and a sliding member — whose size cannot follow — is never wider than the box around it.
 */
export function minimum(members: readonly Member[], g0: Box, grid: number): { w: number; h: number } {
  let fx = 0;
  let fy = 0;
  let w = grid * 4;
  let h = grid * 4;
  for (const m of members) {
    if (m.follows === "slide") {
      w = Math.max(w, m.from.w);
      h = Math.max(h, m.from.h);
      continue;
    }
    for (const part of m.parts ?? [m.inner ?? m.from]) {
      if (part.w > grid) fx = Math.max(fx, grid / part.w);
      if (part.h > grid) fy = Math.max(fy, grid / part.h);
    }
  }
  return { w: Math.max(w, g0.w * fx), h: Math.max(h, g0.h * fy) };
}

/** Along one axis: where something `len` long at `p` goes when the span `a0`+`l0` becomes `a1`+`l1`, keeping its size. */
const slack = (p: number, len: number, a0: number, l0: number, a1: number, l1: number): number =>
  l0 > len ? a1 + ((p - a0) * (l1 - len)) / (l0 - len) : a1 + (p - a0);

/** The factors the group was scaled by, per axis — `1` on an axis the handle did not pull. */
const factors = (g0: Box, g1: Box): { sx: number; sy: number } => ({
  sx: g0.w > 0 ? g1.w / g0.w : 1,
  sy: g0.h > 0 ? g1.h / g0.h : 1,
});

/** Where one member's frame goes when the group's box goes from `g0` to `g1`. */
export function place(m: Member, g0: Box, g1: Box): Box {
  const { sx, sy } = factors(g0, g1);
  const { from } = m;
  if (m.follows === "slide") {
    return {
      x: slack(from.x, from.w, g0.x, g0.w, g1.x, g1.w),
      y: slack(from.y, from.h, g0.y, g0.h, g1.y, g1.h),
      w: from.w,
      h: from.h,
    };
  }
  if (m.follows === "drawing" && m.inner) {
    const { left, top, w, h } = m.inner;
    /* The drawing's corner is what scales about the group's; the frame is put back around it. */
    return {
      x: g1.x + (from.x + left - g0.x) * sx - left,
      y: g1.y + (from.y + top - g0.y) * sy - top,
      w: from.w + w * (sx - 1),
      h: from.h + h * (sy - 1),
    };
  }
  return { x: g1.x + (from.x - g0.x) * sx, y: g1.y + (from.y - g0.y) * sy, w: from.w * sx, h: from.h * sy };
}

/**
 * What the drag paints on one member, so the preview is the answer rather than a guess at it: a box
 * is its new rectangle, a drawing is scaled in place about its corner — strokes and all, which only
 * lasts until the write lands and the layout draws it at its new size — and a slide is only moved.
 */
export function paintOf(m: Member, g0: Box, g1: Box): { x: number; y: number; w?: number; h?: number; sx?: number; sy?: number } {
  const at = place(m, g0, g1);
  if (m.follows === "box") return at;
  if (m.follows === "slide" || !m.inner) return { x: at.x, y: at.y };
  const { sx, sy } = factors(g0, g1);
  /* Scaled about the frame's corner, the padding scales with it, so the frame is put where the
     drawing lands less the scaled padding. */
  return { x: at.x + m.inner.left - m.inner.left * sx, y: at.y + m.inner.top - m.inner.top * sy, sx, sy };
}

/**
 * Every write the gesture makes: one op per member that changed, or none. The caller adds the pins
 * and commits them together, so one ctrl+Z puts the whole group back.
 *
 * `laid` is the member's own `data-dag-layout`, which a drawing's writers need to know where the
 * layout put each shape. A member whose drawing will not parse any more is written as a box — the
 * bar every writer here holds: never a body that does not parse.
 */
export function memberOps(item: BoardItem, m: Member, g0: Box, g1: Box, laid: LaidOut | null, grid: number): PatchOp | null {
  const { sx, sy } = factors(g0, g1);
  const at = place(m, g0, g1);
  const attrs: Record<string, AttrValue | null> = {};
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  /* A position is written whole or not at all: a height with no place to hang it is the case the
     single resize pins for, and a member half-placed is a member that moves on the next reflow. */
  if (x !== Math.round(m.from.x) || y !== Math.round(m.from.y)) {
    attrs.x = x;
    attrs.y = y;
  }
  let body: string | undefined;
  if (m.follows === "box") {
    if (sx !== 1) attrs.w = Math.max(grid, Math.round(at.w));
    if (sy !== 1) attrs.h = Math.max(grid, Math.round(at.h));
  } else if (m.follows === "drawing" && m.inner && laid) {
    const lone = loneShape(item);
    const fixed = lone ? null : fixedGraph(item);
    if (lone) {
      /* Only the axes that moved: a side pull that wrote the other one would freeze a shape's
         text-derived height for good — `scaleFixed`'s rule, for the one-shape case, and its
         exception: given one side, a circle is square and a figure's picture follows it, so a pull
         east written as `w=` alone came out taller as well. */
      const both = (sx !== 1 || sy !== 1) && oneSideDecides(lone.kind);
      /* What the axis pulled may shrink to; one nobody pulled is written as it is. */
      const side = (size: number, by: number) => (by === 1 ? size : Math.max(Math.min(grid, size), size * by));
      const geom = {
        ...(sx !== 1 || both ? { w: side(m.inner.w, sx) } : {}),
        ...(sy !== 1 || both ? { h: side(m.inner.h, sy) } : {}),
      };
      const line = item.body.split("\n")[lone.line - 1];
      if (line !== undefined && (geom.w !== undefined || geom.h !== undefined))
        body = replaceLine(item.body, lone.line, setGeometry(line, geom));
    } else if (fixed) {
      body = scaleFixed(fixed, laid, item.body, sx, sy, grid);
    }
    /* The frame hugs what it holds, so a fence box left over from before goes on the scaled axes —
       the single resize's rule, and for the same reason. */
    if (sx !== 1) attrs.w = null;
    if (sy !== 1) attrs.h = null;
    if (body === item.body) body = undefined;
  }
  /* Clearing a box the fence never had is no change, and a member with no change is no write. */
  for (const k of ["w", "h"] as const) if (attrs[k] === null && item[k] === undefined) delete attrs[k];
  if (body === undefined && Object.keys(attrs).length === 0) return null;
  return body === undefined ? { id: item.id, attrs } : { id: item.id, attrs, body };
}

/**
 * The size of a link's text with one of its handles pulled by `by` (#1170). It is centred on its
 * line, so the edge across goes the same way out, and the size changes by twice what the pointer
 * moved. Otherwise the rule is everything else's: `free` is Shift, on a corner.
 */
export function sizeOnLine(
  from: Box,
  dir: string,
  by: { x: number; y: number },
  grid: number,
  free: boolean,
): { w: number; h: number } {
  const px = way(dir, "e", "w");
  const py = way(dir, "s", "n");
  const { box } = pullBox({ x: 0, y: 0, w: from.w, h: from.h }, from, {
    dir: `${py ? "s" : ""}${px ? "e" : ""}`,
    by: { x: 2 * px * by.x, y: 2 * py * by.y },
    free,
    least: { w: grid * 8, h: grid * 4 },
    land: (_, at) => ({ at: Math.round(at / grid) * grid, hit: false, svg: "" }),
  });
  return { w: box.w, h: box.h };
}
