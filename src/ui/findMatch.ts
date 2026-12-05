/**
 * What find and run matches in the page's memory, and in what order (#676, decision 2.2).
 *
 * The field has three groups. **Files and places, and commands, are matched here**, against what the
 * page already holds — the listing's names and titles, the five places, the published commands —
 * so they answer on the key that was pressed. **Passages are the server's** (`useSearch`): the page
 * never holds the vault's text (`docs/architecture/search.md`).
 *
 * On a vault of 10,000 files the names are folded once, when the listing changes (`fileHay`), and a
 * key costs one `includes` per file and a sort of what matched: 4 ms on average (`limits.md`,
 * *Find and run*). No DOM and no React, so the order is a unit test (`test/find-run.test.ts`).
 */
import { collation } from "@/locale";

import { labelOf, type Entry } from "./tree";

/** Accents off and lower case: `café` finds `Cafe`. The search index folds the same way. */
export const foldText = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** What is typed, as the words every one of which must match. */
export const termsOf = (query: string): string[] => foldText(query).split(/\s+/).filter(Boolean);

/** One thing the field can match by name: its words folded once, and what it is called. */
export interface Hay<T> {
  item: T;
  /** The label, folded: what a match at the start of a word is judged on. */
  label: string;
  /** Everything a word may match in: the label, and for a file its path. */
  all: string;
  /** What is drawn, for the tie-break. */
  shown: string;
}

/** A file as the field matches it: its title or leaf, then its whole path. */
export function fileHay(e: Entry): Hay<Entry> {
  const shown = labelOf(e);
  const label = foldText(shown);
  return { item: e, label, all: `${label} ${foldText(e.name)}`, shown };
}

/** A command, a place: by its label alone. */
export function labelHay<T>(item: T, shown: string): Hay<T> {
  const label = foldText(shown);
  return { item, label, all: label, shown };
}

/** Where `t` starts a word of `s`: at its start, or after a space, a slash, a dash or a dot. */
function startsWord(s: string, t: string): boolean {
  if (s.startsWith(t)) return true;
  for (let i = s.indexOf(t); i > 0; i = s.indexOf(t, i + 1)) if (/[\s/._(-]/.test(s[i - 1]!)) return true;
  return false;
}

/**
 * How well `h` answers `terms`, lower first, or `-1` for not at all: 0 when its label starts with
 * the first word, 1 when every word starts a word of its label, 2 when every word is somewhere in
 * its label or path.
 */
export function rankOf(h: Hay<unknown>, terms: readonly string[]): number {
  for (const t of terms) if (!h.all.includes(t)) return -1;
  if (h.label.startsWith(terms[0]!)) return 0;
  return terms.every((t) => startsWord(h.label, t)) ? 1 : 2;
}

/**
 * The best `limit` of `hay` for `terms`: by rank, then the shorter label (`export` before
 * `export-old-final`), then the label in the reader's order. Empty terms match nothing — the empty
 * field shows the recent files, not the vault (decision 2.2).
 */
export function best<T>(hay: readonly Hay<T>[], terms: readonly string[], limit: number): T[] {
  if (terms.length === 0) return [];
  const found: { h: Hay<T>; rank: number }[] = [];
  for (const h of hay) {
    const rank = rankOf(h, terms);
    if (rank >= 0) found.push({ h, rank });
  }
  const order = collation({ numeric: true });
  found.sort((a, b) => a.rank - b.rank || a.h.shown.length - b.h.shown.length || order.compare(a.h.shown, b.h.shown));
  return found.slice(0, limit).map((f) => f.h.item);
}

/** A file's folder, said quietly after it: `launch` for `launch/Write the copy`, nothing at the top. */
export function folderOf(name: string): string {
  const at = name.lastIndexOf("/");
  return at < 0 ? "" : name.slice(0, at);
}
