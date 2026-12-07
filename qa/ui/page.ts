/**
 * PR15's page in Node: the board and tab stores of a window, mounted with React in jsdom, against a
 * vault held in memory whose every answer waits on fast-check's scheduler (`reply.test.ts`).
 *
 * **What runs is the app's own code.** `useBoard` (the document and its write queue), `useEditor`
 * (commit, the panel's writes, `generate`, `rewrite`, `applyRewrite`), `PromptItem` (Generate and the
 * request it holds), `Inspector` (the panel's debounced write), the tab model (`src/ui/tabs/model.ts`)
 * and a tab's keep (`keep.ts`). Two things are transcribed from `src/App.tsx`, because they live in
 * the page component and nothing smaller holds them (filed as #883):
 *
 *  - **the rewrite's request and its preview** — `onRewrite`, `onAccept`, `onDiscard`, the unmount
 *    abort and the board-switch effect (`App.tsx`, *The rewrite preview*), in {@link useRewrite};
 *  - **which page is drawn**: one frame per tab, keyed by the tab's id, the one in front mounted and a
 *    board behind it not; `visit` sends a place another tab holds to that tab; the panel is drawn
 *    for `editing` when the board drawn has that item; a prompt card is keyed by its id alone.
 *
 * No layout, no canvas, no pointer: a write is the panel's or a gesture's `commit`, a Generate is
 * the card's button, the panel is typed into through its text box.
 *
 * **Every text says whose it is.** Each board's items carry `«A»`, `«B»` or `«C»`; whatever is typed
 * carries the tag of the board drawn when it was typed; the fake model's draft carries the tags of
 * what it was asked about. So "a reply landed on the wrong file" is a byte check on the vault: a
 * file holding another file's tag.
 */
import { createHash } from "node:crypto";

import type fc from "fast-check";
import { act, createElement, Fragment, useCallback, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi } from "vitest";

import { applyPatch, type PatchOp } from "@/board/patch";
import { useBoard, type BoardHandle, type Doc } from "@/board/useBoard";
import type { Draft } from "@/edit/generate";
import { Inspector } from "@/edit/Inspector";
import { useEditor, type Editor } from "@/edit/useEditor";
import { PromptItem } from "@/render/PromptItem";
import { forgetTab, keptFor } from "@/ui/tabs/keep";
import { activate, activeTab, fileOf, holding, openTab, setPlace, single, type Tabs } from "@/ui/tabs/model";
import type { EditorKeep } from "@/edit/useEditor";

export const FILES = ["A", "B", "C"] as const;
type File = (typeof FILES)[number];

/** A board with the three things a reply can be about, each with the same id on every board. */
export const boardText = (f: string): string =>
  [
    "```arch {#svc x=40 y=40}",
    `service api "api «${f}»"`,
    "```",
    "",
    "```prompt {#ask x=400 y=40 w=300}",
    `draw «${f}»`,
    "```",
    "",
    "```image {#pic x=40 y=400 src=pic.png}",
    `caption «${f}»`,
    "```",
    "",
  ].join("\n");

/** The files a text names as its own. */
const tagsIn = (text: string): string[] => [...new Set([...text.matchAll(/«(\w)»/g)].map((m) => m[1]!))].sort();

/**
 * One thing a person does, or one answer coming back.
 *
 * - `open` — a board from the list, in the tab in front or in a new tab (`visit`);
 * - `tab` — another tab to the front;
 * - `rewrite` / `accept` — *Change with AI* on `#svc`, and Accept on the proposal;
 * - `generate` — Generate on the `#ask` card;
 * - `panel` — the panel on `#pic`, and a word typed into its caption;
 * - `write` — a gesture's write: `#svc` moved;
 * - `reply` — the scheduler lets one answer the server is holding come back;
 * - `escape` — Escape, in the panel if it is open (the rewrite's window listener hears it too);
 * - `time` — a quarter of a second and more, so the panel's debounce fires.
 */
export type Step =
  | { k: "open"; file: File; tab: boolean }
  | { k: "tab"; n: number }
  | { k: "rewrite" }
  | { k: "accept" }
  | { k: "generate" }
  | { k: "panel" }
  | { k: "write"; x: number }
  | { k: "reply" }
  | { k: "escape" }
  | { k: "time" };

/**
 * Which request a write the server got came from, read off its ops: a Generate's answer put down
 * (`replacement`: an insert and the card removed), an accepted rewrite (`#svc`'s body), the panel
 * (`#pic`'s body), a gesture (`#svc`'s attributes), or a whole file put back.
 */
