/**
 * The local server in-process, on a fresh temp vault: what `test/server/*.test.ts` builds, packed for
 * the QA sequences. Every request goes through the real routes, the token gate and the store.
 */
import "../../test/server/sqlite-shim";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { makeEnv, readText, sweepTemps, write, type Env } from "../../test/server/helpers";

/** A listed task, as `/__board/list` says it. */
export interface ListedTask {
  number: number;
  parent?: number;
  blockedBy?: number;
}

/**
 * The fields of a route's answer these tests read. Every one is optional: an answer has the ones its
 * route gives, and a refusal only `error`. A body that is not JSON is its text.
 */
interface Reply {
  error?: string;
  message?: string;
  tasks?: Record<string, ListedTask>;
  events?: Record<string, unknown>;
  trash?: { id: string };
  days?: { events: { name: string }[] }[];
}

export interface Answer {
  status: number;
  body: Reply | string;
}

export interface Server {
  env: Env;
  get(at: string): Promise<{ status: number; body: Reply }>;
  post(at: string, body: unknown): Promise<Answer>;
  text(name: string): string | null;
  write(name: string, text: string): void;
  close(): Promise<void>;
}

export function server(): Server {
  const env = makeEnv();
  const session = new Session(env.home, env.vault, "test");
  const app = createApp({ session, token: "t", page: null });
  const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
  const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
  const answer = async (res: Response): Promise<Answer> => {
    const raw = await res.text();
    try {
      return { status: res.status, body: JSON.parse(raw) as Reply };
    } catch {
      return { status: res.status, body: raw };
    }
  };
  /* A read the tests make of a route that answers JSON; anything else reads as an empty answer. */
  const read = async (res: Response) => {
    const { status, body } = await answer(res);
    return { status, body: typeof body === "string" ? {} : body };
  };
  return {
    env,
    get: async (at) => read(await app.request(url(at), { headers })),
    post: async (at, body) => answer(await app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) })),
    text: (name) => {
      try {
        return readText(env.root, name.endsWith(".md") ? name : `${name}.md`);
      } catch {
        return null;
      }
    },
    write: (name, text) => write(env.root, name.endsWith(".md") ? name : `${name}.md`, text),
    close: async () => {
      await env.cleanup();
      sweepTemps();
    },
  };
}
