/**
 * The local server's request and answer schemas start here: the registry its OpenAPI document is
 * generated from, the way a body's field is read, and the answers every route shares — the refusal,
 * the 409 that hands back the text that won. One file per family beside this one holds that family's
 * bodies, answers and rows (`server/openapi.ts` puts the rows together).
 *
 * Load-bearing:
 * - **A field is read by the route's own check, moved here, never by a second one.** `field` pairs
 *   what the document says a field is (`doc`, a zod schema turned into JSON Schema) with the function
 *   the handler used to read it (`read`), which throws the route's own `Http` refusal — so a body
 *   read through its schema (`bodyAs` in `server/http.ts`) is refused with the same status and the
 *   same sentence as before #531, and **in the same order**: zod reads an object's fields in the
 *   order they are declared and a thrown refusal stops it there, so each body declares its fields in
 *   the order its handler checked them.
 * - **Only the checks a handler made before anything else move into the schema.** A check made after
 *   the route read the vault (a 404 for a missing document comes first) stays in the handler, after
 *   that read, and its field is `kept`: described, handed over as it came. So is a field the handler
 *   only coerces (`String(body.name ?? "")`) — the answer of `/__board/delete` echoes `name` as it
 *   was sent, which a coercion here would change.
 * - **A body is an open object**, as every handler read it: a field nobody names is kept, never
 *   refused; a field the document names and the handler does not read is documentation.
 * - **A missing field is not a `null` one.** A field whose handler asked `"status" in body` is
 *   `field(…, "skip")`: absent stays absent and its reader never runs. One whose handler read
 *   `undefined` as a value (`textKind(body.kind)` refuses it) is `field(…, "read")`.
 * - **A field of a type its `doc` does not take is refused before anything reads it** (#910, #556,
 *   #425): a `400` that names it (`` `to` is a string, not a number ``), and no reader or handler
 *   ever sees it. `body` checks every field it is given against its own schema's JSON types — the
 *   type, a list's items, an object's named fields; a `null` only where the doc says `nullable` — in
 *   the order the fields are declared, before the first reader runs. Only the *type* is checked here:
 *   a value of the right type is still the reader's or the handler's to refuse, in its own words. So
 *   a `kept` field is handed over as it came, but never as a type its handler would have to coerce
 *   (`String(x)` once made `false.md` of `name: false`, and a 500 of `{"toString": 1}`).
 */

import { z } from "zod";

import { type Answer, type Json, note, registry } from "../../api/openapi/document";
import { err } from "../http";

/** The local server's registry: every schema named here is a component of its document. */
export const LOCAL = registry();

export const named = <T extends z.ZodType>(id: string, description: string, s: T): T => note(LOCAL, s, { id, description });
export const about = <T extends z.ZodType>(description: string, s: T): T => note(LOCAL, s, { description });

/** `doc` as the JSON Schema keywords a field carries into the document. */
function keywords(doc: z.ZodType): Json {
  const { $schema: _, ...rest } = z.toJSONSchema(doc, {
    io: "input",
    target: "draft-2020-12",
    unrepresentable: "throw",
  }) as Json;
  return rest;
}

// -- the type a field's doc takes ----------------------------------------------------------------

/** A JSON value's type, as JSON Schema names it (a whole number is an `integer`, and a `number` too). */
function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

const SAID: Record<string, string> = {
  string: "a string",
  number: "a number",
  integer: "a whole number",
  boolean: "`true` or `false`",
  object: "an object",
  array: "a list",
  null: "`null`",
};

/** `s`, or what its `$ref` names among the root's `$defs`; `null` for a reference that lands nowhere. */
function resolve(s: Json, root: Json): Json | null {
  const ref = typeof s.$ref === "string" ? /^#\/\$defs\/(.+)$/.exec(s.$ref) : null;
  if (!ref) return s;
  const target = (root.$defs as Record<string, Json> | undefined)?.[ref[1]!];
  return target ? resolve(target, root) : null;
}

const alternativesOf = (s: Json): Json[] | null => {
  const alts = s.anyOf ?? s.oneOf;
  return Array.isArray(alts) ? (alts as Json[]) : null;
};

