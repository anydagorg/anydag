/**
 * An outside event kept in the vault (#739), through the routes and the MCP tools, on a real vault and
 * a calendar added from a file: keeping makes one file, a moved outside event changes no byte until the
 * offer is taken, a gone one leaves the file, a calendar not added here leaves a plain event, `from:`
 * is a name and never an address, a stale write is a 409, and asking — or reading the calendars again
 * — writes nothing to the vault.
 */
import "./sqlite-shim";
import fs from "node:fs";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { inProcess } from "../../server/mcp/backend";
import { buildMcp } from "../../server/mcp/server";
import { currentZone, setZone } from "../../src/note/zone";
import { makeEnv, readText, sweepTemps, type Env } from "./helpers";

let env: Env;
let session: Session;
let app: ReturnType<typeof createApp>;
let clients: Client[] = [];
let zoneWas: string;

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
const get = async (at: string) => (await app.request(url(at), { headers })).json() as Promise<any>;
const post = async (at: string, body: unknown) => {
  const res = await app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
};

beforeEach(async () => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  app = createApp({ session, token: "t", page: null });
  zoneWas = currentZone();
  /* The vault's zone, which a kept event's times are written in. */
  await app.request(url("/api/settings"), {
    method: "PUT",
    headers,
    body: JSON.stringify({ settings: { "dag:time-zone": "Europe/Paris" } }),
  });
});
afterEach(async () => {
  /* `isolate: false`: the page's zone is a global the next file reads. */
  setZone(zoneWas === Intl.DateTimeFormat().resolvedOptions().timeZone ? null : zoneWas);
  for (const c of clients) await c.close();
  clients = [];
  await env.cleanup();
  sweepTemps();
});

/** A calendar file: the review at `review` (UTC, `YYYYMMDDTHHMMSS`), unless it is left out, and a weekly stand-up. */
function ics(review: string | null): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:standup@work",
    "SUMMARY:Stand-up",
    "DTSTART:20261201T090000Z",
    "DTEND:20261201T091500Z",
    "RRULE:FREQ=WEEKLY;BYDAY=TU",
    "END:VEVENT",
    ...(review
      ? [
          "BEGIN:VEVENT",
          "UID:review@work",
          "SUMMARY:Design review",
          "LOCATION:Room 4",
          `DTSTART:${review}Z`,
          `DTEND:${review.slice(0, 9)}${String(Number(review.slice(9, 11)) + 1).padStart(2, "0")}${review.slice(11)}Z`,
          "END:VEVENT",
        ]
      : []),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** Add the calendar `name` from `text`, in place of any other called that: what a file read again looks like. */
async function calendar(text: string, name = "Work"): Promise<string> {
  for (const c of (await get("/api/calendars")).calendars as { id: string; name: string }[])
    if (c.name === name) await post("/api/calendars/remove", { id: c.id });
  return (await post("/api/calendars/add", { name, text })).body.calendar.id;
}

/** Every file in the vault and its bytes, `.anydag/` aside. */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".anydag") continue;
      const at = path.join(dir, e.name);
      if (e.isDirectory()) walk(at);
      else out[path.relative(root, at)] = fs.readFileSync(at, "latin1");
    }
  };
  walk(root);
  return out;
}

async function connect(): Promise<Client> {
  const server = await buildMcp(inProcess(app, "t"), { readOnly: false });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  clients.push(client);
  return client;
}

async function call(c: Client, name: string, args: Record<string, unknown> = {}): Promise<{ data?: any; error?: string }> {
  const res: any = await c.callTool({ name, arguments: args });
  const text = res.content[0].text as string;
  return res.isError ? { error: text } : { data: JSON.parse(text) };
}

const tie = async (from = "Work", uid = "review@work") =>
  (await post("/api/calendars/kept", { kept: [{ from, uid }] })).body.kept[0];

