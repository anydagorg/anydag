import { useEffect, useMemo, useRef, useState } from "react";

import { concerns, onQuiz, onTable } from "@/board/events";
import { openDoc } from "@/board/prefetch";
import type { LoadProblem } from "@/board/useBoard";
import { merge3 } from "@/note/merge";
import { holdFile } from "./carry";
import { registerPendingWrites } from "./pendingWrites";
import { keepUnsaved, settleUnsaved, takeUnsaved, type Unsaved } from "./unsaved";

/**
 * A quiz's or a table's text as its page holds it, and the writes that keep the file in step
 * (one controller for both kinds whose page is a form over
 * the text rather than an editor holding blocks).
 *
 * **The note's contract, one kind over** (`NoteView.tsx`): a save is a `put` against the sha1 last
 * seen, a quarter of a second after the last change; a save that meets a moved text is merged line
 * by line against the text both started from, which succeeds whenever the two edited different
 * lines, and otherwise the page asks — *Keep mine* or *Use theirs* — and writes nothing until it is
 * answered, the form drawing what is typed meanwhile (#584). An outside write with nothing pending is
 * adopted. A save that failed for no reason of its own — a network error, a 5xx — goes again on a
 * backoff; a 4xx other than a 409 is an answer about the request: the page says the change was not
 * saved, stops saying it is saving, and the next change tries again (#583). **A 404, or the feed's
 * delete, is the file gone** (`gone`), pending or not: with nothing pending the page draws the
 * missing-file card; with something pending it draws `deleted` — what was typed stays on screen,
 * takes no more edits, and the page offers *Restore* — and when the file is back, from the trash or
 * written anew, what is on screen is saved over it, merged or asked like any save (`back`).
 *
 * Simpler than a note's in one way that matters: there is no editor holding blocks, so adopting an
 * outside write is replacing a string, and the form redraws from it.
 *
 * **Leaving keeps what is not on disk** (#923): a page left with a change pending sends it as it goes,
 * and hands its text to `unsaved.ts` until that write answers — said there when it did not land, or
 * at once when the save had already failed or the page was asking. The page that opens the file
 * next takes it back and saves it from the text it was edited from (`load`).
 *
 * **A rename or move from the sidebar carries the page** (#1065, the note's #607): the controller says
 * it holds its file (`holdFile`, `src/ui/carry.ts`). Asked to carry a move, it writes what it holds,
 * holds every save behind the move — and drops the change feed's word about the old name, which is the
 * move's — then takes the new name (`rebind`), and the hook keeps it when the page is opened there.
 * A save waiting on its retry goes at once to the new name; a question stays asked, about the moved file.
 *
 * **A controller per file, not a tangle of callbacks.** A save schedules a retry and a retry is a
 * save; written as `useCallback`s the two refer to each other through a ref somebody forgets to keep
 * current. `DocFileController` is a plain object whose methods can call each other, made once per
 * file it opens — kept across a move it carried — and the hook is only its lifecycle and its state.
 */

/** The kinds whose page edits the whole text through this — a note has its own, with an editor in it. */
export type DocFileKind = "quiz" | "table";

export type DocFileState =
  | { status: "loading" }
  | { status: "problem"; problem: LoadProblem }
  | { status: "ready"; text: string; saving: boolean; failed: boolean }
  | { status: "conflict"; text: string; theirs: string }
  /** The file went with a change pending (#583): what is on screen is not on disk, and nothing goes. */
  | { status: "deleted"; text: string };

const SAVE_MS = 250;
const RETRY_FIRST_MS = 1_000;
const RETRY_LAST_MS = 15_000;
/** `keepalive`'s ceiling, the note's: a larger request is refused before it is sent. */
const KEEPALIVE_MAX = 60_000;

/** One per controller: what a page keys its own state by, which a carried move keeps. */
let made = 0;

const q = (kind: DocFileKind, name: string) => `name=${encodeURIComponent(name)}&kind=${kind}`;

type Put =
  | { ok: true; base: string }
  | { ok: false; conflict?: { text: string; base: string }; retry?: boolean; missing?: boolean };

