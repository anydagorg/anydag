/**
 * PR18 — routes refuse, and never coerce (promise P8, #837). Bodies are generated from each write
 * route's schema in `docs/api/local.openapi.json`, then bent off it, and sent to a fresh server on a
 * seeded vault:
 *
 *  - R1 a body the schema takes is never answered with a 5xx, and a refusal of it is in words, with no
 *    byte of the vault written;
 *  - R2 a body bent off its schema — a field of a type the schema does not take, a required field
 *    left out, not JSON, not an object — is a 400 in words, with no byte written; a field of the
 *    wrong type is a 400 that names it, whatever else the body says;
 *  - R3 a body naming what is not there — a document, a trash entry, a template; or naming it with
 *    `""` — and a date that does not read are refused in words, with no byte written;
 *  - R4 a field the schema does not name changes nothing: the same body without it answers the same
 *    and leaves the same bytes (a body is an open object, so it is not refused — it is ignored);
 *  - R5 a body far too large is never a 5xx, and refused, writes nothing.
 *
 * "Never a 5xx" has one exception: a 502 or a 503 that says a server this one reaches did not answer
 * or is not set (`sync/pair`, `feedback`) — the route's row lists it (`answers.setup.ts` holds that),
 * and it is held as a refusal: in words, with no byte written.
 *
 * One finding is held in the run, tested on its own at the foot of this file: F-44 (a name left out is a
 * 404, not a 400). What the run still holds of that case is said where it does. F-43 (a field of the
 * wrong type read as text, #910), F-45 (a 400 five rows did not list, #912), F-46 (a vault path too long
 * for the disk was a 500, #913), F-47 (a folder made where a file is, or a name through a file, was a
 * 500, #914) and F-100 (a name that is a key of `Object.prototype` was a 500, #988) are fixed, and their
 * tests are plain ones.
 *
 * fast-check, not Schemathesis: it keeps the property in Node and in the gate, at the gate's count
 * and seed, and it sees what Schemathesis cannot — the vault's bytes before and after, so "no byte
 * written" is checked, not assumed — on the real routes in this process, with no server to start.
 * The schemas are the document's own, read here with Ajv, so a body is generated from what a client
 * of the HTTP API reads.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Ajv2020 } from "ajv/dist/2020.js";
import fc from "fast-check";
import { afterAll, describe, expect, it, vi } from "vitest";

import { BOARD } from "../../test/server/helpers";
import { finding } from "../finding";
import { LIMIT, runs } from "../runs";
import type { Answer, Server } from "./harness";
import { bodySchema, comparable as comparableBytes, NOTE, namesEveryWrite, queryOf, seeded, vaultBytes } from "./routes";

type Json = Record<string, any>;

/** A folder each case may open or make a vault in: never the repository, never the home. */
const OUTSIDE = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-qa-vaults-"));
afterAll(() => fs.rmSync(OUTSIDE, { recursive: true, force: true }));

/* -- what a field may be: the schema's, and the values that reach past a 404 ------------------- */

const NAMES = ["Notes/a", "Tasks/t", "Tasks/u", "Events/e", "Projects/Launch", "b", "q", "t", "f.pdf", "c"];
const DAYS = ["2026-12-10", "2026-12-11", "2027-01-15"];
const TIMES = ["2026-12-10T10:00", "2026-12-11T08:30+00:00"];

/**
 * Values a field is drawn from beside what its schema alone would give, by its name — so a body
 * names a document that is there, a date that reads, an op a table knows. A route that names a
 * field otherwise has its own (`ROUTE_HINTS`). `closed`: only these, never a generated string — a
 * path a vault is opened or made at must stay in `OUTSIDE`, and an address must not leave the machine.
 */
const HINTS: Record<string, unknown[]> = {
  name: NAMES,
  to: ["Notes/z", "Archive/a", "Liftoff", "Tasks/v"],
  kind: ["board", "note", "quiz", "table", "file"],
  text: ["Some words.", NOTE, BOARD, "# Heading\n"],
  title: ["A title", "Launch", "Ship it"],
  folder: ["Notes", "New", ""],
  tag: ["web", "site"],
  from: ["web"],
  template: ["Templates/Meeting"],
  due: DAYS,
  start: [...DAYS, ...TIMES],
  end: [...DAYS, ...TIMES],
  until: DAYS,
  day: DAYS,
  date: ["2026-12-11", "2026-12-18"],
  target: DAYS,
  week: ["2026-W50", "2026-W51"],
  where: ["Room 9", "https://example.invalid/room"],
  remind: ["30m", "1h"],
  repeat: ["weekly", "daily"],
  who: ["claude", "codex"],
  parent: [1, 2, "#2", null],
  by: [1, 2, "#2", null],
  milestone: ["Alpha"],
  project: ["Launch"],
  id: ["v1"],
  provider: ["claude", "custom", "anthropic"],
  model: ["a-model"],
  dataUrl: [
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  ],
  markdown: ["## Three? {#q3}\n- [x] y\n- [ ] n\n"],
};

/** By route, then field: `HINTS`' `closed` lists. */
const CLOSED: Record<string, Record<string, unknown[]>> = {
  "POST /api/vaults/open": { path: [OUTSIDE, path.join(OUTSIDE, "missing")] },
  "POST /api/vaults/create": { parent: [OUTSIDE, path.join(OUTSIDE, "missing")] },
  "POST /api/sync/pair": { server: ["http://127.0.0.1:9", "not an address"] },
  "POST /api/sync/link": { passphrase: ["a passphrase that is long enough"] },
  "POST /api/calendars/add": { address: ["http://127.0.0.1:9/calendar.ics", "not an address"] },
};

