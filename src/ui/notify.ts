/**
 * How a reminder reaches the person (#737): the system's notification, through the desktop app's
 * bridge (`window.anydagDesktop.notify`, `desktop/preload.ts`) or a browser's `Notification`.
 *
 * **The desktop needs no permission**: the shell shows it from the main process, and a press on it
 * brings the window forward and tells the page the notification's tag. **A browser asks once**, at the
 * first event with a reminder still ahead — never on a load with none — and remembers that it asked
 * (`NOTIFY_ASKED`), so a refusal, or a prompt dismissed, is not asked again on every load. Settings →
 * Calendar says which it is, and offers the one ask a browser still allows when it was never answered.
 */
import { useEffect, useState } from "react";

import { NOTIFY_ASKED, readPref, writeLocal } from "@/settings/prefs";
import { desktop } from "@/vault/desktop";

/**
 * Whether a reminder can be shown here: by the desktop app, by a browser that allowed it, refused,
 * not answered, or a browser with no notifications at all.
 */
export type NotifyState = "desktop" | "granted" | "denied" | "default" | "unsupported";

/** Told on `window` when this page asked, so Settings redraws the answer. */
const CHANGED = "dag:notify";

/** Whether the shell or the browser can show a notification now, and if not, why. */
export function notifyState(): NotifyState {
  if (desktop()?.notify) return "desktop";
  if (typeof Notification === "undefined") return "unsupported";
  const p = Notification.permission;
  return p === "granted" || p === "denied" ? p : "default";
}

/** Whether this browser has asked for permission before. */
export const askedBefore = (): boolean => readPref(NOTIFY_ASKED) === "1";

/**
 * Ask the browser for permission, and remember that it was asked. Settings' button calls it from a
 * press; the reminders' hook calls it once, at the first reminder ahead, and never again.
 */
export async function askToNotify(): Promise<NotifyState> {
  writeLocal(NOTIFY_ASKED, "1");
  if (notifyState() === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      /* An engine that wants a press first: the answer stays `default`, and Settings has the button. */
    }
  }
  try {
    dispatchEvent(new CustomEvent(CHANGED));
  } catch {
    /* No `window`. */
  }
  return notifyState();
}

/** One notification: its tag (a reminder's id), its title and its line. */
export interface Note {
  tag: string;
  title: string;
  body: string;
}

/**
 * Show `note`, calling `onOpen` when it is pressed in a browser (the desktop's press arrives through
 * {@link onDesktopOpen}). Resolves `false` when nothing could be shown: no permission, or no support.
 */
export async function showNote(note: Note, onOpen: () => void): Promise<boolean> {
  const shell = desktop()?.notify;
  if (shell) {
    try {
      return await shell.show(note);
    } catch {
      return false;
    }
  }
  if (notifyState() !== "granted") return false;
  try {
    const shown = new Notification(note.title, { body: note.body, tag: note.tag });
    shown.onclick = () => {
      try {
        window.focus();
      } catch {
        /* A browser that will not raise the window still opens the calendar in it. */
      }
      onOpen();
      shown.close();
    };
    return true;
  } catch {
    return false;
  }
}

/** Hear the desktop app's notifications being pressed, by tag. A no-op in a browser. */
export function onDesktopOpen(listener: (tag: string) => void): () => void {
  return desktop()?.notify?.onOpen(listener) ?? (() => undefined);
}

/** {@link notifyState}, kept current: redrawn when this page asks and when the browser's answer changes. */
export function useNotifyState(): NotifyState {
  const [state, setState] = useState(notifyState);
  useEffect(() => {
    const again = () => setState(notifyState());
    addEventListener(CHANGED, again);
    let status: PermissionStatus | undefined;
    navigator.permissions
      ?.query({ name: "notifications" as PermissionName })
      .then((s) => {
        status = s;
        s.addEventListener("change", again);
      })
      .catch(() => undefined);
    return () => {
      removeEventListener(CHANGED, again);
      status?.removeEventListener("change", again);
    };
  }, []);
  return state;
}
