/**
 * The page's half of the other calendars (#738): what `/api/calendars` answers, and asking it.
 *
 * **The page never holds an address once it is saved**: it sends one, in the body of `add`, and from
 * then on knows a calendar by its id and its name (`server/calendars.ts`). Nothing here keeps what
 * was typed — not in `localStorage`, not in a preference, not in a log.
 *
 * A change made here announces `dag:calendars`, so a calendar that is open reads the events again.
 */

/** Why the last read of a calendar failed: the server's `Problem`. */
export type CalendarProblem =
  | "address"
  | "scheme"
  | "credentials"
  | "private"
  | "resolve"
  | "redirects"
  | "status"
  | "too-large"
  | "timeout"
  | "network"
  | "not-a-calendar";

/** Another calendar, as the server shows it: never its address. */
export interface OutsideCalendar {
  id: string;
  name: string;
  from: "address" | "file";
  /** When the copy drawn was read. */
  read: string | null;
  tried: string | null;
  problem: CalendarProblem | null;
}

/** One occurrence of an event from another calendar, spelt as a vault event is (`src/note/event.ts`). */
export interface OutsideEvent {
  calendar: string;
  uid: string;
  title: string;
  where?: string;
  start: string;
  end?: string;
}

/** What a problem is, said short, for a row in Settings and a line on the calendar. */
export const PROBLEM_WORDS: Readonly<Record<CalendarProblem, string>> = {
  address: "not a calendar's address",
  scheme: "only https:// and webcal:// addresses are read",
  credentials: "an address with a password in it is not read",
  private: "addresses on this computer or its network are not read",
  resolve: "its host was not found",
  redirects: "its host redirected too often",
  status: "its host refused",
  "too-large": "it is too large",
  timeout: "its host took too long",
  network: "its host could not be reached",
  "not-a-calendar": "what came back is not a calendar",
};

/** The event a change here announces, for a calendar that is open. */
export const CALENDARS_CHANGED = "dag:calendars";

const told = () => window.dispatchEvent(new Event(CALENDARS_CHANGED));

/** A refusal in the server's words, which never name the address. */
class CalendarError extends Error {}

async function send<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(
      path,
      body === undefined
        ? undefined
        : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    );
  } catch {
    throw new CalendarError("The app's server did not answer.");
  }
  const got = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new CalendarError(got.error ?? "That did not work.");
  return got;
}

export async function listCalendars(): Promise<OutsideCalendar[]> {
  return (await send<{ calendars: OutsideCalendar[] }>("/api/calendars")).calendars;
}

/** Add a calendar by its address or from a file's text. It is read at once; what cannot be read is refused. */
export async function addCalendar(add: { name: string } & ({ address: string } | { text: string })): Promise<OutsideCalendar> {
  const got = (await send<{ calendar: OutsideCalendar }>("/api/calendars/add", add)).calendar;
  told();
  return got;
}

/** Read one calendar again now, or — no id — every one not read lately: what opening the calendar does. */
export async function readCalendars(id?: string): Promise<OutsideCalendar[]> {
  const got = (await send<{ calendars: OutsideCalendar[] }>("/api/calendars/read", id ? { id } : {})).calendars;
  if (id) told();
  return got;
}

export async function removeCalendar(id: string): Promise<OutsideCalendar[]> {
  const got = (await send<{ calendars: OutsideCalendar[] }>("/api/calendars/remove", { id })).calendars;
  told();
  return got;
}

/** The occurrences that touch `from` to `to`, and the calendars they are from. */
export function outsideEvents(from: string, to: string): Promise<{ events: OutsideEvent[]; calendars: OutsideCalendar[] }> {
  return send(`/api/calendars/events?from=${from}&to=${to}`);
}
