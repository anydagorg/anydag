/**
 * The local server in-process, on a fresh temp vault: what `test/server/*.test.ts` builds, packed for
 * the QA sequences. Every request goes through the real routes, the token gate and the store.
 */
import "../../test/server/sqlite-shim";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { makeEnv, readText, sweepTemps, write, type Env } from "../../test/server/helpers";

export interface Server {
  env: Env;
  get(at: string): Promise<{ status: number; body: any }>;
  post(at: string, body: unknown): Promise<{ status: number; body: any }>;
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
  const answer = async (res: Response) => {
    const raw = await res.text();
    let body: unknown = raw;
    try {
      body = JSON.parse(raw);
    } catch {
      /* not JSON */
    }
    return { status: res.status, body };
  };
  return {
    env,
    get: async (at) => answer(await app.request(url(at), { headers })),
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
