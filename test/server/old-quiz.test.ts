/**
 * A `.quiz.md` file is a note (#1211). Until 0.14 it was a kind of its own, named without its suffix,
 * and the vaults that hold one keep it: it is listed, opened and edited as a note, opening the vault
 * writes no byte, and what an older version left under the old name — a link, an entry in the trash,
 * a row of the index — still finds the file.
 */
import "./sqlite-shim";
import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { instant } from "../../server/ids";
import { makeEnv, readText, sweepTemps, write, type Env } from "./helpers";

const DECK =
  "---\ntitle: Drill\nid: q9w8e7r6t5\nshuffle: true\n---\n\nWarm up.\n\n## One? {#q1 multi}\n\n- [x] yes ![map](deck.assets/map.png)\n- [ ] no\n\n> Because.\n\n## TTL {#q2 card}\n\n> Time to live.\n";
const ID = "q9w8e7r6t5";
const PICTURE = Buffer.from("89504e470d0a1a0a", "hex");

let env: Env;
let app: ReturnType<typeof createApp>;

const seed = (root: string) => {
  write(root, "Learning/deck.quiz.md", DECK);
  write(root, "Learning/deck.assets/map.png", PICTURE);
  write(root, "windows.quiz.md", `\uFEFF${DECK.replace(ID, "q1w2e3r4t5").replaceAll("\n", "\r\n")}`);
  write(root, "links.md", `See [[deck]], [[Learning/deck]] and ![[deck.quiz]], or [it](dag:${ID}).\n`);
};

/** Every file under the vault, as its bytes and the moment it was written. */
const bytes = (root: string): Record<string, string> =>
  Object.fromEntries(
    fs
      .readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => path.join(f.parentPath, f.name))
      .map((f) => [path.relative(root, f), `${fs.statSync(f).mtimeMs} ${fs.readFileSync(f).toString("hex")}`]),
  );

const ask = async (route: string, body?: unknown) => {
  const res = await app.request(`http://127.0.0.1${route}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-anydag-token": "t", host: "127.0.0.1", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};

const serve = (e: Env) => {
  env = e;
  app = createApp({ session: new Session(e.home, e.vault, "test"), token: "t", page: null });
};

beforeEach(() => serve(makeEnv({ seed })));
afterEach(async () => {
  await env.cleanup();
  sweepTemps();
});

describe("a `.quiz.md` file", () => {
  it("is listed as a note under its full name, opens as one, and no byte of the vault is written", async () => {
    const before = bytes(env.root);
    const list = (await ask("/__board/list")).body;
    expect(list.notes).toEqual(["Learning/deck.quiz", "links", "windows.quiz"]);
    expect(list).not.toHaveProperty("quizzes");
    expect(list.titles["Learning/deck.quiz"]).toBe("Drill");
    expect(list.ids["Learning/deck.quiz"]).toBe(ID);

    const got = await ask("/__board/get?name=Learning%2Fdeck.quiz&kind=note");
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({ name: "Learning/deck.quiz", text: DECK });

    const { docs } = (await ask("/__board/index")).body as { docs: { name: string; kind: string }[] };
    expect(docs.filter((d) => d.name.endsWith(".quiz")).map((d) => d.kind)).toEqual(["note", "note"]);
    expect(bytes(env.root)).toEqual(before);
  });

  it("is edited where it is, and only by the edit", async () => {
    const { base } = (await ask("/__board/get?name=Learning%2Fdeck.quiz&kind=note")).body;
    const text = DECK.replace("Warm up.", "Warm up first.");
    expect((await ask("/__board/put?name=Learning%2Fdeck.quiz&kind=note", { text, base })).status).toBe(200);
    expect(readText(env.root, "Learning/deck.quiz.md")).toBe(text);
    expect(fs.readdirSync(path.join(env.root, "Learning")).sort()).toEqual(["deck.assets", "deck.quiz.md"]);
  });

  it("is what a link names, by its id, its name, or the name it had as a quiz", async () => {
    const { docs } = (await ask("/__board/index")).body as { docs: { name: string; refs: { id: string }[] }[] };
    expect(docs.find((d) => d.name === "links")!.refs.map((r) => r.id)).toEqual([ID, ID, ID, ID]);
    expect((await ask(`/__board/resolve?id=${ID}`)).body).toMatchObject({ name: "Learning/deck.quiz", kind: "note" });
  });

  it("is no kind any more: a route asked for a quiz refuses it", async () => {
    expect((await ask("/__board/get?name=Learning%2Fdeck&kind=quiz")).status).toBe(400);
    expect((await ask("/__board/create", { name: "New", kind: "quiz", text: "" })).status).toBe(400);
  });
});

describe("what an older version kept of a quiz", () => {
  /** An entry of the trash as 0.13 wrote it for one quiz with a picture of its own. */
  const trashed = () => {
    const at = ".anydag/trash/t2345678ab";
    const kept = { id: ID, kind: "quiz", created: "2026-12-01T10:00:00Z", minted: 0, title: "Drill" };
    fs.rmSync(path.join(env.root, "Learning"), { recursive: true });
    write(env.root, `${at}/files/Learning/deck.quiz.md`, DECK);
    write(env.root, `${at}/files/Learning/deck.assets/map.png`, PICTURE);
    write(
      env.root,
      `${at}/entry.json`,
      JSON.stringify({
        id: "t2345678ab",
        name: "Learning/deck",
        kind: "quiz",
        title: "Drill",
        deleted: instant(),
        doc: ID,
        holds: null,
        docs: { "Learning/deck.quiz.md": kept },
      }),
    );
  };

  it("comes back out of the trash as the file it was, its pictures beside it", async () => {
    trashed();
    const { entries } = (await ask("/__board/trash")).body;
    expect(entries).toMatchObject([{ id: "t2345678ab", name: "Learning/deck.quiz", kind: "note", title: "Drill" }]);
    const back = await ask("/__board/trash/restore", { id: "t2345678ab" });
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ name: "Learning/deck.quiz", kind: "note", doc: ID });
    expect(readText(env.root, "Learning/deck.quiz.md")).toBe(DECK);
    expect(fs.readFileSync(path.join(env.root, "Learning/deck.assets/map.png"))).toEqual(PICTURE);
  });

  it("is a note in the index of a home that had it as a quiz", async () => {
    await env.vault.tree();
    env.home.sql("update docs set kind = 'quiz' where id = ?").run(ID);
    serve(env.reopen());
    expect((await ask(`/__board/resolve?id=${ID}`)).body).toMatchObject({ name: "Learning/deck.quiz", kind: "note" });
    expect((await ask("/__board/list")).body.ids["Learning/deck.quiz"]).toBe(ID);
  });
});
