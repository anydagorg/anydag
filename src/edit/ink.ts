import { formatPoints, normalise, simplifyPoints, type InkPoint } from "@/dsl/ink";

/**
 * The pen's release: raw pointer samples in, one `sketch` statement out.
 *
 * This is the meaning of the gesture with no pointer in it — the same split every other drag in
 * `src/edit/` follows, so it can be tested without a browser. `useEditor`'s `onInk` collects the
 * samples through `Viewport` and hands them here; what comes back is exactly what one commit
 * inserts.
 *
 * Two numbers and a path, on purpose. The item's `x=`/`y=` carry where the stroke sits; the points
 * carry what the stroke *is*, normalised so their minimum is `0,0` — the whole point of the data
 * shape is that moving a stroke rewrites two numbers and never the path. The two are different
 * facts about one drawing, and only one of them is a position.
 *
 * **The stroke lands exactly under the pen, so its origin is not snapped.** Every other item's
 * origin goes to the grid, but an item placed by a click has no position a person can see before
 * it lands; a stroke does — the preview line was drawn on the glass — and snapping the origin
 * while the path stays put moved the finished stroke up to half a grid step from where it was
 * drawn. And the origin is the *item's*, not the drawing's: a bare `sketch` draws its body
 * `frame.barePad` inside its box, so the item goes that far up and left of the stroke's corner.
 * Leaving that out put every stroke one pad right of and below the pen.
 */

/**
 * How far a sample may sit from the chord its neighbours make and still be dropped, in *screen*
 * pixels.
 *
 * 3, because it is below what a hand draws on purpose and above what a pointer reports by
 * accident: the jitter between two samples is a screen pixel or two, and a deliberate change of
 * direction almost never is. The caller divides it by the zoom before it reaches
 * `simplifyPoints` — the points are board units, so an epsilon that reads well on the glass
 * destroys a stroke drawn zoomed out and barely touches one drawn zoomed in.
 */
const EPSILON = 3;

/** What one stroke becomes: the fence attributes and the body, nothing else. */
export interface InkStatement {
  attrs: { x: number; y: number };
  body: string;
}

/**
 * Reduce, bound and place a stroke — or refuse it.
 *
 * `inset` is how far inside its item a bare `sketch` draws its body (`theme.metric.frame.barePad`):
 * the item's origin is that far up and left of the stroke's own corner.
 *
 * `null` when the release is not a stroke. Two gates, for the two ways a release can be nothing:
 * fewer than two distinct samples (a stray click with the pen up), and a list that degenerates to
 * a single point once the whole numbers the grammar holds are rounded — two samples half a pixel
 * apart are one click counted twice, not a line. Two distinct *whole* points is the whole test:
 * their bounds cannot then be degenerate, and a flat or vertical stroke is a real stroke.
 */
export function inkStatement(raw: InkPoint[], zoom: number, inset: number, id: string): InkStatement | null {
  /* Duplicate samples happen at a still pointer between moves; one copy each is all the shape needs. */
  const distinct: InkPoint[] = [];
  for (const p of raw) {
    const last = distinct[distinct.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) distinct.push(p);
  }
  if (distinct.length < 2) return null;

  /* Epsilon is a screen measure; the points it meets are board units. */
  const simplified = simplifyPoints(distinct, EPSILON / Math.max(zoom, 0.0001));
  /* Rounded where they are, before the shift: the corner is then a whole number too, and the path
     and the position together put every point within half a unit of where the pen was. Rounding
     the shifted path and the corner apart could drift a whole unit. */
  const whole: InkPoint[] = [];
  for (const p of simplified) {
    const q = { x: Math.round(p.x), y: Math.round(p.y) };
    const last = whole[whole.length - 1];
    if (!last || last.x !== q.x || last.y !== q.y) whole.push(q);
  }
  if (whole.length < 2) return null;
  /* The position moves to `x=`/`y=`; the path starts at its own 0,0. */
  const { pts, dx, dy } = normalise(whole);

  return {
    attrs: { x: dx - inset, y: dy - inset },
    body: `ink ${id} pts="${formatPoints(pts)}"`,
  };
}