/** The JSON types a schema's keywords take at its top, or `null` for any. */
function typesOf(schema: Json, root: Json): Set<string> | null {
  const s = resolve(schema, root);
  if (!s) return null;
  const alts = alternativesOf(s);
  if (alts) {
    const each = alts.map((a) => typesOf(a, root));
    return each.some((t) => !t) ? null : new Set(each.flatMap((t) => [...t!]));
  }
  if (s.const !== undefined) return new Set([typeOf(s.const)]);
  if (Array.isArray(s.enum)) return new Set(s.enum.map(typeOf));
  if (typeof s.type === "string") return new Set([s.type]);
  if (Array.isArray(s.type)) return new Set(s.type as string[]);
  return null;
}

const fits = (types: Set<string>, v: unknown): boolean => {
  const t = typeOf(v);
  return types.has(t) || (t === "integer" && types.has("number"));
};

/** Where a value is not of a type its schema takes: the path to it, what was wanted there, what came. */
interface Wrong {
  at: string;
  wanted: string;
  got: string;
}

/** Where `v` is not of a type `schema` takes, and what was wanted there; `null` when it is. */
function wrongType(schema: Json, v: unknown, at: string, root: Json = schema): Wrong | null {
  const s = resolve(schema, root);
  if (!s) return null;
  const alts = alternativesOf(s);
  if (alts) {
    const inner = wrongInOneOf(alts, v, at, root);
    if (inner !== undefined) return inner;
  }
  const types = typesOf(s, root);
  if (!types) return null;
  if (!fits(types, v)) return { at, wanted: [...types].map((t) => SAID[t] ?? t).join(" or "), got: SAID[typeOf(v)]! };
  return wrongInside(s, v, at, root);
}

/**
 * Among alternatives, the ones of the value's own type: `null` when one takes it all, else the first
 * one's complaint about what is inside it; `undefined` when none is of its type.
 */
function wrongInOneOf(alts: Json[], v: unknown, at: string, root: Json): Wrong | null | undefined {
  let inner: Wrong | undefined;
  for (const a of alts) {
    const t = typesOf(a, root);
    if (t && !fits(t, v)) continue;
    const wrong = wrongType(a, v, at, root);
    if (!wrong) return null;
    inner ??= wrong;
  }
  return inner;
}

/** A list's items and an object's named fields, each against its own schema. */
function wrongInside(s: Json, v: unknown, at: string, root: Json): Wrong | null {
  if (Array.isArray(v) && s.items && typeof s.items === "object") {
    for (const [i, x] of v.entries()) {
      const wrong = wrongType(s.items as Json, x, `${at}[${i}]`, root);
      if (wrong) return wrong;
    }
    return null;
  }
  if (typeOf(v) !== "object" || !s.properties || typeof s.properties !== "object") return null;
  for (const [k, p] of Object.entries(s.properties as Record<string, Json>)) {
    const x = (v as Record<string, unknown>)[k];
    const wrong = x === undefined ? null : wrongType(p, x, `${at}.${k}`, root);
    if (wrong) return wrong;
  }
  return null;
}

/** A field's JSON Schema, by the zod schema it is: `field`'s and `kept`'s doc, kept for `body`. */
const DOCS = new WeakMap<z.ZodType, Json>();

/** `s`'s JSON Schema, or `null` when it has none to check against (a transform alone). */
function docOf(s: z.ZodType): Json | null {
  const known = DOCS.get(s);
  if (known) return known;
  try {
    return keywords(s);
  } catch {
    return null;
  }
}

/** The 400 for the first field, in the body's order, that `raw` sends as a type its doc does not take. */
function refuseWrongTypes(raw: unknown, docs: [string, Json][]): void {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  for (const [key, doc] of docs) {
    const v = (raw as Record<string, unknown>)[key];
    if (v === undefined) continue;
    const wrong = wrongType(doc, v, key);
    if (wrong) throw err(400, `\`${wrong.at}\` is ${wrong.wanted}, not ${wrong.got}`);
  }
}

/**
 * A body field read by `read` and described as `doc`. `"skip"`: a missing field stays missing and
 * `read` sees only what was sent (`null` included); `"read"`: `read(undefined)` runs for a missing
 * one, and must answer something other than `undefined`.
 */
