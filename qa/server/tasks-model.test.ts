/**
 * J-TASKS — the task state machine (qa/state-machines.md, SM-TASK) driven through the real routes.
 * fast-check generates sequences of valid and invalid person/agent actions; after every step the
 * vault must hold the invariants:
 *  I1 every task number is unique, and a number once given is never given again (also after trash);
 *  I2 no parent chain and no blocked-by chain loops;
 *  I3 a refused action answers 4xx with words and leaves every file byte as it was; nothing is a 5xx;
 *  I4 a task's description line survives every metadata action;
 *  I5 what an action answers is what the listing then says.
 */
import { finding } from "../finding";
import fc from "fast-check";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { STATES } from "../../src/note/task";
import { type Answer, type ListedTask, server, type Server } from "./harness";
import { LIMIT, runs } from "../runs";

let srv: Server | undefined;
afterEach(async () => {
  await srv?.close();
  srv = undefined;
});

const NAMES = ["Tasks/a", "Tasks/b", "Tasks/c", "Tasks/d"];
const name = fc.constantFrom(...NAMES);
const ref = fc.oneof(
  fc.integer({ min: 1, max: 8 }),
  fc.constant(null),
  fc.integer({ min: 1, max: 8 }).map((n) => `#${n}`),
);

const action = fc.oneof(
  fc.record({ op: fc.constant("create" as const), name }),
  fc.record({
    op: fc.constant("state" as const),
    name,
    state: fc.oneof(fc.constantFrom(...STATES), fc.constantFrom("Done", "doing", "", "to-do")),
  }),
  fc.record({ op: fc.constant("parent" as const), name, to: ref }),
  fc.record({ op: fc.constant("blocked" as const), name, to: ref }),
  fc.record({ op: fc.constant("turn" as const), name, to: fc.constantFrom("note", "task", "event", "project") }),
  fc.record({
    op: fc.constant("plan" as const),
    name,
    week: fc.constantFrom("2026-W49", "2026-W50", null, "soon"),
    day: fc.constantFrom(undefined, "2026-12-01", "2026-12-09", null),
  }),
  fc.record({ op: fc.constant("trash" as const), name }),
  fc.record({ op: fc.constant("restore" as const) }),
  /* F-04: two writers at once can make a loop — held in its own test below, kept out of the run here. */
  ...(process.env.QA_PAIR
    ? [fc.record({ op: fc.constant("pair" as const), a: name, b: name, rel: fc.constantFrom("parent", "blocked-by") })]
    : []),
  fc.record({ op: fc.constant("duplicate" as const), name }),
);
type Action = typeof action extends fc.Arbitrary<infer A> ? A : never;

const DESC = (n: string) => `The description of ${n}, ünïcödé 🎉.`;

async function run(s: Server, a: Action, trash: string[]): Promise<Answer[]> {
  const num = async (n: string) => (await s.get("/__board/list")).body.tasks?.[n]?.number;
  switch (a.op) {
    case "create":
      return [
        await s.post("/__board/create", {
          kind: "note",
          name: a.name,
          text: `---\ntitle: ${a.name.slice(6)}\nkind: task\nstate: todo\n---\n${DESC(a.name)}\n`,
        }),
      ];
    case "state":
      return [await s.post("/__board/task", { name: a.name, state: a.state })];
    case "parent":
      return [await s.post("/__board/task/parent", { name: a.name, parent: a.to })];
    case "blocked":
      return [await s.post("/__board/task/blocked-by", { name: a.name, by: a.to })];
    case "turn":
      return [await s.post("/__board/turn", { name: a.name, to: a.to })];
    case "plan":
      return [await s.post("/__board/task/plan", { name: a.name, week: a.week, ...(a.day !== undefined ? { day: a.day } : {}) })];
    case "trash": {
      const r = await s.post("/__board/delete", { name: a.name, kind: "note" });
      if (r.status === 200 && typeof r.body === "object" && r.body.trash) trash.push(r.body.trash.id);
      return [r];
    }
    case "restore": {
      const id = trash.pop();
      return id ? [await s.post("/__board/trash/restore", { id })] : [];
    }
    case "duplicate":
      return [await s.post("/__board/duplicate", { name: a.name, kind: "note", to: `${a.name}-copy` })];
    case "pair": {
      /* Two writers at once — the person on the page and an agent — each making the other its parent. */
      const [na, nb] = [await num(a.a), await num(a.b)];
      if (na === undefined || nb === undefined || a.a === a.b) return [];
      const path = a.rel === "parent" ? "/__board/task/parent" : "/__board/task/blocked-by";
      const key = a.rel === "parent" ? "parent" : "by";
      return Promise.all([s.post(path, { name: a.a, [key]: nb }), s.post(path, { name: a.b, [key]: na })]);
    }
  }
}

function loops(tasks: Listed, key: "parent" | "blockedBy"): number[] | null {
  const by = new Map<number, ListedTask>();
  for (const t of Object.values(tasks)) if (t.number) by.set(t.number, t);
  for (const start of by.keys()) {
    const seen = new Set<number>();
    let at: number | undefined = start;
    while (at !== undefined) {
      if (seen.has(at)) return [...seen, at];
      seen.add(at);
      at = by.get(at)?.[key];
    }
  }
  return null;
}

