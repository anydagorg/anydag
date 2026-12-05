/**
 * What a day, a week or a month holds, over the route and the MCP tool (#740): `GET /__board/calendar`
 * answers from the index in the vault's time zone, takes *Weeks start on* as a parameter and the
 * person's when none is sent, adds the other calendars' events, and writes nothing — and
 * `calendar_range` says the same to an agent.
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
import { writePrefs } from "../../server/routes/prefs";
import { todayIn } from "../../src/note/plan";
import { weekHolding } from "../../src/note/week";
import { makeEnv, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let session: Session;
let app: ReturnType<typeof createApp>;
let clients: Client[] = [];

beforeEach(() => {
  env = makeEnv();
  session = new Session(env.home, env.vault, "test");
  app = createApp({ session, token: "t", page: null });
  /* Today in UTC, so the test and the server agree on it. */
  writePrefs(session, "app", { "dag:time-zone": "UTC" });
});
afterEach(async () => {
  for (const c of clients) await c.close();
  clients = [];
  await env.cleanup();
  sweepTemps();
});

const headers = { "x-anydag-token": "t", host: "127.0.0.1" };
const get = (at: string) => app.request(`http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`, { headers });
const ok = async (res: Response | Promise<Response>) => {
  const r = await res;
  expect(r.status, await r.clone().text()).toBe(200);
  return r.json() as Promise<any>;
};

/** Every file under the vault, with its bytes: what "writes nothing" is held to. */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = path.join(dir, e.name);
      if (e.isDirectory()) walk(at);
      else out[path.relative(root, at)] = fs.readFileSync(at, "base64");
    }
  };
  walk(root);
  return out;
}

/** 2031-03-11 is a Tuesday: 2031-W11 is Monday 10 to Sunday 16 March with Monday weeks. */
function fill(): void {
  write(env.root, "ship.md", "---\nkind: task\nnumber: 1\nstate: todo\nweek: 2031-W11\n---\n");
  write(env.root, "pick.md", "---\nkind: task\nnumber: 2\nstate: todo\nweek: 2031-W11\nday: 2031-03-13\n---\n");
  write(env.root, "pay.md", "---\ntitle: Pay the rent\nkind: task\nnumber: 3\nstate: todo\ndue: 2031-03-11\n---\n");
  write(env.root, "waiting.md", "---\nkind: task\nnumber: 4\nstate: todo\n---\n");
  write(
    env.root,
    "launch.md",
    "---\ntitle: Launch\nkind: project\nstate: active\ntarget: 2031-03-28\nmilestones:\n  - Beta closes, 2031-03-12\n  - Press, 2031-03-19\n---\nThe goal.\n",
  );
  write(env.root, "review.md", "---\nkind: event\nstart: 2031-03-03T17:30Z\nend: 2031-03-03T18:00Z\nrepeat: weekly\n---\n");
  write(env.root, "trip.md", "---\nkind: event\nstart: 2031-03-14\nend: 2031-03-15\n---\n");
}

