// @vitest-environment jsdom
/**
 * `useDocFile` carried across a move from the sidebar (#1065, the note's #607): what it holds is
 * written first, saves wait for the move, the feed's word about the old name is the move's, and the
 * page opened under the new name keeps the controller. The browser half is in `e2e/tables.spec.ts`
 * and `e2e/quizzes.spec.ts`; this is the order of requests, which a browser can only sample.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Change = { name: string; sha1: string | null };
const feed: { table?: (c: Change) => void } = {};
vi.mock("@/board/events", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  onQuiz: () => () => undefined,
  onTable: (l: (c: Change) => void) => {
    feed.table = l;
    return () => undefined;
  },
}));

import { carried, movedTo } from "@/ui/carry";
import { type DocFile, useDocFile } from "@/ui/docFile";
import { forgetUnsaved } from "@/ui/unsaved";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const wait = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

/** The server: a file per name, `get` and `put` against a sha1, and the move. Every request is logged. */
type Server = {
  files: Map<string, string>;
  log: string[];
  /** A `put` the test answers itself; `undefined` lets the server answer. */
  refuse?: (name: string) => Response | undefined;
};
const sha = (text: string) => `s${text.length}:${text.replace(/\W/g, "")}`;

let server: Server;
let root: Root | null = null;

function serve(): void {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const u = new URL(String(url), "http://x");
    const name = u.searchParams.get("name") ?? "";
    const op = u.pathname.replace("/__board/", "");
    server.log.push(`${op} ${name}`);
    const text = server.files.get(name);
    if (op === "get") return text === undefined ? json({ error: "no" }, 404) : json({ text, base: sha(text) });
    const sent = JSON.parse(String(init?.body)) as { text: string; base: string };
    const refused = server.refuse?.(name);
    if (refused) return refused;
    if (text === undefined) return json({ error: "no" }, 404);
    if (sent.base !== sha(text)) return json({ text, base: sha(text) }, 409);
    server.files.set(name, sent.text);
    return json({ base: sha(sent.text) });
  });
}

/** The move the sidebar makes: the file goes, as the store's retitle would, with a `title:` line when one is given. */
function move(from: string, to: string, title?: string) {
  return carried(
    (n, k) => k === "table" && n === from,
    async () => {
      server.log.push(`move ${from}`);
      const text = server.files.get(from)!;
      server.files.delete(from);
      server.files.set(to, title ? text.replace(/^title: .*$/m, `title: ${title}`) : text);
      /* The feed says the old name went while the page is still held. */
      feed.table?.({ name: from, sha1: null });
      return { result: to, moved: movedTo("table", from, to) };
    },
  );
}

/** Mounts a probe on `useDocFile("table", name)`; `rename` opens another name on the same page. */
function mount(name: string): { file(): DocFile; open(name: string): void } {
  let file: DocFile | null = null;
  const Probe = ({ name }: { name: string }) => {
    file = useDocFile("table", name);
    return null;
  };
  const r = createRoot(document.createElement("div"));
  root = r;
  act(() => r.render(createElement(Probe, { name })));
  return {
    file: () => file as unknown as DocFile,
    open: (to) => act(() => r.render(createElement(Probe, { name: to }))),
  };
}

const TEXT = "---\ntitle: T\n---\n\none\ntwo\nthree\n";

beforeEach(() => {
  vi.useFakeTimers();
  forgetUnsaved();
  server = { files: new Map([["t", TEXT]]), log: [] };
  serve();
});

afterEach(() => {
  const r = root;
  if (r) act(() => r.unmount());
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  forgetUnsaved();
});

