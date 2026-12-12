import { describe, expect, it } from "vitest";

import { History, LIMIT } from "@/edit/history";

/**
 * Undo as versions of the file.
 *
 * The stack is small and its rules are few, but every one of them is about the file having a
 * second writer: an entry that no longer matches what is on disk must not be applied, because the
 * text it would put back predates something Claude wrote.
 */

const v = (text: string) => ({ text, base: `sha:${text}` });

describe("History", () => {
  it("undoes and redoes in order", () => {
    const h = new History();
    h.push(v("a"), v("b"));
    h.push(v("b"), v("c"));
    expect(h.canUndo).toBe(true);
    expect(h.undo("sha:c")).toBe("b");
    expect(h.undo("sha:b")).toBe("a");
    expect(h.undo("sha:a")).toBeNull();
    expect(h.redo("sha:a")).toBe("b");
    expect(h.redo("sha:b")).toBe("c");
    expect(h.canRedo).toBe(false);
  });

  it("refuses to restore over a file that moved, and forgets what it knew", () => {
    const h = new History();
    h.push(v("a"), v("b"));
    /* Claude wrote `z` after the edit: the file is not at `b` any more. */
    expect(h.undo("sha:z")).toBeNull();
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
  });

  it("keeps no entry for a run that ended where it started", () => {
    const h = new History();
    h.push(v("a"), v("b"));
    h.push(v("b"), v("bc"), "body:x");
    h.push(v("bc"), v("b"), "body:x");
    expect(h.undo("sha:b")).toBe("a");
  });

  it("coalesces a run of writes under one key into one entry", () => {
    const h = new History();
    h.push(v("a"), v("ab"), "body:x");
    h.push(v("ab"), v("abc"), "body:x");
    h.push(v("abc"), v("abcd"), "body:x");
    expect(h.undo("sha:abcd")).toBe("a");
    expect(h.redo("sha:a")).toBe("abcd");
  });

  it("starts a new entry after a seal, or under a different key", () => {
    const h = new History();
    h.push(v("a"), v("ab"), "body:x");
    h.seal();
    h.push(v("ab"), v("abc"), "body:x");
    h.push(v("abc"), v("abcd"), "body:y");
    expect(h.undo("sha:abcd")).toBe("abc");
    expect(h.undo("sha:abc")).toBe("ab");
    expect(h.undo("sha:ab")).toBe("a");
  });

  it("does not coalesce across a gap another writer left", () => {
    const h = new History();
    h.push(v("a"), v("ab"), "body:x");
    /* Something else took the file from `ab` to `Xab` in between. */
    h.push(v("Xab"), v("Xabc"), "body:x");
    expect(h.undo("sha:Xabc")).toBe("Xab");
  });

  it("drops the redo side on a new edit, and ignores a write that changed nothing", () => {
    const h = new History();
    h.push(v("a"), v("b"));
    h.undo("sha:b");
    expect(h.canRedo).toBe(true);
    h.push(v("a"), v("a"));
    expect(h.canRedo).toBe(true);
    h.push(v("a"), v("c"));
    expect(h.canRedo).toBe(false);
  });

  it("keeps only the last hundred", () => {
    const h = new History();
    for (let i = 0; i < LIMIT + 10; i++) h.push(v(String(i)), v(String(i + 1)));
    let n = 0;
    let at = String(LIMIT + 10);
    for (;;) {
      const t = h.undo(`sha:${at}`);
      if (t === null) break;
      at = t;
      n++;
    }
    expect(n).toBe(LIMIT);
  });

  /**
   * A file on the other side of a round trip (#413): `put` writes at once but the page holds the
   * new version only when `answer()` lets the reply in, as `useBoard` does. A double-click is two
   * steps asked before the first one's answer.
   */
  function slowFile(start: string, written = true) {
    let held = v(start);
    const puts: string[] = [];
    const replies: (() => void)[] = [];
    const page = {
      current: () => held.base,
      put: (text: string) => {
        puts.push(text);
        return new Promise<boolean>((done) =>
          replies.push(() => {
            if (written) held = v(text);
            done(written);
          }),
        );
      },
    };
    /* Let every reply in, and whatever the replies set going, until nothing is out. */
    const answer = async () => {
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 0));
        replies.splice(0).forEach((r) => r());
      }
    };
    /* An edit through the same file, as `commit` sends one: written now, its answer the version
       it took the file from and to. */
    const patch = (text: string) =>
      new Promise<{ before: ReturnType<typeof v>; after: ReturnType<typeof v> }>((done) =>
        replies.push(() => {
          const before = held;
          held = v(text);
          done({ before, after: held });
        }),
      );
    return { page, puts, answer, patch, text: () => held.text };
  }

  const five = () => {
    const h = new History();
    for (let i = 0; i < 5; i++) h.push(v(String(i)), v(String(i + 1)));
    return h;
  };

  it("two undos asked before the first one's answer take two steps back and keep the rest (#413)", async () => {
    const h = five();
    const file = slowFile("5");
    const both = Promise.all([h.step("undo", file.page), h.step("undo", file.page)]);
    await file.answer();
    await both;
    expect(file.puts).toEqual(["4", "3"]);
    expect(file.text()).toBe("3");
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(true);

    /* And the same the other way: everything undone, then Redo twice in one gesture. */
    for (let i = 0; i < 3; i++) void h.step("undo", file.page);
    await file.answer();
    expect(file.text()).toBe("0");
    const again = Promise.all([h.step("redo", file.page), h.step("redo", file.page)]);
    await file.answer();
    await again;
    expect(file.text()).toBe("2");
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(true);
  });

  it("an undo that was not written drops the stack, and the one queued behind it puts nothing", async () => {
    const h = five();
    const file = slowFile("5", false);
    const both = Promise.all([h.step("undo", file.page), h.step("undo", file.page)]);
    await file.answer();
    await both;
    expect(file.puts).toEqual(["4"]);
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
  });

  it("a step still refuses a file another writer moved", async () => {
    const h = five();
    const file = slowFile("z");
    await Promise.all([h.step("undo", file.page), file.answer()]);
    expect(file.puts).toEqual([]);
    expect(h.canUndo).toBe(false);
  });

  /**
   * An edit made just before the undo (#603). The panel's body is in the history only once its
   * write is answered, and it holds the body back a quarter second before it even sends it. An
   * undo chosen in either window read the version from before the edit, took back the entry
   * *before* it, and the edit's write then landed and cleared the redo stack.
   */
  const edit = (h: History, file: ReturnType<typeof slowFile>, text: string) =>
    h.hold(file.patch(text).then((w) => h.push(w.before, w.after, "body:one")));

  it("an undo asked while an edit's write is out takes back that edit, and redo brings it back (#603)", async () => {
    const h = five();
    const file = slowFile("5");
    void edit(h, file, "5!");
    const undone = h.step("undo", file.page);
    await file.answer();
    await undone;
    expect(file.puts).toEqual(["5"]);
    expect(file.text()).toBe("5");
    expect(h.canRedo).toBe(true);

    const redone = h.step("redo", file.page);
    await file.answer();
    await redone;
    expect(file.text()).toBe("5!");
    /* And the edit before it is still the one under it. */
    for (let i = 0; i < 2; i++) void h.step("undo", file.page);
    await file.answer();
    expect(file.text()).toBe("4");
  });

  it("an edit held back by its writer is sent before an undo chooses, and is what it takes back (#603)", async () => {
    const h = five();
    const file = slowFile("5");
    let typed: string | null = "5!";
    const letGo = h.draft(() => {
      if (typed === null) return;
      void edit(h, file, typed);
      typed = null;
    });
    const undone = h.step("undo", file.page);
    expect(typed).toBeNull();
    await file.answer();
    await undone;
    expect(file.puts).toEqual(["5"]);
    expect(file.text()).toBe("5");
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(true);

    const redone = h.step("redo", file.page);
    await file.answer();
    await redone;
    expect(file.text()).toBe("5!");

    /* A writer that let go is not asked again. */
    letGo();
    typed = "5!?";
    const again = h.step("undo", file.page);
    await file.answer();
    await again;
    expect(typed).toBe("5!?");
    expect(file.text()).toBe("5");
  });
});
