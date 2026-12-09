/**
 * The application menu: what it holds per platform, and whether a window draws it (#1153).
 *
 * Electron gives every window a default **File / Edit / View / Window** menu, and on Linux and
 * Windows draws it as a bar inside the window under the title bar. Nothing in it is the app's own,
 * but its *accelerators* are what people use: copy, cut, paste, select all, undo and redo in a
 * field, zoom, full screen. Dropping the menu drops them with it (`Menu.setApplicationMenu(null)`,
 * `removeMenu()`), so the shell keeps a menu and **never draws it**: it is built here, set once
 * before any window, and every window's bar is hidden (`hidesMenuBar`). A hidden bar still answers
 * its accelerators on Windows and Linux.
 *
 * The menu is our own rather than Electron's default for three reasons: the accelerators are written
 * out and a test holds them (a role's default accelerator is Electron's, out of the test's sight);
 * the default's *Close window* is left out — `Ctrl+W` is the page's (a tab, see `createWindow`);
 * and a packaged build has no Reload or DevTools key, which the default menu gave it.
 *
 * macOS is left alone: its menu is the system's, at the top of the screen and not in a window, and
 * it is what a Mac expects (`menuTemplate` is `null`, so Electron's default stands).
 *
 * No import of `electron` but a type: the unit suite reads this file in plain Node.
 */

import type { MenuItemConstructorOptions } from "electron";

export interface MenuContext {
  platform: NodeJS.Platform;
  /** `app.isPackaged`: a packaged build has no Reload and no DevTools. */
  packaged: boolean;
}

/** Whether a window of this platform keeps its menu out of sight. Windows and Linux draw it in the
 *  window; macOS draws it in the system's bar, where there is nothing to hide. */
export const hidesMenuBar = (platform: NodeJS.Platform): boolean => platform !== "darwin";

/**
 * The menu, or `null` where Electron's default stands (macOS). Every item is a role, so the editing
 * keys act on the focused field the way the system's do, and each carries its accelerator.
 * An item with `visible: false` is a second key for the one above it — it still works with the bar
 * hidden (`acceleratorWorksWhenHidden`, true by default off macOS).
 */
export function menuTemplate({ platform, packaged }: MenuContext): MenuItemConstructorOptions[] | null {
  if (!hidesMenuBar(platform)) return null;
  const windows = platform === "win32";
  const file: MenuItemConstructorOptions[] = windows
    ? []
    : [{ label: "File", submenu: [{ role: "quit", accelerator: "CmdOrCtrl+Q" }] }];
  const edit: MenuItemConstructorOptions = {
    label: "Edit",
    submenu: [
      { role: "undo", accelerator: "CmdOrCtrl+Z" },
      { role: "redo", accelerator: "CmdOrCtrl+Shift+Z" },
      ...(windows ? [{ role: "redo", accelerator: "CmdOrCtrl+Y", visible: false } as const] : []),
      { type: "separator" },
      { role: "cut", accelerator: "CmdOrCtrl+X" },
      { role: "copy", accelerator: "CmdOrCtrl+C" },
      { role: "paste", accelerator: "CmdOrCtrl+V" },
      { role: "selectAll", accelerator: "CmdOrCtrl+A" },
    ],
  };
  const view: MenuItemConstructorOptions = {
    label: "View",
    submenu: [
      { role: "resetZoom", accelerator: "CmdOrCtrl+0" },
      { role: "zoomIn", accelerator: "CmdOrCtrl+Plus" },
      { role: "zoomIn", accelerator: "CmdOrCtrl+=", visible: false },
      { role: "zoomOut", accelerator: "CmdOrCtrl+-" },
      { type: "separator" },
      { role: "togglefullscreen", accelerator: "F11" },
      ...(packaged
        ? []
        : ([
            { type: "separator" },
            { role: "reload", accelerator: "CmdOrCtrl+R" },
            { role: "forceReload", accelerator: "CmdOrCtrl+Shift+R" },
            { role: "toggleDevTools", accelerator: "CmdOrCtrl+Shift+I" },
          ] satisfies MenuItemConstructorOptions[])),
    ],
  };
  return [...file, edit, view];
}

/** Every accelerator the menu answers, flattened — what a test (and a reader) asks. */
export function accelerators(template: MenuItemConstructorOptions[]): string[] {
  const out: string[] = [];
  for (const item of template) {
    if (typeof item.accelerator === "string") out.push(item.accelerator);
    if (Array.isArray(item.submenu)) out.push(...accelerators(item.submenu));
  }
  return out;
}
