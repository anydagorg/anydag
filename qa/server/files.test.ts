/**
 * J-FILES — every kind round trips through the store (P3, #836, PR12). A generated vault is opened;
 * each document is read as the page reads it and written back as the page writes it (`/get`, `/put`):
 *  the bytes on disk are the canonical form of what the file was — LF, no mark (#649) — and nothing
 *  else of it changed, so the spec's reading of the file is the same as before;
 *  the id the file carries is the id the document has, before and after;
 *  writing it again changes nothing;
 *  an attachment is the bytes it was written as.
 */
import fs from "node:fs";
import path from "node:path";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { canonical } from "../../src/board/eol";
import { sha1 } from "../../server/vault";
import { LIMIT, runs } from "../runs";
import { plain, READ } from "../props/reading";
import { vault } from "../props/vault-gen";
import { serving } from "./harness";

const open = serving();

describe("every kind round trips through the store (PR12)", () => {
  it(
    "a text written as it was read is its canonical bytes, with the same value and the same id",
    async () => {
      await fc.assert(
        fc.asyncProperty(vault(4), async (v) => {
          const s = await open(v.files);
          for (const d of v.docs) {
            if (d.kind === "file") continue;
            const at = `name=${encodeURIComponent(d.name)}&kind=${d.kind}`;
            const file = path.join(s.env.root, ...d.path.split("/"));
            const raw = fs.readFileSync(file, "utf8");
            const got = (await s.raw(`/__board/get?${at}`)).json as { text: string; base: string; id: string | null };
            expect(got.text, `${d.path} is read as it is on disk`).toBe(raw);
            const put = await s.raw(`/__board/put?${at}`, { method: "POST", body: { text: got.text, base: got.base } });
            expect(put.status, put.text).toBe(200);
            const disk = fs.readFileSync(file, "utf8");
            expect(disk, `${d.path} is written in its canonical form`).toBe(canonical(raw));
            expect((put.json as { text: string }).text).toBe(disk);
            expect((put.json as { base: string }).base).toBe(sha1(disk));
            expect(plain(READ[d.kind](disk)), `${d.path} reads as it did`).toEqual(plain(READ[d.kind](raw)));
            const again = (await s.raw(`/__board/get?${at}`)).json as { text: string; base: string; id: string | null };
            expect(again.id, `${d.path} keeps its id`).toBe(got.id);
            if (d.id) expect(again.id).toBe(d.id);
            await s.raw(`/__board/put?${at}`, { method: "POST", body: { text: again.text, base: again.base } });
            expect(fs.readFileSync(file, "utf8"), `${d.path} written twice`).toBe(disk);
          }
        }),
        { numRuns: runs(0.15) },
      );
    },
    LIMIT,
  );

  it(
    "an attachment is the bytes it was written as, whatever they are",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.uint8Array({ maxLength: 300 }), async (bytes) => {
          const s = await open();
          const data = Buffer.from(bytes);
          const name = await s.env.vault.putFile("scans/a b.pdf", data, "A scan");
          expect(fs.readFileSync(path.join(s.env.root, "scans", "a b.pdf")).equals(data)).toBe(true);
          expect((await s.env.vault.getFile(name))?.equals(data)).toBe(true);
        }),
        { numRuns: runs(0.2) },
      );
    },
    LIMIT,
  );
});
