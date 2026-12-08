/**
 * The three editors SM-SAVE drives (#834), each behind the same small face, so one model run can
 * hold all three to the same properties.
 *
 * - **Quiz and table** are `DocFileController` (`src/ui/docFile.ts`), the controller both pages share,
 *   run as it is. Only the hook around it needs React; the controller is plain TypeScript, so it is
 *   the seam. What differs is the form in front of it, and that is what each adapter adds: the quiz
 *   editor builds every edit from the `text` the hook hands it (`src/ui/quiz/Editor.tsx`,
 *   `onChange(setDescription(text, md))`); the table page builds it from `latest`, a ref that runs
 *   ahead of `file.text` between a write and the render it causes, and is reset whenever `file.text`
 *   moves (`src/ui/table/TablePage.tsx`, `write`).
 * - **The note** has no such seam: its save loop lives in `NoteView` itself, in refs and callbacks
 *   around a BlockNote editor, and cannot run without a DOM. That is a finding of its own, F-17
 *   (#889). What runs here is `NoteLoop`, the loop transcribed line for line from
 *   `src/ui/NoteView.tsx` — `fetchNote`, `putNote`, `flush`, `adopt`, the `onNote` listener,
 *   `keepMine`, `takeTheirs` and `leave`, and the read that opens it — with the editor as the text it holds. `plan()` turns the editor's
 *   document into the body it is handed, whatever the person had typed into it, so after `adopt` the
 *   editor holds exactly that text; that is what `adopt` does here. The test pins every line copied
 *   (`PINS` in the test file): a change to the loop in `NoteView.tsx` fails the pin until this is
 *   brought back in step.
 */
import type { Made } from "../../../src/board/useBoard";
import { type TypedEvent, typedEvent } from "../../../src/calendar/typed";
import { merge3 } from "../../../src/note/merge";
import { DocFileController, type DocFileKind, type DocFileState } from "../../../src/ui/docFile";
import { keepUnsaved, settleUnsaved, takeUnsaved, type Unsaved } from "../../../src/ui/unsaved";

/** How a page stands, for the properties: the one word each state reduces to. */
export type Stand =
  /** Opening: nothing drawn yet. */
  | "loading"
  /** The file holds what is on screen, and the page says nothing. */
  | "saved"
  /** The page says a save is on its way. */
  | "saving"
  /** On screen and not in the file, and the page does not say so. */
  | "unsaid"
  /** One of the forms: a failed save said, a conflict asked, a file not there, a note deleted. */
  | "failed"
  | "conflict"
  | "problem"
  | "deleted";

export const FORMS: readonly Stand[] = ["failed", "conflict", "problem", "deleted"];

export interface Store {
  readonly kind: "quiz" | "table" | "note";
  /** The first read. */
  open(): void;
  /** Whether the form takes typing now. */
  canType(): boolean;
  /** A person's edit, built the way this kind's form builds one: `edit` from the text it starts from. */
  type(edit: (text: string) => string): void;
  /** The text on screen, or `null` when no text is drawn (loading, a problem card). */
  shown(): string | null;
  /** The conflict the page is asking about: the person's text and the other writer's. */
  asking(): { mine: string; theirs: string } | null;
  keepMine(): void;
  useTheirs(): void;
  /** *Try again* on the card of a file that could not be read. */
  retry(): void;
  /** The change feed's listener. */
  feed(sha1: string | null): void;
  /** The page goes: another file opened in its tab, the tab closed. What it holds is the keeper's (#923). */
  leave(): void;
  stand(): Stand;
  /** The page's state, for a failure message. */
  describe(): string;
  /** What the page did on the way that a held finding is told by (`HELD` in the test). */
  readonly marks: Set<string>;
}

/* ------------------------------------------------------------------------------------------------ */
/* Quiz and table: the shared controller, run as it is                                               */