const ROUTE_HINTS: Record<string, Record<string, unknown[]>> = {
  "POST /__board/patch": {
    ops: [[{ id: "one", body: "changed" }], [{ insert: "```md {#two}\nnew\n```", after: "one" }], [{ meta: { title: "P" } }]],
  },
  "POST /__board/table": {
    name: ["t"],
    ops: [
      [{ op: "cell", tab: "deals", row: "racme", column: "name", value: "Initech" }],
      [{ op: "addRow", tab: "deals", values: { name: "Hooli" } }],
    ],
  },
  "POST /__board/quiz": {
    name: ["q"],
    ops: [[{ op: "set", markdown: "## Three? {#q3}\n- [x] y\n- [ ] n\n" }], [{ op: "remove", id: "q1" }]],
  },
  "POST /__board/event/occurrence": { name: ["Events/e"] },
  "POST /__board/event": { name: ["Events/e", "Notes/a"] },
  "POST /__board/project": { name: ["Projects/Launch"] },
  "POST /__board/components/delete": { name: ["c", "components/c"] },
  "POST /__board/views/keep": { name: ["Theirs"], view: [{ layout: "board" }, {}] },
  "POST /__board/views/rename": { name: ["Theirs"] },
  "POST /api/vaults/create": { name: ["made"] },
};

/* -- a body from a schema ----------------------------------------------------------------------- */

const ajv = new Ajv2020({ strict: false, validateFormats: false });
const compiled = new WeakMap<object, ReturnType<typeof ajv.compile>>();
/** Whether `value` is what `schema` takes. */
function takes(schema: Json, value: unknown): boolean {
  let v = compiled.get(schema);
  if (!v) compiled.set(schema, (v = ajv.compile(schema)));
  return v(value) as boolean;
}

/** The keywords that say what a value of the right type may be, not what type it is. */
const VALUE_KEYWORDS = new Set([
  "minLength",
  "maxLength",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minProperties",
  "maxProperties",
  "required",
  "additionalProperties",
  "propertyNames",
]);

/** A JSON value's type, as a schema names it. */
const jsonType = (v: unknown): string =>
  v === null
    ? "null"
    : Array.isArray(v)
      ? "array"
      : typeof v === "number"
        ? "number"
        : typeof v === "object"
          ? "object"
          : typeof v;

/** `s` with only its types left: an `enum` or a `const` is the type of its values, and every bound is gone. */
const typesOnly = new WeakMap<object, Json>();
function typeOnly(s: Json): Json {
  let t = typesOnly.get(s);
  if (!t) {
    t = {};
    for (const [k, v] of Object.entries(s)) Object.assign(t, typeKeyword(k, v));
    typesOnly.set(s, t);
  }
  return t;
}

/** One keyword of a schema, as `typeOnly` keeps it: by type, or not at all. */
function typeKeyword(k: string, v: unknown): Json {
  if (VALUE_KEYWORDS.has(k) || k === "description" || k === "default" || k === "examples") return {};
  if (k === "enum" && Array.isArray(v)) return { type: [...new Set(v.map(jsonType))] };
  if (k === "const") return { type: jsonType(v) };
  if (k === "properties" && v && typeof v === "object")
    return { properties: Object.fromEntries(Object.entries(v as Record<string, Json>).map(([p, x]) => [p, typeOnly(x)])) };
  if ((k === "anyOf" || k === "oneOf") && Array.isArray(v)) return { anyOf: v.map((x: Json) => typeOnly(x)) };
  if (k === "items" && v && typeof v === "object" && !Array.isArray(v)) return { items: typeOnly(v as Json) };
  return { [k]: v };
}

/** Whether `value` is of a type `schema` takes — a value it would refuse for its length, its pattern or its range still is. */
const takesType = (schema: Json, value: unknown): boolean => takes(typeOnly(schema), value);

const anyJson: fc.Arbitrary<unknown> = fc.oneof(
  fc.string({ maxLength: 8 }),
  fc.integer({ min: -5, max: 50 }),
  fc.boolean(),
  fc.constant(null),
);

/** An arbitrary of the values `s` takes; `key` is the field's name, for its hints. */
function gen(s: Json, key: string | undefined, route: string): fc.Arbitrary<unknown> {
  if (s.const !== undefined) return fc.constant(s.const);
  if (Array.isArray(s.enum)) return fc.constantFrom(...s.enum);
  const alts = s.anyOf ?? s.oneOf;
  if (Array.isArray(alts)) return fc.oneof(...alts.map((a: Json) => gen(a, key, route)));
  if (Array.isArray(s.type)) return fc.oneof(...s.type.map((t: string) => gen({ ...s, type: t }, key, route)));
  const hinted = key !== undefined ? (ROUTE_HINTS[route]?.[key] ?? HINTS[key]) : undefined;
  const closed = key !== undefined ? CLOSED[route]?.[key] : undefined;
  const own = (base: fc.Arbitrary<unknown>): fc.Arbitrary<unknown> => {
    if (closed) {
      const fit = closed.filter((x) => takes(s, x));
      return fit.length ? fc.constantFrom(...fit) : base;
    }
    const fit = (hinted ?? []).filter((x) => takes(s, x));
    return fit.length ? fc.oneof({ arbitrary: fc.constantFrom(...fit), weight: 4 }, { arbitrary: base, weight: 1 }) : base;
  };
  switch (s.type) {
    case "string":
      /* A pattern is drawn from (a data URL), not filtered for: a filter a random string never passes never ends. */
      return own(
        typeof s.pattern === "string"
          ? fc.stringMatching(new RegExp(s.pattern), { maxLength: 40 }).filter((x) => takes(s, x))
          : fc
              .string({ minLength: s.minLength ?? 0, maxLength: Math.max(Math.min(s.maxLength ?? 12, 12), s.minLength ?? 0) })
              .filter((x) => takes(s, x)),
      );
    case "integer":
      return own(fc.integer({ min: Math.max(s.minimum ?? -5, -5), max: Math.min(s.maximum ?? 50, 50) }));
    case "number":
      return own(fc.oneof(fc.integer({ min: -5, max: 500 }), fc.double({ noNaN: true, noDefaultInfinity: true })));
    case "boolean":
      return own(fc.boolean());
    case "null":
      return fc.constant(null);
    case "array":
      return own(fc.array(gen(s.items ?? {}, key, route), { maxLength: 3 }));
    case "object":
      return own(objectOf(s, route));
    default:
      return own(anyJson);
  }
}

