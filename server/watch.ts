/**
 * `@parcel/watcher`, one start or stop at a time (#1048). Its native backend is one for the process,
 * dropped when its last subscription ends — or when the only one asked for fails. A subscription
 * asked for while that happens takes the dropped backend: **it resolves and then hears nothing, for
 * good.** Taking turns costs nothing, since the backend holds one lock across each start and stop.
 * Every watcher in the server is started here.
 */
import watcher from "@parcel/watcher";

let turn: Promise<unknown> = Promise.resolve();

function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const done = turn.then(job);
  turn = done.catch(() => undefined);
  return done;
}

/** `watcher.subscribe`, and its subscription's `unsubscribe`, each in turn with every other. */
export async function subscribe(
  dir: string,
  on: watcher.SubscribeCallback,
  opts: watcher.Options,
): Promise<watcher.AsyncSubscription> {
  const sub = await inTurn(() => watcher.subscribe(dir, on, opts));
  return { unsubscribe: () => inTurn(() => sub.unsubscribe()) };
}