describe("keeping an outside event", () => {
  it("makes one file: its time in the vault's zone, its place, from: the calendar's name and uid:", async () => {
    const id = await calendar(ics("20261208T090000"));
    const res = await post("/__board/event/keep", { calendar: id, uid: "review@work" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Design review", made: true });
    expect(readText(env.root, "Design review.md")).toBe(
      `---\nkind: event\nstart: 2026-12-08T10:00+01:00\nend: 2026-12-08T11:00+01:00\nwhere: Room 4\nfrom: Work\nuid: review@work\nid: ${res.body.id}\n---\n`,
    );
    expect((await get("/__board/list")).events["Design review"]).toEqual({
      start: "2026-12-08T10:00+01:00",
      end: "2026-12-08T11:00+01:00",
      where: "Room 4",
      from: "Work",
      uid: "review@work",
    });
    /* Kept again: the file that keeps it, and nothing written. */
    const before = snapshot(env.root);
    const again = await post("/__board/event/keep", { calendar: id, uid: "review@work" });
    expect(again.body).toMatchObject({ name: "Design review", made: false });
    expect(snapshot(env.root)).toEqual(before);
  });

  it("never writes the calendar's address, only its name", async () => {
    const id = await calendar(ics("20261208T090000"), "Work · team");
    await post("/__board/event/keep", { calendar: id, uid: "review@work" });
    const text = readText(env.root, "Design review.md");
    expect(text).toContain("from: Work · team\n");
    expect(text).not.toMatch(/https?:|webcal:/);
  });

  it("keeps one occurrence of a series, named by its start, and refuses one with none", async () => {
    const id = await calendar(ics(null));
    const none = await post("/__board/event/keep", { calendar: id, uid: "standup@work" });
    expect([none.status, none.body.code]).toEqual([400, "start"]);
    const nowhen = await post("/__board/event/keep", { calendar: id, uid: "standup@work", start: "2026-12-10T09:00:00Z" });
    expect([nowhen.status, nowhen.body.code]).toEqual([404, "gone"]);
    const res = await post("/__board/event/keep", { calendar: id, uid: "standup@work", start: "2026-12-15T09:00:00Z" });
    expect(res.status).toBe(200);
    expect(res.body.event).toMatchObject({ start: "2026-12-15T10:00+01:00", end: "2026-12-15T10:15+01:00", uid: "standup@work" });
    expect(await tie("Work", "standup@work")).toEqual({ from: "Work", uid: "standup@work", state: "repeats" });
  });

  it("refuses a calendar or an event that is not there", async () => {
    const id = await calendar(ics("20261208T090000"));
    expect((await post("/__board/event/keep", { calendar: "000000000000", uid: "review@work" })).status).toBe(404);
    expect((await post("/__board/event/keep", { calendar: id, uid: "nope" })).body.code).toBe("gone");
    expect((await post("/__board/event/keep", { calendar: id })).status).toBe(400);
  });
});

describe("when the outside event moves", () => {
  it("changes no byte of the file until the offer is taken, then its start and end only", async () => {
    await post("/__board/event/keep", { calendar: await calendar(ics("20261208T090000")), uid: "review@work" });
    fs.appendFileSync(path.join(env.root, "Design review.md"), "What we said.\n");
    expect(await tie()).toMatchObject({ state: "here", event: { start: "2026-12-08T09:00:00Z" } });

    await calendar(ics("20261209T130000"));
    const before = snapshot(env.root);
    /* Reading the calendars again and asking how the event stands write nothing. */
    await post("/api/calendars/read", {});
    expect(await tie()).toMatchObject({ state: "here", event: { start: "2026-12-09T13:00:00Z", end: "2026-12-09T14:00:00Z" } });
    expect(snapshot(env.root)).toEqual(before);

    const read = await get("/__board/get?name=Design%20review&kind=note");
    const res = await post("/__board/event/kept", { name: "Design review", base: read.base });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ changed: true, event: { start: "2026-12-09T14:00+01:00", end: "2026-12-09T15:00+01:00" } });
    const text = readText(env.root, "Design review.md");
    expect(text).toContain("start: 2026-12-09T14:00+01:00\nend: 2026-12-09T15:00+01:00\nwhere: Room 4\nfrom: Work\n");
    expect(text.endsWith("---\nWhat we said.\n")).toBe(true);

    /* Taken again: they agree, and nothing is written. */
    const now = await get("/__board/get?name=Design%20review&kind=note");
    const same = await post("/__board/event/kept", { name: "Design review", base: now.base });
    expect(same.body.changed).toBe(false);
    expect((await get("/__board/get?name=Design%20review&kind=note")).base).toBe(now.base);
  });

  it("refuses a stale base with a 409 and the text that won, and writes nothing", async () => {
    await post("/__board/event/keep", { calendar: await calendar(ics("20261208T090000")), uid: "review@work" });
    const read = await get("/__board/get?name=Design%20review&kind=note");
    fs.appendFileSync(path.join(env.root, "Design review.md"), "Somebody else's line.\n");
    await calendar(ics("20261209T130000"));
    const before = snapshot(env.root);
    const res = await post("/__board/event/kept", { name: "Design review", base: read.base });
    expect(res.status).toBe(409);
    expect(res.body.text).toContain("Somebody else's line.");
    expect(snapshot(env.root)).toEqual(before);
    expect((await post("/__board/event/kept", { name: "Design review" })).status).toBe(400);
  });

  it("writes LF with no mark over a CRLF file with one, as every writer does (#649), its other bytes kept", async () => {
    await calendar(ics("20261209T130000"));
    fs.writeFileSync(
      path.join(env.root, "Review.md"),
      "﻿---\r\nkind: event\r\nstart: 2026-12-08T10:00+01:00\r\nfrom: Work\r\nuid: review@work\r\n---\r\nNotes.\r\n",
    );
    const read = await get("/__board/get?name=Review&kind=note");
    expect((await post("/__board/event/kept", { name: "Review", base: read.base })).status).toBe(200);
    expect(readText(env.root, "Review.md")).toContain(
      "kind: event\nstart: 2026-12-09T14:00+01:00\nfrom: Work\nuid: review@work\nend: 2026-12-09T15:00+01:00\n---\nNotes.\n",
    );
  });
});