function objectOf(s: Json, route: string): fc.Arbitrary<Json> {
  const props = (s.properties ?? {}) as Record<string, Json>;
  const keys = Object.keys(props);
  if (!keys.length) {
    if (s.additionalProperties === false) return fc.constant({});
    return fc.dictionary(fc.constantFrom("a", "theme", "zoom"), anyJson, { maxKeys: 2 });
  }
  return fc.record(Object.fromEntries(keys.map((k) => [k, gen(props[k]!, k, route)])), {
    requiredKeys: (s.required ?? []).filter((k: string) => keys.includes(k)),
  }) as fc.Arbitrary<Json>;
}

/* -- bending a body off its schema -------------------------------------------------------------- */

/** Fields that name what must already be there, by route: left out, a body is answered 404 or 400. */
const NAMES_A_THING: Record<string, string[]> = {
  "POST /__board/components/delete": ["name"],
  "POST /__board/from-template": ["template"],
  "POST /__board/rename": ["name"],
  "POST /__board/duplicate": ["name"],
  "POST /__board/delete": ["name"],
  "POST /__board/retitle": ["name"],
  "POST /__board/task": ["name"],
  "POST /__board/task/log": ["name"],
  "POST /__board/event": ["name"],
  "POST /__board/event/occurrence": ["name"],
  "POST /__board/table": ["name"],
  "POST /__board/quiz": ["name"],
  "POST /__board/task/plan": ["name"],
  "POST /__board/project": ["name"],
  "POST /__board/project/rename": ["name"],
  "POST /__board/task/parent": ["name"],
  "POST /__board/task/blocked-by": ["name"],
  "POST /__board/task/take": ["name"],
  "POST /__board/task/back": ["name"],
  "POST /__board/turn": ["name"],
  "POST /__board/rmdir": ["name"],
  "POST /__board/mvdir": ["name"],
  "POST /__board/trash/restore": ["id"],
  "POST /__board/trash/delete": ["id"],
  "POST /__board/tags/apply": ["name"],
  "POST /__board/views/rename": ["id"],
  "POST /__board/views/remove": ["id"],
};

/** Fields that are a date or a time, by route: one that does not read is refused. */
const DATES: Record<string, string[]> = {
  "POST /__board/task": ["due", "start"],
  "POST /__board/event": ["start", "end", "until"],
  "POST /__board/event/occurrence": ["date", "start", "end"],
  "POST /__board/task/plan": ["week", "day"],
  "POST /__board/project": ["target"],
  "POST /__board/project/create": ["target"],
};
const NOT_DAYS = ["2026-02-30", "2026-13-01", "next tuesday", "12/10/2026", "2026-12-10T25:00", "2026-W54", "W50"];

/** A request: its query (beside the vault's) and its body, or the raw text sent as one. */
interface Sent {
  query: Record<string, string>;
  body: Json;
  raw?: string;
}

type Bend = Sent &
  (
    | { kind: "valid" }
    | { kind: "wrong-type" | "missing" | "names-nothing" | "bad-date" | "huge"; field: string; plain: Sent }
    | { kind: "not-json"; plain: Sent }
    | { kind: "extra"; plain: Sent }
  );

/**
 * A value of another type than `s` takes, made from `was` where it can be: `[was]`, which a coercion
 * reads back as `was`; `{"toString": 1}`, which a coercion throws on (#556).
 */
function otherType(s: Json, was: unknown): fc.Arbitrary<unknown> {
  const tries: unknown[] = [
    [was],
    was !== null && typeof was === "object" ? JSON.stringify(was) : String(was),
    1,
    0,
    true,
    false,
    {},
    [],
    null,
    "1",
    [1],
    { toString: 1 },
  ];
  const fit = tries.filter((x) => !takesType(s, x));
  return fit.length ? fc.constantFrom(...fit) : fc.constant(undefined);
}

/** Values a query parameter is drawn from, by route: a name and a kind that go together. */
const QUERY_HINTS: Record<string, Record<string, string>[]> = {
  "POST /__board/patch": [{ name: "b" }],
  "POST /__board/put": [
    { name: "Notes/a", kind: "note" },
    { name: "b", kind: "board" },
    { name: "q", kind: "quiz" },
    { name: "t", kind: "table" },
  ],
  "POST /__board/asset": [{ name: "b" }],
  "POST /__board/upload": [{ name: "Notes/a", kind: "note" }, { name: "b" }],
  "POST /__board/assets/sweep": [{ name: "b" }],
};

