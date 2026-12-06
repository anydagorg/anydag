// @vitest-environment jsdom
/**
 * PR15, promise P5 (#835) — **a reply lands only on the file it was asked for**, whatever order the
 * replies come back in. Journeys J-CANVAS and J-SHELL; machines A (a rewrite or prompt card),
 * SM-TABS (tabs and the open file) and SM-PANEL (the side panel).
 *
 * The page's board and tab stores run in Node (`page.ts`): the real `useBoard`, `useEditor`,
 * `PromptItem`, `Inspector` and tab model, mounted in jsdom against a vault in memory whose every
 * answer waits on fast-check's scheduler. Steps are drawn at random: open a board (here or in a new
 * tab), switch tab, start a rewrite and accept it, Generate, type in the panel, move a card, let one
 * answer come back, Escape, let the debounce fire. Every step is followed by the property:
 *
 *  - **file**: a write changes only the file it was asked for: it never brings another file's words;
 *  - **base**: and only through a write with that file's base, never one another file had;
 *  - **screen**: the page on a name, once that name's read has answered, holds that file's version.
 *
 * A reply for a file no longer open may be dropped, or applied to that file on disk; either keeps
 * all three. The test stops at the vault and the page's stores: what the page *says* about a dropped
 * answer is #846's.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { finding } from "../finding";
import { LIMIT, runs } from "../runs";
import { boardText, FILES, runPage, type Run, type Step } from "./page";

const step: fc.Arbitrary<Step> = fc.oneof(
  { arbitrary: fc.record({ k: fc.constant("open" as const), file: fc.constantFrom(...FILES), tab: fc.boolean() }), weight: 3 },
  { arbitrary: fc.record({ k: fc.constant("tab" as const), n: fc.nat(3) }), weight: 1 },
  { arbitrary: fc.constant({ k: "rewrite" as const }), weight: 2 },
  { arbitrary: fc.constant({ k: "accept" as const }), weight: 2 },
  { arbitrary: fc.constant({ k: "generate" as const }), weight: 2 },
  { arbitrary: fc.constant({ k: "panel" as const }), weight: 2 },
  { arbitrary: fc.record({ k: fc.constant("write" as const), x: fc.nat(50).map((n) => n * 8) }), weight: 2 },
  { arbitrary: fc.constant({ k: "reply" as const }), weight: 5 },
  { arbitrary: fc.constant({ k: "escape" as const }), weight: 1 },
  { arbitrary: fc.constant({ k: "time" as const }), weight: 1 },
);

/** What a failing run is read by: what broke, and the requests in the order they were sent. */
const told = (run: Run) => ({ broken: run.broken, sent: run.sent, words: run.words });

