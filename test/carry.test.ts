import { describe, expect, it } from "vitest";

import { carried, holdFile, movedTo, type Holder } from "@/ui/carry";

/* A page holding `name`, which writes down what happens to it, in order, beside the move. */
function page(name: string, log: string[]): Holder & { at: string } {
  const h = {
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
          return { result: "notes/b", moved: movedTo("notes/a", "notes/b") };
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
