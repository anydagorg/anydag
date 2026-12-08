/**
 * Maps keyed by document names, on every side of the wire: the server makes them, and the MCP tools and
 * the page read them back. No browser, no `@/` aliases: the local server bundles this.
 */

/** A copy is the caller's to write in, whatever the map it was made from. */
type Writable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * A map keyed by document names, a copy of `from` when given, with `over`'s entries on top. It has no
 * prototype, so a name that is a key of `Object.prototype` is a name like any other: `valueOf` is not
 * found until a document is called that, and one called `__proto__` is kept (#988). **A copy of one
 * is made with this too**: `{ ...map }` gives the prototype back.
 */
/* The literal, not `Object.assign` onto `Object.create(null)`: that copy is half as slow again on 50,000 names. */
export const nameMap = <T extends object>(from?: T, over?: T): T & Writable<T> =>
  ({ __proto__: null, ...from, ...over }) as unknown as T & Writable<T>;

/** What `/__board/list` answers by document name. */
const BY_NAME = ["titles", "tasks", "projects", "joins", "events", "tags", "created", "ids", "questions", "sizes"] as const;

/**
 * A listing off the wire, its maps by name made name maps again (#1118): `JSON.parse` gives plain
 * objects. One it lacks is made empty.
 */
export function namedListing<T extends object>(listing: T): T {
  const out = { ...listing } as Record<string, unknown>;
  for (const field of BY_NAME) out[field] = nameMap(out[field] as object | undefined);
  return out as T;
}
