import { Fragment, useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

import { linkTexts } from "@/board/flow";
import type { BoardLink } from "@/board/types";
import { placeLinkTexts, routeLinks, withGroupBoxes } from "@/layout/boardRoute";
import { sizeLabels } from "@/layout/size";
import type { Box, InnerBox } from "@/layout/types";
import type { Theme } from "@/theme/contract";

import { Edges } from "./Edges";

/**
 * The links between items, drawn on the paper.
 *
 * One layer for the whole board rather than one per link, emitted *after* the items so DOM order
 * alone puts the lines over the cards — the opposite of how `Edges` stacks inside a diagram, and
 * still no `z-index` anywhere. A frame paints an opaque `paper` background, so underneath it a link
 * that ends on a card *inside* a diagram was drawn and then covered, and appeared to stop dead at
 * an edge nobody can see. Over the top is safe here in a way it would not be inside a diagram: the
 * board router has every item as an obstacle, so a link never crosses a card it has no business
 * with, and the only thing it draws over is the padding of a frame it was asked to enter.
 *
 * It is positioned rather than full-bleed. `routeLinks` returns its coordinates relative to an
 * origin it chose, and this moves the layer there; a `viewBox` cannot start at a negative number
 * without arithmetic somewhere, and the board is infinite in all four directions.
 *
 * **It follows a drag, and it is the one layer allowed to do that in React.** Everywhere else a
 * gesture paints `transform` and nothing reaches React until the pointer lifts, because `Item` is
 * memoised and re-rendering every item on the board sixty times a second is what that rule exists
 * to prevent. This tree is a handful of paths, so the drag publishes the boxes it is moving on
 * `dag:links-preview` and the routing is simply done again. A line left hanging off a card that has
 * moved is worse than the frames it costs.
 */

/** What a drag publishes while it is in flight: where the moving items are now, or nothing. */
export interface LinkPreview {
  moves: Map<string, { x: number; y: number }> | null;
}

/**
 * What bending a line publishes while the handle is held: the point it is being pulled through.
 *
 * Its own event rather than a second field on `LinkPreview`, because the two gestures clear
 * independently — an item drag ends with `moves: null` and would take a standing bend with it.
 * One event, one thing it says.
 */
export interface BendPreview {
  id: string;
  at: { x: number; y: number } | null;
}

export function BoardEdges({
  links,
  boxes,
  nodeBoxes,
  solo,
  groups,
  theme,
  onPick,
  picked,
  onBend,
  onLoose,
  onWrite,
  drawText,
}: {
  links: BoardLink[];
  boxes: Map<string, Box>;
  nodeBoxes: Map<string, Record<string, InnerBox>>;
  /** Items that are one node, and which: a link naming the item lands on it. See `routeLinks`. */
  solo?: ReadonlyMap<string, string>;
  /**
   * Board-level groups on this page: the name, and the items that carry it.
   *
   * The *members* rather than a finished box, because the union has to be taken from `live` — a
   * group being dragged publishes its members' moving boxes on `dag:links-preview` like anything
   * else, and a union computed one layer up from `places` would sit still while the drawing under
   * it moved. It is the same argument the preview itself makes, one derivation further in.
   */
  groups?: ReadonlyMap<string, readonly string[]>;
  theme: Theme;
  /** Absent under `?snapshot=1`, where the page is being photographed rather than used. */
  onPick?(id: string): void;
  picked?: string | null;
  /** Bend the picked line through a point. Absent under `?snapshot=1`. */
  onBend?(id: string, e: ReactPointerEvent<SVGCircleElement>): void;
  /** Pull a hanging link's loose stub onto something (#173). Absent where nothing may be written. */
  onLoose?(link: string, e: ReactPointerEvent<SVGGElement>): void;
  /** A double-click on a line: write on it (#1170). Absent where nothing may be written. */
  onWrite?(id: string): void;
  /** Draw the text card `id` at `at`, the middle of the line that carries it. */
  drawText?(id: string, at: Box): ReactNode;
}) {
  const [moves, setMoves] = useState<LinkPreview["moves"]>(null);
  const [bend, setBend] = useState<BendPreview | null>(null);

  useEffect(() => {
    const onMove = (e: Event) => setMoves((e as CustomEvent<LinkPreview>).detail.moves);
    const onBendPreview = (e: Event) => setBend((e as CustomEvent<BendPreview | null>).detail);
    document.addEventListener("dag:links-preview", onMove);
    document.addEventListener("dag:link-bend", onBendPreview);
    return () => {
      document.removeEventListener("dag:links-preview", onMove);
      document.removeEventListener("dag:link-bend", onBendPreview);
    };
  }, []);

  /* The handle's own answer wins while it is held, for `live`'s reason one derivation along: the
     file has not been written yet and the curve has to be under the pointer all the same. */
  const drawn = useMemo(() => {
    if (!bend) return links;
    return links.map((l) => (l.id === bend.id ? { ...l, via: bend.at ?? undefined } : l));
  }, [links, bend]);

  /* The drag's own answer wins while it is in flight; when it commits, `boxes` catches up and this
     falls back to it. Nothing has to clear the preview in the right order for that to be true. */
  const live = useMemo(() => {
    if (!moves) return boxes;
    const next = new Map(boxes);
    for (const [id, p] of moves) {
      const b = next.get(id);
      if (b) next.set(id, { ...b, x: p.x, y: p.y });
    }
    return next;
  }, [boxes, moves]);

  /* Where the cards the links carry stand *now* (`text=`, #1170). `boxes` already has them where the
     file puts their lines; while a drag or a bend is held the line is somewhere else, and its card
     goes with it, by the same arithmetic. */
  const carried = useMemo(() => linkTexts({ links: drawn }), [drawn]);
  const placed = useMemo(() => {
    if ((!moves && !bend) || carried.size === 0) return live;
    const rest = new Map([...live].filter(([id]) => !carried.has(id)));
    return placeLinkTexts(rest, live, { links: drawn, nodeBoxes, solo, groups, metric: theme.metric });
  }, [live, moves, bend, carried, drawn, nodeBoxes, solo, groups, theme]);

  /* Measured only for the hops, which keep off the words (`layout/hops.ts`). */
  const labels = useMemo(() => sizeLabels({ edges: drawn }, theme), [drawn, theme]);

  const routed = useMemo(() => {
    const { boxes: withGroups, names } = withGroupBoxes(placed, groups, carried);
    return routeLinks({ links: drawn, boxes: withGroups, nodeBoxes, solo, groups: names, labels, metric: theme.metric });
  }, [drawn, placed, carried, nodeBoxes, solo, groups, labels, theme]);

  if (routed.edges.length === 0) return null;

  const layer = (
    <div
      className="dag-board-edges"
      style={{
        transform: `translate(${routed.origin.x}px, ${routed.origin.y}px)`,
        width: routed.size.w,
        height: routed.size.h,
      }}
    >
      <Edges
        edges={routed.edges}
        width={routed.size.w}
        height={routed.size.h}
        theme={theme}
        onPick={onPick}
        picked={picked}
        onBend={onBend}
        loose={routed.loose}
        onLoose={onLoose}
        onWrite={onWrite}
      />
    </div>
  );
  if (!drawText || carried.size === 0) return layer;
  return (
    <>
      {layer}
      {/* Over the lines, where everything else on the paper is under them: the card clears the piece
          of line behind it with its own paper, which is what makes it read as written on the line. */}
      {[...carried].map((id) => {
        const at = placed.get(id);
        return at ? <Fragment key={id}>{drawText(id, at)}</Fragment> : null;
      })}
    </>
  );
}
