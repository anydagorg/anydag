/**
 * Other calendars, read by address (#738): every rule the fetch refuses by, against a server on this
 * machine; the copy kept and drawn when the host is gone; and the address kept out of the vault, out
 * of what sync sends, out of the logs and out of every answer once saved.
 *
 * The test server speaks plain HTTP on 127.0.0.1, so the fetch is handed `testing` — which addresses
 * it may reach and that an `https:` URL is asked over HTTP — and a resolver that names it. Every rule
 * about the URL still holds: the addresses are `https:` ones, and a redirect is checked as it would be.
 */
import "./sqlite-shim";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Calendars, FRESH_MS, MAX_BYTES } from "../../server/calendars";
import { Session } from "../../server/context";
import { isPublic, type Resolver } from "../../server/fetch";
import { syncs } from "../../server/sync/scope";
import { makeEnv, sweepTemps, type Env } from "./helpers";

const SECRET = "s3cr3t-token-9f8e7d";
const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "X-WR-CALNAME:Work",
  "BEGIN:VEVENT",
  "UID:standup@work",
  "SUMMARY:Stand-up",
  "DTSTART:20261201T090000Z",
  "DTEND:20261201T091500Z",
  "RRULE:FREQ=WEEKLY;BYDAY=TU,TH",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:x@work",
  'SUMMARY:<img src=x onerror="alert(1)">',
  "DTSTART;VALUE=DATE:20261204",
  "END:VEVENT",
  "END:VCALENDAR",
  "",
].join("\r\n");

/* -- the host -------------------------------------------------------------------------------- */

let host: http.Server;
let port = 0;
/** What the host answers next at each path; a path it does not know is a 404. */
const routes = new Map<string, (res: http.ServerResponse) => void>();
let hits = 0;

beforeAll(async () => {
  host = http.createServer((req, res) => {
    hits++;
    const answer = routes.get(new URL(req.url ?? "/", "http://x").pathname);
    if (answer) answer(res);
    else res.writeHead(404).end();
  });
  await new Promise<void>((r) => host.listen(0, "127.0.0.1", r));
  port = (host.address() as AddressInfo).port;
});
afterAll(async () => {
  host.closeAllConnections();
  await new Promise((r) => host.close(r));
});

const NAMES: Record<string, string> = { "cal.test": "127.0.0.1", "intranet.test": "10.0.0.7", "nas.test": "192.168.1.20" };
const resolver: Resolver = async (name) => {
  const address = NAMES[name];
  if (!address) throw new Error("ENOTFOUND");
  return [{ address, family: 4 }];
};
const fetchFor = (timeoutMs?: number) => ({
  resolver,
  testing: { allow: (a: string) => a === "127.0.0.1" || isPublic(a), plain: true as const },
  ...(timeoutMs ? { timeoutMs } : {}),
});
const at = (p: string, name = "cal.test") => `https://${name}:${port}${p}?token=${SECRET}`;

/* -- the app --------------------------------------------------------------------------------- */

let env: Env;
let session: Session;
let app: ReturnType<typeof createApp>;
let clock = Date.parse("2026-12-02T10:00:00Z");