type Origin = "generate" | "rewrite" | "panel" | "gesture" | "put";

/** What broke the property, and when. */
interface Broken {
  /**
   * Which part: `file` a write put another file's words in a file, `base` a write carried a base its
   * file never had, `screen` the page on one name holds another file's version.
   */
  rule: "file" | "base" | "screen";
  /** The request that did it; a `screen` is a write's answer adopted, and has none of its own. */
  origin?: Origin;
  what: string;
  /** The step it was seen at, counted from 1; 0 is the drain after the last step. */
  at: number;
}

export interface Run {
  broken: Broken[];
  /** The files as the vault holds them at the end. */
  files: Record<string, string>;
  /** What the page said about a change it did not make (`dag:upload-problem`). */
  words: string[];
  /** Every request, in the order the page sent them. */
  sent: string[];
}

interface Answer {
  status: number;
  body: unknown;
}

/** A response with the three things the page reads off one; every `json()` a microtask. */
const respond = (a: Answer) =>
  ({ status: a.status, ok: a.status >= 200 && a.status < 300, json: async () => a.body }) as unknown as Response;

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");

function originOf(ops: readonly PatchOp[]): Origin {
  if (ops.some((op) => "insert" in op)) return "generate";
  const set = ops.find((op): op is PatchOp & { id: string; body?: string } => "id" in op);
  if (set?.id === "pic") return "panel";
  return set?.body !== undefined ? "rewrite" : "gesture";
}

/**
 * The vault, and the server in front of it. The answers are the routes' own shapes —
 * `server/routes/docs.ts` (`/__board/get`, `/__board/patch`, `/__board/put`) and
 * `plugins/generate/` (`/__board/generate`: `{ ok, attempts, diagnostics, draft }`); a patch is the
 * real `applyPatch`, a version is a sha1, a stale base is a 409 with the text that replaced it.
 *
 * **A request reaches the server at once; its answer is what waits.** A write is on disk the
 * moment it is sent, as with a slow network, and the answer is held on the scheduler until a
 * `reply` step lets it — or another — go.
 */
class Vault {
  readonly text = new Map<string, string>(FILES.map((f) => [f, boardText(f)]));
  /** Every version each file has had, by its base. */
  readonly had = new Map<string, Set<string>>(FILES.map((f) => [f, new Set([sha1(boardText(f))])]));
  broken: Broken[] = [];
  step = 0;

  /** Once for each thing wrong: a file that holds another's words holds them after every step. */
  saw(b: Broken): void {
    if (!this.broken.some((x) => x.rule === b.rule && x.what === b.what)) this.broken.push(b);
  }

  ownerOf(base: string): string | undefined {
    return [...this.had].find(([, bases]) => bases.has(base))?.[0];
  }

  private write(name: string, next: string, origin: Origin): Answer {
    /* PR15: a write changes only the file it was asked for: it brings no other file's words. */
    const brought = tagsIn(next).filter((t) => t !== name && !tagsIn(this.text.get(name)!).includes(t));
    if (brought.length)
      this.saw({ rule: "file", origin, what: `${name} was given ${brought.map((t) => `«${t}»`).join(" ")}`, at: this.step });
    this.text.set(name, next);
    const base = sha1(next);
    this.had.get(name)!.add(base);
    return { status: 200, body: { base, text: next } };
  }

  private stale(name: string, base: unknown, origin: Origin): Answer | null {
    const text = this.text.get(name)!;
    if (typeof base === "string" && base !== sha1(text)) {
      /* PR15: …and only through a write with that file's base. A base it never had is another file's. */
      if (!this.had.get(name)!.has(base))
        this.saw({
          rule: "base",
          origin,
          what: `a write to ${name} carried ${this.ownerOf(base) ?? "no file"}'s base`,
          at: this.step,
        });
      return { status: 409, body: { error: "the board changed underneath this edit", base: sha1(text), text } };
    }
    return null;
  }