export function field<T>(
  doc: z.ZodType,
  description: string,
  read: (raw: unknown) => T,
  absent: "skip",
): z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<Awaited<T>, unknown>>>;
export function field<T>(
  doc: z.ZodType,
  description: string,
  read: (raw: unknown) => T,
  absent: "read",
): z.ZodPipe<z.ZodOptional<z.ZodUnknown>, z.ZodTransform<Awaited<T>, unknown>>;
export function field<T>(doc: z.ZodType, description: string, read: (raw: unknown) => T, absent: "skip" | "read"): z.ZodType {
  const meta = { ...keywords(doc), description };
  /* zod refuses an absent key whose schema does not take `undefined` in ("nonoptional"), whatever
     the schema would make of it: `.optional()` before the reader lets `read(undefined)` run, after
     it skips the reader. */
  const field =
    absent === "skip"
      ? z
          .unknown()
          .transform((raw) => read(raw))
          .optional()
      : z
          .unknown()
          .optional()
          .transform((raw) => read(raw));
  DOCS.set(field, meta);
  return note(LOCAL, field, meta);
}

/** A body field the handler reads itself, after something else: described, and handed over as it came. */
export function kept(doc: z.ZodType, description: string): z.ZodOptional<z.ZodUnknown> {
  const meta = { ...keywords(doc), description };
  const field = z.unknown().optional();
  DOCS.set(field, meta);
  return note(LOCAL, field, meta);
}

/**
 * `then`, the body's object (or the object and what reads it after), with its fields' types checked
 * first, in their order (`refuseWrongTypes`). A preprocess is a pipe from a transform, which the
 * document describes by what it leads to, so the body's JSON Schema is `then`'s, byte for byte.
 */
function checked<S extends Record<string, z.ZodType>, T extends z.ZodType>(shape: S, then: T) {
  const docs = Object.entries(shape).flatMap(([key, s]): [string, Json][] => {
    const doc = docOf(s);
    return doc ? [[key, doc]] : [];
  });
  return z.preprocess((raw) => {
    refuseWrongTypes(raw, docs);
    return raw;
  }, then);
}

/**
 * A request body: its fields, declared in the order the handler checks them, and the ones a request
 * must send to be answered with anything but a refusal.
 */
export function body<S extends Record<string, z.ZodType>>(
  id: string,
  description: string,
  shape: S,
  required: (keyof S & string)[] = [],
) {
  return checked(shape, note(LOCAL, z.looseObject(shape), { id, description, ...(required.length ? { required } : {}) }));
}

/**
 * `body`, then `then` over what its fields read: the handler's checks of two fields together, or of
 * fields whose order against another field's a field alone cannot keep. It throws the handler's own
 * refusal, as a field's `read` does.
 */
export function bodyThen<S extends Record<string, z.ZodType>, R>(
  id: string,
  description: string,
  shape: S,
  required: (keyof S & string)[],
  then: (read: z.output<z.ZodObject<S, z.core.$loose>>) => R,
) {
  const piped = z.looseObject(shape).transform((read) => then(read));
  return checked(shape, note(LOCAL, piped, { id, description, ...(required.length ? { required } : {}) }));
}

/** A query or header parameter's schema, with its description. */
export const param = <T extends z.ZodType>(description: string, s: T): T => about(description, s);

/** A JSON answer. */
export const json = (description: string, schema: z.ZodType): Answer => ({ description, schema });

// -- what every answer may be -------------------------------------------------------------------

export const Refusal = named(
  "Refusal",
  "Every refusal: `error` is a sentence for a person. `code`, where there is one, is what a client branches on; `reason` says why a model could not be reached.",
  z.object({
    error: z.string(),
    code: z.string().optional(),
    reason: about(
      "Why a model provider could not be used: `code` is the provider's state (`not-installed`, `needs-key`, `busy`, `timeout`, …).",
      z.object({ code: z.string(), provider: z.string() }).optional(),
    ),
  }),
);

const Conflict = named(
  "Conflict",
  "A write whose `base` is not the file's sha1 any more: nothing was written. `base` and `text` are the file as it is now — rebase the edit on them and send it again with that `base`.",
  z.object({
    error: z.string(),
    base: about("The sha1 of the text that won.", z.string()),
    text: about("The text that won.", z.string()),
  }),
);

/** What may be in a 409 of a route that writes under a `base`: the text that won, or a refusal. */
export const ConflictOrRefusal = named(
  "ConflictOrRefusal",
  "The text that won (`Conflict`), or a refusal with no text: the file kept changing, or a chat has no turn running.",
  z.union([Conflict, Refusal]),
);
