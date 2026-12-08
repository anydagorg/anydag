/**
 * `@parcel/watcher`, and what the server does about two of its faults. Every watcher in the server is
 * started here.
 *
 * **One start or stop at a time** (#1048). Its native backend is one for the process, dropped when
 * its last subscription ends — or when the only one asked for fails. A subscription asked for while
 * that happens takes the dropped backend: it resolves and then hears nothing, for good. Taking turns
 * costs nothing, since the backend holds one lock across each start and stop.
 *
 * **Every folder is watched twice** (#992). Its debounce thread copies a watcher's pending events and
 * then clears them under two separate locks, and what the watching thread adds in between is erased,
 * delivered to no one (parcel-bundler/watcher#265; the fix, #266, unmerged at 2.6.0). Each watcher
 * has a list of its own and the lists are drained one after another, so a second watcher still holds
 * what a drain erased from the first. It is told to ignore a path nothing makes, which is what gets it
 * a list of its own; inotify gives a folder one watch however many ask. What one says again of a file
 * that is as it was when the other said it is dropped (`unechoed`), so a listener hears a change once.
 */
import fs from "node:fs";

import watcher from "@parcel/watcher";

/** The path the second watcher ignores besides the caller's: nothing makes it. */
const SECOND = ".anydag/second-watcher";

let turn: Promise<unknown> = Promise.resolve();

function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const done = turn.then(job);
  turn = done.catch(() => undefined);
  return done;
}

/**
 * `watcher.subscribe`, twice, and its `unsubscribe`, each in turn with every other. It resolves once
 * the first watcher hears, as soon as one watcher would: the second is started in the same turn, and a
 * second that cannot be made leaves the folder watched once.
 */
export function subscribe(dir: string, on: watcher.SubscribeCallback, opts: watcher.Options): Promise<watcher.AsyncSubscription> {
  const heard = unechoed(on);
  const subs: watcher.AsyncSubscription[] = [];
  /* One after the other: the first to go leaves the backend to the second. */
  const stop = (): Promise<void> =>
    inTurn(async () => {
      const [first, second] = subs;
      try {
        await first?.unsubscribe();
      } finally {
        await second?.unsubscribe();
      }
    });
  return new Promise((hears, fails) => {
    inTurn(async () => {
      subs.push(await watcher.subscribe(dir, heard(0), opts));
      hears({ unsubscribe: stop });
      subs.push(await watcher.subscribe(dir, heard(1), { ...opts, ignore: [...(opts.ignore ?? []), SECOND] }));
    }).catch(fails); // after `hears`, this says nothing: the folder is watched once
  });
}

/**
 * `on` for the two watchers of one folder, `0` and `1`: an event one of them has said is not said
 * again by the other while the file at its path is as it was then.
 */
export function unechoed(on: watcher.SubscribeCallback): (which: 0 | 1) => watcher.SubscribeCallback {
  /* A path, to who said what about it last, for the other to be measured against. */
  const said = new Map<string, string>();
  return (which) => (err, events) => {
    if (err) return on(err, events);
    const news = events.filter((ev) => {
      const what = `${ev.type} ${stateOf(ev.path)}`;
      if (said.get(ev.path) === `${1 - which} ${what}`) {
        said.delete(ev.path);
        return false;
      }
      said.set(ev.path, `${which} ${what}`);
      return true;
    });
    if (news.length) on(null, news);
  };
}

/** What is at `abs`, as far as a change to it would show. */
function stateOf(abs: string): string {
  try {
    const st = fs.lstatSync(abs);
    return `${st.ino} ${st.size} ${st.mtimeMs}`;
  } catch {
    return "gone";
  }
}
