/**
 * The server child's life, without Electron (#629): which exit of a child means "the server went",
 * and how a child is stopped. `desktop/main.ts` spawns the server and holds the one it runs now;
 * this file is what it does with a child, so a test can drive it with two fakes and a clock.
 *
 * Load-bearing:
 * - **An exit is about the child it came from.** A restart (a key stored, an update that failed)
 *   stops one child and spawns the next, and the old one may report its exit after the new one is
 *   up — a stopped process SIGKILLed late, a large vault, a hung request. `watchChild` ties its
 *   handlers to the child they were set on and asks, when the event comes, whether that child is
 *   still the one the app runs; reading the app's *current* child instead once let an old server's
 *   late exit quit the app.
 * - **Stopping waits for the exit**, past the SIGKILL too, so the next spawn starts after the old
 *   process is gone — but for a bounded time: a process that never reports its exit must not hang a
 *   quit or a restart.
 */

/** What of a `ChildProcess` this reads and calls. */
export interface Child {
  readonly connected: boolean;
  readonly exitCode: number | null;
  readonly signalCode: NodeJS.Signals | null;
  disconnect(): void;
  kill(signal?: NodeJS.Signals): boolean;
  on(event: "exit", listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown;
  on(event: "error", listener: (e: Error) => void): unknown;
  once(event: "exit", listener: () => void): unknown;
  off(event: "exit", listener: () => void): unknown;
}

/**
 * Watch `me`: `gone` when it exits and `failed` when it errs — only while `current()` is still `me`.
 * An event from a child the app has stopped, or replaced, is not the app's server going. An error is
 * always listened for, so an old child's (a `kill` that failed) never reaches the process as unhandled.
 */
export function watchChild(
  me: Child,
  current: () => Child | null,
  gone: (code: number | null, signal: NodeJS.Signals | null) => void,
  failed?: (e: Error) => void,
): void {
  me.on("exit", (code, signal) => {
    if (current() === me) gone(code, signal);
  });
  me.on("error", (e) => {
    if (current() === me) failed?.(e);
  });
}

const over = (c: Child): boolean => c.exitCode !== null || c.signalCode !== null;

/** Whether `c` exits within `ms`: `true` the moment it does, `false` when the time runs out first. */
function exits(c: Child, ms: number): Promise<boolean> {
  if (over(c)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (yes: boolean) => {
      clearTimeout(timer);
      c.off("exit", left);
      resolve(yes);
    };
    const left = () => done(true);
    const timer = setTimeout(() => done(false), ms);
    c.once("exit", left);
  });
}

export interface Stop {
  /** How long the child has to leave on its own once asked, before it is SIGKILLed. */
  grace?: number;
  /** How long a SIGKILLed child has to report its exit before this stops waiting for it. */
  after?: number;
  /** Whether to send SIGTERM beside closing the channel: not on Windows, where `kill()` is TerminateProcess. */
  term?: boolean;
}

/**
 * Stop a child: close the IPC channel it was spawned with — the server's own `quit`
 * (`server/main.ts`) on every system — and SIGTERM it where there is one; after `grace`, SIGKILL it;
 * then wait for its exit, at most `after` more. Resolves once it has exited, or once the bounded wait
 * is over for a process that never says so.
 */
export async function stopChild(
  c: Child,
  { grace = 2_000, after = 2_000, term = process.platform !== "win32" }: Stop = {},
): Promise<void> {
  if (over(c)) return;
  if (c.connected) c.disconnect();
  if (term) c.kill("SIGTERM");
  if (await exits(c, grace)) return;
  try {
    c.kill("SIGKILL");
  } catch {
    /* already gone */
  }
  await exits(c, after);
}
