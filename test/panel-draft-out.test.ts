// @vitest-environment jsdom
/**
 * #930 (F-64, SM-PANEL, promise P6): **a panel draft is not lost on the way out.** The panel writes
 * what is typed a quarter of a second after the last key; two ways out of that wait used to drop it
 * without a word:
 *
 *  - the window closing, or the app restarting into an update: a closing window does not unmount
 *    React, and the panel flushed only on unmount. It now writes on `pagehide`, `keepalive`, and is a
 *    writer `flushPending` asks first;
 *  - another writer deleting the item: the panel closed, flushed, and the server refused a patch to
 *    an id that was gone — as a 404 the page read as the board gone (#997). It is a 400 now, and the
 *    page says the card was deleted elsewhere, with *Copy my text*.
 *
 * The real `useBoard`, `useEditor` and `Inspector`, mounted as `qa/ui/page.ts` mounts them, against a
 * vault in memory whose answers are the routes' (`server/routes/docs.ts`) and a change feed this test
 * drives.
 */
import { createHash } from "node:crypto";

import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyPatch, type PatchOp } from "@/board/patch";
import { useBoard } from "@/board/useBoard";
import { Inspector } from "@/edit/Inspector";
import { useEditor, type Editor, type EditorKeep } from "@/edit/useEditor";
import { forgetTab, keptFor } from "@/ui/tabs/keep";
import { flushPending } from "@/ui/pendingWrites";
import type { UploadProblem } from "@/files/problem";

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");

const NAME = "panel-draft";
const PIC = "```image {#pic x=40 y=400 src=pic.png}\ncaption\n```\n";
const OTHER = "```md {#note x=400 y=40}\nAnother card.\n```\n";
const BOARD = `${PIC}\n${OTHER}`;

const NO_PLACES = new Map();

/** A stand-in for the change feed: `useBoard` listens on it through `src/board/events.ts`. */
class Feed {
  static last: Feed | null = null;
  readonly listeners = new Map<string, ((e: MessageEvent<string>) => void)[]>();
  readyState = 1;
  constructor() {
    Feed.last = this;
  }
  addEventListener(type: string, listen: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listen]);
  }
  close() {
    this.readyState = 2;
  }
  emit(type: string, data: object) {
    for (const listen of this.listeners.get(type) ?? []) listen({ data: JSON.stringify(data) } as MessageEvent<string>);
  }
}

let text = BOARD;
let sent: { path: string; body: Record<string, unknown>; keepalive: boolean }[] = [];
let said: UploadProblem[] = [];
let editor: Editor | null = null;
let root: Root;
let host: HTMLDivElement;
const heard = (e: Event) => said.push((e as CustomEvent<UploadProblem>).detail);

const answer = (status: number, body: object) =>
  ({ status, ok: status >= 200 && status < 300, json: async () => body }) as unknown as Response;

/** The routes' own answers: a stale base is a 409 with the text, an op the board refuses a 400. */
async function fetchStub(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input), "http://127.0.0.1");
  const body = (init?.body ? JSON.parse(String(init.body)) : {}) as Record<string, unknown>;
  sent.push({ path: url.pathname, body, keepalive: init?.keepalive === true });
  if (url.pathname === "/__board/get") return answer(200, { text, base: sha1(text), id: "id-board" });
  if (url.pathname === "/__board/patch") {
    if (typeof body.base === "string" && body.base !== sha1(text))
      return answer(409, { error: "the board changed underneath this edit", base: sha1(text), text });
    const done = applyPatch(text, body.ops as PatchOp[]);
    if (!done.ok) return answer(400, { error: done.error });
    text = done.text;
    return answer(200, { base: sha1(text), text });
  }
  return answer(404, { error: "not here" });
}

function Page() {
  const handle = useBoard(NAME);
  const viewport = useRef(null);
  const ed = useEditor({
    board: handle.board,
    page: handle.board?.pages[0]?.id ?? "",
    laidOut: NO_PLACES,
    onLines: (places) => places,
    handle,
    viewport,
    grid: 8,
    barePad: 8,
    enabled: true,
    keep: keptFor<EditorKeep>("t-930", "editor", () => ({})),
  });
  editor = ed;
  const board = handle.board;
  /* App: `editingItem` — the panel is drawn while its item is on the board. */
  const editing = ed.editing ? (board?.items.find((it) => it.id === ed.editing) ?? null) : null;
  return editing && board
    ? createElement(Inspector, {
        item: editing,
        editor: ed,
        boardName: board.name,
        pages: board.pages,
        boardLinks: board.links,
        boardItems: board.items,
      })
    : null;
}

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });
}

const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;

/** Open the panel on `#pic` and type into its caption, within the quarter second. */
async function typeIntoPanel(words: string): Promise<void> {
  act(() => editor!.ctl.open("pic"));
  await settle();
  const box = host.querySelector<HTMLTextAreaElement>("[data-dag-body]");
  if (!box || !setValue) throw new Error("the panel's text box is not drawn");
  act(() => {
    setValue.call(box, `${box.value} ${words}`);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}

const patches = () => sent.filter((s) => s.path === "/__board/patch");

const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let wasAct: boolean | undefined;

beforeEach(async () => {
  text = BOARD;
  sent = [];
  said = [];
  wasAct = g.IS_REACT_ACT_ENVIRONMENT;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.stubGlobal("fetch", fetchStub);
  vi.stubGlobal("EventSource", Feed);
  document.addEventListener("dag:upload-problem", heard);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(createElement(Page)));
  await settle();
});

afterEach(async () => {
  act(() => root.unmount());
  await settle();
  host.remove();
  forgetTab("t-930");
  editor = null;
  document.removeEventListener("dag:upload-problem", heard);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  g.IS_REACT_ACT_ENVIRONMENT = wasAct;
});

describe("#930 a panel draft on the way out", () => {
  it("is written when the window closes within the quarter second, keepalive", async () => {
    await typeIntoPanel("closing");
    expect(patches()).toEqual([]);

    /* A closing window: `pagehide`, and nothing unmounts. */
    act(() => {
      dispatchEvent(new Event("pagehide"));
    });
    await settle();

    expect(patches()).toHaveLength(1);
    expect(patches()[0]!.keepalive).toBe(true);
    expect(text).toContain("caption closing");
  });

  it("is written when the app restarts into an update, before it asks the shell to quit", async () => {
    await typeIntoPanel("updating");
    const flushed = flushPending();
    await settle();
    await flushed;

    expect(text).toContain("caption updating");
    expect(patches()[0]!.keepalive).toBe(false);
  });

  it("is said, with its words, when another writer deletes its item while it waits", async () => {
    await typeIntoPanel("orphaned");

    /* Another writer takes the picture out; the feed says the board changed. */
    text = OTHER;
    act(() => Feed.last!.emit("dag:board", { name: NAME, sha1: sha1(text) }));
    await settle();

    /* The panel closed with its item, and its draft went to an id the board no longer has. */
    expect(host.querySelector("[data-dag-body]")).toBeNull();
    expect(text).toBe(OTHER);
    expect(said).toEqual([
      { line: "That card was deleted elsewhere, so what was typed in it was not saved.", copy: "caption orphaned" },
    ]);
  });
});
