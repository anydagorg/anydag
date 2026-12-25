import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import fc from "fast-check";

import { type Doc, vault, type Vault, writeVault } from "../qa/props/vault-gen";
import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * Opening a vault writes nothing (P1, #836, PR11): the page's half. `qa/server/opening.test.ts` holds
 * the routes over generated vaults, hundreds of them; this loads the pages — every document's, and
 * each place of the sidebar — over one, in a real browser, because a page can write on its own: an
 * editor that tidies what it reads, a board that stamps what it draws, a list that mints a number.
 *
 * The vault is generated, not typed: notes with a BOM, CRLF or emptied properties, a board with a
 * fence of every type, an old quiz file, a table, an attachment, links between them, `.obsidian/` beside them.
 * A fixed seed picks the first one that holds a document of every kind, so the run is the same each
 * time. It is written to a folder of its own and opened by the server; **what opening adds is
 * `.anydag/vault.json`, and nothing after that may change a file or add one**.
 */

const HOME = fs.realpathSync(BOARDS);

/** A generated vault with a document of every kind, the same one every run. */
function generated(): Vault {
  const kinds = ["note", "board", "table", "file"];
  const found = fc
    .sample(vault(7), { seed: 836, numRuns: 200 })
    .find((v) => kinds.every((k) => v.docs.some((d) => d.kind === k)) && v.docs.some((d) => d.name.endsWith(".quiz")));
  if (!found) throw new Error("no generated vault holds a document of every kind: the generator moved");
  return found;
}

/** Every file and folder under `root`: its hash, or `dir`. */
function folder(root: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        out.set(at, "dir");
        walk(path.join(dir, e.name), at);
      } else
        out.set(
          at,
          crypto
            .createHash("sha1")
            .update(fs.readFileSync(path.join(dir, e.name)))
            .digest("hex"),
        );
    }
  };
  walk(root, "");
  return out;
}

const param: Record<Doc["kind"], string> = { note: "note", board: "board", table: "table", file: "file" };

/** The address of every page a person lands on first: each document, then the places in the sidebar. */
function pages(id: string, v: Vault): string[] {
  const at = (q: string) => `/?vault=${id}&${q}`;
  const docs = v.docs.map((d) => at(`${param[d.kind]}=${encodeURIComponent(d.name)}`));
  return [at("tasks=1"), at("calendar=week"), at("calendar=month"), at("graph=1"), at("search=plan"), ...docs, `/?vault=${id}`];
}

let parent: string | null = null;
let opened: string | null = null;

test.afterEach(async ({ page }) => {
  /* Off the page first, then the suite's own vault is the default again, and the one this test opened is let go. */
  await page.goto("about:blank").catch(() => undefined);
  await page.request.post("/api/vaults/open", { data: { path: HOME } }).catch(() => undefined);
  if (opened) await page.request.post("/api/vaults/close", { data: { id: opened, forget: true } }).catch(() => undefined);
  if (parent) fs.rmSync(parent, { recursive: true, force: true });
  parent = opened = null;
});

async function settled(page: Page): Promise<void> {
  /* The page holds an event stream open, so the network is never idle: the shell drawn, then the moment a write made on
     load (which follows the first answers) needs. */
  await page.waitForLoadState("load");
  await expect(page.locator("nav").first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1000);
}

test("a generated vault's pages load without changing a file or adding one", { tag: "@smoke" }, async ({ page }) => {
  const v = generated();
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-open-"));
  const root = path.join(parent, "generated-vault");
  fs.mkdirSync(root);
  writeVault(root, v);

  const made = await page.request.post("/api/vaults/open", { data: { path: root } });
  expect(made.ok(), await made.text()).toBe(true);
  const id = ((await made.json()) as { vault: { id: string } }).vault.id;
  opened = id;
  await page.request.post("/api/vaults/open", { data: { path: HOME } });

  /* What opening wrote: the vault's id, and no file of the person's. */
  const after = folder(root);
  const written = new Map(v.files.map((f) => [f.path, crypto.createHash("sha1").update(f.bytes).digest("hex")]));
  for (const [file, hash] of written) expect(after.get(file), `opening changed ${file}`).toBe(hash);
  expect(after.has(".anydag/vault.json")).toBe(true);

  for (const url of pages(id, v)) {
    await page.goto(url);
    await settled(page);
    const now = folder(root);
    const moved = [...new Set([...after.keys(), ...now.keys()])].filter((k) => after.get(k) !== now.get(k));
    expect(moved, `loading ${url} changed the vault`).toEqual([]);
  }
});
