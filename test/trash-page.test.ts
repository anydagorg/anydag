// @vitest-environment jsdom
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TrashView } from "@/ui/Trash";

/**
 * The Trash page's two failed reads (#634): a first one is a state with *Try again*, and a later one,
 * with rows already drawn, keeps them and says they may be out of date.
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
  host.remove();
  g.IS_REACT_ACT_ENVIRONMENT = wasAct;
  vi.unstubAllGlobals();
});

const flush = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));
const retry = () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Try again");
const row = () => host.querySelector('[data-dag-trash-entry="note"]');

it("offers Try again after a failed first read, and keeps the list when a refresh fails", async () => {
  const entry = {
    id: "t1",
    name: "note",
    kind: "note",
    title: "Note",
    deleted: new Date().toISOString(),
    expires: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    doc: "abc",
    holds: null,
  };
  let fail = true;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      fail ? new Response("", { status: 500 }) : new Response(JSON.stringify({ days: 30, entries: [entry] }), { status: 200 }),
    ),
  );

  act(() => root.render(createElement(TrashView, { header: () => createElement(Fragment), onOpen: () => {} })));
  await flush();
  expect(retry(), "a failed first read").toBeDefined();

  fail = false;
  act(() => retry()!.click());
  await flush();
  expect(row()).not.toBeNull();
  expect(retry()).toBeUndefined();

  fail = true;
  act(() => void dispatchEvent(new CustomEvent("dag:trash")));
  await flush();
  expect(row(), "the rows are kept").not.toBeNull();
  expect(host.textContent).toContain("could not be read");
  expect(host.textContent).toContain("out of date");

  fail = false;
  act(() => retry()!.click());
  await flush();
  expect(host.textContent).not.toContain("could not be read");
});