it("a save on its debounce is written before the move, and the page keeps its controller under the new name (#1065)", async () => {
  const page = mount("t");
  await wait(10);
  const key = page.file().key;
  act(() => page.file().change(TEXT.replace("two", "two mine")));
  let done = false;
  void move("t", "d/t").then(() => (done = true));
  await wait(10);
  expect(done).toBe(true);
  expect(server.log).toEqual(["get t", "put t", "move t", "get d/t"]);
  expect(server.files.get("d/t")).toBe(TEXT.replace("two", "two mine"));

  page.open("d/t");
  await wait(10);
  expect(page.file().key).toBe(key);
  expect(page.file().state).toEqual({ status: "ready", text: TEXT.replace("two", "two mine"), saving: false, failed: false });
  /* No read for the new name: the page already holds it. What is typed next goes there. */
  act(() => page.file().change(TEXT.replace("two", "two mine, more")));
  await wait(300);
  expect(server.log.slice(4)).toEqual(["put d/t"]);
  expect(server.files.get("d/t")).toBe(TEXT.replace("two", "two mine, more"));
});

it("a save waiting on its retry goes to the moved file, at once, and never again to the old name (#1065)", async () => {
  server.refuse = (name) => (name === "t" ? json({ error: "restarting" }, 503) : undefined);
  const page = mount("t");
  await wait(10);
  act(() => page.file().change(TEXT.replace("two", "two mine")));
  await wait(300);
  expect(page.file().state).toMatchObject({ status: "ready", failed: true });

  await act(() => move("t", "d/t"));
  await wait(10);
  const after = server.log.slice(server.log.indexOf("move t"));
  expect(after).not.toContain("put t");
  expect(after).toContain("put d/t");
  expect(server.files.get("d/t")).toBe(TEXT.replace("two", "two mine"));
  page.open("d/t");
  expect(page.file().state).toEqual({ status: "ready", text: TEXT.replace("two", "two mine"), saving: false, failed: false });
});

it("what is typed during the move waits for it, and the feed's delete of the old name is not the file gone (#1065)", async () => {
  let let_go: () => void = () => {};
  const page = mount("t");
  await wait(10);
  const moving = carried(
    (n, k) => k === "table" && n === "t",
    async () => {
      await new Promise<void>((ok) => (let_go = ok));
      server.files.set("d/t", server.files.get("t")!);
      server.files.delete("t");
      return { result: null, moved: movedTo("table", "t", "d/t") };
    },
  );
  await wait(10);
  feed.table?.({ name: "t", sha1: null });
  act(() => page.file().change(TEXT.replace("one", "one typed meanwhile")));
  await wait(2_000);
  expect(page.file().state.status).toBe("ready");
  expect(server.log).toEqual(["get t"]);
  let_go();
  await act(() => moving);
  await wait(300);
  expect(server.log).toEqual(["get t", "get d/t", "put d/t"]);
  expect(server.files.get("d/t")).toBe(TEXT.replace("one", "one typed meanwhile"));
});

it("a question stands across a rename, about the renamed file, and Keep mine writes it there with its new title (#1065)", async () => {
  const page = mount("t");
  await wait(10);
  /* The other writer changes line `two` while this page does too: the save asks. */
  server.files.set("t", TEXT.replace("two", "two theirs"));
  act(() => page.file().change(TEXT.replace("two", "two mine")));
  await wait(300);
  expect(page.file().state).toMatchObject({ status: "conflict", theirs: TEXT.replace("two", "two theirs") });

  await act(() => move("t", "T2", "T2"));
  page.open("T2");
  await wait(10);
  expect(page.file().state).toEqual({
    status: "conflict",
    text: TEXT.replace("two", "two mine").replace("title: T", "title: T2"),
    theirs: TEXT.replace("two", "two theirs").replace("title: T", "title: T2"),
  });
  act(() => page.file().keepMine());
  await wait(10);
  expect(server.files.get("T2")).toBe(TEXT.replace("two", "two mine").replace("title: T", "title: T2"));
  expect(server.log.slice(server.log.indexOf("move t"))).not.toContain("put t");
});

it("a move of another kind's file with the same name leaves the page alone (#1065)", async () => {
  const page = mount("t");
  await wait(10);
  act(() => page.file().change(TEXT.replace("two", "two mine")));
  await carried(
    (n, k) => k === "note" && n === "t",
    async () => ({ result: null, moved: movedTo("note", "t", "u") }),
  );
  await wait(300);
  expect(server.log).toEqual(["get t", "put t"]);
  page.open("t");
  expect(page.file().state).toMatchObject({ status: "ready", saving: false });
});
