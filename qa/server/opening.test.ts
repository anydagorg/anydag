/**
 * J-VAULT — opening a vault (P1, #836, PR11). A generated vault — notes with a BOM, CRLF or emptied
 * properties, boards with a fence of every type, quizzes, tables, attachments, links and ids — is
 * written to a folder and opened by the real store. Then:
 *  PR11a opening adds nothing but `.anydag/vault.json` and changes no file;
 *  PR11b no read route changes a byte or adds a file: every GET the local server has, asked of every
 *        document it fits, and nothing answers 5xx.
 * The page's first loads are `e2e/vault-open.spec.ts`.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { finding } from "../finding";
import { type Vault, vault } from "../props/vault-gen";
import { sha1 } from "../../server/vault";
import { LIMIT, runs } from "../runs";
import { server, serving } from "./harness";

const open = serving();

/** What a vault of generated files is as a folder: each file's hash, each folder `dir`. */
function folderOf(v: Vault): Map<string, string> {
  const probe = server({ files: v.files });
  const out = probe.snapshot();
  void probe.close();
  return out;
}

/** Every read route the local server has (`docs/api/local.openapi.json`, its GETs), asked of each document it fits. */
function reads(v: Vault): string[] {
  const q = encodeURIComponent;
  const at = ["/__board/list", "/__board/index", "/__board/graph", "/__board/corpus", "/__board/files", "/__board/trash"];
  at.push("/__board/templates", "/__board/week", "/__board/tags", "/__board/views", "/__board/task/number");
  at.push("/__board/calendar?range=month", "/__board/calendar?range=day", "/__board/search?q=plan", "/__board/search?q=a");
  at.push("/__board/search?tag=work", "/api/tabs", "/api/graph-view", "/api/settings", "/api/vault/settings", "/api/calendars");
  at.push("/api/vaults", "/api/health", "/api/auth/me", "/__board/components", "/__board/project?name=nothing");
  for (const d of v.docs) {
    const kind = d.kind;
    if (d.id) at.push(`/__board/resolve?id=${d.id}`);
    at.push(`/__board/refs?name=${q(d.name)}&kind=${kind}`, `/__board/assets/unused?name=${q(d.name)}`);
    if (d.kind === "file") {
      at.push(`/__board/file?name=${q(d.name)}`, `/__board/assets/${d.path.split("/").map(q).join("/")}`);
      continue;
    }
    at.push(`/__board/get?name=${q(d.name)}&kind=${kind}`, `/__board/diagnostics?name=${q(d.name)}&kind=${kind}`);
    if (d.kind === "board") at.push(`/__board/fences?name=${q(d.name)}`);
    if (d.kind === "table") at.push(`/__board/table?name=${q(d.name)}`);
    if (d.kind === "note") at.push(`/__board/project?name=${q(d.name)}`);
    if (d.kind === "quiz") at.push(`/api/practice?quiz=${q(d.name)}`);
  }
  return at;
}

describe("opening a vault", () => {
  it(
    "PR11a adds only `.anydag/vault.json` and changes no file",
    () => {
      fc.assert(
        fc.property(vault(), (v) => {
          const opened = folderOf(v);
          /* What was written, and the folders it is in: no file of it may be different, and nothing else may be there. */
          const had = new Map<string, string>();
          for (const f of v.files) {
            had.set(f.path, sha1(f.bytes));
            const parts = f.path.split("/");
            for (let i = 1; i < parts.length; i++) had.set(parts.slice(0, i).join("/"), "dir");
          }
          const changed = [...had].filter(([at, hash]) => opened.get(at) !== hash).map(([at]) => at);
          expect(changed).toEqual([]);
          const added = [...opened.keys()].filter((at) => !had.has(at));
          expect(added.filter((at) => at !== ".anydag" && at !== ".anydag/vault.json")).toEqual([]);
          expect(opened.has(".anydag/vault.json")).toBe(true);
        }),
        { numRuns: runs(0.3) },
      );
    },
    LIMIT,
  );

  it(
    "PR11b no read route changes a byte or adds a file",
    async () => {
      await fc.assert(
        fc.asyncProperty(vault(), async (v) => {
          const s = await open(v.files);
          const before = s.snapshot();
          for (const at of reads(v)) {
            const got = await s.raw(at);
            expect(got.status, `GET ${at} → ${got.text.slice(0, 200)}`).toBeLessThan(500);
            const now = s.snapshot();
            const moved = [...new Set([...before.keys(), ...now.keys()])].filter((k) => before.get(k) !== now.get(k));
            expect(moved, `GET ${at} changed the folder`).toEqual([]);
          }
        }),
        { numRuns: runs(0.2) },
      );
    },
    LIMIT,
  );
});

/* -- findings ---------------------------------------------------------------------------------- */

finding("F-31", 900, "listing a vault changes no file, even when two notes carry one id", async () => {
  /* A copy made in a file manager keeps the id of the note it was copied from. */
  const note = (title: string) => Buffer.from(`---\nid: 0123456789\n---\n\n# ${title}\n`, "utf8");
  const s = await open([
    { path: "First.md", bytes: note("First") },
    { path: "Second.md", bytes: note("Second") },
  ]);
  const before = s.snapshot();
  const got = await s.raw("/__board/list");
  expect(got.status, got.text).toBe(200);
  const now = s.snapshot();
  const moved = [...new Set([...before.keys(), ...now.keys()])].filter((k) => before.get(k) !== now.get(k));
  expect(moved, "the first listing rewrote a file").toEqual([]);
});