describe("when the outside event is gone, or its calendar is not added here", () => {
  it("keeps the file, says gone, and refuses the offer in words", async () => {
    await post("/__board/event/keep", { calendar: await calendar(ics("20261208T090000")), uid: "review@work" });
    await calendar(ics(null));
    const before = snapshot(env.root);
    expect(await tie()).toEqual({ from: "Work", uid: "review@work", state: "gone" });
    const read = await get("/__board/get?name=Design%20review&kind=note");
    const res = await post("/__board/event/kept", { name: "Design review", base: read.base });
    expect([res.status, res.body.code]).toEqual([404, "gone"]);
    expect(snapshot(env.root)).toEqual(before);
  });

  it("reads a kept file on a machine with no such calendar as a plain event, with no error", async () => {
    fs.writeFileSync(
      path.join(env.root, "Review.md"),
      "---\nkind: event\nstart: 2026-12-08T10:00+01:00\nfrom: Work\nuid: review@work\n---\n",
    );
    expect(await tie()).toEqual({ from: "Work", uid: "review@work", state: "absent" });
    expect((await get("/__board/list")).events.Review).toMatchObject({ start: "2026-12-08T10:00+01:00" });
    const read = await get("/__board/get?name=Review&kind=note");
    expect((await post("/__board/event/kept", { name: "Review", base: read.base })).body.code).toBe("absent");
  });

  it("answers ties with no vault open, and refuses a body that is not pairs", async () => {
    const none = new Session(env.home, null, "test");
    const bare = createApp({ session: none, token: "t", page: null });
    const res = await bare.request("http://127.0.0.1/api/calendars/kept", {
      method: "POST",
      headers,
      body: JSON.stringify({ kept: [{ from: "Work", uid: "x" }] }),
    });
    expect(res.status).toBe(200);
    expect((await post("/api/calendars/kept", { kept: "no" })).status).toBe(400);
    expect((await post("/api/calendars/kept", { kept: [{ from: 1 }] })).status).toBe(400);
  });
});