class DocFileStore implements Store {
  readonly marks = new Set<string>();
  private state: DocFileState = { status: "loading" };
  private readonly c: DocFileController;
  /** The table page's `latest` and `seen` refs. */
  private latest = "";
  private seen = "";

  constructor(readonly kind: DocFileKind) {
    this.c = new DocFileController(kind, `QA/${kind}`, (s) => {
      this.state = s;
    });
  }

  open(): void {
    /* `load(false)`, the change feed's read: `load(true)` goes through the prefetch, which subscribes
       to the browser's event stream. The two differ only in where the `Response` comes from. */
    void this.c.load(false);
  }

  /** The hook's `text`: `state.text` while ready, in conflict or deleted, else `""` (`useDocFile`). */
  private text(): string {
    const s = this.state;
    return s.status === "ready" || s.status === "conflict" || s.status === "deleted" ? s.text : "";
  }

  canType(): boolean {
    /* Both pages draw their form while ready and while the conflict bar is up (QuizPage, TablePage's `ready`). */
    return this.state.status === "ready" || this.state.status === "conflict";
  }

  type(edit: (text: string) => string): void {
    if (this.kind === "quiz") {
      this.c.change(edit(this.text()));
      return;
    }
    /* TablePage: a render since the last write resets `latest` to what the hook now hands it. */
    if (this.seen !== this.text()) this.seen = this.latest = this.text();
    const next = edit(this.latest);
    if (next === this.latest) return;
    this.latest = next;
    this.c.change(next);
  }

  shown(): string | null {
    /* A file deleted with a change pending is still drawn, read only (#583). */
    return this.canType() || this.state.status === "deleted" ? this.text() : null;
  }

  asking() {
    return this.state.status === "conflict" ? { mine: this.state.text, theirs: this.state.theirs } : null;
  }

  keepMine(): void {
    this.c.keepMine();
  }

  useTheirs(): void {
    this.c.useTheirs();
  }

  retry(): void {
    this.c.retry();
  }

  feed(sha1: string | null): void {
    this.c.outside(sha1);
  }

  /** `useDocFile`'s cleanup. */
  leave(): void {
    this.c.leave();
    this.c.live = false;
  }

  stand(): Stand {
    const s = this.state;
    switch (s.status) {
      case "loading":
        return "loading";
      case "problem":
        return "problem";
      case "conflict":
        return "conflict";
      case "deleted":
        return "deleted";
      case "ready":
        return s.failed ? "failed" : s.saving ? "saving" : "saved";
    }
  }

  describe(): string {
    const s = this.state;
    return s.status === "ready"
      ? `ready${s.saving ? " saving" : ""}${s.failed ? " failed" : ""}`
      : s.status === "problem"
        ? `problem ${s.problem.reason}`
        : s.status;
  }
}

/* ------------------------------------------------------------------------------------------------ */
/* The note: `NoteView`'s loop, transcribed                                                          */

/** `NoteView`'s `Status`, the kinds the save loop sets. */
type NoteStatus =
  | { kind: "loading" }
  | { kind: "problem"; reason: string }
  | { kind: "ready" }
  | { kind: "deleted" }
  | { kind: "failed"; retrying: boolean }
  | { kind: "conflict"; theirs: { text: string; base: string }; mine: string };

type NoteRead = { ok: true; text: string; base: string } | { ok: false; reason: string };
type Put =
  | { ok: true; base: string }
  | { ok: false; conflict?: { text: string; base: string }; retry?: boolean; missing?: boolean };

const WRITE_AFTER_MS = 250;
const RETRY_FIRST_MS = 1_000;
const RETRY_LAST_MS = 15_000;

const q = (name: string) => `name=${encodeURIComponent(name)}&kind=note`;

/** `fetchNote`, not opening: no `try`, so a `fetch` that rejects rejects this. */
async function fetchNote(name: string): Promise<NoteRead> {
  const r = await fetch(`/__board/get?${q(name)}`);
  if (r.status === 404) return { ok: false, reason: "missing" };
  if (!r.ok) return { ok: false, reason: "unreadable" };
  const got = (await r.json()) as { text: string; base: string };
  return { ok: true, text: got.text, base: got.base };
}