describe("PR15 a reply lands only on the file it was asked for", () => {
  it(
    "over random steps, in whatever order the scheduler lets the answers come back",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.scheduler(), fc.array(step, { maxLength: 25 }), async (s, steps) => {
          /* F-18…F-22 are held: a board opened in the tab in front lets what is in flight land first
             (`settled` in `page.ts`). Everything else is drawn as it comes. */
          const run = await runPage(s, steps, { settled: true });
          expect(told(run)).toEqual({ broken: [], sent: run.sent, words: run.words });
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

/**
 * A case the model found, replayed: the steps and the order the answers came back in, written out
 * from its shrunk counterexample, so it depends on no seed. A fix may change which requests the page
 * sends, and then the order no longer replays: that answers `null`, the finding's `it.fails` goes
 * red, and the fix writes the case again as a plain test.
 */
async function replay(order: number[], steps: Step[]): Promise<Run | null> {
  try {
    return await runPage(fc.schedulerFor(order), steps);
  } catch (e) {
    if (/Invalid schedulerFor/.test(String(e))) return null;
    throw e;
  }
}

describe("findings", () => {
  /*
   * Found at QA_SEED=827 with the steps narrowed to opening, rewrite, accept and replies, after 291
   * runs, shrunk five times. *Change with AI* is asked on A's `#svc` while C is loading; C's read
   * answers, then the model's; the preview stands on C's `#svc`, and Accept writes A's draft into C.
   */
  finding("F-18", 585, "a rewrite answered after a board switch is not accepted onto the new board", async () => {
    const run = await replay(
      [1, 2, 3, 4], // get A, get C, generate (the rewrite), patch C
      [{ k: "reply" }, { k: "open", file: "C", tab: false }, { k: "rewrite" }, { k: "reply" }, { k: "reply" }, { k: "accept" }],
    );
    expect(run?.broken).toEqual([]);
    expect(run?.files.C).toBe(boardText("C"));
  });

  /*
   * Found at QA_SEED=827 with the steps narrowed to opening, Generate and replies, after 19 runs,
   * shrunk twice. Generate on A's `#ask`, then B opened in the same tab; B's read answers, then the
   * model's, and `acceptDraft` replaces B's `#ask` with the diagram A's prompt asked for.
   */
  finding("F-19", 586, "a Generate answered after a board switch leaves the new board's card alone", async () => {
    const run = await replay(
      [1, 2, 3, 4], // get A, generate, get B, patch B
      [{ k: "reply" }, { k: "generate" }, { k: "open", file: "B", tab: false }],
    );
    expect(run?.broken).toEqual([]);
    expect(run?.files.B).toBe(boardText("B"));
  });

  /*
   * Found at QA_SEED=827 with the steps narrowed to opening, moving and replies, after 50 runs,
   * shrunk four times. Two moves of A's `#svc` are queued and B is opened before the first answers.
   * The answers then come back in turn: the first move's, B's read, the second move's 409 (it carried
   * B's base, the version the page held by then) and its retry. Each is adopted under A's name, the
   * one the write went to, so the page on B ends up holding A.
   */
  finding("F-20", 587, "a write answered after a board switch does not become the new board", async () => {
    const run = await replay(
      [1, 2, 3, 4, 5], // get A, patch A, get B, patch A, patch A
      [{ k: "reply" }, { k: "write", x: 0 }, { k: "write", x: 0 }, { k: "open", file: "B", tab: false }],
    );
    expect(run?.broken).toEqual([]);
  });

  /*
   * Found at QA_SEED=827 with the steps narrowed to opening, the panel and replies, after 19 runs,
   * shrunk three times. A word typed in the panel on A's `#pic`, then B opened in the same tab before
   * the debounce; B's read answers, `editing` is let go, the panel unmounts and flushes through B's
   * handle: B's `#pic` is given A's words.
   */
  finding("F-21", 589, "a panel edit pending when the board changes is not written onto the new board", async () => {
    const run = await replay(
      [1, 2, 3], // get A, get B, patch B
      [{ k: "reply" }, { k: "panel" }, { k: "open", file: "B", tab: false }, { k: "reply" }],
    );
    expect(run?.broken).toEqual([]);
    expect(run?.files.B).toBe(boardText("B"));
  });

  /*
   * Found at QA_SEED=827 with the steps narrowed to opening, moving and replies, after 36 runs,
   * shrunk four times. B is opened in the same tab, and A — still drawn while B loads — has its
   * `#svc` moved: the move goes to B with A's base, the 409 hands back B's text, and the move,
   * rebased onto it, moves B's `#svc`.
   */
  finding("F-22", 882, "an edit made while the next board loads is not written into it", async () => {
    const run = await replay(
      [1, 2, 3, 4], // get A, get B, patch B (409, A's base), patch B (rebased)
      [{ k: "reply" }, { k: "open", file: "B", tab: false }, { k: "write", x: 0 }],
    );
    expect(run?.broken).toEqual([]);
    expect(run?.files.B).toBe(boardText("B"));
  });

  it("the replay itself: with nothing switched, the same steps land on A and break nothing", async () => {
    /* So a finding above fails for its switch, not for the harness: Generate, a word in the panel
       and a move, all on A, every answer let back in turn. */
    const run = await replay(
      [1, 2, 3, 4, 5, 6], // get A, generate, patch A (the diagram), patch A (the move), patch A (the panel)…
      [{ k: "reply" }, { k: "generate" }, { k: "reply" }, { k: "reply" }, { k: "write", x: 0 }, { k: "panel" }, { k: "time" }],
    );
    expect(run?.broken).toEqual([]);
    expect(run?.files.B).toBe(boardText("B"));
    expect(run?.files.A).toContain("drawn from «A»");
    expect(run?.files.A).toContain("caption «A» «A»");
  });
});
