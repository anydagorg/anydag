import { AlertCircle, CalendarCheck } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import type { CalItem } from "@/calendar/model";
import { refuseLocked } from "@/settings/lock";

import type { CalMove } from "./calendarMoves";
import { writeMove, writeOccurrence, type FileText, type Says, type Wrote } from "./calendarWrite";
import { Button } from "./controls";
import { Toast, ToastWords } from "./Toast";

/**
 * **A move of the calendar, from the key or the drag to its Undo** (#747). `run` takes what
 * `calendarMoves.ts` answered and has it written (`calendarWrite.ts`); a series' occurrence first
 * asks *this one* or *all*, where it was let go. Each move that landed is one entry of a history
 * that `Ctrl/⌘ Z` and the toast's *Undo* take back, last first, and every refusal is said in words
 * at the foot — the store's 409 included — with nothing written.
 */

/** Where a move is asked about: a point on the glass, or the middle of the window. */
interface At {
  x: number;
  y: number;
}

/** How a move was made: the file as it was picked up, and where it was let go. */
interface How {
  from?: Promise<FileText | null>;
  at?: At;
}

/** A series' occurrence let go somewhere else, waiting for its answer. */
export interface Asking {
  item: CalItem;
  move: CalMove;
  how: How;
  at: At;
}

/** What is said at the foot: a move that landed, with its Undo, or why one did not. */
type Said = { n: number; said: string } | { n: number; refused: string };

/** The Undo of each move that landed, last last. */
interface Entry {
  said: string;
  undo(): Promise<string | null>;
}

/** The most Undos kept: more than anybody walks back. */
const KEPT = 20;

export interface CalendarMoves {
  run(move: CalMove, how?: How): void;
  /** Take the last move back. */
  undo(): void;
  /** Whether there is a move to take back. */
  can: boolean;
  asking: Asking | null;
  answer(scope: "this" | "all"): void;
  cancel(): void;
  said: Said | null;
  say(refused: string): void;
  unsay(): void;
}

export function useCalendarMoves(on: {
  weekStart: number;
  locked: boolean;
  /** What a file says before the list does: `null` takes that back. */
  show(name: string, says: Says | null): void;
}): CalendarMoves {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const history = useRef<Entry[]>([]);
  const [can, setCan] = useState(false);
  const n = useRef(0);
  const latest = useRef(on);
  latest.current = on;

  const say = useCallback((refused: string) => setSaid({ n: ++n.current, refused }), []);

  const land = useCallback(
    async (move: CalMove, made: Promise<Wrote>) => {
      const got = await made;
      if ("refused" in got) return say(got.refused);
      history.current = [...history.current.slice(-(KEPT - 1)), { said: move.said, undo: got.undo }];
      setCan(true);
      setSaid({ n: ++n.current, said: move.said });
    },
    [say],
  );

  const ask = useCallback(
    (move: CalMove, how: How) => ({
      title: move.title,
      weekStart: latest.current.weekStart,
      from: how.from,
      show: latest.current.show,
    }),
    [],
  );

  const run = useCallback(
    (move: CalMove, how: How = {}) => {
      if (latest.current.locked) return void refuseLocked();
      const { change } = move;
      /* An occurrence of a series asks which of the two it is, where it was let go (#736). */
      if (change.kind === "event" && change.item.occurrence && change.item.series) {
        const at = how.at ?? { x: innerWidth / 2, y: innerHeight / 2 };
        return setAsking({ item: change.item, move, how, at });
      }
      void land(move, writeMove(change, ask(move, how)));
    },
    [land, ask],
  );

  const answer = useCallback(
    (scope: "this" | "all") => {
      const a = asking;
      setAsking(null);
      if (!a || a.move.change.kind !== "event") return;
      const { move, how } = a;
      const change = a.move.change;
      void land(move, scope === "this" ? writeOccurrence(change, ask(move, how)) : writeMove(change, ask(move, how)));
    },
    [asking, land, ask],
  );

  const undo = useCallback(() => {
    const last = history.current.pop();
    setCan(history.current.length > 0);
    if (!last) return;
    setSaid(null);
    void last.undo().then((why) => why && say(why));
  }, [say]);

  return {
    run,
    undo,
    can,
    asking,
    answer,
    cancel: () => setAsking(null),
    said,
    say,
    unsay: () => setSaid(null),
  };
}

/** The foot of the calendar: what a move did, with its Undo, or why it could not be made. */
export function CalendarSaid({ moves }: { moves: CalendarMoves }) {
  const { said } = moves;
  if (!said) return null;
  if ("refused" in said)
    return (
      <Toast
        icon={AlertCircle}
        tone="danger"
        role="alert"
        data-dag-calendar-refused=""
        title={said.refused}
        timeout={8000}
        renew={said.n}
        onTimeout={moves.unsay}
        onDismiss={moves.unsay}
      >
        {said.refused}
      </Toast>
    );
  return (
    <Toast
      icon={CalendarCheck}
      data-dag-calendar-moved=""
      title={said.said}
      timeout={8000}
      renew={said.n}
      onTimeout={moves.unsay}
      onDismiss={moves.unsay}
      actions={
        <Button
          size="sm"
          data-dag-calendar-undo=""
          onClick={() => {
            moves.undo();
          }}
        >
          Undo
        </Button>
      }
    >
      <ToastWords>{said.said}</ToastWords>
    </Toast>
  );
}