/**
 * `putNote`: the same answers, read the same way — a 409 is a conflict with the text that won, any
 * other refusal retries only on a 5xx, and a `fetch` that rejects is retried. (Without `keepalive`:
 * the model never leaves the page.)
 */
async function putNote(name: string, text: string, base: string): Promise<Put> {
  const body = JSON.stringify({ text, base });
  const sent = fetch(`/__board/put?${q(name)}`, { method: "POST", headers: { "content-type": "application/json" }, body });
  const r = await sent.catch(() => null);
  if (r === null) return { ok: false, retry: true };
  if (r.status === 409) return { ok: false, conflict: (await r.json()) as { text: string; base: string } };
  if (r.status === 404) return { ok: false, missing: true };
  return r.ok ? { ok: true, base: ((await r.json()) as { base: string }).base } : { ok: false, retry: r.status >= 500 };
}

/**
 * `NoteView`'s refs and the callbacks over them. A note with no frontmatter and no log, so `heldOf`'s
 * `text` and `body` are one string and `textOf(h, body)` is `body`; the editor is that string.
 */
class NoteLoop implements Store {
  readonly kind = "note" as const;
  readonly marks = new Set<string>();
  private readonly name = "QA/note";
  status: NoteStatus = { kind: "loading" };
  /** `held.current`: the text and sha1 the page last knew the file by. */
  private held: { text: string; base: string } | null = null;
  /** The editor's document, as the body `saved()` would write; `null` before it opened. */
  private editor: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> | null = null;
  private backoff = RETRY_FIRST_MS;
  private applying = false;
  private restored = false;
  private live = true;

  open(): void {
    /* `read`, the opening fetch, answered: `openText`, then `ready`. */
    void fetchNote(this.name).then(
      (got) => {
        /* The read effect's `live`: a page that went before its read answered draws nothing. */
        if (!this.live) return;
        if (!got.ok) return void (this.status = { kind: "problem", reason: got.reason });
        this.openRead(got.text, got.base);
        this.status = { kind: "ready" };
        /* `onReady`: the editor is up at once here, and a text put back is saved. */
        if (this.restored) {
          this.restored = false;
          this.onChange();
        }
      },
      (e: Error) => {
        if (this.live) this.status = { kind: "problem", reason: `unreachable ${e.message}` };
      },
    );
  }

  /** `openRead`: what a page left unsaved is put back, measured against the text it was edited from (#923). */
  private openRead(text: string, base: string) {
    const left = takeUnsaved("note", this.name);
    if (!left || left.text === text) return this.openText(text, base);
    this.openText(left.text, left.from.base);
    if (this.held) this.held = { ...this.held, text: left.from.text };
    this.restored = true;
  }

  /** `openText`: the editor opened on a text — a first open, *Keep mine*, or *Use theirs*. */
  private openText(text: string, base: string): void {
    this.held = { text, base };
    this.editor = text;
  }

  /** `adopt`: the other writer's text put into the editor, block by block — `plan()` makes the editor hold exactly it. */
  private adopt(text: string, base: string): void {
    if (this.editor === null) return;
    /* #588's look: the other writer's text put over the editor while the page asks about a conflict. */
    if (this.status.kind === "conflict") this.marks.add("adopted mid-conflict");
    this.held = { text, base };
    this.applying = true;
    try {
      this.editor = text;
    } finally {
      this.applying = false;
    }
  }

