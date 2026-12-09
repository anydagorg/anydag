/**
 * Other calendars, read by address (#738, decision C1.2): the one place the local app asks a host
 * somebody else runs for something, and only at an address the person added.
 *
 * **The address is a secret.** A calendar's published address usually carries a token that reads the
 * whole calendar, so it is kept where nothing else goes:
 *
 * - **In the app's home on this machine**, `<home>/calendars.json`, written mode `0600` — never in a
 *   vault, so no sync tool, no `server/sync/` link and no share of the folder ever carries it; and not
 *   in `<home>/settings.json`, which is the page's bundle and is answered to it whole.
 * - **Never answered once saved.** Every route answers a calendar as `Shown`: its id, its name, where
 *   it came from (`address` or `file`) and how its last read went — never the address, nor its host.
 * - **Never in a log or an error's text.** A refusal is one of `PROBLEMS`, a sentence written here
 *   with no part of the address in it; what `server/fetch.ts` would have said, which names the URL,
 *   is dropped. Nothing here calls the anonymous logs, and the route's timing is logged by its
 *   template, `/api/calendars/read`, which holds no address.
 *
 * **The fetch is `server/fetch.ts`'s, with the limits named below** — each a constant, since the
 * maintainer has not settled them: `https:` only (`webcal:` read as `https:`); every address the name
 * resolves to public, checked again at every redirect, and the connection made to the address that
 * was checked; `MAX_BYTES` and `READ_TIMEOUT_MS`. **A calendar on this machine or the person's own
 * network is refused**: a loopback, link-local or private address is what a request forged through
 * this server would aim at, and telling the person's NAS from that is the maintainer's to decide.
 *
 * **The copy is rebuildable**: what was last read, `<home>/calendars/<id>.ics`, with the time it was
 * read. Offline, the last copy is answered and says when it was read. Removing a calendar removes its
 * copy. A calendar added from a file is the same with no address: it is read once, from the file.
 *
 * **It is read when the calendar opens and on asking**: `refresh` reads every calendar not read in the
 * last `FRESH_MS`, and Settings' *Read again* reads one now. Never on a timer.
 */

import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { looksLikeCalendar, readCalendar, type IcsCalendar, type IcsEvent } from "../src/calendar/ics";
import { sameTime, type Tie, type TiedEvent } from "../src/calendar/kept";
import { dayOfWhen, occurrences, type Occurrence } from "../src/calendar/repeat";
import { whenOf } from "../src/note/event";
import { fetchFile, FetchRefused, type FetchOptions } from "./fetch";
import type { Home } from "./home";

/** The largest calendar read, in bytes. */
export const MAX_BYTES = 5 * 1024 * 1024;
/** How long one read may take, redirects included. */
const READ_TIMEOUT_MS = 15_000;
/** How recently read a calendar is not read again when the calendar opens. */
export const FRESH_MS = 5 * 60_000;
/** The most calendars kept. */
export const MAX_CALENDARS = 50;
/** The longest name, in characters. */
const NAME_MAX = 80;
/** The longest address. */
const ADDRESS_MAX = 4096;
/** The most days one question about events may span. */
export const RANGE_MAX_DAYS = 400;

/** Why a calendar could not be read, or was refused: a word the page can say, never the address. */
export type Problem =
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

/** Each problem in words. None names the address, its host or what the host answered. */
const PROBLEMS: Readonly<Record<Problem, string>> = {
  address: "That is not a calendar's address.",
  scheme: "Only an https:// or webcal:// address is read.",
  credentials: "An address with a name or a password in it is not read.",
  private: "That address is on this computer or its own network, which is not read from here.",
  resolve: "That address's host could not be found.",
  redirects: "That address sent the request somewhere else too many times, or nowhere.",
  status: "The calendar's host refused to send it.",
  "too-large": `The calendar is larger than ${MAX_BYTES / 1024 / 1024} MB.`,
  timeout: `The calendar's host did not answer within ${READ_TIMEOUT_MS / 1000} seconds.`,
  network: "The calendar's host could not be reached.",
  "not-a-calendar": "What that address sent is not a calendar.",
};

/** The problems that are the address's own, a 400; the rest are its host's, a 502. */
const ADDRESS_PROBLEMS: ReadonlySet<Problem> = new Set(["address", "scheme", "credentials", "private"]);