/** The query a route is sent: its hints, or what its parameters' schemas take. */
function queryArb(route: string): fc.Arbitrary<Record<string, string>> {
  const params = queryOf(route);
  if (!params.length) return fc.constant({});
  const hinted = QUERY_HINTS[route];
  const generated = fc.record(
    Object.fromEntries(params.map((p) => [p.name, gen(p.schema, p.name, route).map(String) as fc.Arbitrary<string>])),
    { requiredKeys: params.filter((p) => p.required).map((p) => p.name) },
  ) as fc.Arbitrary<Record<string, string>>;
  return hinted ? fc.oneof({ arbitrary: fc.constantFrom(...hinted), weight: 4 }, { arbitrary: generated, weight: 1 }) : generated;
}

function bends(route: string, schema: Json | null): fc.Arbitrary<Bend> {
  const sent: fc.Arbitrary<Sent> = fc
    .tuple(queryArb(route), schema ? objectOf(schema, route) : fc.constant({}))
    .map(([query, body]) => ({ query, body }));
  const props = schema ? Object.keys(schema.properties ?? {}) : [];
  const required = schema ? ((schema.required ?? []) as string[]).filter((k) => props.includes(k)) : [];
  const refs = NAMES_A_THING[route] ?? [];
  const queryNames = queryOf(route).some((p) => p.name === "name");
  const dates = DATES[route] ?? [];
  const strings = props.filter((k) => takes(schema!.properties[k], "x"));
  const out: { arbitrary: fc.Arbitrary<Bend>; weight: number }[] = [
    { arbitrary: sent.map((x) => ({ ...x, kind: "valid" as const })), weight: 4 },
  ];
  if (!schema) return fc.oneof(...out);
  out.push(
    {
      arbitrary: fc
        .tuple(sent, fc.constantFrom("{", "[]", "null", '"text"', "42", "{'a': 1}"))
        .map(([x, raw]) => ({ ...x, raw, kind: "not-json" as const, plain: x })),
      weight: 1,
    },
    {
      arbitrary: fc
        .tuple(
          sent,
          fc.dictionary(fc.constantFrom("zzz", "__proto_", "extra", "Name", "BASE"), anyJson, { minKeys: 1, maxKeys: 2 }),
        )
        .map(([x, more]) => ({ query: x.query, body: { ...more, ...x.body }, kind: "extra" as const, plain: x })),
      weight: 2,
    },
  );
  if (props.length)
    out.push({
      arbitrary: fc
        .tuple(sent, fc.constantFrom(...props))
        .chain(([x, field]) =>
          otherType(schema.properties[field], x.body[field] ?? HINTS[field]?.[0] ?? "x").map((v) => ({
            query: x.query,
            body: { ...x.body, [field]: v },
            kind: "wrong-type" as const,
            field,
            plain: x,
          })),
        )
        .filter((x) => x.body[x.field] !== undefined),
      weight: 4,
    });
  if (required.length)
    out.push({
      arbitrary: fc.tuple(sent, fc.constantFrom(...required)).map(([x, field]) => {
        const { [field]: _, ...rest } = x.body;
        return { query: x.query, body: rest, kind: "missing" as const, field, plain: x };
      }),
      weight: 2,
    });
  if (refs.length || queryNames)
    out.push({
      arbitrary: fc
        .tuple(
          sent,
          fc.constantFrom(...refs, ...(queryNames ? ["?name"] : [])),
          fc.constantFrom("", "Nope/nothing-here", "no-such-id0"),
        )
        .map(([x, field, v]) =>
          field === "?name"
            ? { query: { ...x.query, name: v }, body: x.body, kind: "names-nothing" as const, field, plain: x }
            : { query: x.query, body: { ...x.body, [field]: v }, kind: "names-nothing" as const, field, plain: x },
        ),
      weight: 2,
    });
  if (dates.length)
    out.push({
      arbitrary: fc
        .tuple(sent, fc.constantFrom(...dates), fc.constantFrom(...NOT_DAYS))
        .map(([x, field, v]) => ({
          query: x.query,
          body: { ...x.body, [field]: v },
          kind: "bad-date" as const,
          field,
          plain: x,
        }))
        /* An `until` sent with `repeat: null` ends a repeat the same write removes: it is not read. */
        .filter((x) => !(x.field === "until" && x.body.repeat === null)),
      weight: 2,
    });
  if (strings.length)
    out.push({
      arbitrary: fc.tuple(sent, fc.constantFrom(...strings)).map(([x, field]) => ({
        query: x.query,
        body: { ...x.body, [field]: "x".repeat(3 * 1024 * 1024) },
        kind: "huge" as const,
        field,
        plain: x,
      })),
      weight: 1,
    });
  return fc.oneof(...out);
}

/* -- the routes this property runs, and the ones it leaves out ---------------------------------- */

const LEFT_OUT: Record<string, string> = {
  "POST /__board/file":
    "its body is an attachment's bytes, not JSON: there is no schema to generate from or bend; its refusals are a type (415) and a size (413), held by test/server/files-specific.test.ts",
  "POST /__board/chat/block":
    "answers only a chat's own MCP server, by its `X-AnyDag-Chat` header during a running turn: any other caller is a 403 before the body is read",
  "POST /__board/chat/access":
    "answers only a chat's own MCP server, by its `X-AnyDag-Chat` header during a running turn: any other caller is a 403 before the body is read",
};

const RUN = [
  "POST /__board/templates/starters",
  "POST /__board/task/number",
  "POST /__board/assets/sweep",
  "POST /api/sync/unlink",
  "POST /api/sync/now",
];
/** The routes with no body: only R1, with none and with `{}`. */
const NO_BODY = new Set(RUN);

/* -- one case ----------------------------------------------------------------------------------- */

const said = (a: Answer): string => (typeof a.body === "string" ? a.body : String(a.body.error ?? a.body.message ?? ""));

const comparable = (s: Server): Record<string, string> => comparableBytes(s.env.root);

