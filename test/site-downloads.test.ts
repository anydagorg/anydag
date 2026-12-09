import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import { copyStableDownloads, stableDownloads } from "../scripts/stable-downloads.mjs";

/**
 * **The landing page's download buttons** (#707): `site/` has no build, so nothing else notices a
 * link to a file no release holds, or a browser taken for the wrong system.
 */
const page = fs.readFileSync("site/index.html", "utf8");
const names = Object.keys(stableDownloads("1.2.3"));
const LATEST = "https://github.com/anydagorg/anydag/releases/latest/download/";

/* Run in a context of its own: it is a classic script, and the suite shares globals between files. */
const context: { anydagSystem?: (visitor: object) => string | null } = {};
runInNewContext(fs.readFileSync("site/detect.js", "utf8"), context);
const system = context.anydagSystem!;

const UA = {
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
  firefox: "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  android: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36",
  chromeOs: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
  freeBsd: "Mozilla/5.0 (X11; FreeBSD amd64; rv:143.0) Gecko/20100101 Firefox/143.0",
};

describe("which system the visitor is on", () => {
  it.each([
    ["Chrome on Linux", { userAgent: UA.linux, platform: "Linux" }, "linux"],
    ["Firefox on Linux", { userAgent: UA.firefox, platform: "Linux x86_64" }, "linux"],
    ["Windows", { userAgent: UA.windows, platform: "Win32" }, "windows"],
    ["a Mac", { userAgent: UA.mac, platform: "MacIntel", maxTouchPoints: 0 }, "mac"],
    ["an iPad asking for the desktop site", { userAgent: UA.mac, platform: "MacIntel", maxTouchPoints: 5 }, "phone"],
    ["an iPhone", { userAgent: UA.iphone, platform: "iPhone" }, "phone"],
    ["Android, which says Linux", { userAgent: UA.android, platform: "Linux armv81" }, "phone"],
    ["a browser that says it is mobile", { userAgent: UA.linux, platform: "Linux", mobile: true }, "phone"],
    ["a narrow window", { userAgent: UA.windows, platform: "Win32", narrow: true }, "phone"],
    ["a Windows laptop with a touch screen", { userAgent: UA.windows, platform: "Windows", maxTouchPoints: 10 }, "windows"],
    ["ChromeOS", { userAgent: UA.chromeOs, platform: "Linux x86_64" }, null],
    ["FreeBSD", { userAgent: UA.freeBsd, platform: "FreeBSD amd64" }, null],
    ["a browser that says nothing", {}, null],
  ])("%s", (_name, visitor, expected) => {
    expect(system(visitor)).toBe(expected);
  });
});

describe("what the page links", () => {
  const linked = [...page.matchAll(/href="([^"]*\/releases\/latest[^"]*)"/g)].map((m) => m[1]!);

  it("fetches a file the release holds, never the release page", () => {
    expect(linked.length).toBeGreaterThan(0);
    for (const href of linked) {
      expect(href.startsWith(LATEST)).toBe(true);
      expect(names).toContain(href.slice(LATEST.length));
    }
  });

  it("links every version-free name the release makes", () => {
    expect(new Set(linked.map((href) => href.slice(LATEST.length)))).toEqual(new Set(names));
  });

  /* Linux only for now (#1021): a release holds no Windows or macOS installer, so no group links one. */
  it("holds a plain link in every group, so scripting off still downloads, and Linux's alone", () => {
    const groups = page.split('<div class="downloads"').slice(1);
    expect(groups).toHaveLength(2);
    for (const group of groups) {
      const links = [...group.slice(0, group.indexOf("</div>")).matchAll(/data-system="(\w+)" href="([^"]+)"/g)];
      expect(links.map((m) => [m[1], m[2]!.slice(LATEST.length)])).toEqual([["linux", "AnyDag.AppImage"]]);
    }
  });

  it("says Windows and macOS are coming, and links none of their files", () => {
    expect(page).toContain("Windows and macOS are coming");
    expect(page).not.toMatch(/\.(?:exe|dmg)"/);
  });
});

describe("the copies a release makes", () => {
  it("copies each installer under its version-free name and keeps the versioned one", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-downloads-"));
    try {
      const copies = Object.entries(stableDownloads("1.2.3")) as [string, string][];
      for (const [, installer] of copies) fs.writeFileSync(path.join(dir, installer), installer);
      copyStableDownloads(dir, "1.2.3");
      for (const [name, installer] of copies) {
        expect(fs.readFileSync(path.join(dir, name), "utf8")).toBe(installer);
        expect(fs.existsSync(path.join(dir, installer))).toBe(true);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails when an installer is missing, so no release goes out without a name the page links", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-downloads-"));
    try {
      expect(() => copyStableDownloads(dir, "1.2.3")).toThrow(/ENOENT/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
