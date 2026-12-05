/**
 * `/__board/index` and `/__board/corpus` read their texts where the grammar parses them (#287): on
 * the grammar's worker, they answer exactly what reading every text on the server's thread and
 * parsing it there answered, and they keep answering it as the vault changes and the worker restarts.
 */
import "./sqlite-shim";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { corpusTexts } from "../../src/search/corpus";
import { indexTexts, resolveWikiRefs, type Ref } from "../../src/refs/extract";
import { leafOf } from "../../server/names";
import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { endGrammarWorker, useGrammarWorker, WorkerProcess } from "../../server/grammar";
import { Farm, HELPER } from "../../server/parse-farm";
import { type Entry, type Meta, PARSE, type Read, Reader, type Step } from "../../server/parsing";
import { byKind, textKey } from "../../server/vault";
import { BOARD, NOTE, PDF, QUIZ, TABLE, makeEnv, sweepTemps, write, type Env } from "./helpers";

let env: Env;
beforeEach(() => {
  env = makeEnv();
});
afterEach(async () => {
  await env.cleanup();
  sweepTemps();
});

/** Every kind, references of every sort, both note suffixes, an attachment, and a link out. */
async function fill(): Promise<void> {
  await env.vault.create("Projects/Plan", "note", "# Plan\n\nBack to [[Plan]] itself.\n");
  const plan = await env.vault.peekId("Projects/Plan", "note");
  await env.vault.create("Meeting notes", "note", `See [[Plan|the plan]], ![[Plan]], [it](dag:${plan}) and [[Nowhere]].\n`);
  await env.vault.create("Ship", "note", "---\ntitle: Ship\nstatus: todo\ndue: 2026-01-02\n---\n# Ship\n");
  await env.vault.create("Launch", "note", "---\nstart: 2026-10-12\nend: 2026-10-14\n---\n# Launch\n");
  await env.vault.create("work/plan", "board", BOARD.replace("hi", `hi [[Meeting notes]] and [x](dag:${plan})`));
  await env.vault.create("drill", "quiz", QUIZ);
  await env.vault.create("deals", "table", TABLE);
  write(env.root, "work/Onboarding.note.md", NOTE);
  write(env.root, "attachments/spec.pdf", PDF);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-outside-"));
  fs.writeFileSync(path.join(outside, "secret.md"), "---\ntitle: Secret\n---\n[[Plan]]\n");
  fs.symlinkSync(path.join(outside, "secret.md"), path.join(env.root, "link.md"));
}

async function ask(app: ReturnType<typeof createApp>, route: string): Promise<{ docs: Record<string, unknown>[] }> {
  const res = await app.request(`http://127.0.0.1${route}`, { headers: { "x-anydag-token": "t", host: "127.0.0.1" } });
  expect(res.status).toBe(200);
  return (await res.json()) as { docs: Record<string, unknown>[] };
}

const appOf = () => createApp({ session: new Session(env.home, env.vault, "test"), token: "t", page: null });

/**
 * What the two routes answered before #287, computed the way they computed it: every text read on
 * this thread (`Vault.texts`) and parsed here.
 */