  /** `hush`: no write goes while the page asks (#1105, #1103), so the debounce typing set is dropped. */
  private hush(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  /** `landed`: what was typed while the merging save was out is folded onto the merge (#884). */
  private landed(sent: string, merged: string, base: string) {
    const typed = this.editor;
    if (typed === null || typed === sent) return this.adopt(merged, base);
    const folded = merge3(sent, typed, merged);
    if (folded === null) {
      this.held = { text: merged, base };
      this.hush();
      this.status = { kind: "conflict", theirs: { text: merged, base }, mine: typed };
      return;
    }
    this.adopt(folded, base);
    if (this.held) this.held = { ...this.held, text: merged };
    if (!this.timer) this.timer = setTimeout(() => void this.flush(), WRITE_AFTER_MS);
  }

  /** `serial`. */
  private serial(run: () => Promise<void>): Promise<void> {
    const next = (this.writing ?? Promise.resolve()).then(run);
    const tracked: Promise<void> = next.finally(() => {
      if (this.writing === tracked) this.writing = null;
    });
    this.writing = tracked;
    return next;
  }

  /** `flush`. */
  flush(leaving = false): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const run = async () => {
      const h = this.held;
      const text = this.editor;
      if (text === null || !h) return;
      if (this.status.kind === "conflict") return;
      if (text === h.text) return;
      const failed = (p: Put) => {
        const retry = !p.ok && p.retry === true && !leaving;
        /* A write that met the file gone is the deleted notice's to say, not a failed save's (#853, #450). */
        this.status = this.status.kind === "deleted" ? this.status : { kind: "failed", retrying: retry };
        if (!retry || this.timer) return;
        const wait = this.backoff;
        this.backoff = Math.min(wait * 2, RETRY_LAST_MS);
        this.timer = setTimeout(() => void this.flush(), wait);
      };
      const put = await putNote(this.name, text, h.base);
      if (put.ok) {
        this.backoff = RETRY_FIRST_MS;
        this.held = { text, base: put.base };
        if (this.status.kind === "failed") this.status = { kind: "ready" };
        return;
      }
      if (!put.conflict) return failed(put);
      const theirs = put.conflict;
      const merged = merge3(h.text, text, theirs.text);
      if (merged === null) {
        this.hush();
        this.status = { kind: "conflict", theirs, mine: this.editor ?? text };
        return;
      }
      const second = await putNote(this.name, merged, theirs.base);
      if (!second.ok) return failed(second);
      this.backoff = RETRY_FIRST_MS;
      this.landed(text, merged, second.base);
    };
    return this.serial(run);
  }

