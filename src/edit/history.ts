/**
 * Undo, as versions of the file.
 *
 * Every edit the canvas makes is a write to the board file, and the file is small — a board is a
 * few kilobytes of text. So an undo entry is the text from before the edit and the text after it,
 * and undoing is putting the earlier one back. No op needs an inverse, a paste and a delete undo
 * the same way, and nothing here has to know what an edit *was*.
 *
 * What it does have to know is whether the file is still the one the edit produced. Claude writes
 * the same file, and putting a snapshot from before its rewrite back over the top would throw its
 * work away. Each side of an entry therefore carries the version it expects to find, and a stack
 * whose top no longer matches the file is cleared rather than applied — the edits it remembers
 * happened to a document that no longer exists.
 *
 * `key` coalesces: a person typing into the editor produces a write every few hundred milliseconds,
 * and one undo should take the whole run back, not one keystroke.
 *
 * **An undo is a round trip, and the next one waits for it** (`step`, #413). The file is at the
 * version an undo puts back only once the server has answered; an undo chosen before that reads
 * the version from before the first, finds the top entry's `after` no longer matching, and takes
 * that for another writer — the whole stack was dropped by a double-click on the dock's Undo.
 *
 * **And it waits for the edits made before it** (#603). An edit is in the history only once its
 * write is answered, and the panel holds a typed body back a quarter of a second before it even
 * sends it. An undo chosen in either window read the version from before that edit, popped the
 * entry *before* it, and the edit's write then landed as a new entry and cleared the redo stack:
 * one press took back two edits and neither could be redone. So a writer that holds an edit back
 * says so (`draft`) and is flushed the moment Undo is pressed, every write on its way is `hold`ed,
 * and a step is chosen only once all of them have landed.
 */

export interface Entry {
  /** The text to restore on undo, and the version the file must be at for that to make sense. */
  undoText: string;
  undoExpect: string;
  /** The same, the other way. */
  redoText: string;
  redoExpect: string;
  key?: string;
}

export interface Version {
  text: string;
  base: string;
}

export const LIMIT = 100;

/**
 * What a move through the history needs from the page: the version the file is at now, and a way to
 * put a whole text back — resolving to whether it was written.
 */
export interface Mover {
  current(): string | null;
  put(text: string): Promise<boolean>;
}

export class History {
  private undos: Entry[] = [];
  private redos: Entry[] = [];
  /* The undo or redo whose write has not been answered yet; the next one starts after it. */
  private moving: Promise<void> = Promise.resolve();
  /* Edits sent and not answered yet: a step asked for now is chosen after they are in the history. */
  private writes = new Set<Promise<unknown>>();
  /* Writers holding an edit back (the panel's debounce): each is told to send it before a step. */
  private drafts = new Set<() => void>();

  get canUndo(): boolean {
    return this.undos.length > 0;
  }
  get canRedo(): boolean {
    return this.redos.length > 0;
  }

  /** Record an edit that took the file from `before` to `after`. */
  push(before: Version, after: Version, key?: string): void {
    if (before.base === after.base) return;
    this.redos = [];
    const top = this.undos[this.undos.length - 1];
    if (key && top && top.key === key && top.undoExpect === before.base) {
      top.redoText = after.text;
      top.undoExpect = after.base;
      /* The run came back to where it started — a text opened on a link and left empty — so there
         is nothing to undo, and an undo that changed nothing would be a press that looks lost. */
      if (after.base === top.redoExpect) this.undos.pop();
      return;
    }
    this.undos.push({ undoText: before.text, undoExpect: after.base, redoText: after.text, redoExpect: before.base, key });
    if (this.undos.length > LIMIT) this.undos.shift();
  }

  /** The text to put back, if the file is still where the last edit left it. Otherwise `null`. */
  undo(current: string): string | null {
    const top = this.undos[this.undos.length - 1];
    if (!top) return null;
    if (top.undoExpect !== current) {
      this.clear();
      return null;
    }
    this.undos.pop();
    this.redos.push(top);
    return top.undoText;
  }

  redo(current: string): string | null {
    const top = this.redos[this.redos.length - 1];
    if (!top) return null;
    if (top.redoExpect !== current) {
      this.clear();
      return null;
    }
    this.redos.pop();
    this.undos.push(top);
    return top.redoText;
  }

  /**
   * Undo or redo through the file, one at a time: each is chosen against the version the one before
   * it left, never against the version from before that one's answer. A put that is not written
   * (the file moved, the server is gone) drops the stack, as a mismatch does.
   */
  step(dir: "undo" | "redo", page: Mover): Promise<void> {
    /* What is typed and not sent goes now, so it is a write like the others, and the edit before
       it is never the one taken back (#603). */
    this.sendDrafts();
    const before = [this.moving, ...this.writes];
    const run = Promise.allSettled(before).then(async () => {
      const current = page.current();
      if (current === null) return;
      const text = dir === "undo" ? this.undo(current) : this.redo(current);
      if (text === null) return;
      if (!(await page.put(text))) this.clear();
    });
    this.moving = run.catch(() => undefined);
    return run;
  }

  /**
   * An edit on its way to the file. A step asked for before it is answered waits for it, so the edit
   * is in the history — and its push has cleared the redo stack — before the step chooses.
   */
  hold<T>(write: Promise<T>): Promise<T> {
    this.writes.add(write);
    const done = () => void this.writes.delete(write);
    write.then(done, done);
    return write;
  }

  /**
   * A writer that holds an edit back before sending it: `flush` sends it now, and is called the
   * moment an undo or redo is asked for. Returns the way to let go.
   */
  draft(flush: () => void): () => void {
    this.drafts.add(flush);
    return () => void this.drafts.delete(flush);
  }

  /**
   * Send what every draft holds now. Undo and Redo do it before they choose (#603), and the page
   * before the sidebar moves its board (#1068): each draft's write is queued on the board as it is
   * called, so what waits for the board's queue waits for it too.
   */
  sendDrafts(): void {
    for (const flush of [...this.drafts]) flush();
  }

  /** Break a coalescing run: the next write with the same key starts a fresh entry. */
  seal(): void {
    const top = this.undos[this.undos.length - 1];
    if (top) top.key = undefined;
  }

  /** `seal`, once the edits already sent have landed: the last of a run is still part of it. */
  sealLanded(): void {
    void Promise.allSettled([...this.writes]).then(() => this.seal());
  }

  clear(): void {
    this.undos = [];
    this.redos = [];
  }
}