async function before(): Promise<{ index: Record<string, unknown>[]; corpus: Record<string, unknown>[] }> {
  const tree = await env.vault.tree();
  const texts = await env.vault.texts(tree);
  const docs = (["board", "note", "quiz", "table"] as const)
    .flatMap((kind) => byKind(tree)[kind].map((name) => ({ kind, name, key: textKey(name, kind), id: tree.ids[name] })))
    .filter((d) => d.id && texts[d.key] !== undefined)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const own = (ts: Record<string, string>) => Object.fromEntries(docs.map((d) => [d.key, ts[d.key]!]));
  const idx = indexTexts(own(texts)) as unknown as Record<string, Record<string, unknown>>;
  const cor = corpusTexts(own(texts)) as unknown as Record<string, Record<string, unknown>>;
  const files = tree.files.filter((n) => tree.ids[n]);
  const named = [
    ...docs.map((d) => ({
      id: d.id!,
      name: d.name,
      kind: d.kind,
      title: (idx[d.key]?.title as string) ?? tree.titles[d.name] ?? null,
    })),
    ...files.map((n) => ({ id: tree.ids[n]!, name: n, kind: "file", title: tree.titles[n] ?? null })),
  ];
  return {
    index: [
      ...docs.map((d) => {
        const f = idx[d.key]!;
        return {
          id: d.id,
          name: d.name,
          kind: d.kind,
          title: f.title ?? tree.titles[d.name] ?? leafOf(d.name),
          task: f.task ?? null,
          project: f.project ?? null,
          joins: f.joins ?? null,
          event: f.event ?? null,
          tags: f.tags ?? null,
          questions: f.questions ?? null,
          refs: resolveWikiRefs((f.refs as Ref[]) ?? [], named),
        };
      }),
      ...files.map((n) => ({
        id: tree.ids[n],
        name: n,
        kind: "file",
        title: tree.titles[n] ?? null,
        bytes: tree.sizes[n] ?? 0,
        refs: [],
      })),
    ],
    corpus: [
      ...docs.map((d) => ({
        id: d.id,
        name: d.name,
        kind: d.kind,
        title: (cor[d.key]?.title as string) ?? tree.titles[d.name] ?? leafOf(d.name),
        units: cor[d.key]?.units ?? [],
      })),
      ...files.map((n) => {
        const title = tree.titles[n] ?? null;
        return {
          id: tree.ids[n],
          name: n,
          kind: "file",
          title,
          units: [...(title ? [{ what: "title", text: title }] : []), { what: "file", text: leafOf(n) }],
        };
      }),
    ],
  };
}

/**
 * `n` texts with ids of their own, enough for a cold read to farm (#657): every kind, and in them
 * what the grammar reads — links of each sort, tasks, projects, events, tags, a front matter in CRLF
 * or after a BOM, an empty text, one that is only front matter.
 */
function many(n: number): void {
  const id = (i: number) => (1000000000 + i).toString(36).padStart(10, "0").slice(-10);
  for (let i = 0; i < n; i++) {
    const head = `---\nid: ${id(i)}\n`;
    switch (i % 12) {
      case 0:
        write(
          env.root,
          `many/b${i}.board.md`,
          `${head}title: Board ${i}\n---\n\n\`\`\`md {#c${i}}\nsee [[n${i + 1}]] and [x](dag:${id(i + 2)})\n\`\`\`\n`,
        );
        break;
      case 1:
        write(env.root, `many/q${i}.quiz.md`, QUIZ.replace("---\n", head));
        break;
      case 2:
        write(env.root, `many/t${i}.table.md`, TABLE.replace("---\n", head));
        break;
      case 3:
        write(
          env.root,
          `many/n${i}.md`,
          `${head}status: todo\ndue: 2026-0${(i % 9) + 1}-02\nproject: "[[n${i + 1}]]"\n---\n# Task ${i}\n`,
        );
        break;
      case 4:
        write(
          env.root,
          `many/n${i}.md`,
          `${head}start: 2026-10-12T09:00\nend: 2026-10-12T10:00\ntags: [a, b/c]\n---\nAn event, #tag${i % 5}.\n`,
        );
        break;
      case 5:
        write(env.root, `many/n${i}.md`, `${head}---\n`.replaceAll("\n", "\r\n") + `Line [[n${i - 1}|alias]] ![[n${i - 2}]]\r\n`);
        break;
      case 6:
        write(env.root, `many/n${i}.md`, `\ufeff${head}title: "Ünïcode ${i}"\n---\n## Ünïcode $x^2$ [[Nowhere]]\n`);
        break;
      case 7:
        write(env.root, `many/n${i}.md`, "");
        break;
      case 8:
        write(env.root, `many/n${i}.note.md`, `${head}kind: project\n---\n`);
        break;
      default:
        write(
          env.root,
          `many/n${i}.md`,
          `${head}---\n# N${i}\n\nharbour ${i} [[n${i + 1}]] [[b${i - (i % 12)}]]\n\n- [ ] a list\n`,
        );
    }
  }
}

