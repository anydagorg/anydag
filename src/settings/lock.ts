/**
 * The lock: the app in read-only mode, so somebody can browse without changing anything by
 * accident.
 *
 * **What it stops is every change to a file**: a board's items, a note's text and title, a quiz's
 * form, a table's cells, the task, event and project bars, a status button, a drag on the calendar
 * or the Tasks page, and the sidebar's New, rename, move, delete, upload and drag. What it leaves is
 * everything that only reads or is not a file: opening, search, export,
 * practising a quiz, Settings, and selecting and panning on a board.
 *
 * **It is this browser's, and survives a reload**. A phone can stay
 * locked while the laptop edits, which is the case the lock is most for: a finger brushing a board is
 * how a card gets moved nobody meant to move. So it is {@link writeLocal}, never in `PREF_KEYS`, and
 * every tab of this browser follows it through the `storage` event. `?snapshot=1` reads none of it,
 * as it reads no preference: a picture is a fact about the file, and a snapshot is read-only anyway.
 *
 * Each page asks {@link useLocked} and draws its read-only half; each place that writes asks
 * {@link isLocked} as well, as a floor under the drawing, and says so with {@link refuseLocked} —
 * which shakes the top bar's *Read only* pill rather than letting a press do nothing silently.
 */

import { useEffect, useRef, useSyncExternalStore } from "react";

import { readPref, writeLocal } from "./prefs";

/** Where this browser keeps whether it is locked: `"1"`, or absent. */
export const LOCKED = "dag:locked";
/** Dispatched on `window` when this tab locks or unlocks. Another tab hears `storage` instead. */
export const LOCK_CHANGED = "dag:lock";
/** Dispatched on `window` when something that writes was refused because the app is locked. */
export const LOCK_REFUSED = "dag:lock-refused";

/** The chord, for the pill's Unlock, the dock's Locked chip and the shortcut list: Obsidian's
    ctrl+E is the note editor's inline code, so it is L, for lock. */
export const LOCK_KEYS = "Ctrl+Shift+L";

/** What a control that writes says while the app is locked, before it is pressed and on hover. */
export const LOCK_HINT = `Read only — unlock (${LOCK_KEYS})`;

/**
 * What a control that writes wears while the app is locked: `aria-disabled`, the class hook the
 * chrome styles, and the one sentence a hover explains it with. Spreading nothing when unlocked is
 * deliberate — a control that writes should not carry a lock's attributes all the time.
 */
export function lockedAffordance(locked: boolean): {
  "aria-disabled"?: true;
  "data-dag-readonly-blocked"?: "";
  title?: string;
} {
  return locked ? { "aria-disabled": true, "data-dag-readonly-blocked": "", title: LOCK_HINT } : {};
}

export function isLocked(): boolean {
  return !closing && readPref(LOCKED) === "1";
}

export function setLocked(on: boolean): void {
  if (on === isLocked()) return;
  if (on) locking();
  writeLocal(LOCKED, on ? "1" : null);
  was = on;
  dispatchEvent(new CustomEvent(LOCK_CHANGED, { detail: on }));
}

/* ---------------------------------------------------------------- what was typed before the lock */

/**
 * **What was being typed when the lock arrives is written, not dropped** (#848). The lock is about
 * what happens next: a card's text, a panel field, a table cell, a quiz field or a name typed before
 * it is the person's, as a note's pending text is (its save asks no lock). Each of those editors
 * registers how to finish what it holds with {@link useBeforeLock}, and is called here, before the
 * page hears the lock and draws its read-only half — which closes the card, the panel, the cell and
 * the name box, and draws a quiz as its sheet. While they run, {@link isLocked} still says no, so the
 * write goes the way leaving the field would have sent it, through the same floor every write asks.
 *
 * The order matters, and is why this is not each editor's own `storage` listener: a lock from another
 * tab is a `storage` event, and the browser renders React between two listeners of one event. So
 * every listener this module adds — {@link useLocked}'s, and the one here — hears the change through
 * {@link heard}, and whichever runs first finishes the typing, once, before any page redraws.
 */
const finishers = new Set<() => void>();
/** The lock as it was last heard; `null` until something listened. */
let was: boolean | null = null;
/** How many listeners hear the lock change. While there is one, `was` is what it heard; with none, nobody did. */
let listening = 0;
const listen = (): void => {
  if (listening++ === 0) was = readPref(LOCKED) === "1";
};
const unlisten = (): void => {
  listening -= 1;
};
/** The finishers are running: the lock has not arrived yet, as far as a write is concerned. */
let closing = false;

function locking(): void {
  closing = true;
  try {
    for (const finish of [...finishers]) {
      try {
        finish();
      } catch (e) {
        /* One editor that failed to finish keeps neither the others nor the lock from happening. */
        queueMicrotask(() => {
          throw e;
        });
      }
    }
  } finally {
    closing = false;
  }
}

/** A change of the lock heard, here or from another tab: when it has just turned on, the typing goes first. */
function heard(): void {
  const now = readPref(LOCKED) === "1";
  const before = was;
  was = now;
  if (now && before === false) locking();
}

const onOtherTab = (e: StorageEvent) => {
  if (e.key === LOCKED || e.key === null) heard();
};

/**
 * Register how to finish what this editor holds when the lock arrives: write the draft, commit the
 * cell, put the name. Called synchronously, before the page redraws read-only, with
 * {@link isLocked} still `false`; never for a lock that was already on when the editor opened.
 */
export function beforeLock(finish: () => void): () => void {
  if (finishers.size === 0) {
    listen();
    addEventListener("storage", onOtherTab);
  }
  finishers.add(finish);
  return () => {
    if (!finishers.delete(finish) || finishers.size > 0) return;
    removeEventListener("storage", onOtherTab);
    unlisten();
  };
}

/** {@link beforeLock} for a component, with the latest `finish` it was rendered with. */
export function useBeforeLock(finish: () => void): void {
  const latest = useRef(finish);
  latest.current = finish;
  useEffect(() => beforeLock(() => latest.current()), []);
}

export function toggleLock(): void {
  setLocked(!isLocked());
}

/**
 * Say that something was refused because of the lock. One call wherever a write would have gone, so
 * a press, a key or a drop on a locked page is answered rather than ignored. Returns `false`, for the
 * callers that answer a write with whether it landed.
 */
export function refuseLocked(): false {
  dispatchEvent(new CustomEvent(LOCK_REFUSED));
  return false;
}

/** Is the press, key or drop that is about to write allowed? Refuses, and says so, when it is not. */
export function mayEdit(): boolean {
  return isLocked() ? refuseLocked() : true;
}

function subscribe(onChange: () => void): () => void {
  listen();
  /* `heard` first: what was being typed is written before this page redraws read-only. */
  const onLock = () => {
    heard();
    onChange();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key !== LOCKED && e.key !== null) return;
    heard();
    onChange();
  };
  addEventListener(LOCK_CHANGED, onLock);
  addEventListener("storage", onStorage);
  return () => {
    removeEventListener(LOCK_CHANGED, onLock);
    removeEventListener("storage", onStorage);
    unlisten();
  };
}

/** Whether the app is locked, for a component that draws differently when it is. */
export function useLocked(): boolean {
  return useSyncExternalStore(subscribe, isLocked, () => false);
}
