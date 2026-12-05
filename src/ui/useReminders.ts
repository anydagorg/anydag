/**
 * Reminders, while the app is open (#737, decision C2.2): the page's half.
 *
 * `dueReminders` (`src/calendar/remind.ts`) says what is due; this runs it **on every change to the
 * vault's events** — so a moved event's reminder moves and a trashed one's goes, with nothing to
 * cancel — and again at the next reminder's moment, at most a minute on. Each one is shown once: its
 * id is kept for the session and in this browser (`REMINDERS_SHOWN`, per vault), so a reload in the
 * same minute or a second tab does not show it again. **Nothing is shown later** for a reminder that
 * fell while the app was closed, beyond the event's start.
 *
 * A browser is asked for its permission once, at the first reminder ahead (`askToNotify`). Pressing a
 * notification opens the calendar on its day, and the event in it takes the focus ({@link
 * useReminderFocus}).
 */
import { useEffect, useRef, useState } from "react";

import { whenWords } from "@/calendar/model";
import { dueReminders, keptFired, type Reminder, startsIn } from "@/calendar/remind";
import { useZone } from "@/calendar/usePrefs";
import type { NoteEvent } from "@/note/event";
import { readPref, REMINDERS_SHOWN, writeLocal } from "@/settings/prefs";

import { askedBefore, askToNotify, notifyState, onDesktopOpen, showNote } from "./notify";

/** What a reminder needs of the listing: the events, and the titles they are called by. */
interface Listing {
  loaded: boolean;
  events: Readonly<Record<string, NoteEvent>>;
  titles: Readonly<Record<string, string>>;
}

/** The ids this browser has shown in this vault, with their moments, read whatever was stored. */
function storedShown(): Record<string, number> {
  try {
    const raw = JSON.parse(readPref(REMINDERS_SHOWN) ?? "{}") as unknown;
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** A note's title, or the leaf of its name. */
const titleOf = (name: string, titles: Readonly<Record<string, string>>) =>
  titles[name] ?? name.slice(name.lastIndexOf("/") + 1).replace(/\.(note\.)?md$/, "");

/** What a reminder's notification says: when it starts, in how long, and where. */
function noteBody(event: NoteEvent, r: Reminder, now: number): string {
  const when = whenWords({ start: r.start, ...(r.end ? { end: r.end } : {}) });
  const parts = [`Starts ${startsIn(r.begins, now)}`, when];
  if (event.where) parts.push(event.where);
  return parts.join(" · ");
}

/**
 * Show the reminders of `list`'s events as they fall due, and call `onOpen` with a pressed one's
 * event and the occurrence's start (none for one shown before a reload: the event's own). Off for a snapshot (`off`), which is a picture, never a clock.
 */
export function useReminders(list: Listing, onOpen: (name: string, start?: string) => void, off = false): void {
  const [zone] = useZone();
  /* This session's shown ids; the stored ones are read again at every look, for a second tab's. */
  const shown = useRef(new Set<string>());
  /* What a shown notification's tag was, so a press on the desktop's knows its occurrence. */
  const byTag = useRef(new Map<string, Reminder>());
  const open = useRef(onOpen);
  open.current = onOpen;
  const titles = useRef(list.titles);
  titles.current = list.titles;
  const asked = useRef(false);

  useEffect(() => {
    if (off) return undefined;
    return onDesktopOpen((tag) => {
      /* A tag is `name@date@moment`; one shown before a reload is known by its name alone. */
      const r = byTag.current.get(tag);
      const name = r?.name ?? tag.split("@").slice(0, -2).join("@");
      if (name) open.current(name, r?.start);
    });
  }, [off]);

  useEffect(() => {
    if (off || !list.loaded) return undefined;
    const events = list.events;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      const now = Date.now();
      const stored = keptFired(storedShown(), now);
      const fired = new Set([...shown.current, ...Object.keys(stored)]);
      const { due, next, ahead } = dueReminders(events, now, zone, fired);
      /* The one ask, at the first reminder there is reason to show — never on a load with none. */
      if ((ahead || due.length) && !asked.current && notifyState() === "default" && !askedBefore()) {
        asked.current = true;
        void askToNotify();
      }
      for (const r of due) {
        shown.current.add(r.id);
        stored[r.id] = r.at;
        byTag.current.set(r.id, r);
        const event = events[r.name]!;
        void showNote({ tag: r.id, title: titleOf(r.name, titles.current), body: noteBody(event, r, now) }, () =>
          open.current(r.name, r.start),
        );
      }
      if (due.length) writeLocal(REMINDERS_SHOWN, JSON.stringify(stored));
      if (next !== undefined) timer = setTimeout(look, Math.max(0, next - Date.now()));
    };
    look();
    return () => clearTimeout(timer);
  }, [list.events, list.loaded, zone, off]);
}

/* -- the event a notification opened ------------------------------------------------------------ */

let wanted: string | null = null;
const FOCUS = "dag:reminder-focus";

/** Ask the calendar to put `name`'s event in front once it is drawn: what a pressed notification does. */
export function focusEvent(name: string): void {
  wanted = name;
  try {
    dispatchEvent(new CustomEvent(FOCUS));
  } catch {
    /* No `window`. */
  }
}

/**
 * On the Calendar page: the event a notification asked for, scrolled into view and focused as soon as
 * it is drawn (`data-dag-cal-item`), then forgotten. Gives up after a few seconds of frames, for an
 * event the calendar's filters hide.
 */
export function useReminderFocus(): void {
  const [name, setName] = useState(wanted);
  useEffect(() => {
    const on = () => setName(wanted);
    addEventListener(FOCUS, on);
    return () => removeEventListener(FOCUS, on);
  }, []);
  useEffect(() => {
    if (!name) return undefined;
    let frame = 0;
    let tries = 0;
    const done = () => {
      wanted = null;
      setName(null);
    };
    const find = () => {
      const el = document.querySelector<HTMLElement>(`[data-dag-cal-item="${CSS.escape(name)}"]`);
      if (el) {
        el.scrollIntoView({ block: "center", inline: "nearest" });
        el.focus({ preventScroll: true });
        return done();
      }
      if (++tries > 180) return done();
      frame = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(frame);
  }, [name]);
}