/** A change from outside the app, one of each sort: a text edited, one removed, one added. */
async function change(): Promise<void> {
  write(env.root, "Meeting notes.md", "Only [[Ship]] now.\n");
  fs.rmSync(path.join(env.root, "drill.quiz.md"));
  write(env.root, "work/new.board.md", "```md {#n}\nnew [[Launch]]\n```\n");
  await env.vault.tree();
}

describe("the index and the corpus inline", () => {
  beforeAll(() => useGrammarWorker(null));
  afterAll(() => useGrammarWorker(undefined));

  it("answer what reading every text on the server's thread answered, before and after a change", async () => {
    await fill();
    const app = appOf();
    let want = await before();
    expect((await ask(app, "/__board/index")).docs).toEqual(want.index);
    expect((await ask(app, "/__board/corpus")).docs).toEqual(want.corpus);
    expect(want.index.map((d) => d.name)).not.toContain("link");
    await change();
    want = await before();
    expect(want.index.map((d) => d.name)).toContain("work/new");
    expect((await ask(app, "/__board/index")).docs).toEqual(want.index);
    expect((await ask(app, "/__board/corpus")).docs).toEqual(want.corpus);
  });
});

describe("the answer, streamed a doc at a time", () => {
  it("is the JSON `c.json` wrote, an empty vault included", async () => {
    const app = appOf();
    for (const route of ["/__board/index", "/__board/corpus"]) {
      const res = await app.request(`http://127.0.0.1${route}`, { headers: { "x-anydag-token": "t", host: "127.0.0.1" } });
      expect(res.headers.get("content-type")).toBe("application/json");
      expect(await res.text()).toBe('{"docs":[]}');
    }
    await fill();
    const res = await app.request("http://127.0.0.1/__board/index", { headers: { "x-anydag-token": "t", host: "127.0.0.1" } });
    expect(await res.text()).toBe(JSON.stringify({ docs: (await before()).index }));
  });
});

/** How many texts the corpus's rows on the shelf hold. */
function corpusRows(): number {
  const db = new DatabaseSync(path.join(env.homeDir, "parse.sqlite"), { readOnly: true });
  try {
    const q = "select count(*) n from texts t join sets s on s.id = t.set_id where s.question = 'corpus'";
    return Number((db.prepare(q).get() as { n: number }).n);
  } finally {
    db.close();
  }
}

