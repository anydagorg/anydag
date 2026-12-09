/**
 * Finding the port of the server **this launch** spawned.
 *
 * The token is minted per launch and handed to the child in its environment, and it must only ever
 * go to that child. The child says its port on stdout; `server.json` in the app's home is the
 * fallback, and it is believed only when it is this child's own file — the pid and the token both
 * match. The home is shared with `anydag serve`: a file left by an earlier one names a port that
 * anybody on the machine may be listening on now, and that listener must never see the token.
 *
 * And how long to wait for it (#999): a child that is alive and silent is slow, not broken, until the
 * deadline; a child that is gone is a failure at once. A start that fails is asked about and may be
 * tried again (`startUntilUp`, #935).
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { Readable } from "node:stream";

export interface Launch {
  /** The child's pid (`ChildProcess.pid`), or `undefined` when it never started. */
  pid: number | undefined;
  /** The token this launch minted and handed the child. */
  token: string;
  /** The app's home, where the server writes `server.json`. */
  home: string;
}

/**
 * The port a `server.json` claims, if — and only if — the file is this launch's own child's:
 * its pid and its token both match. Anything else is a stale file from another run, and its port
 * belongs to whoever holds it now.
 */
export function portOfClaim(text: string, launch: Launch): number | null {
  if (launch.pid === undefined) return null;
  try {
    const it = JSON.parse(text) as { port?: unknown; pid?: unknown; token?: unknown };
    return typeof it.port === "number" &&
      Number.isInteger(it.port) &&
      it.port > 0 &&
      it.pid === launch.pid &&
      it.token === launch.token
      ? it.port
      : null;
  } catch {
    return null;
  }
}

function portFromJson(launch: Launch): number | null {
  try {
    return portOfClaim(fs.readFileSync(path.join(launch.home, "server.json"), "utf8"), launch);
  } catch {
    return null;
  }
}

/*
 * How long a live child has to say its port. A deadline only catches a server that hangs: one that
 * dies is seen at once, and the person sees the app starting and can close it meanwhile, so a long
 * one costs little and a short one quits an app that would have opened.
 *
 * Native: the whole smoke run, launch to a drawn board, takes 4–9 s on CI. The server opens its vault
 * before it listens, so a large vault on a cold disk is what the rest of the minute is for.
 *
 * Translated (the x64 build under Rosetta, `app.runningUnderARM64Translation`): in the nightly, the
 * app's first line came 112 s after its launch — translating Electron alone — and the server then
 * took more than the 20 s it had (runs 47790516627 and 47717251300). How much more is not known, so
 * the child is allowed 300 s: more than twice what translating the whole app took.
 */
export const NATIVE_DEADLINE_MS = 60_000;
export const TRANSLATED_DEADLINE_MS = 300_000;

export const deadlineFor = (translated: boolean): number => (translated ? TRANSLATED_DEADLINE_MS : NATIVE_DEADLINE_MS);

export interface WaitForServer extends Launch {
  /** How long a live child has to say its port (`deadlineFor`). */
  timeoutMs?: number;
  /** How often stdout and `server.json` are asked. */
  everyMs?: number;
  /** Whether the child is gone, which ends the wait: it will never say its port now. */
  over?: () => boolean;
}

/**
 * Wait for the server to be up: its own words on stdout —
 * `open http://127.0.0.1:<port>/?token=…` — or `server.json`, when this child wrote it, then one
 * `/api/health` answer with the token. A port is only ever pinged once it is proven to be the
 * child's, because the ping is what carries the token. `null` when the child is gone or the time is
 * up.
 */
export async function serverHasStarted(stdout: Readable | null, launch: WaitForServer): Promise<number | null> {
  const timeoutMs = launch.timeoutMs ?? NATIVE_DEADLINE_MS;
  const everyMs = launch.everyMs ?? 150;
  let said = "";
  stdout?.setEncoding("utf8");
  stdout?.on("data", (chunk: string) => {
    said += chunk;
    if (said.length > 16_000) said = said.slice(-4_000);
  });
  const fromStdout = (): number | null => {
    const at = said.match(/open http:\/\/127\.0\.0\.1:(\d+)\//);
    return at ? Number(at[1]) : null;
  };
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !launch.over?.()) {
    const port = fromStdout() ?? portFromJson(launch);
    if (port && (await ping(port, launch.token))) return port;
    await new Promise<void>((resolve) => setTimeout(resolve, everyMs));
  }
  return null;
}

/** What of the spawned `ChildProcess` the wait reads. */
export interface Spawned {
  readonly pid?: number | undefined;
  readonly stdout: Readable | null;
  readonly exitCode: number | null;
  readonly signalCode: NodeJS.Signals | null;
  on(event: "error", listener: (e: Error) => void): unknown;
}

/**
 * The port of the child just spawned, or the reason there is none: it could not be spawned, it went,
 * or it stayed silent for the whole of `timeoutMs`.
 */
export async function startedPort(
  child: Spawned,
  { timeoutMs = NATIVE_DEADLINE_MS, ...wait }: Omit<WaitForServer, "pid" | "over">,
): Promise<number> {
  let failed: Error | null = null;
  child.on("error", (e) => {
    failed = e;
  });
  const gone = (): boolean => failed !== null || child.exitCode !== null || child.signalCode !== null;
  const port = await serverHasStarted(child.stdout, { ...wait, timeoutMs, pid: child.pid, over: gone });
  if (port && !gone()) return port;
  /* Read through a function: TypeScript does not see that the listener above sets it. */
  const why = ((): Error | null => failed)();
  if (why) throw new Error(`the server could not be started: ${why.message}`);
  if (gone()) throw new Error(`the server stopped before it said its port (${child.signalCode ?? `exit ${child.exitCode}`})`);
  throw new Error(`the server never said its port (${Math.round(timeoutMs / 1000)} s)`);
}

/**
 * Start, and while the start fails, ask what next: `again` says the failure and resolves `true` to try
 * once more. Resolves whether a start succeeded.
 */
export async function startUntilUp(start: () => Promise<void>, again: (why: Error) => Promise<boolean>): Promise<boolean> {
  for (;;) {
    try {
      await start();
      return true;
    } catch (e) {
      if (!(await again(e as Error))) return false;
    }
  }
}

/** `/api/health` needs no vault but does need the token, which is the check that matters. */
function ping(port: number, token: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: "/api/health", method: "GET", headers: { "x-anydag-token": token }, timeout: 3_000 },
      (res) => {
        const ok = res.statusCode === 200;
        res.resume();
        req.destroy();
        resolve(ok);
      },
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}
