/**
 * J-FILES — renaming keeps links (P6, #836, PR20). A generated vault whose documents link to each
 * other, by name (`[[…]]`, `![[…]]`) and by id (`dag:…`), has one file renamed, moved into a folder,
 * retitled with *follow*, or a folder moved whole. Every link, embed and backlink that resolved
 * before still resolves after — to the same document, now under its new name.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { type Doc, type Vault, vault } from "../props/vault-gen";
import { LIMIT, runs } from "../runs";
import { type Server, serving } from "./harness";

const open = serving();

interface Indexed {
  docs: { id: string; name: string; kind: string; refs: { id: string; type: string; wiki?: string }[] }[];
}
interface Refs {
  backlinks: { name: string; type: string }[];
}

/** Every link that resolves, as `from → type → to` with a count, by the names the vault now has them under. */
async function resolved(s: Server): Promise<Map<string, number>> {
  const { docs } = (await s.raw("/__board/index")).json as Indexed;
  const byId = new Map(docs.map((d) => [d.id, d]));
  const out = new Map<string, number>();
  for (const d of docs)
    for (const r of d.refs) {
      const to = byId.get(r.id);
      if (!to) continue;
      const key = `${d.kind}:${d.name} -${r.type}-> ${to.kind}:${to.name}`;
      out.set(key, (out.get(key) ?? 0) + 1);
    }
  return out;
}

/** What each document says links to it, as the page's backlinks list shows. */
async function backlinks(s: Server, docs: readonly { name: string; kind: string }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const d of docs) {
    const got = (await s.raw(`/__board/refs?name=${encodeURIComponent(d.name)}&kind=${d.kind}`)).json as Refs | undefined;
    for (const b of got?.backlinks ?? []) {
      const key = `${b.name} -${b.type}-> ${d.kind}:${d.name}`;
      out.set(key, (out.get(key) ?? 0) + 1);
    }
  }
  return out;
}

type How = "rename" | "move" | "case" | "retitle" | "folder";
const how = fc.constantFrom<How>("rename", "move", "case", "retitle", "folder");

const leafOf = (n: string) => n.split("/").pop()!;
const stemOf = (d: Doc): { dir: string; stem: string; ext: string } => {
  const dir = d.name.includes("/") ? `${d.name.slice(0, d.name.lastIndexOf("/"))}/` : "";
  const leaf = leafOf(d.name);
  const dot = d.kind === "file" ? leaf.lastIndexOf(".") : -1;
  return { dir, stem: dot < 0 ? leaf : leaf.slice(0, dot), ext: dot < 0 ? "" : leaf.slice(dot) };
};

/**
 * Makes the change to the vault and answers the name every document has after it, from what the route answered:
 * a function from a name to its new name. A change the route refuses, or that does not fit the document, discards the case.
 */
async function change(s: Server, v: Vault, by: How, d: Doc, pick: number): Promise<(name: string) => string> {
  const { dir, stem, ext } = stemOf(d);
  if (by === "folder") {
    const folders = [...new Set(v.docs.flatMap((x) => (x.name.includes("/") ? [x.name.split("/")[0]!] : [])))];
    fc.pre(folders.length > 0);
    const folder = folders[pick % folders.length]!;
    const got = await s.raw("/__board/mvdir", { method: "POST", body: { name: folder, to: `Moved/${folder}` } });
    fc.pre(got.status === 200);
    return (n) => (n.startsWith(`${folder}/`) ? `Moved/${n}` : n);
  }
  let answer;
  if (by === "retitle") {
    fc.pre(d.kind !== "file");
    answer = await s.raw("/__board/retitle", {
      method: "POST",
      body: { name: d.name, kind: d.kind, title: `Retitled ${stem}`, follow: true },
    });
  } else {
    const flipped = stem.toUpperCase() === stem ? stem.toLowerCase() : stem.toUpperCase();
    const to = by === "rename" ? `${dir}${stem} renamed${ext}` : by === "move" ? `Moved/${stem}${ext}` : `${dir}${flipped}${ext}`;
    answer = await s.raw("/__board/rename", { method: "POST", body: { name: d.name, kind: d.kind, to } });
  }
  fc.pre(answer.status === 200);
  const now = (answer.json as { name: string }).name;
  return (n) => (n === d.name ? now : n);
}

describe("renaming keeps links (PR20)", () => {
  it(
    "keeps every link, embed and backlink that resolved, now to the new name",
    async () => {
      await fc.assert(
        fc.asyncProperty(vault(6), how, fc.nat({ max: 20 }), async (v, by, pick) => {
          const s = await open(v.files);
          const d = v.docs[pick % v.docs.length]!;
          const before = await resolved(s);
          const beforeBack = await backlinks(s, v.docs);
          const rename = await change(s, v, by, d, pick);
          const mapped = (key: string): string =>
            key.replace(/(\w+):(.*?)( -|$)/g, (_m, kind: string, name: string, tail: string) => `${kind}:${rename(name)}${tail}`);
          const after = await resolved(s);
          for (const [key, n] of before) {
            const now = mapped(key);
            expect(
              after.get(now) ?? 0,
              `${by} ${d.kind} ${JSON.stringify(d.name)}: "${key}" no longer resolves as "${now}"`,
            ).toBeGreaterThanOrEqual(n);
          }
          const backAfter = await backlinks(
            s,
            v.docs.map((x) => ({ name: rename(x.name), kind: x.kind })),
          );
          for (const [key, n] of beforeBack) {
            const now = key.replace(
              /^(.*?) -(\w+)-> (\w+):(.*)$/,
              (_m, from: string, type: string, kind: string, to: string) => `${rename(from)} -${type}-> ${kind}:${rename(to)}`,
            );
            expect(
              backAfter.get(now) ?? 0,
              `${by} ${JSON.stringify(d.name)}: backlink "${key}" is lost as "${now}"`,
            ).toBeGreaterThanOrEqual(n);
          }
        }),
        { numRuns: runs(0.25) },
      );
    },
    LIMIT,
  );
});
