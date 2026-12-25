import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  type UIEvent as ReactUIEvent,
} from "react";

import { startDrag } from "./pointerDrag";
import { clampAbove, rememberAbove, stepAbove, storedAbove, type Room } from "./sidebarRoom";

/** The column as it is drawn now: the room the two sides share, and how much the one above has. */
interface Drawn extends Room {
  above: number;
  row: number;
}

/** Where an element's box starts, its top margin included: where the thing before it ends. */
const outerTop = (el: Element) => el.getBoundingClientRect().top - (Number.parseFloat(getComputedStyle(el).marginTop) || 0);

/**
 * What is above *Files* in the sidebar, and the line under it that is dragged to give the tree more
 * of the column (#1209).
 *
 * **Until somebody moves the line the box is not there**: `display: contents`, so the places and the
 * favourites are the column's own flex items and it lays out as it always has. Once it has a position
 * (`data-sized`) the box is that tall and scrolls as one, and `03-sidebar.css` holds both sides to
 * three rows, whatever the window does later.
 *
 * The position is this component's own state, so a drag draws the box and the line and nothing else:
 * `children` are the same elements from one move to the next, and the tree hears its new height from
 * its `ResizeObserver`.
 *
 * `divided` is whether there are two sides at all: something above, the tree unfolded, and not the
 * phone's sheet, which scrolls as one column under a finger. Without it the column is laid out by
 * its own rules and the position is only kept.
 */
export function SidebarSplit({
  divided,
  files,
  children,
}: {
  divided: boolean;
  /** The file tree's scroller, the side below the line. */
  files: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(storedAbove);
  const sized = divided && at !== null;

  const read = (): Drawn | null => {
    const first = box.current?.firstElementChild;
    if (!box.current || !first || !line.current || !files.current) return null;
    const css = getComputedStyle(line.current);
    const above = outerTop(line.current) - (sized ? box.current.getBoundingClientRect().top : outerTop(first));
    return {
      above,
      total: above + files.current.getBoundingClientRect().height,
      least: Number.parseFloat(css.getPropertyValue("--sidebar-least")),
      row: Number.parseFloat(css.getPropertyValue("--sidebar-row")),
    };
  };

  /*
   * What the separator says of itself is measured, since until it is moved nothing else knows where
   * it is. After every draw — a place folded, a favourite added — and when the window changes the
   * column's height. An effect and not a layout effect: the tree is drawn after this.
   */
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const measure = useRef(() => {});
  measure.current = () => {
    const now = read();
    setDrawn((was) =>
      was && now && was.above === now.above && was.total === now.total && was.least === now.least && was.row === now.row
        ? was
        : now,
    );
  };
  useEffect(() => measure.current());
  useEffect(() => {
    const tree = files.current;
    if (!divided || !tree || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => measure.current());
    watch.observe(tree);
    if (tree.parentElement) watch.observe(tree.parentElement);
    return () => watch.disconnect();
  }, [divided, files]);

  /*
   * What is above scrolls in the places' own box until the line has a position and in this one after,
   * so how far it was scrolled is carried from one to the other. While *Files* is folded there may be
   * nothing to scroll; the number is kept for when it opens again.
   */
  const scrolled = useRef(0);
  const onScroll = (e: ReactUIEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (el === box.current || el.matches(".dag-sidebar__places")) scrolled.current = el.scrollTop;
  };
  useLayoutEffect(() => {
    const scroller = sized ? box.current : box.current?.querySelector(".dag-sidebar__places");
    if (!scroller) return;
    scroller.scrollTop = scrolled.current;
    if (divided) scrolled.current = scroller.scrollTop;
  }, [sized, divided]);

  const settle = (above: number | null) => {
    setAt(above);
    rememberAbove(above);
  };

  /* `startDrag` arms on the slop, so a press that never moves is a click and the double-click arrives. */
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const from = read();
    if (!from || e.button !== 0) return;
    const startY = e.clientY;
    const was = at;
    let dropped = false;
    const to = (ev: PointerEvent) => clampAbove(from.above + (ev.clientY - startY), from);
    /* Captured, so a column floating over the page does not take the pointer for gone while it drags. */
    e.currentTarget.setPointerCapture(e.pointerId);
    startDrag(e, {
      onMove(ev, first) {
        /* `startDrag` marks the document grabbing, which is a file's drag; this one says it moves a line. */
        if (first) document.documentElement.dataset.dagSidebarSplitting = "";
        setAt(to(ev));
      },
      onDrop(ev) {
        dropped = true;
        settle(to(ev));
      },
      onEnd() {
        delete document.documentElement.dataset.dagSidebarSplitting;
        /* A cancelled drag, the system taking the pointer, puts the line back and saves nothing (#598). */
        if (!dropped) setAt(was);
      },
    });
  };

  /* The key is stopped here for the side panel's reason: a separator is not somebody typing, so the
     board would nudge what is selected with the same arrow (`useEditor` names this one to leave). */
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const now = read();
    const to = now && stepAbove(now.above, e.key, e.shiftKey, now.row, now);
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    settle(to);
  };

  const above = Math.round(drawn?.above ?? 0);
  const rows = drawn ? Math.floor((drawn.total - drawn.above) / drawn.row) : 0;
  return (
    <>
      <div
        ref={box}
        className="dag-sidebar__above"
        data-sized={sized ? "" : undefined}
        style={sized ? ({ "--sidebar-above": `${at}px` } as CSSProperties) : undefined}
        onScrollCapture={onScroll}
      >
        {children}
      </div>
      {divided ? (
        <div
          ref={line}
          className="dag-sidebar__split"
          data-dag-sidebar-split=""
          role="separator"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-label="Resize the file list"
          aria-controls="dag-sidebar-files-body"
          aria-valuemin={drawn ? Math.min(above, Math.ceil(drawn.least)) : 0}
          aria-valuemax={drawn ? Math.max(above, clampAbove(drawn.total, drawn)) : 0}
          aria-valuenow={above}
          aria-valuetext={`${rows} rows of files`}
          title="Drag to resize. Double-click to reset."
          onPointerDown={onDown}
          onKeyDown={onKey}
          onDoubleClick={() => settle(null)}
        />
      ) : null}
    </>
  );
}
