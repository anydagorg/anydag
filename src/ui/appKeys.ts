import { desktop } from "@/vault/desktop";

/**
 * The keys every page shares (#681, decisions 6.0, 6.2 and 6.3), as data.
 *
 * The board has a vocabulary of its own — the leader, `space` then a letter (`edit/bindings.ts`) —
 * and keeps it. **Everything that is the app's has a chord with a modifier**, because a modifier
 * chord is not a character: it works while the caret is in a note, where `space` types a space, and
 * on a row or a button, where `space` presses it. This table is what the window's handler
 * (`ui/useAppKeys.ts`) matches, and what every place that prints one of these chords reads — the
 * sidebar's field, find and run's commands, the tooltips and Settings' Keyboard shortcuts — so a
 * chord moved here moves everywhere, and none is typed twice.
 *
 * Pure: a key is matched from its fields, so the table is tested without a window
 * (`test/app-keys.test.ts`).
 */
export type AppChord = "find" | "newTask" | "details" | "assistant" | "sidebar" | "settings" | "nextRegion" | "previousRegion";

interface Chord {
  /** The modifier: Ctrl, or ⌘ on macOS (either is heard on every system). `false` for a bare key. */
  mod: boolean;
  shift: boolean;
  /** `KeyboardEvent.key` values that mean it, lower case. */
  keys: readonly string[];
  /** `KeyboardEvent.code`, the physical key: what a hand learns when a layout moves the character. */
  code: string;
  /** How the key itself is written on a keycap: `K`, `\`, `F6`. */
  cap: string;
  /** What it does, in the shortcut list's words. */
  label: string;
}

export const APP_CHORDS: Readonly<Record<AppChord, Chord>> = {
  find: { mod: true, shift: false, keys: ["k"], code: "KeyK", cap: "K", label: "Find and run: a file, a place or a command" },
  newTask: {
    mod: true,
    shift: false,
    keys: ["enter"],
    code: "Enter",
    cap: "Enter",
    label: "In find and run: make a task in Inbox from what is typed",
  },
  details: {
    mod: true,
    shift: true,
    /* Shift turns the backslash into a bar on most layouts. */
    keys: ["\\", "|"],
    code: "Backslash",
    cap: "\\",
    label: "Show or hide Details",
  },
  assistant: { mod: true, shift: false, keys: ["j"], code: "KeyJ", cap: "J", label: "Show or hide the Assistant" },
  sidebar: {
    mod: true,
    shift: false,
    keys: ["\\"],
    code: "Backslash",
    cap: "\\",
    label: "Put the sidebar away, or bring it back",
  },
  settings: { mod: true, shift: false, keys: [","], code: "Comma", cap: ",", label: "Settings" },
  nextRegion: { mod: false, shift: false, keys: ["f6"], code: "F6", cap: "F6", label: "The next region of the window" },
  previousRegion: { mod: false, shift: true, keys: ["f6"], code: "F6", cap: "F6", label: "The region before" },
};

/**
 * The chords the window's handler answers itself. The sidebar's and Settings' have their own, and
 * `newTask` is find and run's: it is heard inside the field alone (`isAppChord`), since on a page
 * `Ctrl/⌘+Enter` means other things — finishing a task's row, leaving a board's source.
 */
const HEARD: readonly AppChord[] = ["find", "details", "assistant", "nextRegion", "previousRegion"];

export interface KeyLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** Whether a press is this chord. A letter is matched by its character, or by its key where the layout writes no Latin letter. */
function isChord(e: KeyLike, c: Chord): boolean {
  if (e.altKey || e.shiftKey !== c.shift || (e.ctrlKey || e.metaKey) !== c.mod) return false;
  const key = e.key.toLowerCase();
  if (c.keys.includes(key)) return true;
  return e.code === c.code && !/^[a-z0-9]$/.test(key);
}

/** Whether a press is the chord of that name: for the surface a chord belongs to, to ask of its own keys. */
export const isAppChord = (e: KeyLike, name: AppChord): boolean => isChord(e, APP_CHORDS[name]);

/** The shared chord a press is, or `null`. */
export function appChordOf(e: KeyLike): AppChord | null {
  return HEARD.find((name) => isChord(e, APP_CHORDS[name])) ?? null;
}

/** Whether the keys are written for macOS: the desktop app on it, or a browser that says it is one. */
function onMac(): boolean {
  if (desktop()?.platform === "darwin") return true;
  return typeof navigator !== "undefined" && /Mac/.test(navigator.platform ?? "");
}

/**
 * How a chord is written on a control, in a list or in a tooltip: `Ctrl+K`, `Ctrl+Shift+\`, `F6` —
 * `⌘K` and `⌘⇧\` on macOS, where that is how the keys are labelled.
 */
export function chordName(name: AppChord, mac = onMac()): string {
  const c = APP_CHORDS[name];
  if (mac) return `${c.mod ? "⌘" : ""}${c.shift ? "⇧" : ""}${c.cap}`;
  return [c.mod ? "Ctrl" : null, c.shift ? "Shift" : null, c.cap].filter(Boolean).join("+");
}

/** The chord as `aria-keyshortcuts` says it to a screen reader: `Control+K`, and `Meta+K` on macOS. */
export function ariaKeys(name: AppChord, mac = onMac()): string {
  const c = APP_CHORDS[name];
  return [c.mod ? (mac ? "Meta" : "Control") : null, c.shift ? "Shift" : null, c.cap].filter(Boolean).join("+");
}

/** The chord as the shortcut list writes every key: `⌃K`, `⌃⇧\`, `⇧F6`. */
export function sheetKey(name: AppChord): string {
  const c = APP_CHORDS[name];
  return `${c.mod ? "⌃" : ""}${c.shift ? "⇧" : ""}${c.cap}`;
}

/** The same chord as keycaps, one per key, for a row that draws each in a `<kbd>`. */
export function chordCaps(name: AppChord, mac = onMac()): string[] {
  const c = APP_CHORDS[name];
  if (mac) return [`${c.mod ? "⌘" : ""}${c.shift ? "⇧" : ""}${c.cap}`];
  return [c.mod ? "Ctrl" : null, c.shift ? "Shift" : null, c.cap].filter((k): k is string => k !== null);
}
