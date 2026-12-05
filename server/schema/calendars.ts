/**
 * The other calendars' schemas and rows (`server/routes/calendars.ts`, #738). **No answer here has a
 * field for the address**: every object the document describes is closed, and the unit suite holds
 * every answer it records to it (`test/server/spec.ts`), so an address that leaked into one would
 * fail every test that met it.
 */

import { z } from "zod";

import { MAX_BYTES, MAX_CALENDARS, RANGE_MAX_DAYS } from "../calendars";
import { body, json, kept, named, param } from "./fields";
import { route } from "./row";

export const AddCalendarBody = body(
  "AddCalendarBody",
  "A calendar to add: `address`, which is read at once and kept only if it reads, or `text`, a calendar file's contents, read once. Never both.",
  {
    name: kept(z.string(), "What to call it; left out, what the calendar calls itself."),
    address: kept(
      z.string(),
      "Where the calendar is published: `https://` or `webcal://`. Kept on this machine and never answered again.",
    ),
    text: kept(z.string(), `A calendar file's contents, at most ${MAX_BYTES / 1024 / 1024} MB.`),
  },
);

export const ReadCalendarBody = body(
  "ReadCalendarBody",
  "Which calendar to read again now; left out, every one not read lately.",
  {
    id: kept(z.string(), "The calendar's id."),
  },
);

export const RemoveCalendarBody = body("RemoveCalendarBody", "Which calendar to forget, its copy with it.", {
  id: kept(z.string(), "The calendar's id."),
});

const Problem = z.enum([
  "address",
  "scheme",
  "credentials",
  "private",
  "resolve",
  "redirects",
  "status",
  "too-large",
  "timeout",
  "network",
  "not-a-calendar",
]);

const Calendar = named(
  "Calendar",
  "Another calendar, as the page and an agent see it: never its address. `read` is when the copy drawn was read, `tried` when it was last tried, and `problem` why that failed (`null` when it landed).",
  z.object({
    id: z.string(),
    name: z.string(),
    from: z.enum(["address", "file"]),
    read: z.string().nullable(),
    tried: z.string().nullable(),
    problem: Problem.nullable(),
  }),
);

const Occurrence = named(
  "OutsideEvent",
  "One occurrence of an event from another calendar. `start` and `end` are spelt as a vault event's are: a date is all day and its `end` the last day, inclusive; a time ends in `Z`, or carries no offset when the calendar wrote a floating time. `calendar` is the calendar's id.",
  z.object({
    calendar: z.string(),
    uid: z.string(),
    title: z.string(),
    where: z.string().optional(),
    start: z.string(),
    end: z.string().optional(),
  }),
);

const Listed = z.object({ calendars: z.array(Calendar) });
const TAG = "calendars";
const NO_SUCH = "No calendar has that id.";

export const CALENDAR_ROUTES = [
  route({
    method: "get",
    path: "/api/calendars",
    operationId: "calendars",
    summary: "The other calendars",
    description: "This machine's, the same for every vault. Never their addresses.",
    tag: TAG,
    answers: { 200: json("Every calendar.", Listed) },
  }),
  route({
    method: "post",
    path: "/api/calendars/add",
    operationId: "addCalendar",
    summary: "Add another calendar",
    description:
      "By its address, which is read at once over `https:` only, from a public address only, under a size and a time limit — or from a file's text. What cannot be read is not kept.",
    tag: TAG,
    body: { schema: AddCalendarBody },
    answers: { 200: json("The calendar added.", z.object({ calendar: Calendar })) },
    refuses: {
      400: "Not an address, not `https:` or `webcal:`, a name or password in it, an address on this machine or its network (`private`), or a file that is not a calendar or is too large.",
      409: `There are already ${MAX_CALENDARS} calendars: \`full\`.`,
      502: "The address could not be read: `resolve`, `redirects`, `status`, `too-large`, `timeout`, `network` or `not-a-calendar`.",
    },
  }),
  route({
    method: "post",
    path: "/api/calendars/read",
    operationId: "readCalendars",
    summary: "Read the other calendars again",
    description:
      "With `id`, that calendar now. Without, every calendar not read in the last few minutes: what opening the calendar does. A read that fails keeps the last copy and says why in `problem`.",
    tag: TAG,
    body: { schema: ReadCalendarBody },
    answers: { 200: json("Every calendar, as read.", Listed) },
    refuses: { 404: NO_SUCH },
  }),
  route({
    method: "post",
    path: "/api/calendars/remove",
    operationId: "removeCalendar",
    summary: "Forget another calendar",
    description: "Its address and its copy, from this machine.",
    tag: TAG,
    body: { schema: RemoveCalendarBody },
    answers: { 200: json("The calendars left.", Listed) },
    refuses: { 404: NO_SUCH },
  }),
  route({
    method: "get",
    path: "/api/calendars/events",
    operationId: "calendarEvents",
    summary: "The other calendars' events between two days",
    description: `From each calendar's last copy, repeats worked out. At most ${RANGE_MAX_DAYS} days.`,
    tag: TAG,
    query: z.object({
      from: param("The first day, `YYYY-MM-DD`.", z.string()),
      to: param("The last day, `YYYY-MM-DD`, inclusive.", z.string()),
    }),
    answers: {
      200: json(
        "The occurrences, soonest first, and the calendars they are from.",
        z.object({ events: z.array(Occurrence), ...Listed.shape }),
      ),
    },
    refuses: { 400: `A day that is not one, or a range backwards or longer than ${RANGE_MAX_DAYS} days.` },
  }),
];
