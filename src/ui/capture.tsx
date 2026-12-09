import { CalendarPlus, SquareCheckBig, type LucideIcon } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";

import { guess } from "@/board/guess";
import { blankTaskText, createTask } from "@/board/useBoard";
import { whenWords } from "@/calendar/model";
import { typedEvent, type TypedEvent } from "@/calendar/typed";
import { dayOf } from "@/note/event";
import { landingOf, numberText } from "@/note/task";
import { isLocked, refuseLocked } from "@/settings/lock";
import { Button } from "@/ui/controls";

import { calendarHand, makeEvent, useRefusedTeller, type EventHome, type EventRefused } from "./eventMake";
import { NotMadeToast } from "./NotMade";
import { Toast, ToastName, ToastWords } from "./Toast";
import { freeName } from "./tree";

/**
 * A task from anywhere (#730, decision T6.1): `Ctrl/⌘+K`, the task's title, `Ctrl/⌘+Enter`, or the
 * *New task* row of find and run. **It is made in Inbox and nothing is opened**: the person stays on
 * what they were doing, and a notice says which task it was, with *Open*.
 *
 * - **One write, through the route every new task goes through** (`POST /__board/create`, which mints
 *   the number): the state is #725's landing rule for a task made from anywhere (`landingOf`), and
 *   the text is the sidebar's New task's (`blankTaskText`), in the vault's tasks folder.
 * - **The count beside Inbox moves at once**: the file is guessed onto the list (`board/guess.ts`)
 *   with the state it will have, and taken off if the server refuses it.
 * - **A create that did not land keeps the words**: the notice says why and stays until it is read,
 *   with *Try again*.
 * - **An event too** (#746), from find and run's *New event*: the words are read as the Calendar's
 *   row reads them (`calendar/typed.ts`) and made on the day in hand there, or today anywhere else.
 * - **And the Calendar row's refusal** (#984, #983, `tellRefused`): said here, so it is said when the
 *   row went with the range before the answer. *Try again* goes through the row while it stands, and
 *   is made from here, as *New event: …* is, when it does not.
 *
 * `Shell`'s, above every page: the field that asks is a dialog that has gone by the time the server
 * answers.
 */

/** How long the notice of a task made stays when nobody is near it: the trash notice's. */
const SHOWN = 8000;

/** What a notice says: the file made, with what leads its title, or why it was not. */
type Made = { name: string; lead: string } | { error: string };

type Said = { n: number; kind: "task" | "event"; title: string; retry(): void } & Made;

const MARKS: Record<Said["kind"], LucideIcon> = { task: SquareCheckBig, event: CalendarPlus };

export function useCapture(on: {
  /** The vault's tasks folder, where a task made in no project goes. */
  folder: string;
  /** Every file's name now, so the one asked for is free. */
  taken(): string[];
  /** Open the file that was made: the notice's *Open*. */
  open(name: string): void;
}): { capture(title: string): void; captureEvent(words: string): void; notices: ReactNode } {
  const at = useRef(on);
  at.current = on;
  const [said, setSaid] = useState<readonly Said[]>([]);
  const count = useRef(0);
  const drop = useCallback((n: number) => setSaid((had) => had.filter((s) => s.n !== n)), []);
  const say = useCallback((what: Omit<Said, "n"> & Made) => {
    const n = ++count.current;
    setSaid((had) => [...had, { ...what, n } as Said]);
    return n;
  }, []);

  const capture = useCallback(
    (title: string) => {
      if (isLocked()) return void refuseLocked();
      const name = freeName(at.current.folder, title, at.current.taken());
      const { state } = landingOf({});
      const done = guess({ op: "add", kind: "note", name, title, task: { state, changed: Date.now() } });
      void createTask(name, blankTaskText(state, title)).then((made) => {
        done(!("error" in made));
        const what = { kind: "task" as const, title, retry: () => capture(title) };
        if ("error" in made) return say({ ...what, error: made.error });
        const number = made.number === undefined ? "" : ` ${numberText(made.number)}`;
        say({ ...what, name: made.name, lead: `Task${number} in Inbox: ` });
      });
    },
    [say],
  );

  /* An event made from here: its day, and where it goes, are the ones it was asked on. */
  const makeOn = useCallback(
    (event: TypedEvent, day: string, home: EventHome | undefined, retry: () => void) => {
      void makeEvent(event, home).then((made) => {
        const what = { kind: "event" as const, title: event.title, retry };
        if ("error" in made) return say({ ...what, error: made.error });
        calendarHand()?.made(made.name, day);
        const when = whenWords({ start: event.start, ...(event.end ? { end: event.end } : {}) }, dayOf(new Date()).slice(0, 4));
        say({ ...what, name: made.name, lead: `Event, ${when}: ` });
      });
    },
    [say],
  );

  const captureEvent = useCallback(
    (words: string) => {
      if (isLocked()) return void refuseLocked();
      const hand = calendarHand();
      const day = hand?.day() ?? dayOf(new Date());
      const event = typedEvent(words, day);
      if (!event) return;
      makeOn(event, day, hand?.home, () => captureEvent(words));
    },
    [makeOn],
  );

  const refused = useCallback(
    ({ event, home, day, why, again }: EventRefused) => {
      const remake = () => {
        if (isLocked()) return void refuseLocked();
        if (!again()) makeOn(event, day, home, remake);
      };
      const n = say({ kind: "event", title: event.title, error: why, retry: remake });
      return () => drop(n);
    },
    [say, makeOn, drop],
  );
  useRefusedTeller(refused);

  const notices = said.map((s) => {
    if ("error" in s)
      return (
        <NotMadeToast
          key={s.n}
          icon={MARKS[s.kind]}
          title={s.title}
          why={s.error}
          onDismiss={() => drop(s.n)}
          onRetry={() => {
            drop(s.n);
            s.retry();
          }}
        />
      );
    return (
      <Toast
        key={s.n}
        icon={MARKS[s.kind]}
        {...{ [s.kind === "task" ? "data-dag-caught" : "data-dag-caught-event"]: s.name }}
        title={`${s.lead}${s.title}`}
        timeout={SHOWN}
        onTimeout={() => drop(s.n)}
        onDismiss={() => drop(s.n)}
        actions={
          <Button
            size="sm"
            data-dag-caught-open=""
            onClick={() => {
              drop(s.n);
              at.current.open(s.name);
            }}
          >
            Open
          </Button>
        }
      >
        <ToastWords>{s.lead}</ToastWords>
        <ToastName text={s.title} />
      </Toast>
    );
  });

  return { capture, captureEvent, notices };
}
