import { useRef, useState, type ReactNode } from "react";

import { AlertCircle, CalendarClock, Repeat } from "lucide-react";

import { allEdit, asksScope, editedFront, firstDate, occurrenceMeant, thisEdit, type EventEdit } from "@/calendar/eventEdit";
import type { Spot } from "@/calendar/menu";
import { dayWords } from "@/calendar/model";
import { occurrenceOpened } from "@/calendar/openedOn";
import { eventOf, type NoteEvent } from "@/note/event";
import { untilProblem, type Occurrence } from "@/note/series";
import { today } from "@/note/task";
import { currentZone } from "@/note/zone";

import { TasksMenu, under } from "./TasksMenu";
import { RefusedToast } from "./Toast";

/** A change to a series waiting for its answer, and the occurrence *this one* means. */
interface Asking {
  series: NoteEvent;
  one: Occurrence;
  change: EventEdit;
  at: Spot;
}

/** Where the question goes: under the word or the line that was being changed. */
function askedAt(): Spot {
  const from =
    document.activeElement?.closest("[data-dag-fileline], [data-dag-details]") && document.activeElement !== document.body
      ? document.activeElement
      : document.querySelector("[data-dag-fileline]");
  return from ? under(from) : { x: innerWidth / 2, y: innerHeight / 2 };
}

/**
 * An event changed from its own page (#745), through the note's one save with its `base`. **A series
 * asks *this one* or *all*** when its time, place or reminder changes: *all* writes the page's own
 * file, its stop and skipped days carried with a moved time; *this one* is the occurrence the page
 * was opened on, else the next from today, which becomes a file of its own (`thisOne`) — the
 * question names its day. Its rule, and the day it stops, are every occurrence's and ask nothing.
 */
export function useSeriesQuestion({
  name,
  title,
  front,
  apply,
  thisOne,
}: {
  name: string;
  title: string;
  /** The frontmatter the page holds, when it has read the note. */
  front(): string | undefined;
  /** Hold the frontmatter as changed and save it. */
  apply(front: string): void;
  /** The occurrence on `date` changed alone: `null`, or the sentence saying why nothing was written. */
  thisOne(date: string, change: EventEdit): Promise<string | null>;
}): { change(change: EventEdit): void; element: ReactNode } {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  /* The latest of the page's writers: a menu's pick reaches them whenever it comes. */
  const page = useRef({ name, front, apply, thisOne });
  page.current = { name, front, apply, thisOne };
  const write = useRef((change: EventEdit) => {
    const held = page.current.front();
    if (held !== undefined) page.current.apply(editedFront(held, change));
  });
  const change = useRef((asked: EventEdit) => {
    const held = page.current.front();
    const series = held === undefined ? undefined : eventOf(held);
    /* A series stops on its first day or after (#818): a rule or a stop that would break that is
       refused in the server's words, and the page keeps what it holds. A moved time is `allEdit`'s,
       which carries `until` with it. */
    if (series && !asksScope(series, asked)) {
      const next = eventOf(editedFront(held!, asked));
      const problem = next ? untilProblem(next, currentZone()) : undefined;
      if (problem) return setRefused(problem);
    }
    const one =
      series && asksScope(series, asked)
        ? occurrenceMeant(series, currentZone(), today(), occurrenceOpened(page.current.name))
        : undefined;
    if (!series || !one) return write.current(asked);
    setAsking({ series, one, change: asked, at: askedAt() });
  });
  const answer = (scope: "this" | "all") => {
    const a = asking;
    setAsking(null);
    if (!a) return;
    const zone = currentZone();
    if (scope === "all") return write.current(allEdit(a.series, firstDate(a.series, zone), a.change, zone));
    void page.current.thisOne(a.one.date, thisEdit(a.series, a.one, a.change, zone)).then(setRefused);
  };
  const element = (
    <>
      {asking ? (
        <TasksMenu
          at={asking.at}
          label={`${title} repeats: change this one or all?`}
          data={{ "data-dag-cal-scope": "" }}
          onClose={() => setAsking(null)}
          rows={[
            { kind: "heading", key: "asks", label: `${title} repeats. Change:` },
            {
              key: "this",
              label: `This one, ${dayWords(asking.one.date)}`,
              icon: <CalendarClock size={14} strokeWidth={2} aria-hidden="true" />,
              data: { "data-dag-cal-scope-item": "this" },
              onPick: () => answer("this"),
            },
            {
              key: "all",
              label: "All",
              icon: <Repeat size={14} strokeWidth={2} aria-hidden="true" />,
              data: { "data-dag-cal-scope-item": "all" },
              onPick: () => answer("all"),
            },
          ]}
        />
      ) : null}
      <RefusedToast said={refused} icon={AlertCircle} onDone={() => setRefused(null)} />
    </>
  );
  return { change: change.current, element };
}
