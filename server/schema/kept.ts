/**
 * An outside event kept in the vault (`server/routes/kept.ts`, #739): its bodies, answers and rows.
 * Like the other calendars' (`./calendars.ts`), **no answer here has a field for an address**: a kept
 * file names its calendar by name, and the tie answers how its event stands, never where it is read.
 */

import { z } from "zod";

import { body, json, kept, named } from "./fields";
import { NoteEvent } from "./shapes";
import { route } from "./row";

/** The most ties one question may ask about. */
export const TIES_MAX = 2000;

export const TiesBody = body(
  "TiesBody",
  `Which kept events to ask about: each the \`from\` (a calendar's name) and \`uid\` a kept file carries, at most ${TIES_MAX}.`,
  {
    kept: kept(z.array(z.object({ from: z.string(), uid: z.string() })), "The pairs, each once."),
  },
  ["kept"],
);

export const KeepBody = body(
  "KeepBody",
  "An outside event to keep in the vault: a note of its own, `kind: event`, at its time and place, with `from:` (the calendar's name) and `uid:` (the event's id). Kept already, the file that keeps it is answered and nothing is written.",
  {
    calendar: kept(z.string(), "The calendar's id (`/api/calendars`)."),
    uid: kept(z.string(), "The outside event's id (`/api/calendars/events`)."),
    start: kept(z.string(), "For an event that repeats, which occurrence: its `start`, as `/api/calendars/events` answers it."),
    folder: kept(z.string(), "The folder to make the note in; left out, the vault's top."),
  },
  ["calendar", "uid"],
);

export const FollowBody = body(
  "FollowBody",
  "Take the offer a kept event's row makes when its outside event moved: its `start:` and `end:` set to the outside event's, and nothing else.",
  {
    name: kept(z.string(), "The kept note's name."),
    base: kept(z.string(), "The sha1 the note was read at. Required: a stale one is a 409 and nothing is written."),
  },
  ["name", "base"],
);

const Tied = named(
  "TiedEvent",
  "An outside event as a tie answers it: its title, its place, and its time now, spelt as a vault event's is.",
  z.object({ title: z.string(), where: z.string().optional(), start: z.string(), end: z.string().optional() }),
);

const Tie = named(
  "Tie",
  "How the outside event a kept file names stands in its calendar's last copy. `absent`: no calendar of that name is added on this machine, or none has been read — the file is a plain event. `gone`: the calendar no longer has it. `here`: it is there, at `event`'s time. `repeats`: it is a series, matched occurrence by occurrence.",
  z.object({
    from: z.string(),
    uid: z.string(),
    state: z.enum(["absent", "gone", "here", "repeats"]),
    event: Tied.optional(),
  }),
);

const TAG = "calendars";

export const KEPT_ROUTES = [
  route({
    method: "post",
    path: "/api/calendars/kept",
    operationId: "calendarTies",
    summary: "How kept events' outside events stand",
    description:
      "For each `{from, uid}` a kept file carries, its event in that calendar's last copy, over the whole calendar. Reads nothing from another host and writes nothing — not to the vault, not to the copies.",
    tag: TAG,
    body: { schema: TiesBody },
    answers: { 200: json("Each pair asked, in order.", z.object({ kept: z.array(Tie) })) },
    refuses: { 400: `Not a list of \`{from, uid}\`, or more than ${TIES_MAX}.` },
  }),
  route({
    method: "post",
    path: "/__board/event/keep",
    operationId: "keepEvent",
    summary: "Keep an outside event in the vault",
    description:
      "A note of its own, tied to the outside event by `from:` and `uid:`. The calendar draws one row for the two; a refresh never writes to it.",
    tag: TAG,
    body: { schema: KeepBody },
    answers: {
      200: json(
        "The note that keeps it, and whether it was made now (`false`: it was kept already).",
        z.object({ name: z.string(), id: z.string().nullable(), event: NoteEvent.nullable(), made: z.boolean() }),
      ),
    },
    refuses: {
      400: "No calendar or no `uid` sent; a series and no `start`, or one that does not read; a folder that cannot be a name.",
      404: "No calendar with that id (`unknown`), or it has no such event, or no occurrence of it then (`gone`).",
    },
  }),
  route({
    method: "post",
    path: "/__board/event/kept",
    operationId: "followEvent",
    summary: "Move a kept event to its outside event's time",
    description:
      "The offer a kept event's row makes when the outside event moved: its `start:` and `end:` become the outside event's, written in the vault's time zone. When they already are, nothing is written.",
    conflict: true,
    tag: TAG,
    body: { schema: FollowBody },
    answers: {
      200: json(
        "The event as it is now, and whether it was written.",
        z.object({ name: z.string(), event: NoteEvent.nullable(), changed: z.boolean() }),
      ),
    },
    refuses: {
      400: "No `name` or `base`; a note not kept from another calendar; its calendar not added on this machine (`absent`), or the event repeats (`repeats`).",
      404: "No such note, or its event is gone from its calendar (`gone`).",
      409: "The note changed since `base`: nothing was written.",
    },
  }),
];