describe("the index and the corpus on the grammar's worker", () => {
  let dir: string;
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-grammar-worker-"));
    const { build } = await import("esbuild");
    await build({
      entryPoints: { "grammar-worker": path.resolve(__dirname, "../../server/grammar-worker.ts") },
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      outdir: dir,
      outExtension: { ".js": ".mjs" },
      // `server/build.mjs`'s banner: a bundled CommonJS dependency's `require` needs one.
      banner: { js: "import{createRequire as __acr}from'node:module';const require=__acr(import.meta.url);" },
      logLevel: "warning",
    });
  }, 60_000);
  /* A worker that fails answers inline and says so: here that is a failure, not a fallback. */
  let warned: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    useGrammarWorker(path.join(dir, "grammar-worker.mjs"));
    warned = vi.spyOn(console, "warn");
  });
  afterEach(() => {
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  });
  afterAll(() => {
    useGrammarWorker(undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("answer what reading every text on the server's thread answered, before and after a change", async () => {
    await fill();
    const app = appOf();
    let want = await before();
    expect((await ask(app, "/__board/index")).docs).toEqual(want.index);
    expect((await ask(app, "/__board/corpus")).docs).toEqual(want.corpus);
    // Warm: nothing read again, the same answer.
    expect((await ask(app, "/__board/index")).docs).toEqual(want.index);
    await change();
    want = await before();
    expect((await ask(app, "/__board/index")).docs).toEqual(want.index);
    expect((await ask(app, "/__board/corpus")).docs).toEqual(want.corpus);
  }, 30_000);

  it("answer whole after the worker restarts, from what it kept on disk", async () => {
    await fill();
    const app = appOf();
    await ask(app, "/__board/index");
    await ask(app, "/__board/corpus");
    // A new worker: the same session's caches ask a reader that has never answered them.
    useGrammarWorker(path.join(dir, "grammar-worker.mjs"));
    await change();
    const want = await before();
    expect((await ask(app, "/__board/index")).docs).toEqual(want.index);
    expect((await ask(app, "/__board/corpus")).docs).toEqual(want.corpus);
  }, 30_000);

  /** Every listed text with an id, as the routes name them to the worker. */
  async function entriesOf(): Promise<{ entries: Entry[]; meta: Meta[] }> {
    const tree = await env.vault.tree();
    const entries: Entry[] = [];
    const meta: Meta[] = [];
    for (const kind of ["board", "note", "quiz", "table"] as const)
      for (const name of byKind(tree)[kind]) {
        if (!tree.ids[name]) continue;
        entries.push([textKey(name, kind), name, kind]);
        meta.push([tree.ids[name], tree.titles[name] ?? null]);
      }
    return { entries, meta };
  }

  it("started again after it ended, answers a warm /index parsing nothing, from what it kept in the home (#279)", async () => {
    await fill();
    const { entries } = await entriesOf();
    const first = new WorkerProcess(path.join(dir, "grammar-worker.mjs"));
    const cold = await first.read(1, env.homeDir, env.root, "index", null, entries);
    expect(cold.parsed).toBe(true);
    await first.close();
    const second = new WorkerProcess(path.join(dir, "grammar-worker.mjs"));
    try {
      const warm = await second.read(1, env.homeDir, env.root, "index", cold.turn, entries);
      expect(warm).toMatchObject({ parsed: false, whole: false, fresh: [], turn: cold.turn });
    } finally {
      await second.close();
    }
  }, 30_000);

  it("answers a search from a fresh worker out of the index on disk, parsing nothing again (#267)", async () => {
    for (let i = 0; i < 520; i++)
      write(
        env.root,
        `many/n${i}.md`,
        `---\nid: ${(1000000000 + i).toString(36).padStart(10, "0").slice(-10)}\n---\n# N${i}\n\nharbour ${i}\n`,
      );
    const { entries, meta } = await entriesOf();
    const t = new WorkerProcess(path.join(dir, "grammar-worker.mjs"));
    try {
      const first = await t.search(1, env.homeDir, env.root, entries, meta, [], "harbour");
      expect((first.body as { hits: unknown[] }).hits).toHaveLength(40);
      const pid = t.pid;
      t.retire();
      const second = await t.search(1, env.homeDir, env.root, entries, meta, [], "harbour 7");
      expect(t.pid).not.toBe(pid);
      expect((second.body as { hits: { name: string }[] }).hits.map((h) => h.name)).toContain("many/n7");
      // The fresh worker read what the first kept: the read under the search parsed nothing.
      const shelf = new DatabaseSync(path.join(env.homeDir, "parse.sqlite"), { readOnly: true });
      try {
        const set = shelf.prepare("select id from sets where question = 'corpus'").get() as { id: number };
        const units = shelf.prepare(`select count(*) n from words_${set.id}`).get() as { n: number };
        expect(Number(units.n)).toBeGreaterThan(520);
      } finally {
        shelf.close();
      }
    } finally {
      await t.close();
    }
  }, 60_000);

  it("brings the search index up to date in the background, giving way to /index while it runs (#267)", async () => {
    for (let i = 0; i < 3000; i++)
      write(
        env.root,
        `many/n${i}.md`,
        `---\nid: ${(1000000000 + i).toString(36).padStart(10, "0").slice(-10)}\n---\n# N${i}\n\nharbour ${i} [[n${i + 1}]]\n`,
      );
    const { entries, meta } = await entriesOf();
    const t = new WorkerProcess(path.join(dir, "grammar-worker.mjs"));
    try {
      const index = t.read(1, env.homeDir, env.root, "index", null, entries);
      await new Promise((r) => setTimeout(r, 30));
      const warm = t.warm(2, env.homeDir, env.root, entries);
      expect((await index).fresh).toHaveLength(3000);
      /* The background read gave way while /index parsed its six chunks: at most a few of its own small
         chunks of the corpus are parsed while /index's entries and answer cross, where interleaving
         them parses texts between each two of /index's chunks. */
      expect(corpusRows()).toBeLessThanOrEqual(100);
      await warm;
      expect(corpusRows()).toBe(3000);
      // And it left the index whole: a search parses nothing and finds every note.
      const found = await t.search(2, env.homeDir, env.root, entries, meta, [], "harbour 59");
      expect((found.body as { hits: { name: string }[] }).hits.map((h) => h.name)).toContain("many/n59");
    } finally {
      await t.close();
    }
  }, 60_000);

  it("hands a background read's reader to a search asked meanwhile, which goes on from where it stopped (#267)", async () => {
    for (let i = 0; i < 3000; i++)
      write(
        env.root,
        `many/n${i}.md`,
        `---\nid: ${(1000000000 + i).toString(36).padStart(10, "0").slice(-10)}\n---\n# N${i}\n\nharbour ${i}\n`,
      );
    const { entries, meta } = await entriesOf();
    const t = new WorkerProcess(path.join(dir, "grammar-worker.mjs"));
    try {
      // How much of the corpus the background read had kept when it said it was done.
      const warm = t.warm(2, env.homeDir, env.root, entries).then(corpusRows);
      await new Promise((r) => setTimeout(r, 200));
      const found = await t.search(2, env.homeDir, env.root, entries, meta, [], "harbour 2999");
      // It stopped for the search, rather than finishing at its own pace while the search waited.
      expect(await warm).toBeLessThan(3000);
      // And the search read the rest: every note is in the index, the last one found.
      expect((found.body as { hits: { name: string }[] }).hits.map((h) => h.name)).toContain("many/n2999");
      expect(corpusRows()).toBe(3000);
    } finally {
      await t.close();
    }
  }, 60_000);

  /** A read driven as the worker drives it (`drive`): each batch out with a helper awaited; `look` between steps. */
  async function driven(steps: Generator<Step, Read>, look: () => void): Promise<Read> {
    for (;;) {
      const r = steps.next();
      if (r.done) return r.value;
      look();
      if (r.value) await r.value;
    }
  }

  it("parse a big cold read across helpers, keeping and answering what one process does (#657)", async () => {
    many(1600);
    const { entries } = await entriesOf();
    expect(entries.length).toBe(1600);
    const homes = [0, 1].map(() => fs.mkdtempSync(path.join(os.tmpdir(), "anydag-farm-home-")));
    /* Each doc as its bytes: an answer is the same only if every doc's JSON is. */
    const bytes = (r: Read) => Object.fromEntries(r.fresh.map(([k, d]) => [k, JSON.stringify(d)]));
    try {
      for (const question of ["index", "corpus"] as const) {
        const alone = Reader.of(env.root, question, homes[0]).read(entries, null);
        const farm = new Farm(path.join(dir, "grammar-worker.mjs"), 3, PARSE);
        farm.hold();
        const helpers = new Set<number>();
        let farmed: Read;
        try {
          farmed = await driven(Reader.of(env.root, question, homes[1]).steps(entries, null, true, undefined, farm), () => {
            for (const pid of farm.pids) helpers.add(pid);
          });
        } finally {
          farm.release();
        }
        // Spread over the three, with nothing failed over to this thread.
        expect(helpers.size).toBe(3);
        expect(farm.farmed).toBeGreaterThanOrEqual(10);
        expect(farm.fellBack).toBe(0);
        expect(farm.pids).toEqual([]);
        expect(farmed.parsed).toBe(true);
        expect(farmed.missing).toEqual(alone.missing);
        expect(farmed.fresh.length).toBe(alone.fresh.length);
        expect(bytes(farmed)).toEqual(bytes(alone));
        // What it kept: a reader started again answers every doc from the shelf, the same.
        const kept = Reader.of(env.root, question, homes[1]).read(entries, null);
        expect(kept.parsed).toBe(false);
        expect(bytes(kept)).toEqual(bytes(alone));
      }
    } finally {
      for (const h of homes) fs.rmSync(h, { recursive: true, force: true });
    }
  }, 120_000);

  it("answer /__board/index and /__board/corpus in the same bytes parsed by one process and by three (#657)", async () => {
    await fill();
    many(1600);
    const was = process.env.ANYDAG_GRAMMAR_WORKERS;
    const text = async (route: string) => {
      const res = await appOf().request(`http://127.0.0.1${route}`, { headers: { "x-anydag-token": "t", host: "127.0.0.1" } });
      expect(res.status).toBe(200);
      return res.text();
    };
    /* The helpers alive now, where the platform lists processes with their arguments. */
    const helpersNow = (): string[] => {
      if (process.platform !== "linux") return [];
      const out: string[] = [];
      for (const pid of fs.readdirSync("/proc")) {
        try {
          const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
          if (cmd.includes(dir) && cmd.includes(HELPER)) out.push(pid);
        } catch {
          /* gone, or not a process */
        }
      }
      return out;
    };
    /* A helper of the test before can outlive its farm by a moment: the farm forgets it on close, and
       it leaves once its channel's `disconnect` reaches it, which a loaded runner can delay past the
       first look (#713). Only a helper started while this test runs is this test's. */
    const earlier = new Set(helpersNow());
    const seen = new Set<string>();
    const look = () => {
      for (const pid of helpersNow()) if (!earlier.has(pid)) seen.add(pid);
    };
    try {
      process.env.ANYDAG_GRAMMAR_WORKERS = "1";
      useGrammarWorker(path.join(dir, "grammar-worker.mjs"));
      const looking = setInterval(look, 25);
      const one = [await text("/__board/index"), await text("/__board/corpus")];
      clearInterval(looking);
      expect(seen.size).toBe(0);
      // Nothing kept of what was parsed: every text parsed again, by three. The same home, so every id minted is the same.
      await endGrammarWorker();
      for (const f of fs.readdirSync(env.homeDir)) if (f.startsWith("parse.sqlite")) fs.rmSync(path.join(env.homeDir, f));
      process.env.ANYDAG_GRAMMAR_WORKERS = "3";
      useGrammarWorker(path.join(dir, "grammar-worker.mjs"));
      const looking3 = setInterval(look, 25);
      const three = [await text("/__board/index"), await text("/__board/corpus")];
      clearInterval(looking3);
      if (process.platform === "linux") expect(seen.size).toBeGreaterThanOrEqual(3);
      expect(three[0]).toBe(one[0]);
      expect(three[1]).toBe(one[1]);
      const want = await before();
      expect(JSON.parse(one[0]!).docs).toEqual(want.index);
      expect(JSON.parse(one[1]!).docs).toEqual(want.corpus);
    } finally {
      if (was === undefined) delete process.env.ANYDAG_GRAMMAR_WORKERS;
      else process.env.ANYDAG_GRAMMAR_WORKERS = was;
    }
  }, 120_000);

  it("send an answer bigger than one part in parts, and all of it arrives", async () => {
    for (let i = 0; i < 1500; i++)
      write(
        env.root,
        `many/n${i}.md`,
        `---\nid: ${(1000000000 + i).toString(36).padStart(10, "0").slice(-10)}\n---\n# N${i}\n\n[[n${i + 1}]]\n`,
      );
    const app = appOf();
    const want = await before();
    expect(want.index.length).toBe(1500);
    expect((await ask(app, "/__board/index")).docs).toEqual(want.index);
    expect((await ask(app, "/__board/corpus")).docs).toEqual(want.corpus);
  }, 60_000);
});
