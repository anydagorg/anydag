import { describe, expect, it } from "vitest";

import { carried, carrying, holdFile, movedTo, type Holder } from "@/ui/carry";

/* A page holding `name`, which writes down what happens to it, in order, beside the move. */
function page(name: string, log: string[]): Holder & { at: string } {
  const h = {
    kind: "note" as const,
    at: name,
    name: () => h.at,
    async hold() {
      log.push(`hold ${h.at}`);
      return async (to: string | null) => {
        log.push(`release ${h.at} → ${to}`);
        if (to) h.at = to;
      };
    },
  };
  return h;
}

describe("carried (#607)", () => {
  it("holds a page on the file before the move runs, and gives it the new name before it resolves", async () => {
    const log: string[] = [];
    const a = page("notes/a", log);
    const off = holdFile(a);
    try {
      const got = await carried(
        (n) => n === "notes/a",
        async () => {
          log.push("move");
          return { result: "notes/b", moved: movedTo("note", "notes/a", "notes/b") };
        },
      );
      log.push("done");
      expect(got).toBe("notes/b");
      expect(log).toEqual(["hold notes/a", "move", "release notes/a → notes/b", "done"]);
      expect(a.at).toBe("notes/b");
    } finally {
      off();
    }
  });

  it("leaves a page the move does not touch alone", async () => {
    const log: string[] = [];
    const off = holdFile(page("other", log));
    try {
      await carried(
        (n) => n.startsWith("dir/"),
        async () => ({ result: null, moved: () => null }),
      );
      expect(log).toEqual([]);
    } finally {
      off();
    }
  });

  it("lets a page go where it was when the move is refused or throws", async () => {
    const log: string[] = [];
    const off = holdFile(page("dir/x", log));
    try {
      await expect(
        carried(
          (n) => n.startsWith("dir/"),
          async () => {
            throw new Error("refused");
          },
        ),
      ).rejects.toThrow("refused");
      expect(log).toEqual(["hold dir/x", "release dir/x → null"]);
    } finally {
      off();
    }
  });
});

describe("carrying (#1065)", () => {
  it("counts a move no page holds, until it answers (#631)", async () => {
    let answer: () => void = () => {};
    const running = carried(
      () => false,
      async () => {
        await new Promise<void>((ok) => (answer = ok));
        return { result: null, moved: movedTo("file", "a.png", null) };
      },
    );
    expect(carrying()).not.toBeNull();
    answer();
    await running;
    expect(carrying()).toBeNull();
  });

  it("is nothing while no page is carried, and settles once the move and every page's new name have", async () => {
    const log: string[] = [];
    const off = holdFile(page("a", log));
    try {
      expect(carrying()).toBeNull();
      let let_go: () => void = () => {};
      let started: () => void = () => {};
      const moving = new Promise<void>((ok) => (started = ok));
      const running = carried(
        (n) => n === "a",
        async () => {
          started();
          await new Promise<void>((ok) => (let_go = ok));
          return { result: null, moved: movedTo("note", "a", "b") };
        },
      );
      const waiting = carrying();
      expect(waiting).not.toBeNull();
      let settled = false;
      void waiting?.then(() => (settled = true));
      await moving;
      expect(settled).toBe(false);
      let_go();
      await running;
      await waiting;
      expect(log).toEqual(["hold a", "release a → b"]);
      expect(carrying()).toBeNull();
    } finally {
      off();
    }
  });

  it("leaves a page of another kind with the same name alone", async () => {
    const log: string[] = [];
    const off = holdFile({ ...page("a", log), kind: "table" });
    try {
      await carried(
        (n, k) => k === "note" && n === "a",
        async () => ({ result: null, moved: movedTo("note", "a", "b") }),
      );
      expect(log).toEqual([]);
    } finally {
      off();
    }
  });
});
