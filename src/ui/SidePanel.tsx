import {
  useCallback,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { setDetailsHost } from "@/ui/details";
import { startDrag } from "@/ui/pointerDrag";
import type { Tenant } from "@/ui/sidePanelRule";
import { SIDE_PANEL_MAX, SIDE_PANEL_MIN, SIDE_PANEL_W, clampWidth, rememberWidth, storedWidth } from "@/ui/sidePanelWidth";

/** How far one arrow key moves the edge; Shift takes a longer step. */
const STEP = 16;
const BIG_STEP = 64;

/**
 * The side panel (#669, decisions 3.1 and 2.4): one column of the window at its right, under the
 * window row and beside the page, holding **one tenant at a time** — Details or the Assistant —
 * opened from the window row's two buttons that never move. This is its frame only: the width, the
 * edge that drags it, the border. What each tenant draws is its own (`Shell` passes the Assistant;
 * the page in front draws its Details into the half kept here, through `ui/details.ts`'s portal).
 *
 * **One width for both tenants**, so switching between them never moves the page beside it: 360px
 * by default, the one the person drags its left edge to, remembered across a reload
 * (`ui/sidePanelWidth.ts`). The page reflows from the flex row itself, and `App`'s ResizeObserver on
 * `.dag-viewport` moves a board's published canvas box with it.
 *
 * The frame is always mounted and hidden while nothing holds it, so the Details half a page draws
 * into is the same element from the first render: a page that opens Details paints into it at once.
 */
export function SidePanel({
  tenant,
  arriving,
  assistant,
}: {
  tenant: Tenant | null;
  /** The tenant opened on the page already in front, so this is an arrival, not a tab change. */
  arriving: boolean;
  assistant: ReactNode;
}) {
  const frame = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(() => storedWidth(window.innerWidth));
  /* The last width settled, so a held arrow key takes every repeat rather than re-reading a render. */
  const settled = useRef(width);

  /* One landing for the drag and the keys: the value the next reload reads is the value drawn. */
  const settle = useCallback((w: number) => {
    settled.current = rememberWidth(w);
    setWidth(settled.current);
  }, []);

  /*
   * The left edge, pulled. `startDrag` arms on the slop so a press that never moves is a click and
   * the double-click below still arrives; for the length of the drag the width is painted straight
   * onto the frame, which is the sidebar's split — React state here would re-render the whole chat,
   * or the whole editor panel, on every move.
   */
  const onGripDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = frame.current;
    if (!el || e.button !== 0) return;
    const startX = e.clientX;
    const startW = el.getBoundingClientRect().width;
    let w = startW;
    let moved = false;
    let dropped = false;
    const paint = (ev: PointerEvent) => {
      w = clampWidth(startW - (ev.clientX - startX), window.innerWidth);
      el.style.setProperty("--sidepanel-w", `${w}px`);
    };
    startDrag(e, {
      onMove(ev, first) {
        /* `startDrag` marks the document grabbing; a column edge is the one drag that is not. */
        if (first) document.documentElement.dataset.dagSidepanelSizing = "";
        moved = true;
        paint(ev);
      },
      onDrop(ev) {
        dropped = true;
        paint(ev);
        settle(w);
      },
      onEnd() {
        delete document.documentElement.dataset.dagSidepanelSizing;
        /* A cancelled drag — a system gesture taking the pointer — paints nothing anybody asked for,
           so the panel goes back to the width it had. */
        if (moved && !dropped) el.style.setProperty("--sidepanel-w", `${settled.current}px`);
      },
    });
  };

  /*
   * The keyboard half of the same edge. Left is wider because the panel is on the right, and the
   * step is the same at every zoom because this is the window rather than the board. The key is
   * stopped here: a focused separator is not somebody typing, so `useEditor`'s window handler would
   * otherwise nudge a selected item with the same arrow (it names this grip's attribute to leave).
   */
  const onGripKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? BIG_STEP : STEP;
    settle(clampWidth(settled.current + (e.key === "ArrowLeft" ? step : -step), window.innerWidth));
  };

  return (
    /* A frame, not a landmark: each tenant is its own (`aside`), and a region round a region would
       be read twice. */
    <div
      ref={frame}
      className="dag-sidepanel"
      data-dag-sidepanel={tenant ?? undefined}
      data-dag-arriving={arriving ? "" : undefined}
      hidden={tenant === null}
      style={{ "--sidepanel-w": `${width}px` } as CSSProperties}
    >
      <div
        className="dag-sidepanel__grip"
        data-dag-sidepanel-grip=""
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the side panel"
        aria-valuemin={SIDE_PANEL_MIN}
        aria-valuemax={SIDE_PANEL_MAX}
        aria-valuenow={width}
        aria-valuetext={`${width} pixels wide`}
        tabIndex={tenant === null ? -1 : 0}
        title="Drag to resize. Double-click to reset."
        onPointerDown={onGripDown}
        onKeyDown={onGripKey}
        onDoubleClick={() => settle(SIDE_PANEL_W)}
      />
      <div ref={setDetailsHost} className="dag-sidepanel__details" data-dag-sidepanel-details="" hidden={tenant !== "details"} />
      {tenant === "assistant" ? assistant : null}
    </div>
  );
}
