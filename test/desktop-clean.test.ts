import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import * as clean from "../desktop/clean.mjs";

const cleanUp: (
  dirs: string[],
  opts?: { rm?: (dir: string, opts: object) => unknown; warn?: (line: string) => void },
) => string[] = clean.cleanUp;

describe("the desktop smoke's cleanup (#1030)", () => {
  it("removes each folder, with what is in it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-clean-"));
    fs.mkdirSync(path.join(dir, "home", "logs"), { recursive: true });
    fs.writeFileSync(path.join(dir, "home", "logs", "server.log"), "x");
    expect(cleanUp([dir], { warn: () => {} })).toEqual([]);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it("asks Node to retry a folder something is still writing into", () => {
    const calls: unknown[] = [];
    cleanUp(["/a"], { rm: (...args: unknown[]) => calls.push(args), warn: () => {} });
    expect(calls).toEqual([["/a", { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }]]);
  });

  it("warns of a folder it could not remove, goes on to the next, and never throws", () => {
    const removed: string[] = [];
    const warned: string[] = [];
    const rm = (dir: string) => {
      if (dir === "/home") throw Object.assign(new Error("ENOTEMPTY: directory not empty"), { code: "ENOTEMPTY" });
      removed.push(dir);
    };
    const left = cleanUp(["/home", "/vault"], { rm, warn: (line: string) => warned.push(line) });
    expect(left).toEqual(["/home"]);
    expect(removed).toEqual(["/vault"]);
    expect(warned).toEqual(["smoke: could not remove /home (ENOTEMPTY); left behind"]);
  });
});
