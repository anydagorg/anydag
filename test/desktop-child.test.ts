import { EventEmitter } from "node:events";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Child, stopChild, watchChild } from "../desktop/child";

/**
 * The server child (#629): an exit is about the child it came from, so a restart's old server
 * leaving after the new one is up does not quit the app; and stopping a child waits for it to leave,
 * past the SIGKILL, for a bounded time.
 */

class Fake extends EventEmitter implements Child {
  connected = true;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;
  /** The signals it was sent, in order; it leaves only when a test says so. */
  signals: string[] = [];
  disconnect(): void {
    this.connected = false;
  }
  kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
    this.signals.push(signal);
    return true;
  }
  /** It leaves, as a process does: `exitCode` or `signalCode` set, then `exit`. */
  leave(code: number | null, signal: NodeJS.Signals | null): void {
    this.exitCode = code;
    this.signalCode = signal;
    this.emit("exit", code, signal);
  }
}

describe("the server child", () => {
  it("quits only for the child the app is running now", () => {
    let child: Child | null = null;
    const gone = vi.fn();
    const old = new Fake();
    const next = new Fake();
    child = old;
    watchChild(old, () => child, gone);
    /* stopServer clears the binding; the restart gives it a new child. */
    child = null;
    child = next;
    watchChild(next, () => child, gone);
    /* The SIGKILL path resolved before the old process's exit arrived. */
    old.emit("exit", 137, "SIGKILL");
    expect(gone).not.toHaveBeenCalled();
    next.emit("exit", 0, null);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(gone).toHaveBeenCalledWith(0, null);
  });

  it("a child stopped and not replaced is not the server going", () => {
    let child: Child | null = new Fake();
    const me = child;
    const gone = vi.fn();
    watchChild(me, () => child, gone);
    child = null;
    (me as Fake).leave(0, null);
    expect(gone).not.toHaveBeenCalled();
  });

  it("an old child's error is listened for and not the app's", () => {
    let child: Child | null = null;
    const failed = vi.fn();
    const old = new Fake();
    child = old;
    watchChild(old, () => child, vi.fn(), failed);
    child = new Fake();
    /* An EventEmitter's `error` with no listener throws. */
    expect(() => old.emit("error", new Error("kill EPERM"))).not.toThrow();
    expect(failed).not.toHaveBeenCalled();
    child = old;
    old.emit("error", new Error("spawn ENOENT"));
    expect(failed).toHaveBeenCalledTimes(1);
  });
});

describe("stopping a child", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("closes the channel, sends SIGTERM, and resolves when it leaves", async () => {
    const c = new Fake();
    let done = false;
    const stopped = stopChild(c, { term: true }).then(() => {
      done = true;
    });
    expect(c.connected).toBe(false);
    expect(c.signals).toEqual(["SIGTERM"]);
    await vi.advanceTimersByTimeAsync(500);
    expect(done).toBe(false);
    c.leave(0, null);
    await stopped;
    expect(c.signals).toEqual(["SIGTERM"]);
  });

  it("on Windows, closes the channel alone", async () => {
    const c = new Fake();
    const stopped = stopChild(c, { term: false });
    expect(c.connected).toBe(false);
    expect(c.signals).toEqual([]);
    c.leave(0, null);
    await stopped;
  });

  it("SIGKILLs one that does not leave, and waits for that exit before resolving", async () => {
    const c = new Fake();
    let done = false;
    const stopped = stopChild(c, { term: true, grace: 2_000, after: 2_000 }).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(c.signals).toEqual(["SIGTERM", "SIGKILL"]);
    /* The SIGKILL is sent, and the stop still waits for the process to be gone. */
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(300);
    expect(done).toBe(false);
    c.leave(null, "SIGKILL");
    await stopped;
    expect(done).toBe(true);
  });

  it("still resolves when a SIGKILLed process never reports its exit", async () => {
    const c = new Fake();
    let done = false;
    const stopped = stopChild(c, { term: true, grace: 2_000, after: 2_000 }).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    await stopped;
    expect(done).toBe(true);
    expect(c.listenerCount("exit")).toBe(0);
  });

  it("does nothing to a child that has already left", async () => {
    const c = new Fake();
    c.leave(1, null);
    await stopChild(c, { term: true });
    expect(c.signals).toEqual([]);
    expect(c.connected).toBe(true);
  });

  it("a restart: the old child SIGKILLed late does not quit the app, and the new one's exit does, once", async () => {
    let child: Child | null = null;
    const gone = vi.fn();
    const start = () => {
      const c = new Fake();
      child = c;
      watchChild(c, () => child, gone);
      return c;
    };
    const stop = async () => {
      const said = child;
      child = null;
      if (said) await stopChild(said, { term: true });
    };
    const old = start();
    /* `kill -STOP`: it ignores SIGTERM, and SIGKILL ends it a moment after it is sent. */
    const restarted = stop().then(start);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(old.signals).toEqual(["SIGTERM", "SIGKILL"]);
    await vi.advanceTimersByTimeAsync(50);
    old.leave(null, "SIGKILL");
    const next = await restarted;
    expect(child).toBe(next);
    expect(gone).not.toHaveBeenCalled();
    /* Even an old exit that arrives after the new child is up is not the server going. */
    old.emit("exit", null, "SIGKILL");
    expect(gone).not.toHaveBeenCalled();
    next.leave(0, null);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
