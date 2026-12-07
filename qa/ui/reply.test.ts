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
          /* F-19 is held: a board opened in the tab in front lets what is in flight land first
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
   * F-20, F-21 and F-22 were a write resolved against whatever the page held when it ran. Fixed by
   * `Doc` (`useBoard.ts`): a write takes the board it was made on and keeps it — a pending edit takes
   * it when it is typed — goes to that board with that board's base, and its answer is drawn only
   * while that board is still the page's.
   */

  /*
   * Found at QA_SEED=827 after 291 runs, shrunk five times. *Change with AI* is asked on A's `#svc`
   * while C is loading; C's read answers, then the model's. Fixed by #585: the board switch takes the
   * question still out with it, so there is no preview on C and Accept writes nothing.
   */
  it("F-18 (#585) a rewrite answered after a board switch is not accepted onto the new board", async () => {
    const run = await runPage(
      fc.schedulerFor([1, 2, 3]), // get A, get C, generate (the rewrite, aborted)
      [{ k: "reply" }, { k: "open", file: "C", tab: false }, { k: "rewrite" }, { k: "reply" }, { k: "reply" }, { k: "accept" }],
    );
    expect(run.broken).toEqual([]);
    expect(run.sent).not.toContain("POST patch C");
    expect(run.files.A).toBe(boardText("A"));
    expect(run.files.C).toBe(boardText("C"));
  });

  /*
   * Found at QA_SEED=827 with the steps narrowed to opening, Generate and replies, after 19 runs,
   * shrunk twice. Generate on A's `#ask`, then B opened in the same tab; B's read answers, then the
   * model's, and `acceptDraft` replaces B's `#ask` with the diagram A's prompt asked for. (The case as
   * the model first shrank it let the model answer before B's read, which was F-22's: see there.)
   */
  finding("F-19", 586, "a Generate answered after a board switch leaves the new board's card alone", async () => {
    const run = await replay(
      [1, 3, 2, 4], // get A, get B, generate, patch B
      [{ k: "reply" }, { k: "generate" }, { k: "open", file: "B", tab: false }],
    );
    expect(run?.broken).toEqual([]);
    expect(run?.files.B).toBe(boardText("B"));
  });

  /*
   * Found at QA_SEED=827 after 50 runs, shrunk four times. Two moves of A's `#svc` are queued and B is
   * opened before the first answers; the answers come back in turn. Fixed by #587: both moves go to A
   * on A's own versions, and neither answer is drawn on B.
   */
  it("F-20 (#587) a write answered after a board switch does not become the new board", async () => {
    const run = await runPage(
      fc.schedulerFor([1, 2, 3, 4]), // get A, patch A, get B, patch A
      [{ k: "reply" }, { k: "write", x: 0 }, { k: "write", x: 8 }, { k: "open", file: "B", tab: false }],
    );
    expect(run.broken).toEqual([]);
    expect(run.sent).toEqual(["GET get A", "POST patch A", "GET get B", "POST patch A"]);
    expect(run.files.A).toContain("{#svc x=8 y=40}");
    expect(run.files.B).toBe(boardText("B"));
  });

  /*
   * Found at QA_SEED=827 after 19 runs, shrunk three times. A word typed in the panel on A's `#pic`,
   * then B opened in the same tab before the debounce; B's read answers and the panel lets go. Fixed by
   * #589: the words are written to the board they were typed on.
   */
  it("F-21 (#589) a panel edit pending when the board changes is not written onto the new board", async () => {
    const run = await runPage(
      fc.schedulerFor([1, 2, 3]), // get A, get B, patch A (the panel)
      [{ k: "reply" }, { k: "panel" }, { k: "open", file: "B", tab: false }, { k: "reply" }],
    );
    expect(run.broken).toEqual([]);
    expect(run.files.A).toContain("caption «A» «A»");
    expect(run.files.B).toBe(boardText("B"));
  });

  /*
   * Found at QA_SEED=827 after 36 runs, shrunk four times. B is opened in the same tab, and A — still
   * drawn while B loads — has its `#svc` moved. Fixed by #882: the move is A's, and goes to A.
   */
  it("F-22 (#882) an edit made while the next board loads is not written into it", async () => {
    const run = await runPage(
      fc.schedulerFor([1, 2, 3]), // get A, get B, patch A
      [{ k: "reply" }, { k: "open", file: "B", tab: false }, { k: "write", x: 0 }],
    );
    expect(run.broken).toEqual([]);
    expect(run.sent).toEqual(["GET get A", "GET get B", "POST patch A"]);
    expect(run.files.A).toContain("{#svc x=0 y=40}");
    expect(run.files.B).toBe(boardText("B"));

    /* A Generate answered while B loads is an edit made on A too, and is put down there. */
    const generated = await runPage(
      fc.schedulerFor([1, 2, 3, 4]), // get A, generate, get B, patch A
      [{ k: "reply" }, { k: "generate" }, { k: "open", file: "B", tab: false }],
    );
    expect(generated.broken).toEqual([]);
    expect(generated.files.A).toContain("drawn from «A»");
    expect(generated.files.B).toBe(boardText("B"));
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
