import fs from "node:fs";
import { EventEmitter } from "node:events";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";

import { afterEach, describe, expect, it } from "vitest";

import {
  deadlineFor,
  NATIVE_DEADLINE_MS,
  portOfClaim,
  serverHasStarted,
  startedPort,
  startUntilUp,
  TRANSLATED_DEADLINE_MS,
} from "../desktop/launch";
import { startingPage } from "../desktop/starting";

/**
 * The shell's half of C2: a port is only ever adopted — and so only ever sent the live token —
 * when it is proven to be the child this launch spawned. `server.json` is shared with `anydag
 * serve`, so the stale file below is exactly what a closed terminal leaves behind.
 */

interface Watcher {
  port: number;
  /** The `x-anydag-token` of every request the listener saw. */
  tokens: (string | undefined)[];
  close(): Promise<void>;
}

const homes: string[] = [];
const watchers: Watcher[] = [];

afterEach(async () => {
  for (const watcher of watchers.splice(0)) await watcher.close();
  for (const dir of homes.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** A loopback listener that answers 200 and remembers the token it was sent. */
async function watch(): Promise<Watcher> {
  const tokens: (string | undefined)[] = [];
  const server = http.createServer((req, res) => {
    tokens.push(req.headers["x-anydag-token"] as string | undefined);
    res.writeHead(200, { "content-type": "application/json" });
    res.end('{"ok":true}');
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const watcher: Watcher = {
    port: (server.address() as AddressInfo).port,
    tokens,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
  watchers.push(watcher);
  return watcher;
}

function homeWith(serverJson: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-launch-"));
  homes.push(dir);
  fs.writeFileSync(path.join(dir, "server.json"), JSON.stringify(serverJson));
  return dir;
}

const live = { pid: process.pid, token: "live-launch-token" };

describe("serverHasStarted", () => {
  it("ignores server.json from another pid, port and token — and sends that port nothing", async () => {
    const stale = await watch();
    const home = homeWith({ port: stale.port, pid: live.pid + 1, token: "stale-token" });
    const found = await serverHasStarted(new PassThrough(), { ...live, home, timeoutMs: 300, everyMs: 25 });
    expect(found).toBeNull();
    expect(stale.tokens).toEqual([]);
  });

  it("believes server.json when the pid and token are this launch's", async () => {
    const mine = await watch();
    const home = homeWith({ port: mine.port, pid: live.pid, token: live.token });
    const found = await serverHasStarted(new PassThrough(), { ...live, home, timeoutMs: 2_000, everyMs: 25 });
    expect(found).toBe(mine.port);
    expect(mine.tokens).toEqual([live.token]);
  });

  it("takes the port the child prints on stdout, whatever server.json says", async () => {
    const mine = await watch();
    const home = homeWith({ port: 1, pid: 1, token: "not-this-launch" });
    const stdout = new PassThrough();
    stdout.write(`open http://127.0.0.1:${mine.port}/?token=whatever\n`);
    const found = await serverHasStarted(stdout, { ...live, home, timeoutMs: 2_000, everyMs: 25 });
    expect(found).toBe(mine.port);
    expect(mine.tokens).toEqual([live.token]);
  });
});

describe("portOfClaim", () => {
  it("refuses anything that is not a positive integer port", () => {
    for (const port of ["1", 0, -1, 1.5, null]) {
      expect(portOfClaim(JSON.stringify({ port, pid: live.pid, token: live.token }), { ...live, home: "" })).toBeNull();
    }
    expect(portOfClaim("not json", { ...live, home: "" })).toBeNull();
  });

  it("refuses a file when the child has no pid", () => {
    expect(
      portOfClaim(JSON.stringify({ port: 47311, pid: 1, token: live.token }), { ...live, pid: undefined, home: "" }),
    ).toBeNull();
  });
});

/** A spawned server that says its port, or leaves, only when a test says so. */
class Spawned extends EventEmitter {
  pid = live.pid;
  stdout = new PassThrough();
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;
  says(port: number): void {
    this.stdout.write(`open http://127.0.0.1:${port}/?token=whatever\n`);
  }
  leaves(code: number | null, signal: NodeJS.Signals | null = null): void {
    this.exitCode = code;
    this.signalCode = signal;
    this.emit("exit", code, signal);
  }
}

const later = (ms: number, run: () => void) => setTimeout(run, ms);
const waits = (timeoutMs: number) => ({
  token: live.token,
  home: path.join(os.tmpdir(), "anydag-no-home"),
  timeoutMs,
  everyMs: 10,
});

describe("waiting for the child (#999)", () => {
  it("waits for a slow child that is alive", async () => {
    const mine = await watch();
    const child = new Spawned();
    later(250, () => child.says(mine.port));
    await expect(startedPort(child, waits(5_000))).resolves.toBe(mine.port);
  });

  it("fails at once when the child exits, long before the deadline", async () => {
    const child = new Spawned();
    later(30, () => child.leaves(1));
    const since = Date.now();
    await expect(startedPort(child, waits(60_000))).rejects.toThrow("the server stopped before it said its port (exit 1)");
    expect(Date.now() - since).toBeLessThan(5_000);
  });

  it("fails at once when the child is killed", async () => {
    const child = new Spawned();
    later(30, () => child.leaves(null, "SIGKILL"));
    await expect(startedPort(child, waits(60_000))).rejects.toThrow("(SIGKILL)");
  });

  it("fails at once when the child cannot be spawned", async () => {
    const child = new Spawned();
    later(30, () => child.emit("error", new Error("spawn ENOENT")));
    await expect(startedPort(child, waits(60_000))).rejects.toThrow("the server could not be started: spawn ENOENT");
  });

  it("fails a silent child at the deadline, and not before", async () => {
    const child = new Spawned();
    const since = Date.now();
    await expect(startedPort(child, waits(1_000))).rejects.toThrow("the server never said its port (1 s)");
    expect(Date.now() - since).toBeGreaterThanOrEqual(1_000);
  });

  it("gives a translated start far longer than a native one", () => {
    expect(deadlineFor(false)).toBe(NATIVE_DEADLINE_MS);
    expect(deadlineFor(true)).toBe(TRANSLATED_DEADLINE_MS);
    /* The nightly's translation of Electron alone took 112 s. */
    expect(TRANSLATED_DEADLINE_MS).toBeGreaterThan(2 * 112_000);
  });
});

describe("a start that fails", () => {
  it("F-69: a server that never says its port is said, with its reason, and Try again starts it", async () => {
    const mine = await watch();
    const silent = new Spawned();
    const slow = new Spawned();
    later(30, () => slow.says(mine.port));
    const spawns = [silent, slow];
    const asked: string[] = [];
    let port = 0;
    const up = await startUntilUp(
      async () => {
        port = await startedPort(spawns.shift() as Spawned, waits(300));
      },
      async (why) => {
        asked.push(why.message);
        return true;
      },
    );
    expect(up).toBe(true);
    expect(port).toBe(mine.port);
    expect(asked).toEqual(["the server never said its port (0 s)"]);
  });

  it("is not tried again when the person chooses Quit", async () => {
    let starts = 0;
    const up = await startUntilUp(
      async () => {
        starts += 1;
        throw new Error("no");
      },
      async () => false,
    );
    expect(up).toBe(false);
    expect(starts).toBe(1);
  });
});

describe("the starting page", () => {
  const text = (url: string) => decodeURIComponent(url.slice(url.indexOf(",") + 1));

  it("says the app is starting, and why it is slow when it is translated", () => {
    const native = text(startingPage({ restart: false, translated: false }));
    expect(native).toContain("<h1>Starting AnyDag</h1>");
    expect(native).not.toContain("translating");
    const translated = text(startingPage({ restart: true, translated: true }));
    expect(translated).toContain("<h1>Restarting AnyDag</h1>");
    expect(translated).toContain("translating AnyDag");
  });
});
