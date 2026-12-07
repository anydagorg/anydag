import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import { releaseAssets, releaseProblems, SHIPPED } from "../scripts/check-release-assets.mjs";

/**
 * **What a release must hold before it is published** (`release.yml` and `nightly.yml` run the
 * script). Linux only for now (#1021): the AppImage and `<channel>-linux.yml`, and nothing of
 * Windows' or macOS' is asked for.
 */
let dir = "";
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-release-assets-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const put = (name: string, text = "") => fs.writeFileSync(path.join(dir, name), text);
const feed = (version: string) => `version: ${version}\nfiles:\n  - url: AnyDag-${version}.AppImage\n`;

describe("the assets a release must hold", () => {
  it("are Linux's alone for now", () => {
    expect(SHIPPED).toEqual(["linux"]);
  });

  it.each([
    ["1.2.3", "latest-linux.yml"],
    ["1.2.3-beta.2", "beta-linux.yml"],
    ["1.2.3-nightly.202612070200", "nightly-linux.yml"],
  ])("%s: the AppImage and %s", (version, file) => {
    expect(releaseAssets(version)).toMatchObject({ installers: [`AnyDag-${version}.AppImage`], feeds: [file] });
  });

  it("refuse what is not a version", () => {
    expect(releaseAssets("1.2")).toBeNull();
  });
});

describe("a release's files", () => {
  it("pass with the AppImage and its updater file, with no Windows or macOS file", () => {
    put("AnyDag-1.2.3.AppImage");
    put("AnyDag-1.2.3.AppImage.blockmap");
    put("latest-linux.yml", feed("1.2.3"));
    expect(releaseProblems(dir, "1.2.3")).toEqual([]);
  });

  it("fail without the AppImage or the updater file", () => {
    expect(releaseProblems(dir, "1.2.3-beta.1")).toEqual([
      "AnyDag-1.2.3-beta.1.AppImage is missing",
      "beta-linux.yml is missing",
    ]);
  });

  it("fail when the updater file names another version", () => {
    put("AnyDag-1.2.3.AppImage");
    put("latest-linux.yml", feed("1.2.2"));
    expect(releaseProblems(dir, "1.2.3")).toEqual(["latest-linux.yml says version 1.2.2, not 1.2.3"]);
  });

  it("fail when a nightly carries a stable updater file", () => {
    const version = "1.2.3-nightly.202612070200";
    put(`AnyDag-${version}.AppImage`);
    put("nightly-linux.yml", feed(version));
    put("latest-linux.yml", feed(version));
    expect(releaseProblems(dir, version)).toEqual([
      "latest-linux.yml is in a nightly release — a stable build would be offered it",
    ]);
  });
});
