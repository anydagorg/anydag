/**
 * A file moved from somewhere else while a page holds it (#607, #1065, #1068).
 *
 * The sidebar renames and moves files; a page holds what was typed and not written yet — a
 * save on its debounce, one in flight, one waiting on its retry timer, a conflict not yet answered.
 * Moving the file under it and then opening it under the new name remounted the page, and what it
 * held went to the name the file no longer had, or nowhere. So a page that holds a file says so
 * here, and whatever moves files asks it to **carry** the move: it writes what it holds first, holds
 * its own queue of writes while the file moves, and then takes the new name and keeps its editor,
 * as a title written on the page itself already does. The old name receives nothing after the move.
 * A note's page (`NoteView`) holds its file this way, a quiz's or a table's (`useDocFile`), and a
 * board's (`BoardApp`, through `useBoard`'s `hold`): its writes are patches, queued one at a time.
 */

import type { FileKind, Made } from "@/board/useBoard";

/** What the move did: the name a file of a kind now has, or `null` when it was not moved. */
export type Moved = (name: string, kind: FileKind) => string | null;

/** A page holding a file. `hold` resolves once everything it held is written and its writes are
 *  stopped; the function it resolves to gives it the name the file has now (`null`: it stayed) and
 *  resolves once the page holds the file there. */
export type Holder = {
  /** Names are a kind's own: a note and a table may share one. */
  kind: FileKind;
  name(): string;
  hold(): Promise<(to: string | null) => Promise<void>>;
};

const holders = new Set<Holder>();
/** The moves running now: a page is writing what it holds, or a file is moving. */
const running = new Set<Promise<unknown>>();

/** Say this page holds a file, for as long as it does. Returns what takes it away. */
export function holdFile(holder: Holder): () => void {
  holders.add(holder);
  return () => void holders.delete(holder);
}

/**
 * Run a move of files with every page that holds one of them carried across it: `touches` says
 * which names the move may take away, and the move resolves to its result and what it did. A page
 * is told its new name before this resolves, so opening the file under that name afterwards finds a
 * page that already holds it.
 */
export async function carried<T>(
  touches: (name: string, kind: FileKind) => boolean,
  move: () => Promise<{ result: T; moved: Moved }>,
): Promise<T> {
  const holding = [...holders].filter((h) => touches(h.name(), h.kind));
  /* Counted as running with no page to carry too: until it answers, the move is only a guess (#631). */
  const carry = holding.length ? across(holding, move) : move().then((got) => got.result);
  running.add(carry);
  const drop = () => void running.delete(carry);
  void carry.then(drop, drop);
  return carry;
}

/** Hold every page on a touched file, run the move, and give each its new name. */
async function across<T>(holding: Holder[], move: () => Promise<{ result: T; moved: Moved }>): Promise<T> {
  const names = holding.map((h) => h.name());
  const released = await Promise.all(holding.map((h) => h.hold()));
  let moved: Moved = () => null;
  try {
    const got = await move();
    moved = got.moved;
    return got.result;
  } finally {
    await Promise.allSettled(released.map((release, i) => release(moved(names[i], holding[i].kind))));
  }
}

/**
 * Settles once every move running now has, or `null` when none is. Whatever would move a page to its
 * file's new name for it — the tabs, following the listing — waits for this first: the sidebar draws a
 * move before it is made (`guess.ts`), and the page is still writing under the old name (#1065).
 */
export function carrying(): Promise<void> | null {
  return running.size ? Promise.allSettled([...running]).then(() => undefined) : null;
}

/** One file of a kind moved from `from` to `to` (`null`: it did not move). */
export const movedTo =
  (kind: FileKind, from: string, to: string | null): Moved =>
  (name, k) =>
    k === kind && name === from ? to : null;

/** `carried` for one file a route renames: it answers the name the file has now, or why it did not. */
export const carriedFile = (kind: FileKind, from: string, rename: () => Promise<Made>): Promise<Made> =>
  carried(
    (n, k) => k === kind && n === from,
    () => rename().then((made) => ({ result: made, moved: movedTo(kind, from, "name" in made ? made.name : null) })),
  );
