// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetGuesses } from "@/board/guess";
import { useCapture } from "@/ui/capture";
import { FindRun } from "@/ui/FindRun";
import { SidebarContext, type SidebarControl } from "@/ui/Shell";

/**
 * A task from anywhere (#730, decision T6.1): find and run's *New task* row and its chord, and what
 * making the task says. The field's two jobs are told apart by the key that ends it — Enter opens
 * what is listed and makes nothing, `Ctrl/⌘+Enter` makes a task in Inbox out of what is typed.
 */

const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let host: HTMLElement;
let root: Root;
let wasAct: boolean | undefined;

beforeEach(() => {
  wasAct = g.IS_REACT_ACT_ENVIRONMENT;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  g.IS_REACT_ACT_ENVIRONMENT = wasAct;
  forgetGuesses();
  vi.unstubAllGlobals();
});

/* ---- the field ---- */

function field() {
  /* The passages are the server's: the search never answers here. */
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  const capture = vi.fn();
  const captureEvent = vi.fn();
  const on = { onOpen: vi.fn(), onSearch: vi.fn(), onClose: vi.fn() };
  const sidebar = { capture, captureEvent, openPlace: vi.fn() } as unknown as SidebarControl;
  act(() =>
    root.render(
      createElement(SidebarContext.Provider, { value: sidebar }, createElement(FindRun, { boards: [], board: null, ...on })),
    ),
  );
  const input = document.querySelector<HTMLInputElement>("[data-dag-find-input]")!;
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const press = (target: Element, init: KeyboardEventInit) => {
    const e = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true, ...init });
    act(() => void target.dispatchEvent(e));
    return e;
  };
  const row = () => document.querySelector<HTMLButtonElement>("[data-dag-find-new-task]");
  const eventRow = () => document.querySelector<HTMLButtonElement>("[data-dag-find-new-event]");
  return { capture, captureEvent, ...on, input, type, press, row, eventRow };
}

