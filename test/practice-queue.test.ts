/**
 * The page's queue of practice answers (`src/ui/quiz/practice.ts`), on its two ways out while a batch
 * is being sent (#932): the app restarting into an update (`flushPending`, `src/ui/updates.ts`) and
 * the page closing (`pagehide`, which calls `flush(true)`). `fetch` is held by hand, so a batch is
 * "out" for exactly as long as a test says.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flushPending } from "../src/ui/pendingWrites";
import { answer, type Answer, flush } from "../src/ui/quiz/practice";

interface Call {
  events: Answer[];
  keepalive: boolean;
  answer(r: Response | Error): void;
}

const a = (question: string): Answer => ({ quiz: "qz00000001", question, correct: false, run: "quiz" });
const ok = () => new Response(JSON.stringify({ graduate: 2, stats: {}, gone: [] }), { status: 200 });
/* Let every promise that can settle settle, without moving the (fake) clock. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

let calls: Call[] = [];
const realFetch = globalThis.fetch;
const realDispatch = (globalThis as { dispatchEvent?: unknown }).dispatchEvent;

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  globalThis.fetch = vi.fn(
    (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const body = JSON.parse(String(init?.body)) as { events: Answer[] };
        calls.push({
          events: body.events,
          keepalive: init?.keepalive === true,
          answer: (r) => (r instanceof Error ? reject(r) : resolve(r)),
        });
      }),
  ) as typeof fetch;
  /* `told()` announces a landed batch on the window; Node has none. */
  (globalThis as { dispatchEvent?: unknown }).dispatchEvent = () => true;
});

afterEach(async () => {
  /* Answer whatever is still out, so the module's queue is empty for the next test. */
  for (let i = 0; i < 10 && calls.some((c) => c.events.length); i++) {
    for (const c of calls.splice(0)) c.answer(ok());
    await settle();
    await vi.runOnlyPendingTimersAsync();
  }
  vi.useRealTimers();
  globalThis.fetch = realFetch;
  (globalThis as { dispatchEvent?: unknown }).dispatchEvent = realDispatch;
});

describe("practice answers in flight (#932)", () => {
  it("a restart into an update waits for the batch out, sends it again when it failed, and sends what is behind it", async () => {
    const first = answer(a("q1"));
    void flush();
    await settle();
    expect(calls.map((c) => c.events.map((e) => e.question))).toEqual([["q1"]]);
    const behind = answer(a("q2"));

    let restarted = false;
    const restart = flushPending().then(() => {
      restarted = true;
    });
    await settle();
    expect(restarted).toBe(false);

    /* The batch out finds no server: it is put back, and the restart still waits for it. */
    calls[0]!.answer(new TypeError("Failed to fetch"));
    await settle();
    expect(restarted).toBe(false);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.events.map((e) => e.question)).toEqual(["q1", "q2"]);

    calls[1]!.answer(ok());
    await restart;
    expect(await first).toBe("recorded");
    expect(await behind).toBe("recorded");
  });

  it("closing the page sends what is queued behind the batch out at once, with keepalive, and the batch out has it too", async () => {
    const first = answer(a("q1"));
    void flush();
    await settle();
    const behind = answer(a("q2"));

    void flush(true);
    await settle();
    expect(calls.map((c) => ({ q: c.events.map((e) => e.question), keepalive: c.keepalive }))).toEqual([
      { q: ["q1"], keepalive: true },
      { q: ["q2"], keepalive: true },
    ]);

    for (const c of calls) c.answer(ok());
    expect(await first).toBe("recorded");
    expect(await behind).toBe("recorded");
  });

  it("a run's end flushing while a batch is out waits for it, then sends the rest", async () => {
    void answer(a("q1"));
    void flush();
    await settle();
    void answer(a("q2"));

    let done = false;
    const end = flush().then(() => {
      done = true;
    });
    await settle();
    expect(done).toBe(false);
    calls[0]!.answer(ok());
    await settle();
    expect(calls[1]!.events.map((e) => e.question)).toEqual(["q2"]);
    expect(done).toBe(false);
    calls[1]!.answer(ok());
    await end;
  });
});