  /** `onChange`, the editor's: a save a quarter of a second after the last change. */
  private onChange(): void {
    if (this.applying) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), WRITE_AFTER_MS);
  }

  canType(): boolean {
    /* The editor is drawn once opened, and `editable` while not in conflict and not deleted. */
    return (
      this.editor !== null &&
      this.status.kind !== "loading" &&
      this.status.kind !== "problem" &&
      this.status.kind !== "conflict" &&
      this.status.kind !== "deleted"
    );
  }

  type(edit: (text: string) => string): void {
    if (this.editor === null) return;
    const next = edit(this.editor);
    if (next === this.editor) return;
    this.editor = next;
    this.onChange();
  }

  shown(): string | null {
    return this.status.kind === "loading" || this.status.kind === "problem" ? null : this.editor;
  }

  asking() {
    return this.status.kind === "conflict" ? { mine: this.status.mine, theirs: this.status.theirs.text } : null;
  }

  /** `keepMine`. */
  keepMine(): void {
    const status = this.status;
    if (status.kind !== "conflict") return;
    const mine = status.mine;
    void (async () => {
      let put = await putNote(this.name, mine, status.theirs.base);
      /* #588: mine goes over the file as it is now; met again, the question stands about the newest text. */
      if (!put.ok && put.conflict) put = await putNote(this.name, mine, put.conflict.base);
      if (!put.ok && put.conflict) return this.askAgain(put.conflict);
      /* F-72 (#961): the file went while the question stood; never "failed" over "deleted". */
      if (!put.ok && put.missing) return this.gone();
      if (!put.ok && this.status.kind !== "deleted") this.status = { kind: "failed", retrying: false };
      if (!put.ok) return;
      this.openText(mine, put.base);
      this.status = { kind: "ready" };
    })();
  }

  /** `askAgain`: a write while the question stands moves its *theirs*, never the editor (#588). */
  private askAgain(got: { text: string; base: string }) {
    const st = this.status;
    if (st.kind === "conflict" && st.theirs.base !== got.base)
      this.status = { ...st, theirs: { text: got.text, base: got.base } };
  }

  /** `takeTheirs`. */
  useTheirs(): void {
    const status = this.status;
    if (status.kind !== "conflict") return;
    this.openText(status.theirs.text, status.theirs.base);
    this.status = { kind: "ready" };
  }

  /** *Try again*: `setAttempt`, which runs the opening read again. */
  retry(): void {
    if (this.status.kind === "problem") this.open();
  }

  /** `leave`, on unmount: what is not on disk is kept until the write sent as the page goes answers. */
  leave(): void {
    this.live = false;
    const st = this.status;
    const h = this.held;
    if (!h || st.kind === "loading" || st.kind === "problem") return void this.flush(true);
    const mine = st.kind === "conflict" ? st.mine : this.editor;
    if (mine === null || mine === h.text) return void this.flush(true);
    const left = (said: boolean): Unsaved => ({
      kind: "note",
      name: this.name,
      text: mine,
      from: { text: h.text, base: h.base },
      said,
    });
    const entry = left(st.kind !== "ready");
    keepUnsaved(entry);
    if (st.kind === "conflict" || st.kind === "deleted") return;
    void this.flush(true)
      .then(() => settleUnsaved(entry, this.held === h ? left(true) : null))
      .catch(() => settleUnsaved(entry, left(true)));
  }

  /** `gone`: the file went to the trash; what was typed and not yet written stays on screen, and no timer sends it. */
  private gone(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.status = { kind: "deleted" };
  }

  /** `unsavedHere`. */
  private unsavedHere(): boolean {
    if (this.status.kind === "conflict") return false;
    return this.editor !== null && this.editor !== this.held?.text;
  }

  /** The `onNote` listener. */
  feed(sha1: string | null): void {
    if (sha1 === null) return void this.gone();
    if (sha1 === this.held?.base) return;
    /* The file coming back while the page says it is gone is its own *Restore* or *Save as a new note*'s to read. */
    if (this.status.kind === "deleted") return;
    if (this.timer || this.writing) return;
    /* A save that failed and is not tried again: one now merges this change, or asks (#887). */
    if (this.unsavedHere()) return void this.flush();
    void fetchNote(this.name)
      .then((got) => {
        if (!got.ok || got.base === this.held?.base) return;
        if (this.status.kind === "conflict") return this.askAgain(got);
        if (this.timer || this.writing) return;
        if (this.unsavedHere()) return void this.flush();
        this.adopt(got.text, got.base);
      })
      .catch(() => undefined);
  }

  stand(): Stand {
    switch (this.status.kind) {
      case "loading":
        return "loading";
      case "problem":
        return "problem";
      case "deleted":
        return "deleted";
      case "conflict":
        return "conflict";
      case "failed":
        return "failed";
      case "ready":
        /* The note page has no "saving" line: a change not yet in the file is said by nothing. */
        return this.editor === this.held?.text ? "saved" : this.timer || this.writing ? "saving" : "unsaid";
    }
  }

  describe(): string {
    return `${this.status.kind}${this.status.kind === "failed" ? (this.status.retrying ? " retrying" : " not retrying") : ""}${this.timer ? " +timer" : ""}${this.writing ? " +writing" : ""}`;
  }
}

export function storeOf(kind: "quiz" | "table" | "note"): Store {
  return kind === "note" ? new NoteLoop() : new DocFileStore(kind);
}

/* ------------------------------------------------------------------------------------------------ */
/* The event row: what replaced the New event card (#809)                                            */

/** `EventRow.tsx`'s `Row`, the fields its `make` reads and writes. */
interface Row {
  seq: number;
  day: string;
  last: string;
  words: string;
  busy: boolean;
}