describe("find and run's New task", () => {
  it("is a row once something is typed, just above Search, with its chord as keycaps", () => {
    const f = field();
    expect(f.row()).toBeNull();
    f.type("   ");
    expect(f.row()).toBeNull();
    f.type(" Call the printer ");
    expect(f.row()?.textContent).toBe("New task: Call the printer");
    const last = [...document.querySelectorAll("[data-dag-find-row]")];
    expect(last.at(-2)).toBe(f.row());
    expect(last.at(-1)?.hasAttribute("data-dag-find-search")).toBe(true);
    const caps = f.row()!.closest(".dag-listrow")!.querySelectorAll("kbd");
    expect([...caps].map((k) => k.textContent)).toEqual(["Ctrl", "Enter"]);
  });

  it("chosen, makes the task from what was typed and closes the field", () => {
    const f = field();
    f.type("Call the printer");
    act(() => f.row()!.click());
    expect(f.capture.mock.calls).toEqual([["Call the printer"]]);
    expect(f.onClose).toHaveBeenCalledTimes(1);
    expect(f.onSearch).not.toHaveBeenCalled();
  });

  it("is made by Ctrl+Enter and ⌘Enter, from the field and from a row, which is not pressed", () => {
    const f = field();
    f.type("Call the printer");
    expect(f.press(f.input, { ctrlKey: true }).defaultPrevented).toBe(true);
    f.press(f.input, { metaKey: true });
    const search = document.querySelector("[data-dag-find-search]")!;
    expect(f.press(search, { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(f.capture.mock.calls).toEqual([["Call the printer"], ["Call the printer"], ["Call the printer"]]);
    expect(f.onSearch).not.toHaveBeenCalled();
  });

  it("is never made by Enter alone, which opens what is listed", () => {
    const f = field();
    f.type("Call the printer");
    f.press(f.input, {});
    expect(f.onSearch.mock.calls).toEqual([["Call the printer"]]);
    expect(f.capture).not.toHaveBeenCalled();
  });

  it("is not made twice by a key held down, or at all by the chord on an empty field", () => {
    const f = field();
    expect(f.press(f.input, { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(f.capture).not.toHaveBeenCalled();
    expect(f.onClose).not.toHaveBeenCalled();
    f.type("Call the printer");
    f.press(f.input, { ctrlKey: true, repeat: true });
    expect(f.capture).not.toHaveBeenCalled();
  });
});

describe("find and run's New event (#746)", () => {
  it("is a row above New task once a name is typed: a time alone is no event", () => {
    const f = field();
    expect(f.eventRow()).toBeNull();
    f.type("16:30");
    expect(f.eventRow()).toBeNull();
    expect(f.row()).not.toBeNull();
    f.type("16:30 Dentist");
    expect(f.eventRow()?.textContent).toBe("New event: 16:30 Dentist");
    expect([...document.querySelectorAll("[data-dag-find-row]")].at(-3)).toBe(f.eventRow());
  });

  it("chosen, makes the event from what was typed and closes the field", () => {
    const f = field();
    f.type("16:30 Dentist");
    act(() => f.eventRow()!.click());
    expect(f.captureEvent.mock.calls).toEqual([["16:30 Dentist"]]);
    expect(f.capture).not.toHaveBeenCalled();
    expect(f.onClose).toHaveBeenCalledTimes(1);
    expect(f.onSearch).not.toHaveBeenCalled();
  });
});

/* ---- what making it says ---- */

function shell(answer: () => Response) {
  const sent: { url: string; body: { name: string; kind: string; text: string } }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return answer();
  });
  const open = vi.fn();
  let held: ReturnType<typeof useCapture>;
  function Holder() {
    held = useCapture({ folder: "Tasks", taken: () => ["Tasks/Call the printer"], open });
    return held.notices;
  }
  act(() => root.render(createElement(Holder)));
  const make = async (title: string) => {
    await act(async () => held.capture(title));
  };
  const makeEvent = async (words: string) => {
    await act(async () => held.captureEvent(words));
  };
  return { sent, open, make, makeEvent };
}

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

describe("a task made from the field", () => {
  it("is one create, in Inbox, in the tasks folder under a free name, and says its number with Open", async () => {
    const s = shell(() => json({ name: "Tasks/Call the printer 2", text: "---\nkind: task\nnumber: 12\nstate: inbox\n---\n" }));
    await s.make("Call the printer");
    expect(s.sent).toEqual([
      {
        url: "/__board/create",
        body: {
          name: "Tasks/Call the printer 2",
          kind: "note",
          text: '---\ntitle: "Call the printer"\nkind: task\nstate: inbox\n---\n',
        },
      },
    ]);
    const toast = document.querySelector('[data-dag-caught="Tasks/Call the printer 2"]')!;
    expect(toast.textContent).toContain("Task #12 in Inbox: Call the printer");
    act(() => toast.querySelector<HTMLButtonElement>("[data-dag-caught-open]")!.click());
    expect(s.open.mock.calls).toEqual([["Tasks/Call the printer 2"]]);
    expect(document.querySelector("[data-dag-caught]")).toBeNull();
  });

  it("refused, says why, keeps the title and offers Try again", async () => {
    const s = shell(() => json({ error: "The disk is full." }, 400));
    await s.make("Ship it");
    const toast = document.querySelector("[data-dag-caught-refused]")!;
    expect(toast.getAttribute("role")).toBe("alert");
    expect(toast.textContent).toContain("Not made: Ship it. The disk is full.");
    await act(async () => toast.querySelector<HTMLButtonElement>("[data-dag-caught-retry]")!.click());
    expect(s.sent.map((r) => r.body.name)).toEqual(["Tasks/Ship it", "Tasks/Ship it"]);
    expect(document.querySelectorAll("[data-dag-caught-refused]")).toHaveLength(1);
  });
});

describe("an event made from the field", () => {
  it("is one create, today anywhere but the Calendar, timed by the words, and says when with Open", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2031, 2, 12, 8, 0) });
    try {
      const s = shell(() => json({ name: "dentist" }));
      await s.makeEvent("16:30 Dentist");
      expect(s.sent).toHaveLength(1);
      expect(s.sent[0]!.url).toBe("/__board/create");
      expect(s.sent[0]!.body.kind).toBe("note");
      expect(s.sent[0]!.body.text).toMatch(/\nstart: 2031-03-12T16:30[+-]\d\d:\d\d\n/);
      expect(s.sent[0]!.body.text).toMatch(/\nend: 2031-03-12T17:30[+-]\d\d:\d\d\n/);
      const toast = document.querySelector('[data-dag-caught-event="dentist"]')!;
      expect(toast.textContent).toContain("Event, Wed, Mar 12, 16:30 – 17:30: Dentist");
      act(() => toast.querySelector<HTMLButtonElement>("[data-dag-caught-open]")!.click());
      expect(s.open.mock.calls).toEqual([["dentist"]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refused, says why and tries the same words again", async () => {
    const s = shell(() => json({ error: "The disk is full." }, 400));
    await s.makeEvent("3 things to buy");
    const toast = document.querySelector("[data-dag-caught-refused]")!;
    expect(toast.textContent).toContain("Not made: 3 things to buy. The disk is full.");
    await act(async () => toast.querySelector<HTMLButtonElement>("[data-dag-caught-retry]")!.click());
    expect(s.sent).toHaveLength(2);
    expect(s.sent[1]!.body.text).toBe(s.sent[0]!.body.text);
  });
});