  answer(method: string, path: string, name: string, body: Record<string, unknown>): Answer | null {
    const text = this.text.get(name);
    if (path === "/__board/get" && method === "GET")
      return text === undefined
        ? { status: 404, body: { error: `no board \`${name}\`` } }
        : { status: 200, body: { text, base: sha1(text), id: `id-${name}` } };
    if (path === "/__board/patch" && method === "POST" && text !== undefined) {
      const ops = body.ops as PatchOp[];
      const refused = this.stale(name, body.base, originOf(ops));
      if (refused) return refused;
      const done = applyPatch(text, ops);
      return done.ok ? this.write(name, done.text, originOf(ops)) : { status: 404, body: { error: done.error } };
    }
    if (path === "/__board/put" && method === "POST" && text !== undefined)
      return this.stale(name, body.base, "put") ?? this.write(name, String(body.text), "put");
    if (path === "/__board/generate" && method === "POST") {
      /* The model draws what it was asked about: a prompt card's words, or the source a rewrite sent. */
      const about = `${String(body.prompt ?? "")} ${String(body.source ?? "")}`;
      const tags = tagsIn(about).map((t) => `«${t}»`);
      const draft: Draft = { type: "arch", attrs: {}, body: `service made "drawn from ${tags.join(" ") || "nothing"}"` };
      return { status: 200, body: { ok: true, attempts: 1, diagnostics: [], draft } };
    }
    return null;
  }
}

/** What the page and the property share. */
interface Rig {
  vault: Vault;
  page: { name: string | null; handle: BoardHandle; editor: Editor; rewrite: Rewrite } | null;
  /** The name the page in front is on, and whether its own read of it has come back. */
  on: string | null;
  loaded: boolean;
  /** The read the page in front asked for its name, so an older read coming back is not taken for it. */
  wanted: number | null;
}

/* ---- the rewrite, as `App.tsx` holds it ---- */

interface Rewrite {
  preview: { id: string; draft: Draft; on: Doc | null } | null;
  onRewrite(ids: string[], text: string): void;
  onAccept(): void;
  onDiscard(): void;
}

/**
 * The rewrite's request and preview, transcribed from `src/App.tsx` (*The rewrite preview, and the
 * request that produced it*): the same controller, the same checks, the same effects. Only the
 * refusal's words and the bar are left out. Keep it in step with App until #883 gives the state a
 * home of its own; the test then imports that instead.
 */
function useRewrite(editor: Editor, boardName: string | undefined): Rewrite {
  const [preview, setPreview] = useState<{ id: string; draft: Draft; on: Doc | null } | null>(null);
  const [, setRefusal] = useState<string | null>(null);
  const [, setPending] = useState(false);
  const rewriteCtl = useRef<AbortController | null>(null);
  useEffect(() => () => rewriteCtl.current?.abort(), []);
  const onRewrite = useCallback(
    (ids: string[], text: string) => {
      if (ids.length === 0) return;
      rewriteCtl.current?.abort();
      const cancel = new AbortController();
      rewriteCtl.current = cancel;
      const on = editor.ctl.doc();
      setPreview(null);
      setRefusal(null);
      setPending(true);
      editor.ctl
        .rewrite(ids, text, cancel.signal)
        .then((out) => {
          if (cancel.signal.aborted) return;
          if (!out.ok || !out.draft) return setRefusal(out.error ?? out.reason ?? "refused");
          setPreview({ id: ids[0]!, draft: out.draft, on });
        })
        .catch((e: Error) => {
          if (cancel.signal.aborted) return;
          setRefusal(e.message);
        })
        .finally(() => {
          if (rewriteCtl.current === cancel) {
            rewriteCtl.current = null;
            setPending(false);
          }
        });
    },
    [editor.ctl],
  );
  const onAccept = useCallback(() => {
    if (!preview) return;
    void editor.ctl.applyRewrite(preview.id, preview.draft, preview.on).then((done) => {
      if (done) {
        setPreview(null);
        setRefusal(null);
      } else setRefusal("The board changed while the model was answering");
    });
  }, [preview, editor.ctl]);
  const onDiscard = useCallback(() => {
    rewriteCtl.current?.abort();
    setPreview(null);
    setRefusal(null);
    setPending(false);
  }, []);
  /* App: "A preview outlives the board it was asked on: switching boards drops it", and the
     question still out with it. */
  useEffect(() => {
    rewriteCtl.current?.abort();
    rewriteCtl.current = null;
    setPreview(null);
    setRefusal(null);
    setPending(false);
  }, [boardName]);
  return { preview, onRewrite, onAccept, onDiscard };
}

/* ---- the page ---- */

const NO_PLACES = new Map();

