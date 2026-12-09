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
 *
 * **A full queue is said** (#1067). When inotify's queue holds `fs.inotify.max_queued_events` events
 * nobody has read, the kernel drops what comes next and queues one `IN_Q_OVERFLOW`, which the library
 * skips without a word (`InotifyBackend::handleEvents`; parcel-bundler/watcher#280, open at 2.6.0):
 * the callback is never handed the error that would say changes were lost. A queue that overflowed is
 * read all at once when its reader runs again, and comes out as one batch, or a few within a second,
 * as large as the queue over the kernel events each reported change took — 16,384 empty files, 8,192
 * written ones, 4,096 saved by a rename. So a watcher that says an eighth of the queue within a second
 * (`burst`) is taken to have missed changes, and the callback is handed `Overflowed` after the batch,
 * as it would be handed the library's own error. A burst that big without an overflow is said too; it
 * costs a walk and a read of what is open, which that many changes cost anyway.
 */
import fs from "node:fs";

import watcher from "@parcel/watcher";

/** The path the second watcher ignores besides the caller's: nothing makes it. */
const SECOND = ".anydag/second-watcher";

/**
 * What a watcher's callback is handed when it may have missed changes: the queue's overflow, said by
 * no one else on Linux. The library's own errors (Windows' "Buffer overflow") come the same way.
 */
class Overflowed extends Error {
  constructor() {
    super("Events may have been dropped: the inotify queue may have overflowed");
    this.name = "Overflowed";
  }
}

/** How long a full queue takes to be said once its reader runs again, however the debounce splits it. */
export const DRAIN_MS = 1_000;

/**
 * How many events said within `DRAIN_MS` mean the queue may have overflowed: an eighth of it, so a
 * change that took up to eight kernel events is caught. `null` off Linux, where no queue is skipped.
 */
export const OVERFLOW_AT = process.platform === "linux" ? Math.max(1, Math.floor(queueSize() / 8)) : null;

/** `fs.inotify.max_queued_events`, the kernel's default when it cannot be read. */
export function queueSize(): number {
  try {
    const n = Number.parseInt(fs.readFileSync("/proc/sys/fs/inotify/max_queued_events", "utf8"), 10);
    if (n > 0) return n;
  } catch {
    /* no /proc: the default */
  }
  return 16_384;
}

/**
 * Whether the events a watcher said, `n` at a time, were `most` or more within `DRAIN_MS` — what a
 * queue that overflowed comes out as. Counted afresh after each yes, so a long burst says it again
 * for every `most` more.
 */
export function burst(most: number, now: () => number = () => performance.now()): (n: number) => boolean {
  const heard: { at: number; n: number }[] = [];
  let sum = 0;
  return (n) => {
    const at = now();
    heard.push({ at, n });
    sum += n;
    while (heard.length && at - heard[0]!.at > DRAIN_MS) sum -= heard.shift()!.n;
    if (sum < most) return false;
    heard.length = 0;
    sum = 0;
    return true;
  };
}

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
  const heard = overflows(unechoed(on), on);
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
 * `heard`, and `on` handed `Overflowed` after a batch that makes a `burst`. Only the first watcher's
 * batches are counted: the second's are the same ones again.
 */
function overflows(
  heard: (which: 0 | 1) => watcher.SubscribeCallback,
  on: watcher.SubscribeCallback,
): (which: 0 | 1) => watcher.SubscribeCallback {
  const full = OVERFLOW_AT === null ? null : burst(OVERFLOW_AT);
  return (which) => {
    const said = heard(which);
    if (which !== 0 || !full) return said;
    return (err, events) => {
      said(err, events);
      if (!err && full(events.length)) on(new Overflowed(), []);
    };
  };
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
