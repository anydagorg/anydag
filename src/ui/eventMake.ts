/**
 * Making an event out of a row's words (#746), for the two places that do: the Calendar's row
 * (`EventRow.tsx`) and find and run's *New event* (`capture.tsx`). And what the shell has to know of
 * a Calendar in front, so an event made from find and run lands on the day in hand there.
 */
import { useEffect, useRef } from "react";

import { blankEventText, createNote, type Made } from "@/board/useBoard";
import type { TypedEvent } from "@/calendar/typed";
import { withJoin } from "@/note/project";
import { withTags } from "@/note/tags";
import { titleStem } from "@/note/task";

/** Where an event made on the Calendar goes: beside the project it shows, with that project's line and the tag. */
export interface EventHome {
  /** The folder, `""` for the top level. */
  into: string;
  /** What the project is called, which its `project:` line says (#719). */
  called?: string;
  tags?: readonly string[];
}

/**
 * One write: `POST /__board/create`, a new file named after the title — so there is no `base` to
 * send, and a name already taken is numbered by the server.
 */
export function makeEvent(event: TypedEvent, home: EventHome = { into: "" }): Promise<Made> {
  const stem = titleStem(event.title) || "untitled";
  let text = blankEventText(event.start, event.end ?? undefined, event.title);
  if (home.called) text = withJoin(text, { project: home.called });
  if (home.tags?.length) text = withTags(text, { add: home.tags });
  return createNote(home.into ? `${home.into}/${stem}` : stem, text);
}

/** The Calendar in front, as the shell may ask it. */
export interface CalendarHand {
  /** The day in hand. */
  day(): string;
  home: EventHome;
  /** An event was made elsewhere, on `day`: take it in hand once the list has it. */
  made(name: string, day: string): void;
}

let front: { current: CalendarHand } | null = null;

/** The Calendar in front, or `null` on any other page. */
export const calendarHand = (): CalendarHand | null => front?.current ?? null;

/** Say that this Calendar is the one in front, while `live`. */
export function useCalendarHand(hand: CalendarHand, live: boolean): void {
  const ref = useRef(hand);
  ref.current = hand;
  useEffect(() => {
    if (!live) return;
    front = ref;
    return () => {
      if (front === ref) front = null;
    };
  }, [live]);
}

/**
 * A create from the Calendar's row that did not land (#984, #983). It is said by the shell, above
 * every page, in the toast every create that did not land is said in (`NotMade.tsx`): the row it was
 * typed in may be gone by the answer — the range or the view changed, or the Calendar's tab was left
 * — and the toast still says why, with the title and *Try again*.
 */
export interface EventRefused {
  event: TypedEvent;
  home: EventHome;
  /** The day it was typed on, where the made event is taken in hand. */
  day: string;
  /** `boardCall`'s sentence. */
  why: string;
  /** *Try again* through the row it was typed in, when that row is still there; `false` when it is not. */
  again(): boolean;
}

let teller: ((refused: EventRefused) => () => void) | null = null;

/** Say that an event did not land; what is returned takes the toast back, when the row tries again. */
export const tellRefused = (refused: EventRefused): (() => void) => teller?.(refused) ?? (() => {});

/** The shell's: say every refused event, while it is mounted. */
export function useRefusedTeller(tell: (refused: EventRefused) => () => void): void {
  const ref = useRef(tell);
  ref.current = tell;
  useEffect(() => {
    const mine = (refused: EventRefused) => ref.current(refused);
    teller = mine;
    return () => {
      if (teller === mine) teller = null;
    };
  }, []);
}