const target = (at: string, query: Record<string, string>): string => {
  const q = new URLSearchParams(query).toString();
  return q ? `${at}?${q}` : at;
};

/* `answers.setup.ts` throws on an answer the route's row does not list. */
const send = (s: Server, method: string, at: string, x: Sent): Promise<Answer> =>
  s.call(method, target(at, x.query), x.raw ?? x.body);

/** A 502 or 503: a server this one reaches did not answer, or none is set. */
const elsewhere = (status: number): boolean => status === 502 || status === 503;

/** F-44: the fields that name a thing, which a route reads as `""` when left out. */
const NAMING = new Set(["name", "id", "template"]);

/** A refusal in words, and not a byte of the vault written. */
function refused(what: string, a: Answer, before: Record<string, string>, s: Server) {
  expect(a.status, `${what}: answered ${a.status} ${JSON.stringify(a.body).slice(0, 300)}`).toBeGreaterThanOrEqual(400);
  expect(said(a).trim().length, `${what}: refused with no words`).toBeGreaterThan(0);
  expect(vaultBytes(s.env.root), `${what}: refused (${a.status}) and wrote`).toEqual(before);
}

async function one(route: string, b: Bend): Promise<void> {
  const [method, at] = route.split(" ") as [string, string];
  const s = await seeded();
  const twins: Server[] = [];
  /* The same request with the bend undone, on a server of its own. */
  const unbent = async (x: Sent): Promise<{ a: Answer; s: Server }> => {
    const t = await seeded();
    twins.push(t);
    return { a: await send(t, method, at, x), s: t };
  };
  try {
    const before = vaultBytes(s.env.root);
    const a = await send(s, method, at, b);
    const what = `${route} ${b.kind}${"field" in b ? ` \`${b.field}\`` : ""} ${JSON.stringify(b.query)} ${
      b.raw ?? JSON.stringify(b.body).slice(0, 300)
    }`;
    if (elsewhere(a.status)) return refused(what, a, before, s);
    expect(a.status, `${what} → ${JSON.stringify(a.body).slice(0, 300)}`).toBeLessThan(500);
    switch (b.kind) {
      case "valid":
      case "huge":
        if (a.status >= 400) refused(what, a, before, s);
        return;
      case "wrong-type": {
        /* Refused before anything reads the body, whatever else the body says: a 400 that names the
           field. Only a refusal of the address itself comes first — the document `?name` names is not
           there — and the same request with the field of its type is refused alike. */
        refused(what, a, before, s);
        if (a.status === 400 && said(a).includes(`\`${b.field}`)) return;
        const plain = await unbent(b.plain);
        expect(
          `${plain.a.status} ${said(plain.a)}`,
          `${what}: a field of the wrong type is refused ${a.status} "${said(a)}", not a 400 naming it, and unbent it is not`,
        ).toBe(`${a.status} ${said(a)}`);
        return;
      }
      case "missing":
      case "not-json": {
        refused(what, a, before, s);
        if (a.status === 400) return;
        /* F-44: a name left out is read as `""` and not found. Held: a 404 in words, with no byte written. */
        if (b.kind === "missing" && NAMING.has(b.field) && a.status === 404) return;
        /* Another refusal is the route's for a field it reads before this one — a document that is not
           there — and the same request unbent is refused alike. */
        const plain = await unbent(b.plain);
        expect(`${plain.a.status} ${said(plain.a)}`, `${what}: refused ${a.status}, not 400, and unbent it is not`).toBe(
          `${a.status} ${said(a)}`,
        );
        return;
      }
      case "names-nothing":
      case "bad-date":
        refused(what, a, before, s);
        return;
      case "extra": {
        const plain = await unbent(b.plain);
        expect(a.status, `${what}: with a field the schema does not name, against ${plain.a.status} without`).toBe(
          plain.a.status,
        );
        expect(comparable(s), `${what}: a field the schema does not name changed what was written`).toEqual(comparable(plain.s));
        return;
      }
    }
  } finally {
    await s.close();
    for (const t of twins) await t.close();
  }
}

/* -- the property ------------------------------------------------------------------------------- */

/** Routes a finding keeps out of the run below, each held in its own test. */
const HELD: Record<string, string> = {};

const WITH_BODY = (() => {
  const all: [string, Json][] = [];
  for (const route of (
    [
      "PUT /api/settings",
      "PUT /api/vault/settings",
      "PUT /api/tabs",
      "PUT /api/graph-view",
      "POST /__board/components/delete",
      "POST /__board/llm/test",
      "POST /__board/generate",
      "POST /api/practice",
      "PUT /api/practice",
      "POST /api/vaults/open",
      "POST /api/vaults/create",
      "POST /api/vaults/close",
      "POST /__board/transfer",
      "POST /__board/from-template",
      "POST /__board/patch",
      "POST /__board/put",
      "POST /__board/create",
      "POST /__board/rename",
      "POST /__board/duplicate",
      "POST /__board/delete",
      "POST /__board/retitle",
      "POST /__board/task",
      "POST /__board/task/log",
      "POST /__board/event",
      "POST /__board/event/occurrence",
      "POST /__board/table",
      "POST /__board/quiz",
      "POST /__board/diagnostics",
      "POST /__board/task/plan",
      "POST /__board/project",
      "POST /__board/project/create",
      "POST /__board/project/rename",
      "POST /__board/task/parent",
      "POST /__board/task/blocked-by",
      "POST /__board/task/take",
      "POST /__board/task/back",
      "POST /__board/task/hand",
      "POST /__board/turn",
      "POST /__board/mkdir",
      "POST /__board/rmdir",
      "POST /__board/mvdir",
      "POST /__board/trash/restore",
      "POST /__board/trash/delete",
      "POST /__board/trash/empty",
      "POST /__board/asset",
      "POST /__board/upload",
      "POST /__board/tags/apply",
      "POST /__board/tags/rename",
      "POST /__board/tags/delete",
      "POST /__board/tags/color",
      "POST /__board/views/keep",
      "POST /__board/views/rename",
      "POST /__board/views/remove",
      "POST /api/calendars/add",
      "POST /api/calendars/read",
      "POST /api/calendars/remove",
      "POST /api/calendars/kept",
      "POST /__board/event/keep",
      "POST /__board/event/kept",
      "POST /__board/chat",
      "POST /__board/chat/rename",
      "POST /__board/chat/delete",
      "POST /__board/chat/turn",
      "POST /__board/chat/stop",
      "POST /__board/chat/approve",
      "POST /__board/chat/grant",
      "POST /__board/chat/undo",
      "POST /__board/chat/redo",
      "POST /api/sync/pair",
      "POST /api/sync/link",
      "POST /api/sync/devices/revoke",
      "PUT /api/telemetry",
      "POST /api/telemetry/events",
      "POST /api/feedback",
    ] as const
  ).filter((r) => !(r in HELD))) {
    const schema = bodySchema(route);
    if (!schema) throw new Error(`${route} has no JSON body in the document`);
    all.push([route, schema]);
  }
  return all;
})();