describe("MCP", () => {
  it("event_keep keeps an outside event by its calendar's name, and event_list shows one entry for the two", async () => {
    await calendar(ics("20261208T090000"));
    const c = await connect();
    const listed = await call(c, "event_list", { since: "2026-12-08", until: "2026-12-08" });
    expect(listed.data.outside).toContainEqual(expect.objectContaining({ calendar: "Work", uid: "review@work" }));

    const kept = await call(c, "event_keep", { calendar: "Work", uid: "review@work" });
    expect(kept.data).toMatchObject({ name: "Design review", made: true });
    const after = await call(c, "event_list", { since: "2026-12-08", until: "2026-12-08" });
    expect(after.data.outside.some((o: any) => o.uid === "review@work")).toBe(false);
    expect(after.data.events).toContainEqual(
      expect.objectContaining({
        name: "Design review",
        kept: { calendar: "Work", uid: "review@work", state: "same", now: null },
      }),
    );
    expect((await call(c, "event_keep", { calendar: "Home", uid: "review@work" })).error).toContain("calendar_list");
  });

  it("event_list says moved with the new time; event_follow takes it, and a stale base is refused", async () => {
    await calendar(ics("20261208T090000"));
    const c = await connect();
    await call(c, "event_keep", { calendar: "Work", uid: "review@work" });
    await calendar(ics("20261209T130000"));
    const before = snapshot(env.root);
    const listed = await call(c, "event_list", { since: "2026-12-01", until: "2026-12-31" });
    expect(listed.data.events.find((e: any) => e.name === "Design review").kept).toEqual({
      calendar: "Work",
      uid: "review@work",
      state: "moved",
      now: { start: "2026-12-09T13:00:00Z", end: "2026-12-09T14:00:00Z" },
    });
    expect(listed.data.outside.some((o: any) => o.uid === "review@work")).toBe(false);
    expect(snapshot(env.root)).toEqual(before);

    const stale = await call(c, "event_follow", { name: "Design review", base: "0".repeat(40) });
    expect(stale.error).toContain("the file changed underneath this edit");
    expect(snapshot(env.root)).toEqual(before);
    const done = await call(c, "event_follow", { name: "Design review" });
    expect(done.data).toMatchObject({ changed: true, event: { start: "2026-12-09T14:00+01:00" } });
  });

  it("calendar_range and /__board/calendar draw the kept file and its event as one row, moved to its time now", async () => {
    await post("/__board/event/keep", { calendar: await calendar(ics("20261208T090000")), uid: "review@work" });
    await calendar(ics("20261209T130000"));
    const before = snapshot(env.root);
    const week = await get("/__board/calendar?range=week&date=2026-12-09");
    const events = week.days.flatMap((d: any) => d.events);
    expect(events.filter((e: any) => e.title === "Design review")).toEqual([
      expect.objectContaining({
        name: "Design review",
        kept: { state: "moved", calendar: "Work", now: { start: "2026-12-09T13:00:00Z", end: "2026-12-09T14:00:00Z" } },
      }),
    ]);
    expect(events.find((e: any) => e.name === "Design review").first).toBe("2026-12-09");
    const c = await connect();
    const range = await call(c, "calendar_range", { range: "week", date: "2026-12-09" });
    const listed = range.data.days.flatMap((d: any) => d.events).filter((e: any) => e.title === "Design review");
    expect(listed).toEqual([
      expect.objectContaining({ name: "Design review", from: "vault", kept: expect.objectContaining({ state: "moved" }) }),
    ]);
    expect(snapshot(env.root)).toEqual(before);
  });
});

describe("opening a vault", () => {
  it("writes no byte of it, kept events whose calendar is there, gone or not added included", async () => {
    await calendar(ics("20261209T130000"));
    fs.writeFileSync(
      path.join(env.root, "a.md"),
      "---\nkind: event\nstart: 2026-12-08T10:00+01:00\nfrom: Work\nuid: review@work\n---\n",
    );
    fs.writeFileSync(path.join(env.root, "b.md"), "---\nkind: event\nstart: 2026-12-08\nfrom: Work\nuid: gone@work\n---\n");
    fs.writeFileSync(path.join(env.root, "c.md"), "---\nkind: event\nstart: 2026-12-08\nfrom: Home\nuid: x\n---\n");
    const before = snapshot(env.root);
    await get("/__board/list");
    await post("/api/calendars/kept", {
      kept: [
        { from: "Work", uid: "review@work" },
        { from: "Work", uid: "gone@work" },
        { from: "Home", uid: "x" },
      ],
    });
    const c = await connect();
    await call(c, "event_list", { since: "2026-12-01", until: "2026-12-31" });
    expect(snapshot(env.root)).toEqual(before);
  });
});
