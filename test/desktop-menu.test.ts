import type { MenuItemConstructorOptions } from "electron";
import { describe, expect, it } from "vitest";

import { accelerators, hidesMenuBar, menuTemplate } from "../desktop/menu";

/**
 * #1153: no window draws a menu bar on Windows and Linux, and the keys the default menu gave —
 * editing, zoom, full screen — still work, because the menu stays and only its bar is hidden.
 */

const flat = (items: MenuItemConstructorOptions[]): MenuItemConstructorOptions[] =>
  items.flatMap((item) => [item, ...(Array.isArray(item.submenu) ? flat(item.submenu) : [])]);

const roles = (platform: NodeJS.Platform, packaged: boolean): string[] =>
  flat(menuTemplate({ platform, packaged }) ?? []).flatMap((i) => (i.role ? [i.role] : []));

const KEEP = ["undo", "redo", "cut", "copy", "paste", "selectAll", "resetZoom", "zoomIn", "zoomOut", "togglefullscreen"];

describe("the application menu", () => {
  it("is hidden on Windows and Linux, and left to the system on macOS", () => {
    expect(hidesMenuBar("linux")).toBe(true);
    expect(hidesMenuBar("win32")).toBe(true);
    expect(hidesMenuBar("darwin")).toBe(false);
    expect(menuTemplate({ platform: "darwin", packaged: true })).toBeNull();
    expect(menuTemplate({ platform: "darwin", packaged: false })).toBeNull();
  });

  it.each(["linux", "win32"] as const)("keeps every key people rely on on %s", (platform) => {
    for (const packaged of [true, false]) for (const role of KEEP) expect(roles(platform, packaged)).toContain(role);
    const keys = accelerators(menuTemplate({ platform, packaged: true }) ?? []);
    for (const key of [
      "CmdOrCtrl+Z",
      "CmdOrCtrl+Shift+Z",
      "CmdOrCtrl+X",
      "CmdOrCtrl+C",
      "CmdOrCtrl+V",
      "CmdOrCtrl+A",
      "CmdOrCtrl+0",
      "CmdOrCtrl+Plus",
      "CmdOrCtrl+=",
      "CmdOrCtrl+-",
      "F11",
    ])
      expect(keys).toContain(key);
  });

  it("gives Windows its own redo key, and Linux its quit key", () => {
    expect(accelerators(menuTemplate({ platform: "win32", packaged: true }) ?? [])).toContain("CmdOrCtrl+Y");
    expect(accelerators(menuTemplate({ platform: "linux", packaged: true }) ?? [])).not.toContain("CmdOrCtrl+Y");
    expect(accelerators(menuTemplate({ platform: "linux", packaged: true }) ?? [])).toContain("CmdOrCtrl+Q");
    expect(accelerators(menuTemplate({ platform: "win32", packaged: true }) ?? [])).not.toContain("CmdOrCtrl+Q");
  });

  it("leaves Ctrl+W to the page: no item closes the window", () => {
    for (const platform of ["linux", "win32"] as const) {
      const keys = accelerators(menuTemplate({ platform, packaged: false }) ?? []);
      expect(keys.some((k) => /\+W$/i.test(k))).toBe(false);
      expect(roles(platform, false)).not.toContain("close");
    }
  });

  it("has Reload and DevTools only in a build that is not packaged", () => {
    for (const platform of ["linux", "win32"] as const) {
      for (const role of ["reload", "forceReload", "toggleDevTools"]) {
        expect(roles(platform, true)).not.toContain(role);
        expect(roles(platform, false)).toContain(role);
      }
    }
  });

  it("never shares an accelerator between two items that do different things", () => {
    for (const platform of ["linux", "win32"] as const)
      for (const packaged of [true, false]) {
        const keys = accelerators(menuTemplate({ platform, packaged }) ?? []);
        expect(new Set(keys).size).toBe(keys.length);
      }
  });
});
