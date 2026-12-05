import { useEffect, useMemo, useState } from "react";

import { boardCall } from "@/board/useBoard";
import { type Tie, type Times, sameTime, tieKey, tiesAsked } from "@/calendar/kept";
import { eventOf, type NoteEvent } from "@/note/event";

const NONE: ReadonlyMap<string, Tie> = new Map();

/**
 * How the outside events the vault's kept files name stand (#739): `POST /api/calendars/kept`, asked
 * again when the kept files change and whenever the other calendars were read again (`refreshed`,
 * `useOutside`'s answer). **It only reads**: the copies the app already has, never the vault — a
 * refresh writes nothing. A server that does not answer ties nothing, and every kept file is drawn as
 * a plain event.
 */
export function useTies(events: Readonly<Record<string, NoteEvent>>, refreshed: unknown): ReadonlyMap<string, Tie> {
  const asked = useMemo(() => tiesAsked(events), [events]);
  const said = useMemo(() => JSON.stringify(asked.map(tieKey).sort()), [asked]);
  const [ties, setTies] = useState<ReadonlyMap<string, Tie>>(NONE);
  useEffect(() => {
    if (!asked.length) return void setTies(NONE);
    let live = true;
    void fetch("/api/calendars/kept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kept: asked }),
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ kept: ({ from: string; uid: string } & Tie)[] }>) : { kept: [] }))
      .then((got) => live && setTies(new Map(got.kept.map((t) => [tieKey(t), t as Tie]))))
      .catch(() => live && setTies(NONE));
    return () => {
      live = false;
    };
    /* `said` stands for `asked`: the same pairs asked again would ask for nothing new. */
  }, [said, refreshed]);
  return ties;
}

/**
 * Keep an outside event in the vault (`POST /__board/event/keep`): a note of its own, named after the
 * event, tied to it by `from:` and `uid:`. `start` names the occurrence of one that repeats. Resolves
 * to the note that keeps it — made now, or kept already — or the server's sentence.
 */
export async function keepOutside(calendar: string, uid: string, start: string): Promise<{ name: string } | { error: string }> {
  const done = await boardCall<{ name?: string }>("event/keep", { calendar, uid, start });
  if (!done.ok) return { error: done.error };
  return done.data.name ? { name: done.data.name } : { error: "The event could not be kept. Try again." };
}

/**
 * Take the offer a kept event's row makes (`POST /__board/event/kept`): the note read now, and written
 * only if it still holds the time the row was drawn from (`was`) — with the `base` it was read at, so
 * a change that lands meanwhile is a 409, never overwritten. Resolves to `null` when it landed, or the
 * sentence saying why nothing was written.
 */
export async function followOutside(name: string, was: Times): Promise<string | null> {
  let read: { text?: string; base?: string };
  try {
    const r = await fetch(`/__board/get?name=${encodeURIComponent(name)}&kind=note`);
    if (!r.ok) return "The note could not be read. Try again.";
    read = (await r.json()) as { text?: string; base?: string };
  } catch {
    return "The server did not answer. Try again.";
  }
  const now = typeof read.text === "string" ? eventOf(read.text) : undefined;
  if (!now || typeof read.base !== "string" || !sameTime(now, was))
    return "The note changed since the calendar drew it: nothing was written.";
  const done = await boardCall("event/kept", { name, base: read.base });
  return done.ok ? null : done.error;
}
