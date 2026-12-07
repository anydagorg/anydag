// @vitest-environment jsdom
/**
 * `useDocFile`, the quiz's and the table's save loop, on the answers that used to leave it stuck:
 * a save refused 404 or 400, the feed's delete while a save is out, the file back (#583), and typing while the page
 * asks *Keep mine* or *Use theirs* (#584). The model test (`qa/props/save-model.test.ts`) drives the
 * controller alone; this mounts the hook, whose `text` is what the form builds its next edit from.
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

import { type DocFile, useDocFile } from "@/ui/docFile";
import { forgetUnsaved, unsavedNow } from "@/ui/unsaved";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const wait = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

let root: Root | null = null;
/** What the page's `put`s sent, in order. */
let puts: string[] = [];

/** Mounts a probe on `useDocFile("table", "t")`, the server answering each `put` with `answer`. */
function mount(answer: (text: string, n: number) => Response | Promise<Response>): () => DocFile {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (!String(url).includes("/__board/put")) return json({ text: "a\n", base: "b1" });
    const { text } = JSON.parse(String(init?.body)) as { text: string };
    puts.push(text);
    return answer(text, puts.length);
  });
  let file: DocFile | null = null;
  const Probe = () => {
    file = useDocFile("table", "t");
    return null;
  };
  const r = createRoot(document.createElement("div"));
  root = r;
  act(() => r.render(createElement(Probe)));
  return () => file as unknown as DocFile;
}

beforeEach(() => {
  vi.useFakeTimers();
  puts = [];
  forgetUnsaved();
});

afterEach(() => {
  const r = root;
  if (r) act(() => r.unmount());
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  forgetUnsaved();
});

it("a 404 on a save keeps what was typed on screen, takes no more, and keeps it when the page goes (#583)", async () => {
  const file = mount(() => json({ error: "no such table" }, 404));
  await wait(10);
  act(() => file().change("a\nmine\n"));
  await wait(300);
  expect(file().state).toEqual({ status: "deleted", text: "a\nmine\n" });
  act(() => file().change("a\nmine\nmore\n"));
  await wait(300);
  expect(file().text).toBe("a\nmine\n");
  expect(puts).toHaveLength(1);
  const r = root;
  if (r) act(() => r.unmount());
  root = null;
  expect(unsavedNow()).toEqual([expect.objectContaining({ name: "t", text: "a\nmine\n", said: true })]);
  expect(puts).toHaveLength(1);
});

it("a file deleted with a change pending, then restored, is saved over (#583)", async () => {
  const file = mount((_, n) => (n === 1 ? json({ error: "no such table" }, 404) : json({ base: "b2" })));
  await wait(10);
  act(() => file().change("a\nmine\n"));
  await wait(300);
  expect(file().state.status).toBe("deleted");
  act(() => feed.table?.({ name: "t", sha1: "b1" }));
  await wait(10);
  expect(puts).toEqual(["a\nmine\n", "a\nmine\n"]);
  expect(file().state).toEqual({ status: "ready", text: "a\nmine\n", saving: false, failed: false });
});

it("a 400 on a save says it was not saved and stops saying it is saving; the next change saves (#583)", async () => {
  const file = mount((_, n) => (n === 1 ? json({ error: "bad" }, 400) : json({ base: "b2" })));
  await wait(10);
  act(() => file().change("a\nmine\n"));
  await wait(300);
  expect(file().state).toEqual({ status: "ready", text: "a\nmine\n", saving: false, failed: true });
  act(() => file().change("a\nmine\nmore\n"));
  await wait(300);
  expect(file().state).toEqual({ status: "ready", text: "a\nmine\nmore\n", saving: false, failed: false });
  expect(puts).toEqual(["a\nmine\n", "a\nmine\nmore\n"]);
});

it("the feed's delete while a save is out says the file was deleted, what was typed on screen (#583)", async () => {
  let answer: (r: Response) => void = () => undefined;
  const file = mount(() => new Promise<Response>((done) => (answer = done)));
  await wait(10);
  act(() => file().change("a\nmine\n"));
  await wait(300);
  expect(puts).toHaveLength(1);
  act(() => feed.table?.({ name: "t", sha1: null }));
  expect(file().state).toEqual({ status: "deleted", text: "a\nmine\n" });
  answer(json({ error: "no such table" }, 404));
  await wait(10);
  expect(file().state).toEqual({ status: "deleted", text: "a\nmine\n" });
});

it("what is typed while the page asks is drawn, and Keep mine writes what is on screen (#584)", async () => {
  /* Both writers changed line one, so merge3("a\n", "mine\n", "theirs\n") is null: the first put's 409 asks. */
  const file = mount((_, n) => (n === 1 ? json({ text: "theirs\n", base: "b2" }, 409) : json({ base: "b3" })));
  await wait(10);
  act(() => file().change("mine\n"));
  await wait(300);
  expect(file().state.status).toBe("conflict");
  /* The form builds each edit from the hook's `text`. */
  const typed = (s: string) => file().change(`${file().text}${s}`);
  act(() => typed("one\n"));
  act(() => typed("two\n"));
  expect(file().text).toBe("mine\none\ntwo\n");
  expect(file().state).toMatchObject({ status: "conflict", theirs: "theirs\n" });
  await wait(300);
  expect(puts).toHaveLength(1);
  act(() => file().keepMine());
  await wait(10);
  expect(puts.at(-1)).toBe("mine\none\ntwo\n");
  expect(file().state).toEqual({ status: "ready", text: "mine\none\ntwo\n", saving: false, failed: false });
});
