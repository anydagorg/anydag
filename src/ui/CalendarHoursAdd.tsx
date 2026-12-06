import {
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import type { HourSpan } from "@/calendar/hours";
import { draggedOver, minuteIn, pressedAt, readAs, timeTyped, type TypedTime } from "@/calendar/typed";

import { EventRow, useEventRows } from "./EventRow";
import { startDrag } from "./pointerDrag";

/**
 * Making an event in Hours (#746): **a drag over a day's empty hours opens the row at those hours**,
 * to the quarter, and a press — or a finger's tap — at the quarter pressed. The row stands in the
 * column where it was drawn, its time already typed. Escape during the drag leaves nothing.
 */

/** Where in the column a time stands, as the shares its blocks are placed by. */
function placed({ from, to }: TypedTime, span: HourSpan): CSSProperties {
  const minutes = (span.to - span.from) * 60;
  return {
    "--top": ((from - span.from * 60) / minutes) * 100,
    "--len": (((to ?? from + 60) - from) / minutes) * 100,
  } as CSSProperties;
}

const isEmpty = (target: EventTarget): boolean => !(target as Element).closest("a, button, [role=note], .dag-cal-add");

export function useHoursAdd(day: string, span: HourSpan) {
  const rows = useEventRows();
  const [over, setOver] = useState<Required<TypedTime> | null>(null);
  const finger = useRef(false);
  const row = rows?.row;

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    finger.current = e.pointerType === "touch";
    if (!rows || finger.current || e.button !== 0 || !isEmpty(e.target)) return;
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    const from = minuteIn(box, e.clientY, span);
    let drawn: Required<TypedTime> | null = null;
    let off = false;
    const onEscape = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      off = true;
      setOver(null);
    };
    startDrag(e, {
      onMove(ev, first) {
        if (first) addEventListener("keydown", onEscape, true);
        if (off) return;
        drawn = draggedOver(from, minuteIn(box, ev.clientY, span));
        setOver(drawn);
      },
      onDrop() {
        if (!off && drawn) rows.open(day, day, drawn);
      },
      onClick: () => rows.open(day, day, pressedAt(from)),
      onEnd() {
        setOver(null);
        removeEventListener("keydown", onEscape, true);
      },
    });
  };
  /* A finger's tap: its press was left alone, so a swipe is not a drag. */
  const onClick = (e: ReactMouseEvent<HTMLElement>) => {
    if (finger.current && isEmpty(e.target))
      rows?.open(day, day, pressedAt(minuteIn(e.currentTarget.getBoundingClientRect(), e.clientY, span)));
    finger.current = false;
  };
  return {
    press: { onPointerDown, onClick },
    drawn: (
      <>
        {over ? (
          <div className="dag-cal-hrs__drawing" data-dag-cal-hrs-drawing="" style={placed(over, span)} aria-hidden="true">
            {readAs(timeTyped(over))}
          </div>
        ) : null}
        {row?.day === day && row.at ? <EventRow place="hours" style={placed(row.at, span)} /> : null}
      </>
    ),
  };
}
