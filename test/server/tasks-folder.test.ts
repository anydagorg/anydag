/** The folder tasks are saved in, as the list says it: the setting's, and told to the pages when it moves (#1219). */
import "./sqlite-shim";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { makeEnv, sweepTemps, type Env } from "./helpers";

let env: Env;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  env = makeEnv();
  app = createApp({ session: new Session(env.home, env.vault, "test"), token: "t", page: null });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}?vault=${env.vault.id}`;
const listed = async () => ((await (await app.request(url("/__board/list"), { headers })).json()) as any).taskFolder;
const setting = async (settings: Record<string, unknown>) => {
  const res = await app.request(url("/api/vault/settings"), { method: "PUT", headers, body: JSON.stringify({ settings }) });
  expect(res.status).toBe(200);
};

it("a tasks folder changed in Settings is in the next list, and every page is told to read it", async () => {
  expect(await listed()).toBe("Tasks");
  const emit = vi.spyOn(env.vault, "emit");

  await setting({ "dag:tasks-folder": "/Work/Chores/" });
  expect(emit).toHaveBeenCalledWith({ type: "tree" });
  expect(await listed()).toBe("Work/Chores");

  /* A setting written with the folder as it was tells nobody. */
  emit.mockClear();
  await setting({ "dag:tasks-folder": "Work/Chores", "dag:update-links": "1" });
  expect(emit).not.toHaveBeenCalled();

  await setting({});
  expect(emit).toHaveBeenCalledWith({ type: "tree" });
  expect(await listed()).toBe("Tasks");
});