async function putDoc(kind: DocFileKind, name: string, text: string, base: string, leaving = false): Promise<Put> {
  try {
    const body = JSON.stringify({ text, base });
    const r = await fetch(`/__board/put?${q(kind, name)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: leaving && new Blob([body]).size < KEEPALIVE_MAX,
    });
    if (r.status === 409) return { ok: false, conflict: (await r.json()) as { text: string; base: string } };
    if (r.status === 404) return { ok: false, missing: true };
    if (!r.ok) return { ok: false, retry: r.status >= 500 };
    return { ok: true, base: ((await r.json()) as { base: string }).base };
  } catch {
    return { ok: false, retry: true };
  }
}

/**
 * Exported for `qa/props/save-model.test.ts` (#834) only: the controller is the part of a quiz's or a
 * table's page that runs in Node, so the model of SM-SAVE drives it without a DOM. Pages use the hook.
 */
export class DocFileController {
  /** What the page holds, what the server last said it holds, and the sha1 of that. */
  mine = "";
  saved = "";
  base = "";
  pending = false;
  live = true;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private backoff = RETRY_FIRST_MS;
  private writing: Promise<boolean> | null = null;
  private conflicted = false;
  /** Whether the last write that went out failed: what is pending is then known not to be on disk. */
  private failing = false;
  /** The text the person's was edited from, and its sha1, before a conflict moved `saved` to theirs. */
  private from: { text: string; base: string } | null = null;
  /** The file went (#583): nothing is written until the feed says it is back. */
  private missing = false;
  /** The sidebar is moving the file (#1065): every save waits for it, and the feed is not heard. */
  private moving: Promise<void> | null = null;
  readonly key = ++made;

  constructor(
    readonly kind: DocFileKind,
    /** Where the file is: changed only by a move this controller carried (`hold`). */
    public name: string,
    private readonly set: (s: DocFileState) => void,
  ) {}

  /** `refused`: a 4xx that is not a conflict, so nothing is on its way until the next change (#583). */
  private show(failed = false, refused = false): void {
    if (!this.live) return;
    /* While it asks, the form still takes typing, and draws it (#584): the next edit builds on it, and
     *Keep mine* writes what is on screen. */
    if (this.conflicted) return void this.set({ status: "conflict", text: this.mine, theirs: this.saved });
    this.set({ status: "ready", text: this.mine, saving: this.pending && !refused, failed: failed || refused });
  }

  /** `opening` is the read that opens the file, which a prefetch may answer; the feed's never is. */
  async load(opening = false): Promise<void> {
    const fail = (problem: LoadProblem) => {
      if (this.live && !this.pending) this.set({ status: "problem", problem });
    };
    try {
      const r = await (opening ? openDoc(this.kind, this.name) : fetch(`/__board/get?${q(this.kind, this.name)}`));
      if (r.status === 404) return fail({ reason: "missing" });
      if (!r.ok) {
        /* Every other answer is the server failing to read the file. The body's sentence, when
           there is one, is for the Details disclosure; the page owns the words a person reads. */
        let message = `the server answered ${r.status}`;
        try {
          const body = (await r.json()) as { error?: string };
          if (typeof body.error === "string" && body.error) message = body.error;
        } catch {
          /* A non-JSON refusal is still an answer; the status is the fact that was learned. */
        }
        return fail({ reason: "unreadable", message });
      }
      let got: { text: string; base: string };
      try {
        got = (await r.json()) as { text: string; base: string };
      } catch (e) {
        return fail({ reason: "unreadable", message: e instanceof Error ? e.message : String(e) });
      }
      if (!this.live || this.pending) return;
      this.missing = false;
      this.mine = this.saved = got.text;
      this.base = got.base;
      /* What a page left unsaved (#923) is put back as the person's change, measured against the
         text it was edited from: the save writes it, merges it, or asks. */
      const left = takeUnsaved(this.kind, this.name);
      if (left && left.text !== got.text) {
        this.mine = left.text;
        this.saved = left.from.text;
        this.base = left.from.base;
        this.pending = true;
        this.show();
        this.schedule(SAVE_MS);
        return;
      }
      this.show();
    } catch (e) {
      /* A fetch that rejected is a server that did not answer, not a file that is missing. */
      fail({ reason: "unreachable", message: e instanceof Error ? e.message : String(e) });
    }
  }

  /** Ask again for a file whose read got no answer — *Try again*. */
  retry(): void {
    if (this.live) void this.load(false);
  }

  change(next: string): void {
    if (next === this.mine || this.missing) return;
    this.mine = next;
    this.pending = true;
    this.show();
    this.schedule(SAVE_MS);
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, ms);
  }

  /** One write in flight at a time, the next waiting behind it — and behind a move, while one runs. */
  run(leaving = false): Promise<boolean> {
    const next = (this.writing ?? Promise.resolve(true)).then(() => this.moving).then(() => this.save(leaving));
    this.writing = next;
    void next.finally(() => {
      if (this.writing === next) this.writing = null;
    });
    return next;
  }

  private conflict(theirs: { text: string; base: string }): false {
    this.from = { text: this.saved, base: this.base };
    this.saved = theirs.text;
    this.base = theirs.base;
    this.conflicted = true;
    this.show();
    return false;
  }

  private async save(leaving: boolean): Promise<boolean> {
    if (!this.pending || this.conflicted || this.missing) return !this.pending;
    const text = this.mine;
    let sent = text;
    let result = await putDoc(this.kind, this.name, sent, this.base, leaving);
    if (!result.ok && result.conflict) {
      const theirs = result.conflict;
      const merged = merge3(this.saved, text, theirs.text);
      if (merged === null) return this.conflict(theirs);
      this.saved = theirs.text;
      this.base = theirs.base;
      sent = merged;
      /* Typed into while the request was out: fold that onto the merge rather than drop it. */
      this.mine = this.mine === text ? merged : (merge3(text, this.mine, merged) ?? this.mine);
      result = await putDoc(this.kind, this.name, sent, this.base, leaving);
      if (!result.ok && result.conflict) return this.conflict(result.conflict);
    }
    /* The feed said the file went while this was out: what it answered changes nothing now. */
    if (this.missing) return false;
    this.failing = !result.ok;
    if (result.ok) {
      this.saved = sent;
      this.base = result.base;
      this.pending = this.mine !== sent;
      this.backoff = RETRY_FIRST_MS;
      this.show();
      if (this.pending && !leaving && this.live && !this.timer) this.schedule(SAVE_MS);
      return !this.pending;
    }
    if (!leaving && this.live) this.failed(result);
    return false;
  }

  /** A write that did not land: the file gone, refused, or sent again on a backoff. */
  private failed(result: Put): void {
    if (result.ok) return;
    if (result.missing) return void this.gone();
    if (!result.retry) return void this.show(false, true);
    this.schedule(this.backoff);
    this.backoff = Math.min(this.backoff * 2, RETRY_LAST_MS);
    this.show(true);
  }

  /**
   * The file is gone — a save answered 404, or the feed's delete — whatever is pending (#583). With
   * nothing pending the page draws the missing card. Otherwise what is on screen stays, as `deleted`,
   * measured against the text it was edited from (a question's *theirs* is dropped with the file); it
   * is written when the file is back (`back`), and kept by `leave` if the page goes first.
   */
  private gone(): false {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.conflicted && this.from) {
      this.saved = this.from.text;
      this.base = this.from.base;
    }
    this.conflicted = false;
    this.failing = false;
    this.missing = true;
    if (!this.live) return false;
    this.set(this.pending ? { status: "deleted", text: this.mine } : { status: "problem", problem: { reason: "missing" } });
    return false;
  }

  /** The file is there again: read, or with something pending, saved over — a 409 merges or asks. */
  private back(): void {
    this.missing = false;
    if (!this.pending) return void this.load();
    this.show();
    void this.run();
  }

  /** Save now, and resolve once the file holds what is on screen. */
  async flush(): Promise<boolean> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.pending) return this.writing ? this.writing : true;
    return this.run();
  }

  keepMine(): void {
    this.conflicted = false;
    this.pending = true;
    this.show();
    void this.run();
  }

  useTheirs(): void {
    this.conflicted = false;
    this.mine = this.saved;
    this.pending = false;
    this.show();
  }

  /** An outside write reached the feed: adopt it when nothing of ours is waiting. */
  outside(sha1: string | null): void {
    /* While the file moves, the old name's delete is the move's own doing, and `rebind` reads the new one. */
    if (this.moving) return;
    if (sha1 === null) return void this.gone();
    if (this.missing) return void this.back();
    if (sha1 === this.base || this.pending || this.timer) return;
    void this.load();
  }

  /**
   * Carry a move of the file (`carry.ts`): write what is held, then hold every save — one typed
   * meanwhile, one waiting on its retry — until the move has run. The function this resolves to is
   * given the name the file has now (`null`: it stayed), and resolves once the controller holds it
   * there. A save that could not land under the old name, refused or failed, is still pending, and
   * goes to the new one; a question stays asked, and *Keep mine* writes the moved file.
   */
  async hold(): Promise<(to: string | null) => Promise<void>> {
    await this.flush();
    let release: () => void = () => {};
    const moving = new Promise<void>((ok) => (release = ok));
    this.moving = moving;
    return async (to) => {
      try {
        if (to && to !== this.name) await this.rebind(to);
      } finally {
        if (this.moving === moving) this.moving = null;
        release();
      }
      /* What waited on its retry, or was typed during the move, goes now rather than after a backoff. */
      if (this.pending && !this.conflicted && !this.missing && this.live) {
        if (this.timer) {
          clearTimeout(this.timer);
          this.timer = null;
        }
        this.backoff = RETRY_FIRST_MS;
        void this.run();
      }
    };
  }

  /**
   * The file is at `to` now: every request goes there, and the file as the move left it is read. A
   * rename writes the `title:` line, so the text may have moved: with nothing pending it is taken; a
   * change pending is merged with it line by line, and written over its sha1; a question asks about it
   * (*Use theirs* takes it, *Keep mine* writes over its sha1, the move's line merged into mine).
   */
  private async rebind(to: string): Promise<void> {
    this.name = to;
    let got: { text: string; base: string } | null = null;
    try {
      const r = await fetch(`/__board/get?${q(this.kind, to)}`);
      if (r.ok) got = (await r.json()) as { text: string; base: string };
    } catch {
      /* Not read: the next save meets the moved file as a 409, and the feed's next word adopts it. */
    }
    if (!got || got.base === this.base || this.missing) return;
    /* What the move wrote — a rename's `title:` — goes into what is on screen: taken with nothing
       pending, merged into a change pending or a question's mine, so neither takes it back. */
    const ours = this.pending || this.conflicted ? merge3(this.saved, this.mine, got.text) : got.text;
    /* Mine and the move's line touch one line: the save meets it as a 409 and asks, as for any writer. */
    if (ours === null && !this.conflicted) return;
    if (ours !== null) this.mine = ours;
    this.saved = got.text;
    this.base = got.base;
    this.show();
  }

  /**
   * The page goes — unmounted, or the window closed (`pagehide`). What is pending is sent once more,
   * and kept in `unsaved.ts` until that write answers (#923): said at once when the last save had
   * failed or the page is asking, and written nothing at all while it asks.
   */
  leave(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.pending) return;
    const entry = this.left(this.conflicted || this.failing || this.missing);
    keepUnsaved(entry);
    if (this.conflicted || this.missing) return;
    void this.run(true).then((ok) => settleUnsaved(entry, ok ? null : this.left(true)));
  }

  /** What this page holds that the file does not, as `unsaved.ts` keeps it. */
  private left(said: boolean): Unsaved {
    const from = this.conflicted && this.from ? this.from : { text: this.saved, base: this.base };
    return { kind: this.kind, name: this.name, text: this.mine, from, said };
  }
}

export interface DocFile {
  /** Which controller this is: the same across a move it carried, a new one for another file. */
  key: number;
  state: DocFileState;
  /** The text now, whatever the save is doing. `""` before it has loaded. */
  text: string;
  /** A new text, from the form or from Source. Saved on a debounce. */
  change(next: string): void;
  /** Save now and resolve once the file holds what is on screen — a run stamping its ids needs that. */
  flush(): Promise<boolean>;
  keepMine(): void;
  useTheirs(): void;
  /** Ask for the file again after a read that got no answer. */
  retry(): void;
}

export function useDocFile(kind: DocFileKind, name: string): DocFile {
  const [state, setState] = useState<DocFileState>({ status: "loading" });
  /* A controller that carried its file to this name is the page's still (#1065): opening the new name
     after the move finds it holding the file there, with what it held, rather than starting again. */
  const last = useRef<DocFileController | null>(null);
  const file = useMemo(() => {
    const was = last.current;
    return was && was.kind === kind && was.name === name ? was : new DocFileController(kind, name, setState);
  }, [kind, name]);
  useEffect(() => {
    last.current = file;
  }, [file]);

  useEffect(() => {
    file.live = true;
    setState({ status: "loading" });
    void file.load(true);
    const off = (kind === "quiz" ? onQuiz : onTable)((c) => {
      if (concerns(c, file.name)) file.outside(c.sha1);
    });
    const leave = () => file.leave();
    addEventListener("pagehide", leave);
    const unregister = registerPendingWrites(() => file.flush());
    const unhold = holdFile({ kind, name: () => file.name, hold: () => file.hold() });
    return () => {
      unhold();
      unregister();
      off();
      removeEventListener("pagehide", leave);
      file.leave();
      file.live = false;
    };
  }, [file, kind]);

  return useMemo(
    () => ({
      key: file.key,
      state,
      text: state.status === "ready" || state.status === "conflict" || state.status === "deleted" ? state.text : "",
      change: (next: string) => file.change(next),
      flush: () => file.flush(),
      keepMine: () => file.keepMine(),
      useTheirs: () => file.useTheirs(),
      retry: () => file.retry(),
    }),
    [state, file],
  );
}