function Page({ name, tab, rig }: { name: string | null; tab: string; rig: Rig }) {
  const handle = useBoard(name);
  const viewport = useRef(null);
  const editor = useEditor({
    board: handle.board,
    page: handle.board?.pages[0]?.id ?? "",
    laidOut: NO_PLACES,
    handle,
    viewport,
    grid: 8,
    barePad: 8,
    enabled: true,
    keep: keptFor<EditorKeep>(tab, "editor", () => ({})),
  });
  const rewrite = useRewrite(editor, handle.board?.name);
  if (rig.on !== name) {
    rig.on = name;
    rig.loaded = false;
    rig.wanted = null;
  }
  rig.page = { name, handle, editor, rewrite };
  const board = handle.board;
  /* App: `editingItem`, and `DetailsSlot`'s panel, which no key remounts across a board switch. */
  const editing = editor.editing ? (board?.items.find((it) => it.id === editor.editing) ?? null) : null;
  return createElement(
    Fragment,
    null,
    ...(board?.items ?? [])
      .filter((it) => it.type === "prompt")
      .map((it) =>
        /* App: an item is keyed by its id alone (`key={it.id}`). */
        createElement(
          "div",
          { key: it.id, "data-dag-item": it.id },
          createElement(PromptItem, { item: it, ctl: editor.ctl, selected: editor.selected.has(it.id) }),
        ),
      ),
    editing && board
      ? createElement(Inspector, {
          item: editing,
          editor,
          boardName: board.name,
          pages: board.pages,
          boardLinks: board.links,
          boardItems: board.items,
        })
      : null,
  );
}

/** One frame per tab, the one in front drawn and a board behind it not (`App.tsx`, `frames`). */
function Window({ tabs, rig }: { tabs: Tabs; rig: Rig }) {
  const front = activeTab(tabs);
  return createElement(Page, { key: front.id, tab: front.id, name: fileOf(front.place)?.name ?? null, rig });
}

/* ---- driving it ---- */

/** Let every promise that can settle settle, inside React's act. */
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });
}

const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;

/**
 * Run `steps` on a fresh window and vault, the scheduler choosing which held answer each `reply`
 * lets go; then every answer still held, the debounce, and the window closed. The property is read
 * after every step.
 *
 * **`settled`** narrows one step: opening another board *in the tab in front* first lets every held
 * answer come back and the debounce fire, and then lets the new board's read come back, before the
 * next step. That is the one move PR15's open finding needs — F-19 (#586) — so the gate's
 * property keeps looking everywhere else: a
 * tab switch with anything in flight, answers in any order on one board, writes racing writes, Escape.
 * The pull request that fixes the last of them drops it.
 */
