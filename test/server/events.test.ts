/**
 * The event's file (#735): `kind: event`, a place, all day and across days — through the routes, the
 * index and the MCP tools, on a real vault.
 *
 * The rules are `src/note/event.ts`'s (`test/events.test.ts`); this holds the server to them: a time
 * read in the vault's zone, one event across days in the index and in a route's answer, the same
 * bytes from an agent and from the page, a stale write refused, and nothing written by opening.
 */
import "./sqlite-shim";
import fs from "node:fs";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { blankEventText } from "../../src/board/useBoard";
import { CAL_KINDS, itemsOf } from "../../src/calendar/model";
import { currentZone, setZone } from "../../src/note/zone";
import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { inProcess } from "../../server/mcp/backend";
import { buildMcp } from "../../server/mcp/server";
import { makeEnv, readText, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let session: Session;
let app: ReturnType<typeof createApp>;
let clients: Client[] = [];
let zoneWas: string;

beforeEach(async () => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  app = createApp({ session, token: "t", page: null });
  zoneWas = currentZone();
  /* The vault's zone is not the machine's: a time with no offset is read in Tokyo's. */
  await setting({ "dag:time-zone": "Asia/Tokyo" });
});
afterEach(async () => {
  /* `isolate: false`: the page's zone is a global the next file reads. */
  setZone(zoneWas === Intl.DateTimeFormat().resolvedOptions().timeZone ? null : zoneWas);
  for (const c of clients) await c.close();
  clients = [];
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
const get = async (at: string) => (await app.request(url(at), { headers })).json() as Promise<any>;
const post = async (at: string, body: unknown) => {
  const res = await app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
};
function setting(settings: Record<string, unknown>) {
  return app.request(url("/api/settings"), { method: "PUT", headers, body: JSON.stringify({ settings }) });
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

describe("an event across days", () => {
  it("is one event in the index and in a route's answer, drawn on three days", async () => {
    write(env.root, "Offsite.md", "---\nkind: event\nstart: 2026-12-02\nend: 2026-12-04\nwhere: Fez\n---\nAgenda.\n");
    const list = await get("/__board/list");
    expect(list.events).toEqual({ Offsite: { start: "2026-12-02", end: "2026-12-04", where: "Fez" } });

    const c = await connect();
    const listed = (await call(c, "event_list", { since: "2026-12-01", until: "2026-12-31" })).data;
    expect(listed.events).toHaveLength(1);
    expect(listed.events[0]).toMatchObject({
      name: "Offsite",
      start: "2026-12-02",
      end: "2026-12-04",
      all_day: true,
      where: "Fez",
    });

    /* Wednesday, Thursday and Friday: one item that spans them. */
    const items = itemsOf(list, new Set(CAL_KINDS), "2026-11-30", "2026-12-06");
    expect(items.map((i) => [i.name, i.first, i.last])).toEqual([["Offsite", "2026-12-02", "2026-12-04"]]);
  });

  it("a timed event with no end is drawn for an hour, and one with a date and no time all day", async () => {
    write(env.root, "Call.md", "---\nkind: event\nstart: 2026-12-02T09:00+09:00\n---\n");
    write(env.root, "Holiday.md", "---\nkind: event\nstart: 2026-12-03\n---\n");
    setZone("Asia/Tokyo");
    const list = await get("/__board/list");
    const items = itemsOf(list, new Set(CAL_KINDS), "2026-11-30", "2026-12-06");
    const call = items.find((i) => i.name === "Call")!;
    expect(call.allDay).toBe(false);
    expect(call.at!.end - call.at!.start).toBe(3_600_000);
    const holiday = items.find((i) => i.name === "Holiday")!;
    expect([holiday.allDay, holiday.first, holiday.last]).toEqual([true, "2026-12-03", "2026-12-03"]);
  });
});

describe("POST /__board/event", () => {
  it("makes a plain note an event, writing `kind: event` with a time in the vault's zone", async () => {
    write(env.root, "Plan.md", "---\ntitle: Plan\n---\nBody.\n");
    const res = await post("/__board/event", { name: "Plan", start: "2026-10-03T09:00", end: "2026-10-03 10:30" });
    expect(res.status).toBe(200);
    expect(res.body.event).toEqual({ start: "2026-10-03T09:00+09:00", end: "2026-10-03T10:30+09:00" });
    expect(readText(env.root, "Plan.md")).toBe(
      "---\ntitle: Plan\nkind: event\nstart: 2026-10-03T09:00+09:00\nend: 2026-10-03T10:30+09:00\n---\nBody.\n",
    );
  });

  it("sets and takes out a place, and refuses one on a note that is no event", async () => {
    write(env.root, "Dentist.md", "---\nkind: event\nstart: 2026-12-04\n---\n");
    write(env.root, "Plain.md", "---\ntitle: Plain\n---\n");
    let res = await post("/__board/event", { name: "Dentist", where: "  https://meet.example.com/x  " });
    expect(res.body.event).toEqual({ start: "2026-12-04", where: "https://meet.example.com/x" });
    expect(readText(env.root, "Dentist.md")).toBe(
      "---\nkind: event\nstart: 2026-12-04\nwhere: https://meet.example.com/x\n---\n",
    );
    res = await post("/__board/event", { name: "Dentist", where: null });
    expect(readText(env.root, "Dentist.md")).toBe("---\nkind: event\nstart: 2026-12-04\n---\n");
    res = await post("/__board/event", { name: "Plain", where: "Home" });
    expect(res.status).toBe(400);
    expect(readText(env.root, "Plain.md")).toBe("---\ntitle: Plain\n---\n");
  });

  it("makes an event a note again, its kind line with its times", async () => {
    write(env.root, "Trip.md", "---\ntitle: Trip\nkind: event\nstart: 2026-12-02\nend: 2026-12-04\nwhere: Fez\n---\n");
    const res = await post("/__board/event", { name: "Trip", start: null, end: null });
    expect(res.body.event).toBeNull();
    expect(readText(env.root, "Trip.md")).toBe("---\ntitle: Trip\nwhere: Fez\n---\n");
  });

  it("moves an event written before `kind: event` without giving it one", async () => {
    write(env.root, "Old.md", "---\nstart: 2026-12-02\n---\n");
    await post("/__board/event", { name: "Old", start: "2026-12-03" });
    expect(readText(env.root, "Old.md")).toBe("---\nstart: 2026-12-03\n---\n");
  });

  it("refuses a task, and leaves it as it was", async () => {
    write(env.root, "Ship.md", "---\nkind: task\nstate: todo\n---\n");
    const res = await post("/__board/event", { name: "Ship", start: "2026-12-03", where: "Home" });
    expect(res.status).toBe(400);
    expect(readText(env.root, "Ship.md")).toBe("---\nkind: task\nstate: todo\n---\n");
  });
});

describe("a stale write", () => {
  it("is a 409 with the text that replaced it, and the file keeps the other writer's", async () => {
    write(env.root, "Dentist.md", "---\nkind: event\nstart: 2026-12-04\n---\n");
    const read = (await env.vault.read("Dentist", "note"))!;
    await post("/__board/event", { name: "Dentist", where: "Rabat" });
    const res = await post("/__board/put?name=Dentist&kind=note", {
      text: "---\nkind: event\nstart: 2026-12-05\n---\n",
      base: read.base,
    });
    expect(res.status).toBe(409);
    expect(res.body.text).toBe("---\nkind: event\nstart: 2026-12-04\nwhere: Rabat\n---\n");
    expect(readText(env.root, "Dentist.md")).toBe(res.body.text);
  });
});

describe("an event made through MCP and one made on the page", () => {
  /** The page's New event: its text, through the route the page posts it to. */
  const onThePage = async (name: string, text: string) => {
    const made = await post("/__board/create", { name, text, kind: "note" });
    expect(made.status).toBe(200);
    return file(made.body.name);
  };
  /** A made file's bytes, but for its id: `/create` gives every document its own, by design. */
  const file = (name: string) => readText(env.root, `${name}.md`).replace(/^id: [0-9a-z]{10}\n/m, "");

  it("are the same bytes, timed with an end and a place", async () => {
    const c = await connect();
    const agent = (
      await call(c, "event_create", {
        title: "Dentist",
        start: "2026-12-04T16:30",
        end: "2026-12-04T17:15",
        where: "12 Rue Tarik Ibn Ziad",
      })
    ).data;
    const byAgent = file(agent.name);
    fs.rmSync(path.join(env.root, `${agent.name}.md`));
    /* The page writes the times it shows, with the offset it keeps: Tokyo's. */
    const byPage = await onThePage(
      "dentist",
      blankEventText("2026-12-04T16:30+09:00", "2026-12-04T17:15+09:00", "Dentist", "", "12 Rue Tarik Ibn Ziad"),
    );
    expect(byAgent).toBe(byPage);
    expect(byAgent).toBe(
      "---\nkind: event\nstart: 2026-12-04T16:30+09:00\nend: 2026-12-04T17:15+09:00\nwhere: 12 Rue Tarik Ibn Ziad\n---\n",
    );
  });

  it("are the same bytes with a time and no end: an hour, in the vault's zone", async () => {
    const c = await connect();
    const agent = (await call(c, "event_create", { title: "Standup", start: "2026-12-04T09:00" })).data;
    expect(agent.event).toEqual({ start: "2026-12-04T09:00+09:00", end: "2026-12-04T10:00+09:00" });
    const byAgent = file(agent.name);
    fs.rmSync(path.join(env.root, `${agent.name}.md`));
    setZone("Asia/Tokyo");
    const byPage = await onThePage("standup", blankEventText("2026-12-04T09:00+09:00", undefined, "Standup"));
    expect(byAgent).toBe(byPage);
  });

  it("are the same bytes all day, with a description under it", async () => {
    const c = await connect();
    const agent = (await call(c, "event_create", { title: "Holiday", start: "2026-12-24", end: "2026-12-26" })).data;
    await call(c, "note_write", { name: agent.name, text: `${readText(env.root, `${agent.name}.md`)}Away.\n` });
    const byAgent = file(agent.name);
    fs.rmSync(path.join(env.root, `${agent.name}.md`));
    const byPage = await onThePage("holiday", blankEventText("2026-12-24", "2026-12-26", "Holiday", "Away.\n"));
    expect(byAgent).toBe(byPage);
    expect(byAgent).toBe("---\nkind: event\nstart: 2026-12-24\nend: 2026-12-26\n---\nAway.\n");
  });
});

describe("MCP", () => {
  it("event_set says where an event is, and `none` takes it out", async () => {
    write(env.root, "Dentist.md", "---\nkind: event\nstart: 2026-12-04\n---\n");
    const c = await connect();
    expect((await call(c, "event_set", { name: "Dentist", where: "Rabat" })).data.event).toEqual({
      start: "2026-12-04",
      where: "Rabat",
    });
    expect((await call(c, "event_set", { name: "Dentist", where: "none" })).data.event).toEqual({ start: "2026-12-04" });
    expect(readText(env.root, "Dentist.md")).toBe("---\nkind: event\nstart: 2026-12-04\n---\n");
  });

  it("event_create refuses an end in the other form, and writes nothing", async () => {
    const c = await connect();
    const got = await call(c, "event_create", { title: "Odd", start: "2026-12-04", end: "2026-12-04T10:00" });
    expect(got.error).toMatch(/send `end` in `start`'s form/);
    expect(fs.existsSync(path.join(env.root, "Odd.md"))).toBe(false);
  });
});

describe("opening a vault", () => {
  it("writes no byte of it, events of every shape included", async () => {
    write(env.root, "a.md", "---\nkind: event\nstart: 2026-12-02\nend: 2026-12-04\n---\n");
    write(env.root, "b.md", "﻿---\r\nkind: event\r\nstart: 2026-12-02T09:00\r\nwhere: Home\r\n---\r\n");
    write(env.root, "c.md", "---\nstart: 2026-12-02\n---\n");
    write(env.root, "d.md", "---\nkind: event\n---\n");
    const before = snapshot(env.root);
    await get("/__board/list");
    const c = await connect();
    await call(c, "event_list");
    expect(snapshot(env.root)).toEqual(before);
  });
});

/* -- an event that repeats (#736) ---------------------------------------------------------------- */

const REVIEW =
  "---\ntitle: Weekly review\nkind: event\nstart: 2026-12-04T17:30+09:00\nend: 2026-12-04T18:00+09:00\nwhere: Room 4\nrepeat: weekly\nuntil: 2027-03-26\nskip: [2026-12-25]\n---\nAgenda.\n";

describe("an event that repeats", () => {
  it("is one file in the listing, drawn on every Friday of a month", async () => {
    write(env.root, "Review.md", REVIEW);
    const list = await get("/__board/list");
    expect(list.events.Review).toEqual({
      start: "2026-12-04T17:30+09:00",
      end: "2026-12-04T18:00+09:00",
      where: "Room 4",
      repeat: "weekly",
      until: "2027-03-26",
      skip: ["2026-12-25"],
    });
    setZone("Asia/Tokyo");
    const items = itemsOf(list, new Set(CAL_KINDS), "2027-01-01", "2027-01-31");
    expect(items.map((i) => [i.name, i.first, i.occurrence])).toEqual(
      ["01", "08", "15", "22", "29"].map((d) => ["Review", `2027-01-${d}`, `2027-01-${d}`]),
    );
    /* `skip:` and `until:`: no 25 December, and nothing after 26 March. */
    expect(itemsOf(list, new Set(CAL_KINDS), "2026-12-21", "2026-12-27")).toEqual([]);
    expect(itemsOf(list, new Set(CAL_KINDS), "2027-03-27", "2027-04-30")).toEqual([]);
    expect(itemsOf(list, new Set(CAL_KINDS), "2027-03-26", "2027-03-26")).toHaveLength(1);
  });

  it("is written by the event route, and its lines are checked", async () => {
    write(env.root, "Call.md", "---\nkind: event\nstart: 2026-12-04T09:00+09:00\n---\n");
    let res = await post("/__board/event", { name: "Call", repeat: " Every 2 Weeks ", until: "2027-06-30" });
    expect(res.status).toBe(200);
    expect(readText(env.root, "Call.md")).toBe(
      "---\nkind: event\nstart: 2026-12-04T09:00+09:00\nrepeat: every 2 weeks\nuntil: 2027-06-30\n---\n",
    );
    res = await post("/__board/event", { name: "Call", repeat: "every other Tuesday" });
    expect(res.status).toBe(400);
    res = await post("/__board/event", { name: "Call", skip: ["soon"] });
    expect(res.status).toBe(400);
    res = await post("/__board/event", { name: "Call", repeat: null });
    expect(readText(env.root, "Call.md")).toBe("---\nkind: event\nstart: 2026-12-04T09:00+09:00\n---\n");
    /* An `until:` on an event that does not repeat would be a line nobody reads. */
    res = await post("/__board/event", { name: "Call", until: "2027-06-30" });
    expect(res.status).toBe(400);
    expect(readText(env.root, "Call.md")).toBe("---\nkind: event\nstart: 2026-12-04T09:00+09:00\n---\n");
  });

  it("*all* moves the one file, and every occurrence follows", async () => {
    write(env.root, "Review.md", REVIEW);
    const res = await post("/__board/event", { name: "Review", start: "2026-12-04T18:30", end: "2026-12-04T19:00" });
    expect(res.status).toBe(200);
    setZone("Asia/Tokyo");
    const list = await get("/__board/list");
    const items = itemsOf(list, new Set(CAL_KINDS), "2027-01-01", "2027-01-31");
    expect(items).toHaveLength(5);
    for (const i of items) expect(i.event!.start.slice(10)).toBe("T18:30+09:00");
  });

  it("refuses an `until` before the series starts, through the route and MCP, writing nothing", async () => {
    write(env.root, "Review.md", REVIEW);
    const before = snapshot(env.root);
    const res = await post("/__board/event", { name: "Review", until: "2026-11-01" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/is before the series starts, `2026-12-04`/);
    expect(snapshot(env.root)).toEqual(before);
    /* Moving the start past the stop is the same series on no day: refused too. */
    const moved = await post("/__board/event", { name: "Review", start: "2027-04-02T09:00" });
    expect(moved.status).toBe(400);
    expect(snapshot(env.root)).toEqual(before);

    const c = await connect();
    const refused = await call(c, "event_set", { name: "Review", scope: "all", until: "2026-11-01" });
    expect(refused.error).toMatch(/is before the series starts/);

    const made = await call(c, "event_create", {
      title: "Doomed",
      start: "2026-12-07T09:00",
      repeat: "weekly",
      until: "2026-11-01",
    });
    expect(made.error).toMatch(/is before the series starts/);
    expect(fs.existsSync(path.join(env.root, "Doomed.md"))).toBe(false);
    expect(snapshot(env.root)).toEqual(before);

    /* The day it starts is the first last day it may stop on. */
    const same = await post("/__board/event", { name: "Review", until: "2026-12-04" });
    expect(same.status).toBe(200);
  });
});

describe("POST /__board/event/occurrence: *this one*", () => {
  it("makes a second file and adds the date to the series' `skip:`; the others do not move", async () => {
    write(env.root, "Review.md", REVIEW);
    const res = await post("/__board/event/occurrence", {
      name: "Review",
      date: "2027-01-08",
      start: "2027-01-09T10:00",
      end: "2027-01-09T10:30",
    });
    expect(res.status).toBe(200);
    expect(res.body.copy).toBe("Weekly review 2027-01-08");
    expect(readText(env.root, "Review.md")).toBe(REVIEW.replace("skip: [2026-12-25]", "skip: [2026-12-25, 2027-01-08]"));
    expect(readText(env.root, "Weekly review 2027-01-08.md").replace(/^id: [0-9a-z]{10}\n/m, "")).toBe(
      "---\ntitle: Weekly review\nkind: event\nstart: 2027-01-09T10:00+09:00\nend: 2027-01-09T10:30+09:00\nwhere: Room 4\n---\nAgenda.\n",
    );
    setZone("Asia/Tokyo");
    const items = itemsOf(await get("/__board/list"), new Set(CAL_KINDS), "2027-01-01", "2027-01-31");
    expect(items.map((i) => [i.name, i.first])).toEqual([
      ["Review", "2027-01-01"],
      ["Weekly review 2027-01-08", "2027-01-09"],
      ["Review", "2027-01-15"],
      ["Review", "2027-01-22"],
      ["Review", "2027-01-29"],
    ]);
  });

  it("keeps the occurrence's length when only a start is sent, and its own times when none is", async () => {
    write(env.root, "Review.md", REVIEW);
    let res = await post("/__board/event/occurrence", { name: "Review", date: "2027-01-15", start: "2027-01-15T20:00" });
    expect(res.body.occurrence).toMatchObject({ start: "2027-01-15T20:00+09:00", end: "2027-01-15T20:30+09:00" });
    res = await post("/__board/event/occurrence", { name: "Review", date: "2027-01-22", where: "Online" });
    expect(res.body.occurrence).toEqual({ start: "2027-01-22T17:30+09:00", end: "2027-01-22T18:00+09:00", where: "Online" });
  });

  it("refuses a date the series does not fall on, and a stale base, writing nothing", async () => {
    write(env.root, "Review.md", REVIEW);
    write(env.root, "Plain.md", "---\nkind: event\nstart: 2026-12-04\n---\n");
    const before = snapshot(env.root);
    for (const body of [
      { name: "Review", date: "2027-01-09" },
      { name: "Review", date: "2026-12-25" },
      { name: "Review", date: "2027-04-02" },
      { name: "Plain", date: "2026-12-04" },
    ])
      expect((await post("/__board/event/occurrence", body)).status).toBe(400);
    const stale = await post("/__board/event/occurrence", { name: "Review", date: "2027-01-08", base: "0".repeat(40) });
    expect(stale.status).toBe(409);
    expect(stale.body.text).toBe(REVIEW);
    expect(snapshot(env.root)).toEqual(before);
  });

  it("takes the new file back when the series' write is refused, and says so", async () => {
    write(env.root, "Review.md", REVIEW);
    const before = snapshot(env.root);
    /* Another writer gets in between the two writes. */
    const write0 = env.vault.write.bind(env.vault);
    env.vault.write = async (name, kind, text, base) => {
      if (name === "Review") throw new (await import("../../server/vault")).Conflict("x".repeat(40), "---\n---\n");
      return write0(name, kind, text, base);
    };
    try {
      const res = await post("/__board/event/occurrence", { name: "Review", date: "2027-01-08", start: "2027-01-09T10:00" });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/nothing was written/);
    } finally {
      env.vault.write = write0;
    }
    expect(snapshot(env.root)).toEqual(before);
  });

  it("reads a series written with CRLF and a mark, and writes it as the store writes every file", async () => {
    write(env.root, "Review.md", `\uFEFF${REVIEW.replace(/\n/g, "\r\n")}`);
    const res = await post("/__board/event/occurrence", { name: "Review", date: "2027-01-08", start: "2027-01-09T10:00" });
    expect(res.status).toBe(200);
    /* LF and no mark (#649), and every other byte as it was. */
    expect(readText(env.root, "Review.md")).toBe(REVIEW.replace("skip: [2026-12-25]", "skip: [2026-12-25, 2027-01-08]"));
  });
});

describe("MCP and a series", () => {
  it("event_set asks `scope` of a series, and answers *this one* and *all*", async () => {
    write(env.root, "Review.md", REVIEW);
    const c = await connect();
    expect((await call(c, "event_set", { name: "Review", start: "2027-01-09T10:00" })).error).toMatch(/scope: "this"/);
    expect((await call(c, "event_set", { name: "Review", scope: "this", start: "2027-01-09T10:00" })).error).toMatch(/date/);
    const one = (await call(c, "event_set", { name: "Review", scope: "this", date: "2027-01-08", start: "2027-01-09T10:00" }))
      .data;
    expect(one.copy).toBe("Weekly review 2027-01-08");
    expect(one.event.skip).toEqual(["2026-12-25", "2027-01-08"]);
    const all = (await call(c, "event_set", { name: "Review", scope: "all", until: "2027-02-26" })).data;
    expect(all.event.until).toBe("2027-02-26");
    /* An event that does not repeat needs no scope, and refuses *this one*. */
    write(env.root, "Once.md", "---\nkind: event\nstart: 2026-12-04\n---\n");
    expect((await call(c, "event_set", { name: "Once", start: "2026-12-05" })).data.event).toEqual({ start: "2026-12-05" });
    expect((await call(c, "event_set", { name: "Once", scope: "this", date: "2026-12-05", start: "2026-12-06" })).error).toMatch(
      /does not repeat/,
    );
  });

  it("event_create makes a series, and event_list lists it once with its occurrences in a range", async () => {
    const c = await connect();
    const made = (
      await call(c, "event_create", { title: "Standup", start: "2016-12-05T09:00", end: "2016-12-05T09:15", repeat: "weekdays" })
    ).data;
    expect(made.event).toMatchObject({ repeat: "weekdays" });
    expect((await call(c, "event_create", { title: "Odd", start: "2026-12-04", repeat: "fortnightly" })).error).toMatch(
      /not a repeat/,
    );
    /* Ten years on, one week: five weekdays, without walking the ten years to them. */
    const listed = (await call(c, "event_list", { since: "2026-12-07", until: "2026-12-13" })).data;
    expect(listed.events).toHaveLength(1);
    expect(listed.events[0].repeat).toEqual({ rule: "weekdays", until: null, skip: [] });
    expect(listed.events[0].occurrences.map((o: { date: string }) => o.date)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
    expect(listed.events[0].occurrences[0]).toEqual({
      date: "2026-12-07",
      start: "2026-12-07T09:00+09:00",
      end: "2026-12-07T09:15+09:00",
    });
    /* A series that has ended is not in a range after it. */
    await call(c, "event_set", { name: made.name, scope: "all", until: "2020-01-01" });
    expect((await call(c, "event_list", { since: "2026-12-07" })).data.events).toEqual([]);
  });

  it("opening a vault with a series writes no byte of it", async () => {
    write(env.root, "Review.md", REVIEW);
    write(env.root, "b.md", "---\nkind: event\nstart: 2026-12-02\nrepeat: sometimes\nskip: soon\n---\n");
    const before = snapshot(env.root);
    await get("/__board/list");
    await call(await connect(), "event_list", { since: "2026-12-01", until: "2027-12-31" });
    expect(snapshot(env.root)).toEqual(before);
  });
});
