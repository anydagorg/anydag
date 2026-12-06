/**
 * The local server in-process, on a fresh temp vault: what `test/server/*.test.ts` builds, packed for
 * the QA sequences. Every request goes through the real routes, the token gate and the store.
 */
import "../../test/server/sqlite-shim";

import fs from "node:fs";
import path from "node:path";

import { afterEach } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { makeEnv, readText, sweepTemps, write, type Env } from "../../test/server/helpers";
import { sha1 } from "../../server/vault";
import { type VFile, writeVault } from "../props/vault-gen";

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

/** What an answer says, whatever it is: the text it came as, and what that reads as when it is JSON. */
export interface Raw {
  status: number;
  text: string;
  json: unknown;
}

export interface Server {
  env: Env;
  /** The files of the vault's folder, by path: a hash for a file, `dir` for a folder — what a property compares. */
  snapshot(): Map<string, string>;
  /** The server again over the same folder with a new home: the app's index, parse and front caches are gone. */
  reopen(): void;
  /** Any request, answered as it came: the status, the text, and the text read as JSON when it is. */
  raw(at: string, init?: { method?: string; body?: unknown }): Promise<Raw>;
  /** The app itself, for an MCP server over it (`inProcess` in `server/mcp/backend.ts`); another after `reopen`. */
  readonly app: ReturnType<typeof createApp>;
  /** Any method, with a JSON body, raw bytes, or none. */
  call(method: string, at: string, body?: unknown, bytes?: Uint8Array): Promise<Answer>;
  get(at: string): Promise<{ status: number; body: Reply }>;
  post(at: string, body: unknown): Promise<Answer>;
  text(name: string): string | null;
  write(name: string, text: string): void;
  close(): Promise<void>;
}

/** The files of a folder, recursively: a path and the sha1 of its bytes, or `dir`. Dot-folders are included. */
function snapshotOf(root: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        out.set(at, "dir");
        walk(path.join(dir, e.name), at);
      } else out.set(at, sha1(fs.readFileSync(path.join(dir, e.name))));
    }
  };
  walk(root, "");
  return out;
}

/**
 * The environment of a session that can reach nothing outside this process: no PATH and no home, so
 * no Claude Code, OpenCode or Codex is found and no model is asked; no relay for feedback and no
 * address for logs. The `cloud` switch is on, so the routes it carries are served, as in the
 * committed OpenAPI document. For the properties that send every write route generated bodies.
 */
export const BARE: NodeJS.ProcessEnv = {
  PATH: "",
  HOME: "/nonexistent-home",
  ANYDAG_CLOUD: "on",
  ANYDAG_FEEDBACK_URL: "off",
  ANYDAG_LOGS_URL: "off",
};

/** `env`: the session's environment, this process's when left out — `BARE` reaches nothing outside. */
/**
 * `files`: written into the vault before it opens, byte for byte. `env`: the session's environment, this
 * process's when left out — `BARE` reaches nothing outside.
 */
export function server(opts: { files?: readonly VFile[]; env?: NodeJS.ProcessEnv } = {}): Server {
  let env = makeEnv({ seed: opts.files ? (root) => writeVault(root, { files: [...opts.files!], docs: [] }) : undefined });
  let session = new Session(env.home, env.vault, "test", opts.env);
  let app = createApp({ session, token: "t", page: null });
  const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
  const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
  const send = (at: string, init?: { method?: string; body?: unknown }) =>
    app.request(url(at), {
      method: init?.method ?? "GET",
      headers,
      ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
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
  const call = async (method: string, at: string, body?: unknown, bytes?: Uint8Array): Promise<Answer> => {
    const init: RequestInit = { method, headers };
    if (bytes) init.headers = { ...headers, "content-type": "application/octet-stream" };
    if (bytes) init.body = bytes as unknown as BodyInit;
    else if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
    return answer(await app.request(url(at), init));
  };
  return {
    get env() {
      return env;
    },
    get app() {
      return app;
    },
    snapshot: () => snapshotOf(env.root),
    reopen: () => {
      env = env.reopen({ freshHome: true });
      session = new Session(env.home, env.vault, "test", opts.env);
      app = createApp({ session, token: "t", page: null });
    },
    raw: async (at, init) => {
      const res = await send(at, init);
      const text = await res.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        /* not JSON: a file, a page, a stream */
      }
      return { status: res.status, text, json };
    },
    call,
    get: async (at) => read(await send(at)),
    post: async (at, body) => answer(await send(at, { method: "POST", body })),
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

/**
 * A server for each case of a property, and none left after: `open(files)` closes the one before and makes
 * the next over `files`; the test's `afterEach` closes the last. Call it once, at the top of a file.
 */
export function serving(): (files?: readonly VFile[]) => Promise<Server> {
  let current: Server | undefined;
  afterEach(async () => {
    await current?.close();
    current = undefined;
  });
  return async (files) => {
    await current?.close();
    current = server({ files });
    return current;
  };
}
