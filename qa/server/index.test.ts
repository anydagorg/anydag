/**
 * J-FILES — the index can be thrown away (P1, #836, PR21). The app keeps an index outside the vault
 * (`anydag.sqlite`, and the caches `parse.sqlite` and `fronts.sqlite`: ids, paths, what each text
 * parsed to), and `docs/architecture/overview.md` promises it is only a cache. A generated vault is
 * opened and changed through the routes — a rename, a trash, a new task, a text written — and what
 * the app answers is written down: the listing, the references and backlinks, search, the task list
 * and the calendar. The home is deleted, the server is made again over the same folder, and every
 * answer is the same. (A file with no `id:` has an id only the index holds, `docs/architecture/references.md`:
 * it is named by its file where an answer holds it.)
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { type Doc, vault } from "../props/vault-gen";
import { LIMIT, runs } from "../runs";
import { type Server, serving } from "./harness";

const get = async (s: Server, at: string): Promise<unknown> => (await s.raw(at)).json;

/** The listing's keys that are a fact about the files; `created` is the index's own and falls back to the file's birth. */
const FACTS = [
  "boards",
  "folders",
  "notes",
  "titles",
  "tasks",
  "projects",
  "joins",
  "events",
  "tags",
  "quizzes",
  "questions",
  "tables",
  "files",
  "sizes",
];

/** What the app says, in the questions a person asks it: JSON text, with the ids only the index held written as names. */
async function answers(s: Server, docs: readonly Doc[]): Promise<Record<string, string>> {
  const list = (await get(s, "/__board/list")) as Record<string, unknown> & {
    ids: Record<string, string>;
    events: Record<string, { start?: string }>;
  };
  const text: Record<string, string> = {};
  const facts: Record<string, unknown> = {};
  for (const k of FACTS) facts[k] = list[k];
  text.list = JSON.stringify(facts);
  const index = (await get(s, "/__board/index")) as { docs: { id: string; name: string; kind: string }[] };
  const sorted = [...index.docs].sort((a, b) => (a.name + a.kind < b.name + b.kind ? -1 : 1));
  text.index = JSON.stringify(sorted);
  for (const d of sorted)
    text[`refs ${d.kind}:${d.name}`] = (await s.raw(`/__board/refs?name=${encodeURIComponent(d.name)}&kind=${d.kind}`)).text;
  for (const q of ["plan", "description", "look", "日本語", "yes", "meeting", "sample"])
    text[`search ${q}`] = (await s.raw(`/__board/search?q=${encodeURIComponent(q)}`)).text;
  const days = [...new Set(Object.values(list.events).flatMap((e) => (e.start ? [e.start.slice(0, 10)] : [])))]
    .sort()
    .slice(0, 3);
  for (const day of days) {
    text[`month ${day}`] = (await s.raw(`/__board/calendar?range=month&date=${day}`)).text;
    text[`week ${day}`] = (await s.raw(`/__board/calendar?range=week&date=${day}`)).text;
  }
  text.week = (await s.raw("/__board/week")).text;
  text.number = (await s.raw("/__board/task/number")).text;
  /* An id only the index knows is a different one in a new index, and is not the app's to keep: it is the document's name. */
  const named = new Map(
    docs.flatMap((d) => (d.id === null && list.ids[d.name] ? [[list.ids[d.name]!, `<${d.name}>`] as const] : [])),
  );
  for (const k of Object.keys(text)) {
    let t = text[k]!;
    for (const [id, name] of named) t = t.split(id).join(name);
    text[k] = t;
  }
  return text;
}

type Change = readonly [number, number];
const change = fc.tuple(fc.nat({ max: 3 }), fc.nat({ max: 30 }));

/** One change through the routes, which the index follows: a rename, a trash, a new task, a text written. */
async function apply(s: Server, docs: Doc[], [what, n]: Change): Promise<void> {
  const text = docs.filter((d) => d.kind !== "file");
  const d = text[n % Math.max(1, text.length)];
  switch (what) {
    case 0:
      if (d) {
        const to = `${d.name.includes("/") ? d.name.slice(0, d.name.lastIndexOf("/") + 1) : ""}Renamed ${n}`;
        const got = await s.raw("/__board/rename", { method: "POST", body: { name: d.name, kind: d.kind, to } });
        if (got.status === 200) d.name = (got.json as { name: string }).name;
      }
      break;
    case 1:
      if (d) {
        const got = await s.raw("/__board/delete", { method: "POST", body: { name: d.name, kind: d.kind } });
        if (got.status === 200) docs.splice(docs.indexOf(d), 1);
      }
      break;
    case 2:
      await s.raw("/__board/create", {
        method: "POST",
        body: {
          kind: "note",
          name: `Tasks/Made ${n}`,
          text:
            "---\ntitle: Made\nkind: task\nstate: todo\ndue: 2026-12-0" +
            (1 + (n % 9)) +
            "\n---\nA sample task linking [[Plan]].\n",
        },
      });
      break;
    default:
      if (d && d.kind !== "board") {
        const at = `name=${encodeURIComponent(d.name)}&kind=${d.kind}`;
        const cur = (await s.raw(`/__board/get?${at}`)).json as { text: string; base: string };
        await s.raw(`/__board/put?${at}`, {
          method: "POST",
          body: { text: `${cur.text}\nA sample line with [[Plan]] and a meeting.\n`, base: cur.base },
        });
      }
  }
}

describe("the index can be thrown away (PR21)", () => {
  const open = serving();

  it(
    "gives the same search, backlinks, task list and calendar when it is rebuilt from the files",
    async () => {
      await fc.assert(
        fc.asyncProperty(vault(6), fc.array(change, { maxLength: 3 }), async (v, changes) => {
          const s = await open(v.files);
          const docs = v.docs.map((d) => ({ ...d }));
          for (const c of changes) await apply(s, docs, c);
          /* What each document is now, for naming the ids only the index holds. */
          const now = docs.map((d) => ({ ...d }));
          const before = await answers(s, now);
          s.reopen();
          expect(s.env.home.docs(s.env.vault.id), "the new home starts with nothing").toEqual([]);
          const after = await answers(s, now);
          for (const k of Object.keys(before)) expect(after[k], `${k} after the index was rebuilt`).toBe(before[k]);
          expect(Object.keys(after)).toEqual(Object.keys(before));
        }),
        { numRuns: runs(0.2) },
      );
    },
    LIMIT,
  );
});