const tally: Record<string, number> = {};
afterAll(() => {
  if (process.env.QA_TALLY) console.log(JSON.stringify(tally));
});

type Listed = Record<string, ListedTask>;

/** What the vault must hold between any two actions; `seen` carries the numbers given so far. */
class Watch {
  given = new Set<number>();
  highest = 0;

  constructor(private s: Server) {}

  async seed(): Promise<void> {
    for (const t of Object.values(await this.tasks())) this.saw(t.number);
  }

  private saw(n: number) {
    this.given.add(n);
    this.highest = Math.max(this.highest, n);
  }

  async tasks(): Promise<Listed> {
    return (await this.s.get("/__board/list")).body.tasks ?? {};
  }

  /** I3 and the no-5xx rule, for one answer. */
  answered(a: Action, r: Answer, before: Record<string, string | null>) {
    tally[`${a.op} ${r.status}`] = (tally[`${a.op} ${r.status}`] ?? 0) + 1;
    expect(r.status, `${JSON.stringify(a)} → ${JSON.stringify(r.body)}`).toBeLessThan(500);
    if (r.status < 400 || a.op === "pair") return;
    expect(typeof r.body === "object" ? (r.body.error ?? r.body.message) : r.body, JSON.stringify(a)).toBeTruthy();
    for (const n of NAMES) expect(this.s.text(n), `${JSON.stringify(a)} wrote ${n}`).toBe(before[n]);
  }

  /** I1, I2 and I4 after an action. */
  async holds(a: Action) {
    const tasks = await this.tasks();
    const numbers = Object.values(tasks)
      .map((t) => t.number)
      .filter((n) => n !== undefined);
    expect(new Set(numbers).size, `duplicate numbers after ${JSON.stringify(a)}: ${numbers}`).toBe(numbers.length);
    for (const n of numbers.filter((x) => !this.given.has(x))) {
      expect(n, `number ${n} given again after ${JSON.stringify(a)}`).toBeGreaterThan(this.highest);
      this.saw(n);
    }
    expect(loops(tasks, "parent"), `parent loop after ${JSON.stringify(a)}`).toBeNull();
    expect(loops(tasks, "blockedBy"), `blocked-by loop after ${JSON.stringify(a)}`).toBeNull();
    for (const n of NAMES) {
      const t = this.s.text(n);
      if (t?.includes("The description of")) expect(t.split(DESC(n)).length - 1, n).toBe(1);
    }
  }
}

async function sequence(actions: Action[]) {
  await srv?.close();
  srv = server();
  const s = srv;
  const trash: string[] = [];
  /* Seeded: two tasks and a plain note; Tasks/d is made only by an action. */
  for (const n of ["Tasks/a", "Tasks/b"]) await run(s, { op: "create", name: n }, trash);
  s.write("Tasks/c", `# A plain note\n\n${DESC("Tasks/c")}\n`);
  const watch = new Watch(s);
  await watch.seed();
  for (const a of actions) {
    const before = Object.fromEntries(NAMES.map((n) => [n, s.text(n)]));
    for (const r of await run(s, a, trash)) watch.answered(a, r, before);
    await watch.holds(a);
  }
}

describe("SM-TASK through the routes", () => {
  it(
    "holds I1–I5 over random sequences",
    async () => {
      /* Up to 25 actions through the routes a case, about 50 ms: a fifth of the run count (20 in the gate). */
      await fc.assert(fc.asyncProperty(fc.array(action, { minLength: 1, maxLength: 25 }), sequence), { numRuns: runs(0.2) });
    },
    LIMIT,
  );
});

describe("findings", () => {
  for (const rel of ["parent", "blocked-by"] as const) {
    finding("F-04", 820, `two ${rel} writes at once cannot make a loop`, async () => {
      srv = server();
      const s = srv;
      for (const n of ["Tasks/a", "Tasks/b"])
        await s.post("/__board/create", {
          kind: "note",
          name: n,
          text: `---\ntitle: ${n.slice(6)}\nkind: task\nstate: todo\n---\n`,
        });
      let tasks = (await s.get("/__board/list")).body.tasks ?? {};
      /* A watched vault (ANYDAG_TEST_WATCH=1, as `anydag serve` runs) lists a new file a moment later. */
      for (let i = 0; i < 100 && !(tasks["Tasks/a"] && tasks["Tasks/b"]); i++) {
        await new Promise((r) => setTimeout(r, 20));
        tasks = (await s.get("/__board/list")).body.tasks ?? {};
      }
      const [a, b] = [tasks["Tasks/a"].number, tasks["Tasks/b"].number];
      const path = rel === "parent" ? "/__board/task/parent" : "/__board/task/blocked-by";
      const key = rel === "parent" ? "parent" : "by";
      const answers = await Promise.all([
        s.post(path, { name: "Tasks/a", [key]: b }),
        s.post(path, { name: "Tasks/b", [key]: a }),
      ]);
      /* Expected: one of the two is refused as a loop. Actual: both 200, and #1 waits on #2 waits on #1. */
      expect(answers.map((r) => r.status).sort()).toEqual([200, 400]);
    });
  }
});