describe("PR18: routes refuse, and never coerce", () => {
  it("names every write route of the document: run, or left out with why", () => {
    namesEveryWrite([...RUN, ...WITH_BODY.map(([r]) => r), ...Object.keys(HELD)], LEFT_OUT);
  });

  for (const route of NO_BODY) {
    it(`${route}: it reads no body, and never answers a 5xx`, async () => {
      await fc.assert(
        fc.asyncProperty(bends(route, null), (b) => one(route, b)),
        { numRuns: 2 },
      );
    });
  }

  for (const [route, schema] of WITH_BODY) {
    it(
      `${route}: a body off its schema is refused in words, and writes nothing`,
      async () => {
        /* A fresh server a case, about 15 ms: a twentieth of the run count each (5 a route in the gate,
           500 in the nightly). */
        await fc.assert(
          fc.asyncProperty(bends(route, schema), (b) => {
            return one(route, b);
          }),
          { numRuns: runs(0.05) },
        );
      },
      LIMIT,
    );
  }
});

/* -- every field of every route, each other type ---------------------------------------------- */

/** What a field is sent as when its schema does not take it: one of each JSON type, and the two a coercion trips on. */
const EVERY_TYPE: unknown[] = ["1", 1, 1.5, true, null, {}, [], [1], { toString: 1 }];

describe("PR18, swept: a field of a type its schema does not take is a 400 that names it", () => {
  /* Not drawn from but walked: every field each route's schema names, sent alone as each type it does
     not take — so no field is missed at the gate's count, where the run above draws five bodies a route. */
  for (const [route, schema] of WITH_BODY) {
    it(`${route}: every field, as every type it does not take`, async () => {
      const [method, at] = route.split(" ") as [string, string];
      const query = QUERY_HINTS[route]?.[0] ?? {};
      const s = await seeded();
      try {
        const before = vaultBytes(s.env.root);
        for (const [field, prop] of Object.entries((schema.properties ?? {}) as Record<string, Json>)) {
          for (const v of EVERY_TYPE.filter((x) => !takesType(prop, x))) {
            const a = await send(s, method, at, { query, body: { [field]: v } });
            const what = `${route} ${JSON.stringify({ [field]: v })}`;
            expect(vaultBytes(s.env.root), `${what} wrote`).toEqual(before);
            /* A server this one reaches is not set (`feedback`): refused before the body is read. */
            if (elsewhere(a.status)) continue;
            /* The field, or the item or the field inside it that is not of its type: `ops[0]`, `view.layout`. */
            expect(`${a.status} ${said(a)}`, what).toMatch(new RegExp(`^400 \`${field}(\\[\\d+\\]|\\.\\w+)*\` is `));
          }
        }
      } finally {
        await s.close();
      }
    });
  }
});

/* -- findings ----------------------------------------------------------------------------------- */

