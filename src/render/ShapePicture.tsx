import type { CSSProperties } from "react";

import type { Graph } from "@/dsl/ir";
import { isShape } from "@/layout/shapes";
import { sizeNode } from "@/layout/size";
import type { Theme } from "@/theme/contract";

import { hueVars } from "./hue";
import { PictureCross, ShapeOutline } from "./nodes/Sketch";

/** What a line of text is drawn as, small: it has no outline, so its picture is letters in its own type. */
const LETTERS = "Aa";

/**
 * One sketch shape, small: what a tile of the component library shows (#1213).
 *
 * It is the board's own drawing at another size, not a likeness of it. The statement the tile would
 * write is parsed, `sizeNode` says what box the board gives it, and that box is scaled to fit
 * `maxW` × `maxH`; the outline is then computed at that size (`ShapeOutline`) and painted by the
 * same `.dag-sketch` rules, so the fill, the border and its weight are the theme's. A shape added to
 * the grammar has its picture the day it has its outline.
 *
 * Only the drawing: no words, and none of the `data-dag-node` hooks a node on the board carries —
 * the tray lies over the board, and a selector looking for a node must not find a tile.
 */
export function ShapePicture({ graph, maxW, maxH, theme }: { graph: Graph; maxW: number; maxH: number; theme: Theme }) {
  /* A frame is its group, whatever stands in it. */
  const frame = graph.groups[0];
  const node = graph.nodes[0];
  if (!node) return null;

  const isText = node.kind === "text";
  const natural = frame
    ? { w: frame.w ?? maxW, h: frame.h ?? maxH }
    : sizeNode({ ...node, title: isText ? LETTERS : "", meta: undefined }, theme, graph.type);
  const scale = Math.min(1, maxW / natural.w, maxH / natural.h);
  const w = natural.w * scale;
  const h = natural.h * scale;
  const style = { width: w, height: h, "--pic-scale": scale, ...(frame ? {} : hueVars(node.hue)) } as CSSProperties;

  return (
    <span className="dag-shapepic" style={style} aria-hidden="true">
      {frame ? (
        <span className="dag-group dag-group--sketch" />
      ) : isShape(node.kind) ? (
        <ShapeOutline kind={node.kind} w={w} h={h} />
      ) : (
        <span className={`dag-sketch dag-sketch--${node.kind}`}>
          {node.kind === "img" ? <PictureCross /> : null}
          {isText ? <span className="dag-sketch__title">{LETTERS}</span> : null}
        </span>
      )}
    </span>
  );
}