/** A calendar as it is kept: the address only here. */
interface Kept {
  id: string;
  name: string;
  /** `null` for a calendar read once from a file. */
  address: string | null;
  added: string;
  /** When the copy was read, or `null` when it never has been. */
  read: string | null;
  /** When it was last tried, and what went wrong then; `problem` is `null` when that read landed. */
  tried: string | null;
  problem: Problem | null;
}

/** A calendar as every route answers it: no address. */
export interface Shown {
  id: string;
  name: string;
  from: "address" | "file";
  read: string | null;
  tried: string | null;
  problem: Problem | null;
}

/** An occurrence with the calendar it came from. */
export interface OutsideOccurrence extends Occurrence {
  calendar: string;
}

/** A refusal a route answers as it is: its status, its problem, and the problem's sentence. */
export class CalendarRefused extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 502,
    readonly problem: Problem | "unknown" | "full" | "gone" | "start",
    message: string,
  ) {
    super(message);
  }
}

const show = (k: Kept): Shown => ({
  id: k.id,
  name: k.name,
  from: k.address === null ? "file" : "address",
  read: k.read,
  tried: k.tried,
  problem: k.problem,
});

/** A name as it is kept: one line, no control characters, at most `NAME_MAX`. */
function nameOf(raw: unknown): string {
  const s = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]+/g, " ").trim() : "";
  return s.slice(0, NAME_MAX);
}

/** An address as it is read: `webcal:` and `webcals:` are `https:`; anything else is checked by the fetch. */
function addressOf(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim() || raw.length > ADDRESS_MAX)
    throw new CalendarRefused(400, "address", PROBLEMS.address);
  const s = raw.trim().replace(/^webcals?:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    throw new CalendarRefused(400, "address", PROBLEMS.address);
  }
  if (url.protocol !== "https:") throw new CalendarRefused(400, "scheme", PROBLEMS.scheme);
  if (url.username || url.password) throw new CalendarRefused(400, "credentials", PROBLEMS.credentials);
  return url.href;
}

/** The refusal a failed fetch is said as: its code's sentence, never its message, which names the URL. */
function problemOf(e: unknown): Problem {
  if (e instanceof FetchRefused) return e.code === "url" ? "address" : e.code;
  return "network";
}

export interface CalendarsOptions {
  /** `server/fetch.ts`'s options, for the tests alone: a resolver, the test transport, a shorter time. */
  fetch?: Partial<Omit<FetchOptions, "maxBytes">> & { maxBytes?: number };
  now?: () => Date;
}

/**
 * The person's other calendars, kept in the app's home: one per server, shared by every vault, since
 * they are this machine's and not any vault's.
 */
export class Calendars {
  private readonly file: string;
  private readonly copies: string;
  private readonly parsed = new Map<string, { read: string; calendar: IcsCalendar }>();
  private readonly reading = new Map<string, Promise<Shown>>();

  constructor(
    home: Pick<Home, "dir">,
    private readonly opts: CalendarsOptions = {},
  ) {
    this.file = path.join(home.dir, "calendars.json");
    this.copies = path.join(home.dir, "calendars");
  }

  private now(): Date {
    return this.opts.now?.() ?? new Date();
  }

  /** What is kept; a file that does not read is no calendars, never an error. */
  private load(): Kept[] {
    try {
      const v = JSON.parse(fs.readFileSync(this.file, "utf8")) as { calendars?: unknown };
      return Array.isArray(v.calendars) ? (v.calendars.filter(isKept) as Kept[]) : [];
    } catch {
      return [];
    }
  }

