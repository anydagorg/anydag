// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LoadingLine, Progress, StateForm, type StateAction } from "@/ui/StateForm";
import { LOADING_BEAT_MS, TOOLTIP_DELAY_MS } from "@/ui/tooltipPlace";

/**
 * The one form for empty, failed, refused and loading states (#665, decisions 5.0 and 5.4): a
 * heading, one sentence and **at most two actions**, and a loading line that waits for the beat so a
 * fast local read never flashes a placeholder.
 */

const noop = () => {};

const form = (actions: StateAction[], extra = {}) =>
  renderToStaticMarkup(
    createElement(StateForm, {
      title: "Nothing here yet",
      sentence: "The sidebar makes a board or a note.",
      actions,
      ...extra,
    }),
  );

describe("the state form", () => {
  it("says the state, one sentence and at most two actions, the first one filled", () => {
    const html = form([
      { label: "One", onClick: noop },
      { label: "Two", onClick: noop },
      { label: "Three", onClick: noop },
    ]);
    expect(html).toContain("Nothing here yet");
    expect(html).toContain("The sidebar makes a board or a note.");
    expect(html).toContain("One");
    expect(html).toContain("Two");
    expect(html).not.toContain("Three");
    expect(html).toMatch(/dag-button dag-button--primary dag-button--md[^>]*>.*One/s);
    expect(html).toMatch(/dag-button dag-button--secondary dag-button--md[^>]*>.*Two/s);
  });

  it("takes the page's title, or a section's when the page already has one", () => {
    expect(form([], {})).toMatch(/<h1[^>]*dag-state__title/);
    expect(form([], { heading: "h2" })).toMatch(/<h2[^>]*dag-state__title/);
  });

  it("passes its own data attribute and the actions' through, and can be a live status", () => {
    const html = form([{ label: "Clear", onClick: noop, data: { "data-dag-clear": "" } }], {
      role: "alert",
      data: { "data-dag-empty": "" },
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain('data-dag-empty=""');
    expect(html).toContain('data-dag-clear=""');
  });

  it("draws no action box when there is no way on", () => {
    const html = form([]);
    expect(html).not.toContain("dag-state__acts");
    expect(html).not.toContain("dag-button");
  });
});

describe("the loading beat", () => {
  const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  let host: HTMLElement;
  let root: Root;
  let wasAct: boolean | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    wasAct = g.IS_REACT_ACT_ENVIRONMENT;
    g.IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    g.IS_REACT_ACT_ENVIRONMENT = wasAct;
    vi.useRealTimers();
  });

  it("is the tooltip's delay, exported once", () => {
    expect(LOADING_BEAT_MS).toBe(400);
    expect(TOOLTIP_DELAY_MS).toBe(LOADING_BEAT_MS);
  });

  it("draws nothing before the beat, then one quiet line for the wait", () => {
    act(() => {
      void root.render(createElement(LoadingLine, { label: "Reading “Plan”…" }));
    });
    expect(host.textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(LOADING_BEAT_MS - 1);
    });
    expect(host.textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(host.textContent).toBe("Reading “Plan”…");
    expect(host.querySelector('[role="status"][data-dag-loading]')).not.toBeNull();
  });

  it("stops waiting when the page goes before the beat", () => {
    act(() => {
      void root.render(createElement(LoadingLine, { label: "Reading the tasks…" }));
    });
    act(() => {
      void root.render(createElement("span", null, "done"));
    });
    act(() => {
      vi.advanceTimersByTime(LOADING_BEAT_MS);
    });
    expect(host.textContent).toBe("done");
    expect(host.querySelector("[data-dag-loading]")).toBeNull();
  });
});

describe("work with a length", () => {
  it("shows a count and a bar, with the numbers also in words", () => {
    const html = renderToStaticMarkup(createElement(Progress, { label: "Uploading…", done: 12, total: 28 }));
    expect(html).toContain("Uploading…");
    expect(html).toContain("12 of 28");
    expect(html).toContain("width:42.857142857142854%");
    expect(html).toMatch(/class="dag-progress__bar" aria-hidden="true"/);
  });

  it("clamps a share and does not divide by nothing", () => {
    expect(renderToStaticMarkup(createElement(Progress, { label: "Uploading…", done: 0, total: 0 }))).toContain("width:0%");
    expect(renderToStaticMarkup(createElement(Progress, { label: "Uploading…", done: 9, total: 4 }))).toContain("width:100%");
  });
});