describe("GET /__board/calendar", () => {
  it("answers a week: marks, events, picks, the side and next week", async () => {
    fill();
    const got = await ok(get("/__board/calendar?range=week&date=2031-03-12&weekStart=1"));
    expect([got.range, got.first, got.last, got.weekStart, got.zone]).toEqual(["week", "2031-03-10", "2031-03-16", 1, "UTC"]);
    const day = (d: string) => got.days.find((x: any) => x.day === d);
    expect(day("2031-03-11").marks).toEqual([
      expect.objectContaining({ kind: "deadline", name: "pay", title: "Pay the rent", due: "2031-03-11" }),
    ]);
    expect(day("2031-03-12").marks).toEqual([
      expect.objectContaining({ kind: "milestone", name: "launch", title: "Launch", milestone: "Beta closes" }),
    ]);
    expect(day("2031-03-14").marks.map((m: any) => [m.kind, m.name, m.first, m.last])).toEqual([
      ["event", "trip", "2031-03-14", "2031-03-15"],
    ]);
    expect(day("2031-03-10").events.map((e: any) => [e.name, e.occurrence])).toEqual([["review", "2031-03-10"]]);
    expect(day("2031-03-13").tasks.map((t: any) => t.name)).toEqual(["pick"]);
    expect(got.week.week).toBe("2031-W11");
    expect(got.week.noDay.map((t: any) => t.name)).toEqual(["ship"]);
    expect([got.week.planned, got.week.done, got.week.waiting]).toEqual([2, 0, 2]);
    expect(got.next.week).toBe("2031-W12");
    expect(got.next.marks.map((m: any) => [m.kind, m.milestone])).toEqual([["milestone", "Press"]]);
  });

  it("takes the week's first day as a parameter, and the person's when none is sent", async () => {
    write(env.root, "sunday.md", "---\nkind: event\nstart: 2031-03-09\n---\n");
    const sunday = await ok(get("/__board/calendar?range=week&date=2031-03-12&weekStart=0"));
    expect([sunday.first, sunday.last]).toEqual(["2031-03-09", "2031-03-15"]);
    expect(sunday.days[0].marks.map((m: any) => m.name)).toEqual(["sunday"]);
    const monday = await ok(get("/__board/calendar?range=week&date=2031-03-12"));
    expect([monday.first, monday.weekStart]).toEqual(["2031-03-10", 1]);
    writePrefs(session, "app", { "dag:time-zone": "UTC", "dag:week-start": "0" });
    expect((await ok(get("/__board/calendar?range=week&date=2031-03-12"))).first).toBe("2031-03-09");
  });

  it("answers a month with no picked task on any day, and a count on each week", async () => {
    fill();
    const got = await ok(get("/__board/calendar?range=month&date=2031-03-20&weekStart=1"));
    /* 31 March 2031 is a Monday: the grid is six whole weeks. */
    expect([got.first, got.last, got.days.length]).toEqual(["2031-02-24", "2031-04-06", 42]);
    expect(got.days.flatMap((d: any) => d.tasks)).toEqual([]);
    expect(got.week).toBeUndefined();
    expect(got.weeks.map((w: any) => [w.week, w.when, w.planned])).toEqual([
      ["2031-W09", "coming", 0],
      ["2031-W10", "coming", 0],
      ["2031-W11", "coming", 2],
      ["2031-W12", "coming", 0],
      ["2031-W13", "coming", 0],
      ["2031-W14", "coming", 0],
    ]);
  });

  it("counts the notes made on a day, and leads to their list", async () => {
    write(env.root, "one.md", "---\ntitle: One\n---\n");
    write(env.root, "two.md", "---\ntitle: Two\n---\n");
    write(env.root, "three.md", "---\ntitle: Three\n---\n");
    const today = todayIn("UTC");
    const got = await ok(get(`/__board/calendar?range=day&date=${today}`));
    expect(got.days[0].notes).toEqual({
      count: 3,
      list: [
        { name: "one", title: "One" },
        { name: "three", title: "Three" },
        { name: "two", title: "Two" },
      ],
    });
    expect(got.week.week).toBe(weekHolding(today, 1));
  });

  it("adds the other calendars' events, saying which calendar", async () => {
    session.calendars.addFile(
      "Work",
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "UID:standup@work",
        "SUMMARY:Stand-up",
        "DTSTART:20310311T090000Z",
        "DTEND:20310311T091500Z",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    const got = await ok(get("/__board/calendar?range=day&date=2031-03-11"));
    expect(got.days[0].events).toEqual([
      expect.objectContaining({ title: "Stand-up", outside: expect.objectContaining({ calendar: "Work" }) }),
    ]);
  });

  it("reads no file and writes no byte", async () => {
    fill();
    const before = snapshot(env.root);
    await ok(get("/__board/calendar?range=month&date=2031-03-20"));
    await ok(get("/__board/calendar?range=week"));
    expect(snapshot(env.root)).toEqual(before);
  });

  it("refuses a range, a date or a week start that does not read", async () => {
    for (const q of ["range=year", "date=2031-13-01", "date=soon", "weekStart=7", "weekStart=monday"]) {
      const r = await get(`/__board/calendar?${q}`);
      expect(r.status, q).toBe(400);
    }
  });
});

async function connect(): Promise<Client> {
  const server = await buildMcp(inProcess(app, "t"), { readOnly: true });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  clients.push(client);
  return client;
}

async function call(c: Client, args: Record<string, unknown>): Promise<{ data?: any; error?: string }> {
  const res: any = await c.callTool({ name: "calendar_range", arguments: args });
  const text = res.content[0].text as string;
  return res.isError ? { error: text } : { data: JSON.parse(text) };
}

describe("calendar_range", () => {
  it("says what a week holds, read only, in the agent's words", async () => {
    fill();
    const c = await connect();
    const { data } = await call(c, { range: "week", date: "2031-03-12", week_start: 1 });
    expect([data.first, data.last, data.week_start, data.time_zone]).toEqual(["2031-03-10", "2031-03-16", 1, "UTC"]);
    const day = (d: string) => data.days.find((x: any) => x.day === d);
    expect(day("2031-03-11").marks).toEqual([
      {
        kind: "deadline",
        name: "pay",
        title: "Pay the rent",
        first: "2031-03-11",
        last: "2031-03-11",
        number: 3,
        state: "todo",
        due: "2031-03-11",
        overdue: false,
      },
    ]);
    expect(day("2031-03-12").marks).toEqual([
      expect.objectContaining({ kind: "milestone", project: "Launch", milestone: "Beta closes" }),
    ]);
    expect(day("2031-03-10").events).toEqual([
      expect.objectContaining({ name: "review", from: "vault", occurrence: "2031-03-10", all_day: false }),
    ]);
    expect(day("2031-03-13").tasks).toEqual([expect.objectContaining({ name: "pick", number: 2, day: "2031-03-13" })]);
    expect(data.week).toMatchObject({ week: "2031-W11", planned: 2, done: 0, waiting_in_todo: 2 });
    expect(data.week.no_day.map((t: any) => t.name)).toEqual(["ship"]);
    expect(data.next_week).toMatchObject({ week: "2031-W12", tasks: 0 });
  });

  it("says a month's weeks, and refuses a date that does not read", async () => {
    fill();
    const c = await connect();
    const { data } = await call(c, { range: "month", date: "2031-03-20" });
    expect(data.days.flatMap((d: any) => d.tasks)).toEqual([]);
    expect(data.weeks.find((w: any) => w.week === "2031-W11")).toEqual({
      week: "2031-W11",
      first: "2031-03-10",
      last: "2031-03-16",
      when: "coming",
      planned: 2,
      done: null,
    });
    expect((await call(c, { date: "next tuesday" })).error).toMatch(/is not a date/);
  });
});
