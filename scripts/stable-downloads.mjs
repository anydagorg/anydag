#!/usr/bin/env node
/**
 * The installers the landing page links, copied under names with no version in them:
 *
 *   node scripts/stable-downloads.mjs <dir> <version>
 *
 * `site/` fetches `releases/latest/download/<name>`, an address that stays good from one release to
 * the next only if the name does. They are copies: the versioned files stay as they are, since their
 * names are what the app's updater asks for. `release.yml` runs this for a stable release, the only
 * kind GitHub answers `latest` with.
 *
 * **Linux only for now (#1021)**: a release holds no Windows or macOS installer, so there is nothing
 * of theirs to copy and the page links none. When they ship again, their names come back here —
 * `AnyDag-Setup.exe`, `AnyDag-arm64.dmg`, `AnyDag-x64.dmg` — with their links in `site/index.html`.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Each version-free name, and the installer of `version` it is a copy of. */
export const stableDownloads = (version) => ({
  "AnyDag.AppImage": `AnyDag-${version}.AppImage`,
});

export function copyStableDownloads(dir, version) {
  for (const [name, installer] of Object.entries(stableDownloads(version))) {
    fs.copyFileSync(path.join(dir, installer), path.join(dir, name));
    console.log(`${name} — a copy of ${installer}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, version] = process.argv.slice(2);
  if (!dir || !version) {
    console.error("usage: stable-downloads.mjs <dir> <version>");
    process.exit(2);
  }
  copyStableDownloads(dir, version);
}