describe("findings", () => {
  /** A 500 is logged with its stack: kept out of the run's output, and the log put back after. */
  const quiet = async (fn: () => Promise<void>) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await fn();
    } finally {
      log.mockRestore();
    }
  };

  const post = async (
    at: string,
    body: unknown,
  ): Promise<{ a: Answer; bytes: Record<string, string>; before: Record<string, string> }> => {
    const s = await seeded();
    try {
      const before = vaultBytes(s.env.root);
      const a = await s.call("POST", at, body as Json);
      return { a, before, bytes: vaultBytes(s.env.root) };
    } finally {
      await s.close();
    }
  };

  it("F-43 (#910, fixed) a field of the wrong type is refused, not read as text and written with", async () => {
    /* `name: false` made `false.md`; `to: []` renamed the note to Untitled; `name: ["Notes/a"]` was read
       as `Notes/a` and renamed it. #425: `to: 42` renamed, `name: {}` made `[object Object]`. #556: an
       object with a `toString` key was a 500. */
    for (const [at, body, field] of [
      ["/__board/create", { name: false, kind: "note", text: "x" }, "name"],
      ["/__board/rename", { name: "Notes/a", kind: "note", to: [] }, "to"],
      ["/__board/rename", { name: ["Notes/a"], kind: "note", to: "Notes/z" }, "name"],
      ["/__board/mkdir", { name: false }, "name"],
      ["/__board/rename", { name: "b", kind: "board", to: 42 }, "to"],
      ["/__board/mvdir", { name: "Notes", to: 42 }, "to"],
      ["/__board/create", { text: "", kind: "board", name: {} }, "name"],
      ["/__board/rename", { name: { toString: 1 }, kind: "board", to: "x" }, "name"],
      ["/__board/tags/apply", { name: { toString: 1 }, kind: "note", add: ["web"] }, "name"],
      ["/__board/task", { name: "Tasks/t", due: { toString: 1 } }, "due"],
      ["/__board/delete", { name: "b", kind: null }, "kind"],
      ["/__board/retitle", { name: "Notes/a", kind: "note", title: "T", follow: 0 }, "follow"],
      ["/__board/asset?name=b", { dataUrl: HINTS.dataUrl![0], x: [], w: [1] }, "x"],
      ["/__board/patch?name=b", { ops: [42] }, "ops[0]"],
    ] as const) {
      const { a, before, bytes } = await post(at, body);
      const got = `${a.status} ${said(a)}`;
      expect(got.startsWith(`400 \`${field}\` is `), `${at} ${JSON.stringify(body)} → ${got}`).toBe(true);
      expect(bytes, `${at} ${JSON.stringify(body)} wrote`).toEqual(before);
    }
  });

  it("what the page and the MCP tools send is of its schema's type: `/__board/generate` with no model chosen", async () => {
    /* The page's settings and the MCP tool's choice say `null` for a provider, a model or a level not
       chosen (`src/settings/store.ts`), and that body is sent as it is. */
    const { a } = await post("/__board/generate", { prompt: "a box", provider: null, model: null, reasoning: null });
    expect(`${a.status} ${JSON.stringify(a.body)}`).not.toMatch(/^400 \{"error":"`(provider|model|reasoning)` is /);
  });

  finding(
    "F-44",
    911,
    "a name left out, or of the wrong type, is a 400 that says so, not a 404 for `` or `[object Object]`",
    async () => {
      for (const [at, body] of [
        ["/__board/delete", { kind: "board" }],
        ["/__board/task/log", { name: {}, text: "x" }],
        ["/__board/components/delete", {}],
      ] as const) {
        const { a } = await post(at, body);
        expect(`${a.status} ${JSON.stringify(a.body)}`, `${at} ${JSON.stringify(body)}`).toMatch(/^400 /);
      }
    },
  );

  it("F-45 (#912, fixed) a body that is not a JSON object is answered with a status its route's row lists", async () => {
    for (const route of [
      "POST /__board/trash/restore",
      "POST /__board/trash/delete",
      "POST /__board/components/delete",
      "POST /api/calendars/read",
      "POST /api/calendars/remove",
    ]) {
      const s = await seeded();
      try {
        /* `answers.setup.ts` throws when the answer is not one the row lists. */
        const a = await s.call("POST", route.split(" ")[1]!, "{");
        expect(a.status).toBe(400);
      } finally {
        await s.close();
      }
    }
  });

  it("F-46 (#913, fixed) opening or making a vault at a path too long for the disk is a 400 in words", () =>
    quiet(async () => {
      /* A folder of its own: the run above leaves `OUTSIDE` a vault, and nothing is made inside one. */
      const own = fs.mkdtempSync(path.join(OUTSIDE, "..", "anydag-qa-long-"));
      /* Linux's limit is 4096 bytes: this parent holds the new folder and not `.anydag/vault.json` in it. */
      let deep = own;
      while (deep.length < 3860) deep = path.join(deep, "y".repeat(200));
      deep = path.join(deep, "z".repeat(4077 - deep.length));
      const s = await seeded();
      try {
        const vaults = async () => (await s.call("GET", "/api/vaults")).body;
        const listed = await vaults();
        const long = path.join(own, "x".repeat(300));
        const cases: [string, Json][] = [
          ["/api/vaults/open", { path: long }],
          ["/api/vaults/create", { parent: long, name: "made" }],
          ["/api/vaults/create", { parent: own, name: "x".repeat(300) }],
        ];
        if (process.platform === "linux") {
          fs.mkdirSync(deep, { recursive: true });
          cases.push(["/api/vaults/create", { parent: deep, name: "m" }]);
        }
        const made = fs.readdirSync(own, { recursive: true });
        for (const [at, body] of cases) {
          const a = await s.call("POST", at, body);
          expect(a.status, `${at} → ${JSON.stringify(a.body)}`).toBe(400);
          expect(a.body).toEqual({ error: "that path is too long" });
        }
        expect(await vaults(), "opened").toEqual(listed);
        expect(fs.readdirSync(own, { recursive: true }), "made").toEqual(made);
      } finally {
        await s.close();
        fs.rmSync(own, { recursive: true, force: true });
      }
    }));

  const DENIED = "no permission for that folder";

  /** A folder of a test's own, with a server beside it: neither opened nor made anything in it, by the end. */
  const refusing = (fn: (s: Server, own: string) => Promise<void>) =>
    quiet(async () => {
      const own = fs.mkdtempSync(path.join(OUTSIDE, "..", "anydag-qa-refused-"));
      const s = await seeded();
      try {
        const listed = (await s.call("GET", "/api/vaults")).body;
        await fn(s, own);
        expect((await s.call("GET", "/api/vaults")).body, "opened").toEqual(listed);
      } finally {
        await s.close();
        for (const name of fs.readdirSync(own, { withFileTypes: true }))
          if (name.isDirectory()) fs.chmodSync(path.join(own, name.name), 0o700);
        fs.rmSync(own, { recursive: true, force: true });
      }
    });

  /** The paths a Linux disk refuses by itself, made in `own`. Root reads and writes whatever a mode says. */
  const unusable = (own: string): [string, Json, string][] => {
    if (process.platform !== "linux") return [];
    const [locked, readonly, loop] = [path.join(own, "locked"), path.join(own, "readonly"), path.join(own, "loop")];
    const LOOP = "that path is a link that leads back to itself";
    fs.symlinkSync("loop", loop);
    const links: [string, Json, string][] = [
      ["/api/vaults/open", { path: loop }, LOOP],
      ["/api/vaults/create", { parent: loop, name: "made" }, LOOP],
    ];
    if (process.getuid?.() === 0) return links;
    fs.mkdirSync(locked, { mode: 0o000 });
    fs.mkdirSync(readonly, { mode: 0o500 });
    return [
      ...links,
      ["/api/vaults/open", { path: `${locked}/in` }, DENIED],
      ["/api/vaults/create", { parent: `${locked}/in`, name: "made" }, DENIED],
      ["/api/vaults/open", { path: locked }, DENIED],
      ["/api/vaults/open", { path: readonly }, DENIED],
      ["/api/vaults/create", { parent: readonly, name: "made" }, DENIED],
    ];
  };

  it("(#1122, fixed) a vault path with a NUL byte, no permission or a link loop is a 400 in words", () =>
    refusing(async (s, own) => {
      const NUL = "a path cannot hold a NUL byte";
      const cases: [string, Json, string][] = [
        ["/api/vaults/open", { path: `${own}/a\0b` }, NUL],
        ["/api/vaults/create", { parent: `${own}/a\0b`, name: "made" }, NUL],
        ["/api/vaults/create", { parent: own, name: "a\0b" }, NUL],
        ...unusable(own),
      ];
      const made = fs.readdirSync(own);
      for (const [at, body, error] of cases) {
        const a = await s.call("POST", at, body);
        expect([a.status, a.body], `${at} ${JSON.stringify(body)}`).toEqual([400, { error }]);
      }
      expect(fs.readdirSync(own), "made").toEqual(made);
      const readonly = path.join(own, "readonly");
      if (fs.existsSync(readonly)) expect(fs.readdirSync(readonly), "made").toEqual([]);
    }));

  /* Errors no test can make for real, thrown by the `mkdir` of the new folder or of `.anydag` in it. The
     second is a share that lets one be made and not the other. */
  it("(#1122, fixed) a disk's refusal while a vault is made leaves nothing, and another error is a 500", () =>
    refusing(async (s, own) => {
      const root = path.join(own, "made");
      const mkdir = fs.mkdirSync;
      for (const [code, at, status, answer] of [
        ["EPERM", root, 400, { error: DENIED }],
        ["EROFS", root, 400, { error: "that disk is read-only" }],
        ["EACCES", path.join(root, ".anydag"), 400, { error: DENIED }],
        ["EIO", root, 500, "Internal Server Error"],
      ] as const) {
        const spy = vi.spyOn(fs, "mkdirSync").mockImplementation(((p: string, o?: fs.MakeDirectoryOptions) => {
          if (p === at) throw Object.assign(new Error(code), { code });
          return mkdir(p, o);
        }) as typeof fs.mkdirSync);
        try {
          const a = await s.call("POST", "/api/vaults/create", { parent: own, name: "made" });
          expect([a.status, a.body], code).toEqual([status, answer]);
        } finally {
          spy.mockRestore();
        }
        expect(fs.readdirSync(own), `${code} made`).toEqual([]);
      }
    }));

  it("F-47 (#914, fixed) a folder made where a file is, or a name through a file, is refused in words", async () => {
    for (const [at, body, file] of [
      ["/__board/mkdir", { name: "f.pdf" }, "f.pdf"],
      ["/__board/mkdir", { name: "Notes/a.md" }, "Notes/a.md"],
      ["/__board/mkdir", { name: "b.board.md" }, "b.board.md"],
      ["/__board/mkdir", { name: "f.pdf/x" }, "f.pdf"],
      ["/__board/mkdir", { name: "f.pdf/x/y" }, "f.pdf"],
      ["/__board/mvdir", { name: "Notes", to: "f.pdf/x" }, "f.pdf"],
      ["/__board/create", { name: "f.pdf/x", kind: "note", text: "x" }, "f.pdf"],
      ["/__board/rename", { name: "Notes/a", kind: "note", to: "f.pdf/x" }, "f.pdf"],
      ["/__board/duplicate", { name: "Notes/a", kind: "note", to: "f.pdf/x" }, "f.pdf"],
    ] as const) {
      const { a, before, bytes } = await post(at, body);
      const what = `${at} ${JSON.stringify(body)}`;
      expect(`${a.status} ${said(a)}`, what).toMatch(/^(400|409) /);
      expect(said(a), what).toBe(`\`${file}\` is a file`);
      expect(bytes, `${what} wrote`).toEqual(before);
    }
  });

  it("F-100 (#988, fixed) a name that is a key of `Object.prototype` and no document is a 404, not a 500", () =>
    quiet(async () => {
      for (const [at, body] of [
        ["/__board/retitle", { name: "valueOf", title: "A title" }],
        ["/__board/retitle", { name: "constructor", kind: "note", title: "x" }],
        ["/__board/project/rename", { name: "valueOf", to: "Notes/z" }],
        ["/__board/project/rename", { name: "__proto__", to: "Notes/z" }],
      ] as const) {
        const { a, before, bytes } = await post(at, body);
        expect(a.status, `${at} ${JSON.stringify(body)} → ${JSON.stringify(a.body)}`).toBe(404);
        expect(bytes, `${at} ${JSON.stringify(body)} wrote`).toEqual(before);
      }
    }));
});
