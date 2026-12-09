#!/usr/bin/env node
/**
 * Everything a release must hold before it is published, checked against the version it claims:
 *
 *   node scripts/check-release-assets.mjs <dir> <version>
 *
 * Each shipped system's installers, and the file the app's updater reads on it — named for the
 * **channel** the version belongs to (`scripts/lib/version.mjs`): `latest-linux.yml` for a stable
 * release, `beta-linux.yml` for a beta, `nightly-linux.yml` for a nightly. Each update file must name
 * this version, and a prerelease must carry no `latest*.yml` at all: that is the file a stable build
 * asks for, and a stable user must never be offered a beta or a nightly.
 *
 * **Linux only for now (#1021).** `SHIPPED` is the systems a release and a nightly build; Windows
 * and macOS are listed in `SYSTEMS` so that bringing one back is a word here and its runner in
 * `desktop-build.yml`'s default `os`, nothing more (`docs/RELEASING.md`, *Linux only, for now*).
 *
 * The names are the updater's URLs and electron-builder derives them (`desktop/electron-builder.yml`),
 * so this is also what notices a build that stopped producing one.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseVersion } from "./lib/version.mjs";

/** Every system the app can be packaged for: its installers, and its updater file for a channel. */
const SYSTEMS = {
  linux: { installers: (v) => [`AnyDag-${v}.AppImage`], feed: (ch) => `${ch}-linux.yml` },
  windows: { installers: (v) => [`AnyDag-Setup-${v}.exe`], feed: (ch) => `${ch}.yml` },
  mac: {
    installers: (v) => [`AnyDag-${v}-arm64.dmg`, `AnyDag-${v}-x64.dmg`, `AnyDag-${v}-arm64.zip`, `AnyDag-${v}-x64.zip`],
    feed: (ch) => `${ch}-mac.yml`,
  },
};

/** The systems a release ships for. Linux only until macOS and Windows come back (#1021). */
export const SHIPPED = ["linux"];

/** The installers and updater files a release of `version` must hold, or `null` for no version. */
export function releaseAssets(version) {
  const parsed = parseVersion(version);
  if (!parsed) return null;
  const systems = SHIPPED.map((name) => SYSTEMS[name]);
  return {
    parsed,
    installers: systems.flatMap((s) => s.installers(version)),
    feeds: systems.map((s) => s.feed(parsed.channel)),
  };
}

/** What is wrong with the files in `dir` as a release of `version`; empty when nothing is. */
export function releaseProblems(dir, version) {
  const { parsed, installers, feeds } = releaseAssets(version);
  const have = new Set(fs.readdirSync(dir));
  const problems = [];
  for (const f of [...installers, ...feeds]) if (!have.has(f)) problems.push(`${f} is missing`);
  for (const f of feeds) {
    if (!have.has(f)) continue;
    const said = /^version:\s*['"]?([^'"\s]+)['"]?\s*$/m.exec(fs.readFileSync(path.join(dir, f), "utf8"))?.[1];
    if (said !== version) problems.push(`${f} says version ${said ?? "(none)"}, not ${version}`);
  }
  if (parsed.channel !== "latest") {
    for (const f of have)
      if (/^latest.*\.yml$/.test(f)) problems.push(`${f} is in a ${parsed.kind} release — a stable build would be offered it`);
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, raw] = process.argv.slice(2);
  const version = raw?.replace(/^v/, "");
  const assets = version ? releaseAssets(version) : null;
  if (!dir || !assets) {
    console.error("usage: check-release-assets.mjs <dir> <version>");
    process.exit(2);
  }
  const problems = releaseProblems(dir, version);
  if (problems.length) {
    for (const p of problems) console.error(`::error::release assets — ${p}`);
    process.exit(1);
  }
  const { parsed, installers, feeds } = assets;
  console.log(
    `release assets — ${version} (${parsed.kind}, channel ${parsed.channel}, ${SHIPPED.join(" and ")}): ` +
      `${installers.length} installer${installers.length === 1 ? "" : "s"} and ${feeds.join(", ")}`,
  );
}