  /** Written whole, readable by this user alone, and moved into place so a crash leaves the old one. */
  private save(list: Kept[]): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify({ calendars: list }, null, 1)}\n`, { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, this.file);
  }

  private copyOf(id: string): string {
    return path.join(this.copies, `${id}.ics`);
  }

  private keep(id: string, text: string): void {
    fs.mkdirSync(this.copies, { recursive: true, mode: 0o700 });
    const tmp = `${this.copyOf(id)}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.renameSync(tmp, this.copyOf(id));
    this.parsed.delete(id);
  }

  list(): Shown[] {
    return this.load().map(show);
  }

  private change(id: string, edit: (k: Kept) => void): Shown {
    const list = this.load();
    const k = list.find((c) => c.id === id);
    if (!k) throw new CalendarRefused(404, "unknown", "There is no such calendar.");
    edit(k);
    this.save(list);
    return show(k);
  }

  /** The text at `address`, read under every limit, or the problem it was refused with. */
  private async fetchText(address: string): Promise<{ text: string } | { problem: Problem }> {
    try {
      const got = await fetchFile(address, {
        maxBytes: MAX_BYTES,
        timeoutMs: READ_TIMEOUT_MS,
        accept: "text/calendar, */*;q=0.5",
        ...this.opts.fetch,
      });
      const text = new TextDecoder("utf-8").decode(got.data);
      return looksLikeCalendar(text) ? { text } : { problem: "not-a-calendar" };
    } catch (e) {
      return { problem: problemOf(e) };
    }
  }

  private room(list: Kept[]): void {
    if (list.length >= MAX_CALENDARS)
      throw new CalendarRefused(409, "full", `There are already ${MAX_CALENDARS} calendars: remove one first.`);
  }

  private add(name: string, address: string | null, text: string): Shown {
    const list = this.load();
    this.room(list);
    const now = this.now().toISOString();
    const id = randomBytes(6).toString("hex");
    this.keep(id, text);
    const kept: Kept = {
      id,
      name: name || readCalendar(text).name || "Calendar",
      address,
      added: now,
      read: now,
      tried: now,
      problem: null,
    };
    list.push(kept);
    this.save(list);
    return show(kept);
  }

  /**
   * Add a calendar by its address. **It is read at once**, and an address that cannot be read is
   * refused and not kept: a secret nobody can use is not one to hold.
   */
  async addAddress(rawName: unknown, rawAddress: unknown): Promise<Shown> {
    const address = addressOf(rawAddress);
    this.room(this.load());
    const got = await this.fetchText(address);
    if ("problem" in got)
      throw new CalendarRefused(ADDRESS_PROBLEMS.has(got.problem) ? 400 : 502, got.problem, PROBLEMS[got.problem]);
    return this.add(nameOf(rawName), address, got.text);
  }

  /** Add a calendar from a file's text: read once, never again. */
  addFile(rawName: unknown, text: unknown): Shown {
    if (typeof text !== "string" || Buffer.byteLength(text) > MAX_BYTES)
      throw new CalendarRefused(400, "too-large", PROBLEMS["too-large"]);
    if (!looksLikeCalendar(text)) throw new CalendarRefused(400, "not-a-calendar", PROBLEMS["not-a-calendar"]);
    return this.add(nameOf(rawName), null, text);
  }

  /** Forget a calendar: its address and its copy. */
  remove(id: string): void {
    const list = this.load();
    if (!list.some((c) => c.id === id)) throw new CalendarRefused(404, "unknown", "There is no such calendar.");
    this.save(list.filter((c) => c.id !== id));
    fs.rmSync(this.copyOf(id), { force: true });
    this.parsed.delete(id);
  }

  /** Read one calendar again now. One read at a time per calendar: a second asker waits for the first. */
  readOne(id: string): Promise<Shown> {
    const running = this.reading.get(id);
    if (running) return running;
    const k = this.load().find((c) => c.id === id);
    if (!k) return Promise.reject(new CalendarRefused(404, "unknown", "There is no such calendar."));
    if (k.address === null) return Promise.resolve(show(k));
    const address = k.address;
    const done = this.fetchText(address)
      .then((got) => {
        const now = this.now().toISOString();
        /* Kept only if it is still there: a calendar removed while it was read leaves no copy. */
        if (!this.load().some((c) => c.id === id)) throw new CalendarRefused(404, "unknown", "There is no such calendar.");
        if ("text" in got) this.keep(id, got.text);
        return this.change(id, (c) => {
          c.tried = now;
          c.problem = "problem" in got ? got.problem : null;
          if ("text" in got) c.read = now;
        });
      })
      .finally(() => this.reading.delete(id));
    this.reading.set(id, done);
    return done;
  }

  /** Read every calendar by address not read in the last `FRESH_MS`: what opening the calendar does. */
  async refresh(): Promise<Shown[]> {
    const now = this.now().getTime();
    const stale = this.load().filter((k) => k.address !== null && (!k.tried || now - Date.parse(k.tried) >= FRESH_MS));
    await Promise.all(stale.map((k) => this.readOne(k.id).catch(() => undefined)));
    return this.list();
  }

  /** A calendar's copy, read and kept parsed until it is read again. */
  private calendarOf(k: Kept): IcsCalendar | undefined {
    if (!k.read) return undefined;
    const had = this.parsed.get(k.id);
    if (had?.read === k.read) return had.calendar;
    let text: string;
    try {
      text = fs.readFileSync(this.copyOf(k.id), "utf8");
    } catch {
      return undefined;
    }
    const calendar = readCalendar(text);
    this.parsed.set(k.id, { read: k.read, calendar });
    return calendar;
  }

  /**
   * How the outside event `uid` of the calendar called `name` stands in its last copy (#739): what a
   * file kept from it is drawn by. Read over the whole calendar, not a range of days, so an event moved
   * far away is `here`, at its new time, and never `gone`. Two calendars may share a name: the first
   * that has the event answers. Never an address, and nothing is fetched — the copy is what was read.
   */
  tie(name: string, uid: string): Tie {
    let read = false;
    for (const k of this.load()) {
      if (k.name !== name) continue;
      const calendar = this.calendarOf(k);
      if (!calendar) continue;
      read = true;
      const tie = tieIn(calendar.events, uid);
      if (tie.state !== "gone") return tie;
    }
    return read ? { state: "gone" } : { state: "absent" };
  }

  /**
   * The occurrence of `uid` in calendar `id` to keep, with the calendar's name (#739): the event when it
   * happens once; for a series, its occurrence starting at `start`. Refused, in words, when there is no
   * such calendar, no such event, or — a series — no occurrence then.
   */
  occurrence(id: string, uid: string, start?: string): { calendar: string; event: TiedEvent; series: boolean } {
    const k = this.load().find((c) => c.id === id);
    if (!k) throw new CalendarRefused(404, "unknown", "There is no such calendar.");
    const events = this.calendarOf(k)?.events ?? [];
    const tie = tieIn(events, uid);
    if (tie.state === "here") return { calendar: k.name, event: tie.event, series: false };
    if (tie.state !== "repeats") throw new CalendarRefused(404, "gone", `${k.name} has no such event.`);
    const when = start === undefined ? undefined : whenOf(start);
    if (!when) throw new CalendarRefused(400, "start", "That event repeats: say which occurrence to keep, by its `start`.");
    const day = when.slice(0, 10);
    const mine = events.filter((e) => e.uid === uid);
    const got = occurrences(mine, nextDay(day, -1), nextDay(day, 1)).find((o) => sameTime({ start: o.start }, { start: when }));
    if (!got) throw new CalendarRefused(404, "gone", `${k.name} has no occurrence of that event then.`);
    return { calendar: k.name, event: tiedOf(got), series: true };
  }

  /** Every calendar's occurrences from `from` to `to`, from the last copy of each. */
  events(from: string, to: string): OutsideOccurrence[] {
    const out: OutsideOccurrence[] = [];
    for (const k of this.load()) {
      const calendar = this.calendarOf(k);
      if (!calendar) continue;
      for (const o of occurrences(calendar.events, from, to)) out.push({ ...o, calendar: k.id });
    }
    return out.sort((a, b) => a.start.localeCompare(b.start));
  }
}

