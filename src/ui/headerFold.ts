/**
 * How a page header gives things up as it narrows (#667, decisions 3.2 and 5.0).
 *
 * **A header never wraps.** It has one line, in one order: where you are (the file's folders and its
 * title), the page's views, then Display, the main action and More. When the line does not fit, it
 * gives things up in a fixed order, one step at a time, and takes them back in the reverse order:
 *
 * 1. the main action shortens to its verb (*New task* → *New*);
 * 2. the page's other view controls move into Display;
 * 3. a file's folders drop from its path.
 *
 * If it still does not fit, the title runs out in an ellipsis: the one part that shrinks by itself.
 * Under 720px (`narrow`) every step is taken at once, and the header's CSS puts the views on a row of
 * their own and everything else but the main action in More.
 *
 * Arithmetic only, free of the DOM, so it is tested as arithmetic (`test/header-fold.test.ts`), the
 * way `placeBottomBars` is. The header measures its parts once each and asks this; it never reads
 * the layout again to see whether a step worked.
 */

/** The widths of a header's parts, in px, each as drawn with nothing given up. `0` is a part the page does not have. */
export interface HeaderParts {
  /** The header's own width. */
  width: number;
  /** Its padding, both sides together, and the gap between two of its parts. */
  padding: number;
  gap: number;
  /** The file's folders, with their separators. */
  folders: number;
  /** The title, whole: every step is taken before it is cut short. */
  title: number;
  /** The page's views: the switch that says which of its things it shows. Never given up above 720px. */
  views: number;
  /** The page's other view controls (a second switch, a filter), which can move into Display. */
  others: number;
  /** Display, as drawn while the other controls are beside it; `0` when the page has none yet. */
  display: number;
  /** Display once it holds them: the page that had none draws one then. */
  displayFolded: number;
  /** The main action with its whole label, and with only its verb. */
  action: number;
  actionVerb: number;
  /** Everything else at the end, More included: these are never folded above 720px. */
  end: number;
}

/** What a header has given up. `level` is how many of the three steps, in order. */
export interface Fold {
  level: 0 | 1 | 2 | 3;
  /** The main action shows its verb. */
  verb: boolean;
  /** The other view controls are inside Display. */
  intoDisplay: boolean;
  /** The folders are not drawn. */
  noFolders: boolean;
}

const LEVELS: readonly Fold[] = [
  { level: 0, verb: false, intoDisplay: false, noFolders: false },
  { level: 1, verb: true, intoDisplay: false, noFolders: false },
  { level: 2, verb: true, intoDisplay: true, noFolders: false },
  { level: 3, verb: true, intoDisplay: true, noFolders: true },
];

/** The width the header needs once `level` steps are taken. */
export function needed(p: HeaderParts, level: Fold["level"]): number {
  const step = LEVELS[level]!;
  const parts = [
    step.noFolders ? 0 : p.folders,
    p.title,
    p.views,
    step.intoDisplay ? 0 : p.others,
    step.intoDisplay && p.others > 0 ? Math.max(p.display, p.displayFolded) : p.display,
    step.verb ? p.actionVerb : p.action,
    p.end,
  ].filter((w) => w > 0);
  return p.padding + parts.reduce((a, b) => a + b, 0) + p.gap * Math.max(0, parts.length - 1);
}

/**
 * The fewest steps that make the header fit, in the fixed order; all three when nothing does, and
 * then the title gives up the rest. A step that frees nothing (a page with no main action, no other
 * controls or no folders) is passed over, so a header never says it folded what it never had.
 */
export function foldHeader(p: HeaderParts, narrow = false): Fold {
  if (narrow) return LEVELS[3]!;
  for (const step of LEVELS) if (needed(p, step.level) <= p.width) return trim(p, step);
  return trim(p, LEVELS[3]!);
}

/* A step is only said for what the page has: the level stays the order's, the flags the page's. */
function trim(p: HeaderParts, step: Fold): Fold {
  return {
    level: step.level,
    verb: step.verb && p.actionVerb > 0 && p.actionVerb < p.action,
    intoDisplay: step.intoDisplay && p.others > 0,
    noFolders: step.noFolders && p.folders > 0,
  };
}
