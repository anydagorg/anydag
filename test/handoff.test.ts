/**
 * A task handed over, in the file (#733, `src/note/handoff.ts`): the lines a hand-over and a
 * hand-back write, who a task came back from, when its mark turns, and the one log line a reply is
 * made into.
 */
import { describe, expect, it } from "vitest";

import { ASSISTANT, handedBack, handedTo, holderWords, REPORT_MAX, reportOf, stoppedWords, worked } from "../src/note/handoff";
import { logOf } from "../src/note/log";
import { cameBackIn, indexedTask, taskOf } from "../src/note/task";

const at = "2026-12-06 09:10";
const TODO = "---\ntitle: Draft the pricing page\nkind: task\nnumber: 28\nstate: todo\n---\nThree sections.\n";
const lines = (text: string) => (logOf(text) ?? []).map((e) => e.text);

describe("handedTo", () => {
  it("names the agent, puts it In progress, and says so in the log", () => {
    const out = handedTo(TODO, "claude-code", { at })!;
    expect(out).toBe(
      "---\ntitle: Draft the pricing page\nkind: task\nnumber: 28\nstate: in-progress\nwho: claude-code\n---\nThree sections.\n\n## Log\n- 2026-12-06 09:10  Todo to In progress\n- 2026-12-06 09:10  Handed to claude-code\n",
    );
  });

  it("writes the hander's line first", () => {
    const back = handedBack(handedTo(TODO, ASSISTANT, { at })!, { at, text: "Drafted." })!;
    expect(lines(handedTo(back, ASSISTANT, { at, text: "Shorter,\n please" })!).slice(-3)).toEqual([
      "Shorter, please",
      "In review to In progress",
      "Handed to assistant",
    ]);
  });

  it("refuses a note, a blank name, and a task another agent holds; the holder again writes only its line", () => {
    expect(handedTo("---\ntitle: x\n---\nHi\n", "codex", { at })).toBeUndefined();
    expect(handedTo(TODO, "  ", { at })).toBeUndefined();
    const held = handedTo(TODO, "codex", { at })!;
    expect(handedTo(held, "claude-code", { at })).toBeUndefined();
    expect(lines(handedTo(held, "codex", { at, text: "More." })!).slice(-1)).toEqual(["More."]);
  });
});

describe("handedBack", () => {
  it("takes who out, puts it In review, after what was done", () => {
    const out = handedBack(handedTo(TODO, "codex", { at })!, { at, text: "Three sections drafted." })!;
    expect(taskOf(out)).toMatchObject({ state: "in-review" });
    expect(taskOf(out)?.who).toBeUndefined();
    expect(out).not.toMatch(/^who:/m);
    expect(lines(out)).toEqual([
      "Todo to In progress",
      "Handed to codex",
      "Three sections drafted.",
      "In progress to In review",
      "Back from codex",
    ]);
  });

  it("keeps a finished task finished, and refuses one nobody holds", () => {
    const done = handedTo(TODO, "codex", { at })!.replace("state: in-progress", "state: done");
    expect(taskOf(handedBack(done, { at })!)).toMatchObject({ state: "done" });
    expect(handedBack(TODO, { at })).toBeUndefined();
  });
});

describe("cameBackIn and worked", () => {
  it("reads who a task last came back from, and nobody while it is handed", () => {
    const handed = handedTo(TODO, "codex", { at })!;
    expect(cameBackIn(TODO)).toBeUndefined();
    expect(cameBackIn(handed)).toBeUndefined();
    expect(cameBackIn(handedBack(handed, { at })!)).toBe("codex");
  });

  it("is carried by the listing only for a task back In review, so a row knows where Send back goes", () => {
    const back = handedBack(handedTo(TODO, "codex", { at })!, { at })!;
    expect(indexedTask(back)?.cameFrom).toBe("codex");
    expect(indexedTask(handedTo(back, "codex", { at })!)?.cameFrom).toBeUndefined();
    expect(indexedTask(back.replace("state: in-review", "state: todo"))?.cameFrom).toBeUndefined();
    expect(indexedTask(TODO.replace("state: todo", "state: in-review"))?.cameFrom).toBeUndefined();
  });

  it("turns only while an agent holds it In progress", () => {
    expect(worked({ who: "codex", state: "in-progress" })).toBe(true);
    expect(worked({ who: "codex", state: "in-review" })).toBe(false);
    expect(worked({ state: "in-progress" })).toBe(false);
    expect(worked(undefined)).toBe(false);
  });

  it("says the Assistant in words, and an agent by its name", () => {
    expect(holderWords(ASSISTANT)).toBe("the Assistant");
    expect(holderWords("codex")).toBe("codex");
  });
});

describe("reportOf", () => {
  it("is the last paragraph, plain, on one line", () => {
    expect(reportOf("I read it.\n\nDrafted **three** sections in [Pricing](dag:abc),\n- with `prices`.")).toBe(
      "Drafted three sections in Pricing, with prices.",
    );
    expect(reportOf("  \n")).toBeUndefined();
  });

  it("is cut at the log line's length", () => {
    const got = reportOf("word ".repeat(200))!;
    expect(got.length).toBeLessThanOrEqual(REPORT_MAX);
    expect(got.endsWith("…")).toBe(true);
  });

  it("says why a turn stopped", () => {
    expect(stoppedWords()).toBe("Stopped before it finished");
    expect(stoppedWords("the app\nwas closed")).toBe("Stopped before it finished: the app was closed");
  });
});
