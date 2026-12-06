// @vitest-environment jsdom
/**
 * J-SHELL — the window row folded under 720px (`src/ui/tabs/WindowRow.tsx`): the tab in front's title
 * and a count of the window's tabs. Beside a page's title the count must say what it counts, or it
 * reads as a count of that page (*All tasks · 3 open* over four open tasks).
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { openTab, single } from "@/ui/tabs/model";
import { WindowRow } from "@/ui/tabs/WindowRow";

const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const none = () => undefined;

/** The folded count's words, with three tabs open and All tasks in front. */
function foldedCount(): string | undefined {
  const tabs = openTab(openTab(single("tasks=1", "t1"), "calendar=week", "t2", false), "note=Plan", "t3", false);
  const was = g.IS_REACT_ACT_ENVIRONMENT;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  /* jsdom has neither: the strip scrolls the tab in front into view, found by its escaped id. */
  vi.stubGlobal("CSS", { escape: (s: string) => s });
  const scroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => undefined;
  try {
    act(() =>
      root.render(
        createElement(WindowRow, {
          tabs,
          active: "t1",
          titles: {},
          tasks: {},
          projects: {},
          events: {},
          onSwitch: none,
          onClose: none,
          onCloseOthers: none,
          onReopen: none,
          onMove: none,
          onNew: none,
        }),
      ),
    );
    return host.querySelector(".dag-windowrow__fold-count")?.textContent ?? undefined;
  } finally {
    act(() => root.unmount());
    host.remove();
    Element.prototype.scrollIntoView = scroll;
    vi.unstubAllGlobals();
    g.IS_REACT_ACT_ENVIRONMENT = was;
  }
}

describe("findings", () => {
  it("F-10 (#825) the folded tabs' count says it counts tabs", () => {
    /* `3 tabs` since #825; before it, `3 open`, beside the page's own title. */
    expect(foldedCount()).toBe("3 tabs");
  });
});
