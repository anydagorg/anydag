/**
 * A file moved from somewhere else while a page holds it (#607).
 *
 * The sidebar renames and moves files; the note page holds what was typed and not written yet — a
 * save on its debounce, one in flight, one waiting on its retry timer, a conflict not yet answered.
 * Moving the file under it and then opening it under the new name remounted the page, and what it
 * held went to the name the file no longer had, or nowhere. So a page that holds a file says so
 * here, and whatever moves files asks it to **carry** the move: it writes what it holds first, holds
 * its own queue of writes while the file moves, and then takes the new name and keeps its editor,
 * as a title written on the page itself already does. The old name receives nothing after the move.
 */

/** What the move did: the name a file now has, or `null` when it was not moved. */
export type Moved = (name: string) => string | null;

/** A page holding a file. `hold` resolves once everything it held is written and its writes are
 *  stopped; the function it resolves to gives it the name the file has now (`null`: it stayed) and
 *  resolves once the page holds the file there. */
export type Holder = {
  name(): string;
  hold(): Promise<(to: string | null) => Promise<void>>;
};

const holders = new Set<Holder>();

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
  touches: (name: string) => boolean,
  move: () => Promise<{ result: T; moved: Moved }>,
): Promise<T> {
  const holding = [...holders].filter((h) => touches(h.name()));
  if (holding.length === 0) return (await move()).result;
  const names = holding.map((h) => h.name());
  const released = await Promise.all(holding.map((h) => h.hold()));
  let moved: Moved = () => null;
  try {
    const got = await move();
    moved = got.moved;
    return got.result;
  } finally {
    await Promise.allSettled(released.map((release, i) => release(moved(names[i]))));
  }
}

/** One file moved from `from` to `to` (`null`: it did not move). */
export const movedTo =
  (from: string, to: string | null): Moved =>
  (name) =>
    name === from ? to : null;