/** A *Not made* toast the shell shows for the row (`tellRefused`, `capture.tsx`'s `refused`). */
interface Told {
  n: number;
  event: TypedEvent;
  /** The row that typed it. */
  seq: number;
}

/**
 * The Calendar's event row (`src/ui/EventRow.tsx`, `useRow`), transcribed: `open`, `type`, `make`,
 * the range changing, and the toast a refusal is said in, with its *Try again* (`capture.tsx`), over
 * `makeEvent` (`src/ui/eventMake.ts`), which runs as it is. `useRow` is a hook over React state with
 * no seam of its own, so, like the note, what runs here is a copy the test pins. A row that made its
 * event closes once the listing has it (`setComing`); here it closes when the create lands.
 */
export class EventRowLoop {
  row: Row | null = { seq: 1, day: "2031-03-12", last: "2031-03-12", words: "", busy: false };
  /** The name of the event the row made, once it has. */
  made: string | null = null;
  toasts: Told[] = [];
  private seq = 1;
  private n = 0;
  /** `told.current`: takes back the toast of the row's last refusal. */
  private toldBack = () => {};

  constructor(private readonly makeEvent: (event: TypedEvent) => Promise<Made>) {}

  /** The field is `readOnly` while the create is out. */
  canType(): boolean {
    return this.row !== null && !this.row.busy;
  }

  /** `open`, on a page with no row: a row in flight keeps its place. */
  open(): void {
    if (this.row?.busy) return;
    this.row = { seq: ++this.seq, day: "2031-03-12", last: "2031-03-12", words: this.row?.words ?? "", busy: false };
  }

  type(words: string): void {
    this.row = this.row && { ...this.row, words };
  }

  /** Creates still out: each is answered by a file or a toast, whatever became of its row. */
  out: TypedEvent[] = [];

  /** The titles the toasts of a create that did not land still show. */
  told(): string[] {
    return this.toasts.map((t) => t.event.title);
  }

  private async send(event: TypedEvent): Promise<Made> {
    this.out = [...this.out, event];
    try {
      return await this.makeEvent(event);
    } finally {
      this.out = this.out.filter((e) => e !== event);
    }
  }

  /** The range or the view changed: `useEffect(() => setRow(null), [of.first, of.last, of.view])`. */
  leaveRange(): void {
    this.row = null;
  }

  private tell(event: TypedEvent, seq: number): () => void {
    const n = ++this.n;
    this.toasts = [...this.toasts, { n, event, seq }];
    return () => this.drop(n);
  }

  private drop(n: number): void {
    this.toasts = this.toasts.filter((t) => t.n !== n);
  }

  /** `make`. */
  async make(): Promise<void> {
    const was = this.row;
    if (!was || was.busy) return;
    const event = typedEvent(was.words, was.day, was.last);
    if (!event) return;
    this.toldBack();
    this.row = { ...was, busy: true };
    const made = await this.send(event);
    if (!("error" in made)) {
      this.made = made.name;
      if (this.row?.seq === was.seq) this.row = null;
      return;
    }
    const r = this.row;
    this.row = r?.seq === was.seq ? { ...r, busy: false } : r;
    this.toldBack = this.tell(event, was.seq);
  }

  /** A toast's *Try again*: the row's Enter while the row stands, else the toast's own make (`makeOn`). */
  async retry(t: Told): Promise<void> {
    this.drop(t.n);
    if (this.row?.seq === t.seq) return this.make();
    const made = await this.send(t.event);
    if ("error" in made) this.tell(t.event, t.seq);
    else this.made = made.name;
  }

  stand(): Stand {
    if (this.row?.busy) return "saving";
    return this.toasts.length ? "failed" : "saved";
  }

  describe(): string {
    return this.row
      ? `row "${this.row.words}"${this.row.busy ? " busy" : ""}, told ${JSON.stringify(this.told())}`
      : `closed, made ${this.made}, told ${JSON.stringify(this.told())}`;
  }
}