export async function runPage(s: fc.Scheduler, steps: readonly Step[], { settled = false } = {}): Promise<Run> {
  const vault = new Vault();
  const rig: Rig = { vault, page: null, on: null, loaded: false, wanted: null };
  const words: string[] = [];
  const sent: string[] = [];
  let reads = 0;

  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input), "http://127.0.0.1");
    const method = init?.method ?? "GET";
    const name = url.searchParams.get("name") ?? "";
    const body = (init?.body ? JSON.parse(String(init.body)) : {}) as Record<string, unknown>;
    const answer = vault.answer(method, url.pathname, name, body);
    /* Anything else the page asks (the model list, a log) is answered at once, with nothing. */
    if (!answer) return respond({ status: 404, body: { error: "not here" } });
    const read = method === "GET" ? ++reads : 0;
    if (read && rig.on === name) rig.wanted = read;
    const label = `${method} ${url.pathname.replace("/__board/", "")} ${name}`.trim();
    sent.push(label);
    const held = s.schedule(Promise.resolve(answer), label).then((a) => {
      if (read && read === rig.wanted && rig.on === name) rig.loaded = true;
      return a;
    });
    const signal = init?.signal;
    if (!signal) return respond(await held);
    return new Promise<Response>((resolve, reject) => {
      const abort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
      if (signal.aborted) return abort();
      signal.addEventListener("abort", abort, { once: true });
      void held.then((a) => resolve(respond(a)));
    });
  };

  const heard = (e: Event) => words.push(String((e as CustomEvent).detail));
  const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const wasAct = g.IS_REACT_ACT_ENVIRONMENT;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.stubGlobal("fetch", fetch);
  document.addEventListener("dag:upload-problem", heard);
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createRoot(host);
  let made = 0;
  const tabId = () => `t${++made}`;
  let tabs = single("board=A", tabId());
  const draw = () => act(() => root.render(createElement(Window, { tabs, rig })));
  let mounted = true;
  const close = () => {
    if (mounted) act(() => root.unmount());
    mounted = false;
  };

  const check = (at: number) => {
    const p = rig.page;
    if (!p?.name || !rig.loaded) return;
    const held = p.handle.current();
    const drawn = p.handle.board?.name;
    if (held && !vault.had.get(p.name)?.has(held.base))
      vault.saw({ rule: "screen", what: `the page on ${p.name} holds ${vault.ownerOf(held.base) ?? "no file"}'s version`, at });
    else if (drawn !== undefined && drawn !== p.name)
      vault.saw({ rule: "screen", what: `the page on ${p.name} draws ${drawn}`, at });
  };
  const box = () => host.querySelector<HTMLTextAreaElement>("[data-dag-body]");
  const has = (id: string) => Boolean(rig.page?.handle.board?.items.some((it) => it.id === id));

  /** Every answer still held, and every timer, until nothing is left to come back. */
  const drain = async () => {
    for (let round = 0; round < 50; round++) {
      await settle();
      act(() => {
        vi.advanceTimersByTime(300);
      });
      await settle();
      if (s.count() === 0) return;
      await act(() => s.waitAll());
    }
  };

  /** Open a board as `visit` does: in the tab that holds it, in a new tab, or in the tab in front. */
  const openBoard = async (file: File, tab: boolean): Promise<void> => {
    const place = `board=${file}`;
    const other = holding(tabs, place, tabs.active);
    if (other) tabs = activate(setPlace(tabs, other.id, place), other.id);
    else if (tab) tabs = openTab(tabs, place, tabId());
    else if (settled) {
      /* F-19, held: see `settled` above. */
      await drain();
      tabs = setPlace(tabs, activeTab(tabs).id, place);
      draw();
      return drain();
    } else tabs = setPlace(tabs, activeTab(tabs).id, place);
    return draw();
  };

  /** The panel on `#pic`, and the tag of the board drawn typed at the end of its caption. */
  const type = async (): Promise<void> => {
    const p = rig.page;
    if (!box() && p && has("pic")) act(() => p.editor.ctl.open("pic"));
    await settle();
    const el = box();
    const on = rig.page?.handle.board?.name;
    if (!el || !on || !setValue) return;
    act(() => {
      setValue.call(el, `${el.value} «${on}»`);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  const pressEscape = () => {
    const target = box() ?? document.body;
    act(() => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      /* App's window listener lets go of a rewrite on any Escape while one is held. */
      rig.page?.rewrite.onDiscard();
    });
  };

  /** What `#svc` is asked of, on the board drawn — nothing when there is none, or it has gone. */
  const onSvc = (what: (p: NonNullable<Rig["page"]>) => void) => {
    const p = rig.page;
    if (p && has("svc")) act(() => what(p));
  };

  const take = async (step: Step): Promise<void> => {
    switch (step.k) {
      case "open":
        return openBoard(step.file, step.tab);
      case "tab":
        tabs = activate(tabs, tabs.list[step.n % tabs.list.length]!.id);
        return draw();
      case "rewrite":
        return onSvc((p) => p.rewrite.onRewrite(["svc"], "add a cache"));
      case "accept":
        return void act(() => rig.page?.rewrite.onAccept());
      case "generate": {
        const go = host.querySelector<HTMLButtonElement>('[data-dag-item="ask"] [data-dag-prompt-go]');
        return void (go && act(() => go.click()));
      }
      case "panel":
        return type();
      case "write":
        return onSvc((p) => p.editor.setAttrs("svc", { x: step.x }));
      case "reply":
        if (s.count() > 0) await act(() => s.waitOne());
        return;
      case "escape":
        return pressEscape();
      case "time":
        act(() => {
          vi.advanceTimersByTime(300);
        });
        return;
    }
  };

  try {
    draw();
    for (const [i, step] of steps.entries()) {
      vault.step = i + 1;
      await take(step);
      await settle();
      check(i + 1);
    }
    vault.step = 0;
    await drain();
    check(0);
    /* The window closed: a panel still open writes what it had, through the page it was on. */
    close();
    rig.page = null;
    await drain();
    check(0);
  } finally {
    close();
    host.remove();
    for (const t of tabs.list) forgetTab(t.id);
    document.removeEventListener("dag:upload-problem", heard);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    g.IS_REACT_ACT_ENVIRONMENT = wasAct;
  }
  return { broken: vault.broken, files: Object.fromEntries(vault.text), words, sent };
}
