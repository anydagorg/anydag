import { describe, expect, it, vi } from "vitest";

import { refusedNotice } from "@/board/useBoard";

/**
 * A board write the server answered and did not make is said, with what the person can do about it
 * (#430). `useBoard`'s `send` used to resolve `null` for any refusal but a 401, 404 or 409 with
 * nothing said, so a 500 under a nudge put the card back and the person was never told the change was
 * not kept. `refusedNotice` is the sentence it says now; `e2e/offline-write.spec.ts` drives the page.
 */

const sent = { text: "before", base: "b0" };
const typed = { ops: [{ id: "card", body: "The words typed." }] };
const moved = { ops: [{ id: "card", attrs: { x: 40 } }] };

const redoing = () => ({ again: vi.fn(), keep: vi.fn() });

describe("a board write the server refused", () => {
  it.each([500, 502, 503])(
    "a %i says the server could not save it, and Try again sends it from the version it was made on",
    (status) => {
      const redo = redoing();
      const said = refusedNotice(status, redo, sent, typed);
      expect(typeof said === "object" && said.line).toBe("The AnyDag server could not save that change.");
      if (typeof said !== "object") throw new Error("no next step");
      said.again?.();
      expect(redo.again).toHaveBeenCalledWith(sent);
    },
  );

  it("a 4xx says it was refused, and offers what was typed, since sending it again would be refused again", () => {
    const said = refusedNotice(400, redoing(), sent, typed);
    expect(said).toEqual({ line: "The AnyDag server refused that change, so it was not saved.", copy: "The words typed." });
  });

  it("a refused move has no words to keep, and goes by itself", () => {
    expect(refusedNotice(413, redoing(), sent, moved)).toBe("The AnyDag server refused that change, so it was not saved.");
  });

  it("a write with no next step (an undo's whole-text put) is still said", () => {
    expect(refusedNotice(500, undefined, sent, { text: "t" })).toBe("The AnyDag server could not save that change.");
    expect(refusedNotice(400, undefined, sent, { text: "t" })).toBe(
      "The AnyDag server refused that change, so it was not saved.",
    );
  });
});