/** An occurrence as a tie answers it: its title, its place and its times. */
const tiedOf = (o: Occurrence): TiedEvent => ({
  title: o.title,
  start: o.start,
  ...(o.end ? { end: o.end } : {}),
  ...(o.where ? { where: o.where } : {}),
});

/** `day` moved by `n` days along the calendar. */
function nextDay(day: string, n: number): string {
  const at = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)) + n, 12));
  return at.toISOString().slice(0, 10);
}

/**
 * How the event `uid` stands among one calendar's `events`: a series when more than one entry has it
 * (an occurrence moved on its own) or it has a rule or added dates; else the event, at its one time;
 * `gone` when none has it, or the one that does is cancelled.
 */
function tieIn(events: readonly IcsEvent[], uid: string): Tie {
  const mine = events.filter((e) => e.uid === uid);
  if (!mine.length) return { state: "gone" };
  const master = mine.find((e) => !e.recurrence);
  if (mine.length > 1 || master?.rule || master?.rdates.length) return { state: "repeats" };
  const event = mine[0]!;
  if (event.cancelled) return { state: "gone" };
  const day = dayOfWhen(event.start);
  const first = occurrences([event], day, day).find((o) => o.uid === uid);
  return first ? { state: "here", event: tiedOf(first) } : { state: "gone" };
}

function isKept(v: unknown): boolean {
  const k = v as Partial<Kept> | null;
  return (
    !!k &&
    typeof k.id === "string" &&
    /^[0-9a-f]{12}$/.test(k.id) &&
    typeof k.name === "string" &&
    (k.address === null || typeof k.address === "string")
  );
}
