/**
 * The card a thing on the calendar opens as (#745, decision C5.1): where it goes beside what was
 * pressed, and the start of a note's text. Plain arithmetic and strings: no DOM and no React, held
 * by `test/calendar-card.test.ts`.
 */
import { leadingFront } from "../note/front";

/** A box on the glass. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Size {
  width: number;
  height: number;
}

/** Which side of the thing the card is on. */
type Side = "right" | "left" | "below" | "above";

export interface Placed {
  side: Side;
  left: number;
  top: number;
  /** The most height it may take there: a card taller than the room scrolls inside it. */
  maxHeight: number;
}

/** The room kept between the card and the thing, and between the card and the window's edge. */
export interface Room {
  gap: number;
  edge: number;
}

const within = (n: number, low: number, high: number): number => Math.max(low, Math.min(n, high));

/**
 * Where a card of `size` goes beside `anchor` in a window of `view`: **by the thing, never over it**
 * (C5.1). Beside it first, right then left, its top level with the thing's; else under it, then over
 * it, its left edge on the thing's. With room on no side it takes the one with the most height —
 * under or over — and scrolls inside that, so it still covers none of the thing.
 */
export function placeCard(anchor: Rect, size: Size, view: Size, { gap, edge }: Room): Placed {
  const tall = view.height - 2 * edge;
  const height = Math.min(size.height, tall);
  const width = Math.min(size.width, view.width - 2 * edge);
  const beside = within(anchor.top, edge, view.height - edge - height);
  if (view.width - anchor.right - gap - edge >= width)
    return { side: "right", left: anchor.right + gap, top: beside, maxHeight: tall };
  if (anchor.left - gap - edge >= width) return { side: "left", left: anchor.left - gap - width, top: beside, maxHeight: tall };
  const left = within(anchor.left, edge, view.width - edge - width);
  const under = view.height - anchor.bottom - gap - edge;
  const over = anchor.top - gap - edge;
  if (under >= height || under >= over) return { side: "below", left, top: anchor.bottom + gap, maxHeight: Math.max(0, under) };
  return { side: "above", left, top: anchor.top - gap - Math.min(height, over), maxHeight: over };
}

/** The most of a note's text a card shows. */
const START = 200;

/** One line of Markdown as plain words: its block mark off, links as what they say. */
function plain(line: string): string {
  return line
    .replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|`)/g, "")
    .trim();
}

/**
 * The start of a note's text, for its card (C5.1): the words under its frontmatter and its title,
 * up to the first couple of hundred characters, cut at a word. Fences, rules and table lines are
 * left out; nothing when the note has no words.
 */
export function startOfText(text: string): string {
  const body = text
    .slice(leadingFront(text).start)
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "");
  const out: string[] = [];
  let fenced = false;
  let titled = false;
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || /^\s*(\||<!--|---\s*$|\$\$)/.test(line)) continue;
    if (!titled && /^#\s/.test(line) && !out.length) {
      titled = true;
      continue;
    }
    const words = plain(line);
    if (words) out.push(words);
    if (out.join(" ").length > START) break;
  }
  const all = out.join(" ");
  if (all.length <= START) return all;
  const cut = all.slice(0, START);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), START / 2)).trimEnd()}…`;
}