beforeEach(() => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  session.calendars = new Calendars(env.home, { fetch: fetchFor(), now: () => new Date(clock) });
  app = createApp({ session, token: "t", page: null });
  routes.clear();
  routes.set("/work.ics", (res) => res.writeHead(200, { "content-type": "text/calendar" }).end(ICS));
  hits = 0;
});
afterEach(async () => {
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const call = async (method: "GET" | "POST", p: string, body?: unknown) => {
  const res = await app.request(`http://127.0.0.1${p}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) as any };
};
const add = (address: string, name = "Work") => call("POST", "/api/calendars/add", { name, address });

/** Every file under `root`, by its path, with its bytes. */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fs.readdirSync(root, { recursive: true, withFileTypes: true }))
    if (f.isFile())
      out[path.relative(root, path.join(f.parentPath, f.name))] = fs.readFileSync(path.join(f.parentPath, f.name), "latin1");
  return out;
}

/* -- tests ----------------------------------------------------------------------------------- */

describe("what the fetch refuses", () => {
  it("refuses http:, and reads webcal: as https:", async () => {
    const plain = await add(`http://cal.test:${port}/work.ics`);
    expect([plain.status, plain.json.code]).toEqual([400, "scheme"]);
    const webcal = await add(`webcal://cal.test:${port}/work.ics?token=${SECRET}`);
    expect(webcal.status).toBe(200);
    expect(webcal.json.calendar).toMatchObject({ name: "Work", from: "address", problem: null });
  });

  it("refuses an address on this machine or its network, by name or by number, and keeps nothing", async () => {
    const strict = new Session(env.home, env.vault, "test");
    strict.calendars = new Calendars(env.home, { fetch: { resolver } });
    const strictApp = createApp({ session: strict, token: "t", page: null });
    for (const address of [
      "https://127.0.0.1/a.ics",
      "https://[::1]/a.ics",
      "https://nas.test/a.ics",
      "https://intranet.test/a.ics",
    ]) {
      const res = await strictApp.request("http://127.0.0.1/api/calendars/add", {
        method: "POST",
        headers,
        body: JSON.stringify({ address }),
      });
      expect([address, res.status, ((await res.json()) as any).code]).toEqual([address, 400, "private"]);
    }
    expect(strict.calendars.list()).toEqual([]);
    expect(hits).toBe(0);
  });

  it("refuses a redirect to a private address, resolved, and to a non-https one", async () => {
    routes.set("/to-private.ics", (res) => res.writeHead(302, { location: `https://intranet.test:${port}/work.ics` }).end());
    routes.set("/to-http.ics", (res) => res.writeHead(301, { location: `http://cal.test:${port}/work.ics` }).end());
    routes.set("/to-loopback.ics", (res) => res.writeHead(307, { location: "https://localhost/work.ics" }).end());
    const priv = await add(at("/to-private.ics"));
    expect([priv.status, priv.json.code]).toEqual([400, "private"]);
    const plain = await add(at("/to-http.ics"));
    expect([plain.status, plain.json.code]).toEqual([400, "scheme"]);
    const loop = await add(at("/to-loopback.ics"));
    expect(loop.status).toBe(502);
    expect(session.calendars.list()).toEqual([]);
  });

  it("refuses a calendar over MAX_BYTES, at the first chunk over it", async () => {
    routes.set("/big.ics", (res) => {
      res.writeHead(200, { "content-type": "text/calendar" });
      res.write("BEGIN:VCALENDAR\r\n");
      const chunk = Buffer.alloc(1024 * 1024, 0x41);
      for (let i = 0; i <= MAX_BYTES / chunk.length; i++) res.write(chunk);
      res.end();
    });
    const got = await add(at("/big.ics"));
    expect([got.status, got.json.code]).toEqual([502, "too-large"]);
  });

  it("refuses a host that does not answer in time", async () => {
    session.calendars = new Calendars(env.home, { fetch: fetchFor(300) });
    routes.set("/slow.ics", () => {
      /* never answered */
    });
    const started = Date.now();
    const got = await add(at("/slow.ics"));
    expect([got.status, got.json.code]).toEqual([502, "timeout"]);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("refuses what is not a calendar, and a host that refuses", async () => {
    routes.set("/login", (res) => res.writeHead(200, { "content-type": "text/html" }).end("<html>Sign in</html>"));
    const html = await add(at("/login"));
    expect([html.status, html.json.code]).toEqual([502, "not-a-calendar"]);
    const gone = await add(at("/nothing.ics"));
    expect([gone.status, gone.json.code]).toEqual([502, "status"]);
  });

  it("never says the address, or its host, in a refusal", async () => {
    routes.set("/login", (res) => res.writeHead(200).end("nope"));
    for (const p of ["/login", "/nothing.ics"]) {
      const got = await add(at(p));
      expect(got.text).not.toContain(SECRET);
      expect(got.text).not.toContain("cal.test");
    }
  });
});

describe("a calendar kept", () => {
  it("draws its events among the vault's, its repeats on each day, and its text as it was written", async () => {
    const { json } = await add(at("/work.ics"));
    const events = await call("GET", "/api/calendars/events?from=2026-12-01&to=2026-12-06");
    expect(events.json.events.map((e: any) => `${e.start} ${e.title}`)).toEqual([
      "2026-12-01T09:00:00Z Stand-up",
      "2026-12-03T09:00:00Z Stand-up",
      '2026-12-04 <img src=x onerror="alert(1)">',
    ]);
    expect(events.json.events[0]).toMatchObject({ calendar: json.calendar.id, uid: "standup@work", end: "2026-12-01T09:15:00Z" });
  });

  it("writes no byte of the vault when added, read or removed", async () => {
    const before = snapshot(env.root);
    const { json } = await add(at("/work.ics"));
    await call("POST", "/api/calendars/read", { id: json.calendar.id });
    await call("GET", "/api/calendars/events?from=2026-12-01&to=2026-12-31");
    await call("POST", "/api/calendars/remove", { id: json.calendar.id });
    expect(snapshot(env.root)).toEqual(before);
  });

  it("keeps the address in the app's home alone, readable by this user alone", async () => {
    await add(at("/work.ics"));
    const kept = path.join(env.homeDir, "calendars.json");
    expect(fs.readFileSync(kept, "utf8")).toContain(SECRET);
    if (process.platform !== "win32") expect(fs.statSync(kept).mode & 0o777).toBe(0o600);
    /* Not in the vault, so not in anything sync could send. */
    for (const [rel, bytes] of Object.entries(snapshot(env.root))) {
      expect(bytes, rel).not.toContain(SECRET);
      if (syncs(rel, new Set())) expect(bytes).not.toContain(SECRET);
    }
    /* Not in the app's settings bundle, which the page is answered whole. */
    const settings = path.join(env.homeDir, "settings.json");
    if (fs.existsSync(settings)) expect(fs.readFileSync(settings, "utf8")).not.toContain(SECRET);
  });

  it("never answers the address once saved, on any route", async () => {
    const added = await add(at("/work.ics"));
    const id = added.json.calendar.id;
    const answers = [
      added.text,
      (await call("GET", "/api/calendars")).text,
      (await call("POST", "/api/calendars/read", { id })).text,
      (await call("POST", "/api/calendars/read", {})).text,
      (await call("GET", "/api/calendars/events?from=2026-12-01&to=2026-12-31")).text,
      (await call("GET", "/api/settings")).text,
    ];
    for (const a of answers) {
      expect(a).not.toContain(SECRET);
      expect(a).not.toContain("cal.test");
    }
  });

  it("puts no address in an anonymous log", async () => {
    session.telemetry.setConsent(true);
    const added = await add(at("/work.ics"));
    await add(at("/nothing.ics"));
    await call("POST", "/api/calendars/read", { id: added.json.calendar.id });
    await call("GET", "/api/calendars/events?from=2026-12-01&to=2026-12-31");
    const sent = JSON.stringify(session.telemetry.take());
    expect(sent).toContain("/api/calendars/add");
    expect(sent).not.toContain(SECRET);
    expect(sent).not.toContain("cal.test");
  });

  it("draws the last copy when the host is gone, and says when it was read", async () => {
    const { json } = await add(at("/work.ics"));
    const id = json.calendar.id;
    routes.clear();
    clock += FRESH_MS + 1000;
    const read = await call("POST", "/api/calendars/read", {});
    expect(read.json.calendars[0]).toMatchObject({ id, problem: "status", read: "2026-12-02T10:00:00.000Z" });
    const events = await call("GET", "/api/calendars/events?from=2026-12-01&to=2026-12-06");
    expect(events.json.events).toHaveLength(3);
  });

  it("reads again only what is stale when the calendar opens, and at once on asking", async () => {
    const { json } = await add(at("/work.ics"));
    hits = 0;
    await call("POST", "/api/calendars/read", {});
    expect(hits).toBe(0);
    await call("POST", "/api/calendars/read", { id: json.calendar.id });
    expect(hits).toBe(1);
    clock += FRESH_MS;
    await call("POST", "/api/calendars/read", {});
    expect(hits).toBe(2);
  });

  it("removes the address and the copy, and its events with them", async () => {
    const { json } = await add(at("/work.ics"));
    const copy = path.join(env.homeDir, "calendars", `${json.calendar.id}.ics`);
    expect(fs.existsSync(copy)).toBe(true);
    const gone = await call("POST", "/api/calendars/remove", { id: json.calendar.id });
    expect(gone.json.calendars).toEqual([]);
    expect(fs.existsSync(copy)).toBe(false);
    expect(fs.readFileSync(path.join(env.homeDir, "calendars.json"), "utf8")).not.toContain(SECRET);
    expect((await call("GET", "/api/calendars/events?from=2026-12-01&to=2026-12-31")).json.events).toEqual([]);
    expect((await call("POST", "/api/calendars/remove", { id: json.calendar.id })).status).toBe(404);
  });

  it("adds a calendar from a file's text, read once", async () => {
    const got = await call("POST", "/api/calendars/add", { text: ICS });
    expect(got.json.calendar).toMatchObject({ name: "Work", from: "file", problem: null });
    expect(hits).toBe(0);
    await call("POST", "/api/calendars/read", { id: got.json.calendar.id });
    expect(hits).toBe(0);
    const bad = await call("POST", "/api/calendars/add", { text: "<html></html>" });
    expect([bad.status, bad.json.code]).toEqual([400, "not-a-calendar"]);
    const both = await call("POST", "/api/calendars/add", { text: ICS, address: at("/work.ics") });
    expect(both.status).toBe(400);
  });

  it("refuses a range that is not one, or too long", async () => {
    expect((await call("GET", "/api/calendars/events?from=2026-12-01")).status).toBe(400);
    expect((await call("GET", "/api/calendars/events?from=2026-12-07&to=2026-12-01")).status).toBe(400);
    expect((await call("GET", "/api/calendars/events?from=2026-01-01&to=2027-12-31")).status).toBe(400);
  });

  it("answers with no vault open", async () => {
    const none = new Session(env.home, null, "test");
    const bare = createApp({ session: none, token: "t", page: null });
    const res = await bare.request("http://127.0.0.1/api/calendars", { headers });
    expect(res.status).toBe(200);
  });
});
