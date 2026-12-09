/**
 * PR16, SM-SAVE (#834): one model test for the load, edit, write, retry and conflict loop of the
 * note, the quiz and the table, in Node, with no browser.
 *
 * The model is three things: **what the file on the server holds** (`FakeServer`), **what the editor
 * shows** (`Store.shown()`, and the conflict view — or, once the page was left, what it left in the
 * keeper, `src/ui/unsaved.ts`), and **what was typed** — every token the person typed and has not
 * given up with *Use theirs*. The person may leave the page (another file opened in its tab) and come
 * back to it (#923). The person types into the form the way that kind's
 * form does (`qa/props/save/stores.ts`); other writers rewrite and delete the file between the steps;
 * each request is answered 200, 400, 404, 409 (with the merge succeeding or failing), 413, 5xx, or not
 * at all, in an order fast-check's scheduler chooses (`fc.scheduledModelRun`).
 *
 * The properties:
 *  P1 what was typed is never lost: each token is in the file, in the trash, on screen, in the
 *     conflict view or kept for a page that was left — after every step;
 *  P2 every stop that is not "saved" shows the one form: when everything in flight has landed, the
 *     page is saved, or says it failed, asks about a conflict, or shows the file's problem card — and
 *     a page that was left says what it kept;
 *  P3 the editor never shows text the file does not hold without saying so: at a stop, a screen that
 *     differs from the file is one of those forms;
 *  P4 no state is entered and never left: with the server healthy again, a person who answers the
 *     conflict with *Keep mine* (or presses *Try again*) and types once more ends saved, or on the card
 *     of a file that is gone.
 *  P5 what *Use theirs* takes stays taken: at a stop, every other writer's token in the text the
 *     person took is in the file, unless the file was deleted — no write goes while the page asks
 *     (#1105).
 *
 * The Calendar's event row, which saves once through `/__board/create`, is held to P1, P2 and P4 on the
 * same server further down; the findings the model made are at the foot, each the case it shrank to.
 */
import { readFileSync } from "node:fs";

import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";

import { finding } from "../finding";
import { forgetUnsaved, unsavedNow } from "../../src/ui/unsaved";
import { LIMIT, runs } from "../runs";
import { ANSWERS, type AnswerKind, FakeServer, type Logged } from "./save/server";
import type { Made } from "../../src/board/useBoard";
import { makeEvent } from "../../src/ui/eventMake";
import { EventRowLoop, FORMS, type Store, storeOf } from "./save/stores";

const KINDS = ["quiz", "table", "note"] as const;
type Kind = (typeof KINDS)[number];

/** Three lines a writer can change, a blank line apart, so two changes to different lines merge. */
const START = "one\n\ntwo\n\nthree\n";
const LINES = 3;

const has = (text: string, token: string) => new RegExp(`(^|\\s)${token}(?=\\s|$)`).test(text);
/** A change to the `line`th line someone can write: a token at its end. */
const append = (line: number, token: string) => (text: string) => {
  const lines = text.split("\n");
  const at = lines.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0)[line % LINES];
  if (at === undefined) return text;
  lines[at] = `${lines[at]} ${token}`;
  return lines.join("\n");
};

interface Model {
  /** What the person typed and still means: every token, until *Use theirs* gives it up. */
  typed: Set<string>;
  /** The other writers' tokens the person took with *Use theirs*: the file keeps them (P5). */
  theirs: Set<string>;
  n: number;
  steps: string[];
}
interface Real {
  store: Store;
  server: FakeServer;
  /** Whether the person left the page: nothing is drawn, and what it held is the keeper's. */
  left: boolean;
}

/* ------------------------------------------------------------------------------------------------ */
/* The properties                                                                                    */

class Broken extends Error {
  readonly requests: Logged[];
  readonly steps: string[];
  readonly marks: Set<string>;
  /** Whether another writer had deleted the file. */
  readonly gone: boolean;
  /** Whether the screen showed exactly what the file held. */
  readonly same: boolean;
  constructor(
    readonly property: string,
    readonly kind: Kind,
    readonly stand: string,
    m: Model,
    r: Real,
    message: string,
  ) {
    super(message);
    this.requests = [...r.server.log];
    this.marks = new Set(r.store.marks);
    this.steps = [...m.steps];
    this.gone = r.server.text === null;
    this.same = !r.left && r.store.shown() === r.server.text;
  }
}

function fail(p: string, why: string, m: Model, r: Real): never {
  throw new Broken(
    p,
    r.store.kind,
    /* A page that was left stands where it was left: a finding held below is told by that. */
    r.store.stand(),
    m,
    r,
    `${p} ${why}\n  page: ${r.left ? "left, " : ""}${r.store.describe()}\n  screen: ${JSON.stringify(r.store.shown())}\n` +
      `  file: ${JSON.stringify(r.server.text)}\n  asking: ${JSON.stringify(r.store.asking())}\n` +
      `  kept: ${JSON.stringify(unsavedNow())}\n${trail(m.steps, r.server.log)}`,
  );
}

/** The steps a case took and the requests it made, for a failure's message. */
const trail = (steps: string[], log: Logged[]) =>
  `  steps: ${steps.join(" ")}\n  requests: ${log.map((l) => `${l.op}:${l.answer}→${l.status}`).join(" ")}`;

/** P1, after every step. */
function kept(m: Model, r: Real): void {
  const page = r.left ? [] : [r.store.shown() ?? "", r.store.asking()?.mine ?? ""];
  const places = [r.server.text ?? "", ...r.server.trash, ...page, ...unsavedNow().map((u) => u.text)];
  const lost = [...m.typed].filter((t) => !places.some((p) => has(p, t)));
  if (!lost.length) return;
  /* A file another writer deleted takes what was typed since its last save with it — said, by the
     file's card or the failed line, is all a page can do (#583's expected behaviour). It is gone with
     the file, as *Use theirs* gives it up: a page opened later is not asked for it. */
  if (r.server.text === null && FORMS.includes(r.store.stand())) {
    for (const t of lost) m.typed.delete(t);
    return;
  }
  fail("P1", `typed ${lost.join(", ")} is nowhere: not in the file, the trash, the screen or the conflict view`, m, r);
}

/** P2, P3 and P5, at a stop. */
function stopped(m: Model, r: Real): void {
  /* P5: what *Use theirs* took is in the file, unless another writer deleted it (#1105). */
  const file = r.server.text;
  const dropped = file === null ? [] : [...m.theirs].filter((t) => !has(file, t));
  if (dropped.length) fail("P5", `the other writer's ${dropped.join(", ")}, taken with Use theirs, is not in the file`, m, r);
  if (r.left) {
    /* No page: what it left that the file does not hold is said by the shell's notice (#923). */
    const quiet = unsavedNow().find((u) => !u.said && u.text !== r.server.text);
    if (quiet) fail("P2", `the page was left, and what it kept is not said: ${JSON.stringify(quiet.text)}`, m, r);
    return;
  }
  const stand = r.store.stand();
  if (stand !== "saved" && !FORMS.includes(stand))
    fail("P2", `the page stopped "${stand}", which is neither saved nor the one form`, m, r);
  const shown = r.store.shown();
  if (shown !== null && shown !== r.server.text && !FORMS.includes(stand))
    fail("P3", `the screen is not the file and the page says "${stand}"`, m, r);
}

/** P4, after the person answers what the page asks and types once more, against a healthy server. */
function left(m: Model, r: Real): void {
  const stand = r.store.stand();
  const gone = r.server.text === null && (stand === "problem" || stand === "deleted");
  const saved = stand === "saved" && r.store.shown() === r.server.text;
  if (!gone && !saved && stand !== "conflict") fail("P4", `with the server healthy the page stays "${stand}"`, m, r);
}

/* ------------------------------------------------------------------------------------------------ */
/* The steps                                                                                         */

type Step = fc.AsyncCommand<Model, Real>;

const step = (label: string, run: (m: Model, r: Real) => void): Step => ({
  check: () => true,
  run: async (m, r) => {
    m.steps.push(label);
    run(m, r);
    kept(m, r);
  },
  toString: () => label,
});

/** The person types a token at the end of a line, if the form is there to type into. */
const type = (line: number) =>
  step(`type(${line})`, (m, r) => {
    if (r.left || !r.store.canType()) return;
    const token = `m${++m.n}`;
    r.store.type(append(line, token));
    m.typed.add(token);
  });
/** Another writer changes a line of the file. */
const outside = (line: number) => step(`outside(${line})`, (m, r) => r.server.outside(append(line, `o${++m.n}`)));
/** Another writer deletes the file, or renames it away. */
const remove = () => step("delete", (_, r) => r.server.remove());
const keepMine = () => step("keepMine", (_, r) => !r.left && r.store.asking() && r.store.keepMine());
const useTheirs = () =>
  step("useTheirs", (m, r) => {
    const asking = r.left ? null : r.store.asking();
    if (!asking) return;
    /* The person gives up what the other writer's text does not hold, and takes what it does. */
    for (const t of m.typed) if (!has(asking.theirs, t)) m.typed.delete(t);
    for (const t of asking.theirs.match(/(?<=\s)o\d+(?=\s|$)/g) ?? []) m.theirs.add(t);
    r.store.useTheirs();
  });
/** The person leaves the page: another file opened in its tab, or the tab closed (#923). */
const leave = () =>
  step("leave", (_, r) => {
    if (r.left) return;
    r.store.leave();
    r.left = true;
  });
/** And opens the file again: a new page, which reads it and takes back what was kept. */
function reopen(r: Real): void {
  if (!r.left) return;
  r.store = storeOf(r.store.kind);
  r.left = false;
  r.store.open();
}
const back = () => step("back", (_, r) => reopen(r));
/** Time passes: the debounce, a retry's backoff. */
const tick = (ms: number) => step(`tick(${ms})`, () => vi.advanceTimersByTime(ms));

const steps = fc.commands(
  [
    fc.nat(LINES - 1).map(type),
    fc.nat(LINES - 1).map(type),
    fc.nat(LINES - 1).map(outside),
    fc.constant(null).map(remove),
    fc.constant(null).map(keepMine),
    fc.constant(null).map(useTheirs),
    fc.constant(null).map(leave),
    fc.constant(null).map(back),
    fc.constantFrom(50, 250, 1_000, 16_000).map(tick),
    fc.constantFrom(50, 250, 1_000, 16_000).map(tick),
  ],
  { maxCommands: 14 },
);
const answers = fc.array(fc.constantFrom<AnswerKind>("ok", "ok", ...ANSWERS), { maxLength: 6 });

/* ------------------------------------------------------------------------------------------------ */
/* The run                                                                                           */

/** Until nothing is in flight and no timer is set: every answer released, every retry run. */
async function settle(s: fc.Scheduler): Promise<void> {
  for (let i = 0; i < 500; i++) {
    await new Promise((r) => setImmediate(r));
    if (s.count() > 0) await s.waitIdle();
    else if (vi.getTimerCount() > 0) vi.advanceTimersToNextTimer();
    else return;
  }
  throw new Error("the page never stops: a timer or a request every time");
}

async function model(kind: Kind, s: fc.Scheduler, list: Iterable<Step>, planned: AnswerKind[]): Promise<void> {
  const server = new FakeServer(s, START, [...planned]);
  const r: Real = { store: storeOf(kind), server, left: false };
  /* The page's listener; a page that was left listens to nothing. */
  server.feed = (sha1) => {
    if (!r.left) r.store.feed(sha1);
  };
  forgetUnsaved();
  vi.stubGlobal("fetch", server.fetch);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    /* The page opens on the file, the server answering truthfully. */
    server.healthy = true;
    r.store.open();
    await settle(s);
    server.healthy = false;
    const m: Model = { typed: new Set(), theirs: new Set(), n: 0, steps: [] };
    await fc.scheduledModelRun(s, () => ({ model: m, real: r }), list);
    /* A stop: every request answered, as drawn, every timer run. */
    await settle(s);
    kept(m, r);
    stopped(m, r);
    /* The server is healthy again; the person comes back to a page they left, answers the question, if
       there is one, and types once more. */
    server.healthy = true;
    if (r.left) {
      reopen(r);
      m.steps.push("back(last)");
      await settle(s);
    }
    const store = r.store;
    if (store.asking()) store.keepMine();
    if (store.stand() === "problem") store.retry();
    await settle(s);
    if (store.canType()) {
      store.type(append(0, "last"));
      m.typed.add("last");
      m.steps.push("type(last)");
    }
    await settle(s);
    kept(m, r);
    left(m, r);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/* ------------------------------------------------------------------------------------------------ */
/* The findings the property runs past                                                               */

/**
 * A failure that is a filed finding, told by what it looks like, so the property goes on looking for
 * the others (`qa/README.md`, *A counterexample*, step 4): a case that breaks a property the way a
 * held finding does is skipped with `fc.pre`. Each is taken out when its finding is fixed.
 * `QA_SAVE_FIND=<finding>` holds every one but that one, to see a case of it shrunk.
 */
const puts = (e: Broken) => e.requests.filter((l) => l.op === "put").map((l) => l.status);
/** A merge that landed: a 409, then the merged text written. */
const merged = (e: Broken) => puts(e).some((st, i, all) => st === 409 && all[i + 1] === 200);

const HELD: { finding: string; holds(e: Broken): boolean }[] = [
  {
    /* F-13 (#885): an outside write whose read gets no answer leaves the note on the old text, saying nothing. */
    finding: "F-13",
    holds: (e) =>
      e.kind === "note" && e.property === "P3" && e.requests.slice(1).some((l) => l.op === "get" && l.answer !== "ok"),
  },
  {
    /* F-14 (#886): a note save that lands through the merge leaves an earlier failure's notice up. */
    finding: "F-14",
    holds: (e) => e.kind === "note" && e.stand === "failed" && e.same && merged(e),
  },
  {
    /* F-16 (#888): *Use theirs* takes the other writer's text as it was when the conflict was raised, not as the
       file holds it now, and the page then says nothing (the quiz and the table; the note's is fixed by #588). */
    finding: "F-16",
    holds: (e) => e.kind !== "note" && e.property === "P3" && e.stand === "saved" && !e.gone && e.steps.includes("useTheirs"),
  },
];

describe.each(KINDS)("SM-SAVE, the %s", (kind) => {
  it(
    "holds P1–P5 over every order of answers, outside writes and edits",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.scheduler(), steps, answers, (s, list, planned) =>
          model(kind, s, list, planned).catch((e: unknown) => {
            if (e instanceof Broken && HELD.some((h) => h.finding !== process.env.QA_SAVE_FIND && h.holds(e))) fc.pre(false);
            throw e;
          }),
        ),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

/* ------------------------------------------------------------------------------------------------ */
/* The event row                                                                                     */

/**
 * #611 was the New event card closing on a refused create. #809 replaced the card with the event row,
 * which saves once, through `/__board/create`, not through the loop above; the same server, scheduler
 * and properties hold it: what was typed is in a made file, still in the row, or in the *Not made*
 * toast the shell says a refusal in (P1), a stop is the row made and closed, or a toast that says why
 * (P2), and with the server healthy a second Enter, or the toast's *Try again*, makes the event (P4).
 * The range may change while the create is out, which drops the row (#984): the toast outlives it.
 */
interface RowModel {
  /** The words the row holds as the person last typed them. */
  meant: string | null;
  n: number;
  steps: string[];
}
interface RowReal {
  row: EventRowLoop;
  server: FakeServer;
}

function rowFail(p: string, why: string, m: RowModel, r: RowReal): never {
  throw new Error(
    `${p} ${why}\n  row: ${r.row.describe()}\n  made: ${JSON.stringify([...r.server.made])}\n` + trail(m.steps, r.server.log),
  );
}

const tokenOf = (meant: string): string => meant.split(" ").at(-1) as string;

/**
 * P1 for the row: the words are in the row, in a toast that says they were not made, in a file it
 * made, or in a create still out, which one of those answers.
 */
function rowKept(m: RowModel, r: RowReal): void {
  if (m.meant === null) return;
  const places = [r.row.row?.words ?? "", ...r.row.told(), ...r.row.out.map((e) => e.title), ...r.server.made.values()];
  const token = tokenOf(m.meant);
  if (!places.some((p) => has(p, token))) rowFail("P1", `typed "${m.meant}" is in no file and not in the row`, m, r);
}

const rowStep = (label: string, run: (m: RowModel, r: RowReal) => void): fc.AsyncCommand<RowModel, RowReal> => ({
  check: () => true,
  run: async (m, r) => {
    m.steps.push(label);
    run(m, r);
    rowKept(m, r);
  },
  toString: () => label,
});
const rowSteps = fc.commands(
  [
    fc.constant(null).map(() =>
      rowStep("type", (m, r) => {
        if (!r.row.canType()) return;
        m.meant = `Launch m${++m.n}`;
        r.row.type(m.meant);
      }),
    ),
    fc.constant(null).map(() => rowStep("enter", (_, r) => void r.row.make())),
    fc.constant(null).map(() => rowStep("open", (_, r) => r.row.open())),
    /* Another range drops a row nobody pressed Enter in, by design; a create still out, or one told as not
       made, must still be somewhere (#984). */
    fc.constant(null).map(() =>
      rowStep("next week", (m, r) => {
        if (m.meant !== null && !r.row.row?.busy && !r.row.told().some((t) => has(t, tokenOf(m.meant as string)))) m.meant = null;
        r.row.leaveRange();
      }),
    ),
  ],
  { maxCommands: 8 },
);

describe("SM-SAVE, the event row", () => {
  it(
    "#611, #984: a refused create keeps its words and says why, even when the range changed while it was out",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.scheduler(), rowSteps, answers, async (s, list, planned) => {
          const server = new FakeServer(s, "", [...planned]);
          vi.stubGlobal("fetch", server.fetch);
          try {
            const r: RowReal = { row: new EventRowLoop((event) => makeEvent(event)), server };
            const m: RowModel = { meant: null, n: 0, steps: [] };
            await fc.scheduledModelRun(s, () => ({ model: m, real: r }), list);
            await s.waitIdle();
            rowKept(m, r);
            const stand = r.row.stand();
            if (stand !== "saved" && stand !== "failed") rowFail("P2", `the row stopped "${stand}"`, m, r);
            server.healthy = true;
            if (r.row.row && m.meant !== null) {
              m.steps.push("enter(last)");
              void r.row.make();
              await s.waitIdle();
            }
            for (const t of r.row.toasts) {
              m.steps.push(`try again(${t.event.title})`);
              void r.row.retry(t);
              await s.waitIdle();
            }
            rowKept(m, r);
            const meant = m.meant;
            if (meant !== null && ![...r.server.made.values()].some((f) => has(f, tokenOf(meant))))
              rowFail("P4", "with the server healthy the row or its toast still has not made its event", m, r);
          } finally {
            vi.unstubAllGlobals();
          }
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

/** #984, the one sequence: Enter, another week before the answer, and a refusal. */
describe("SM-SAVE, the event row, the range changed while its create was out", () => {
  it("#984: the refusal is told with its title, and Try again makes the event", async () => {
    const answers: ((made: Made) => void)[] = [];
    const row = new EventRowLoop(() => new Promise<Made>((resolve) => answers.push(resolve)));
    row.type("9:00 Launch");
    const going = row.make();
    row.leaveRange();
    answers.shift()?.({ error: "That name is refused." });
    await going;
    expect(row.row).toBeNull();
    expect(row.told()).toEqual(["Launch"]);
    expect(row.stand()).toBe("failed");
    const again = row.retry(row.toasts[0]);
    answers.shift()?.({ name: "Launch" });
    await again;
    expect(row.made).toBe("Launch");
    expect(row.told()).toEqual([]);
  });
});

/* ------------------------------------------------------------------------------------------------ */
/* The copies, pinned                                                                                */

/**
 * The lines `NoteLoop` and `EventRowLoop` copy (`qa/props/save/stores.ts`), and the lines of each
 * form the quiz and table adapters model. The note's loop and the event row live in components with
 * no seam that runs without a DOM (F-17, #889), so the model runs copies of them; a copy is only worth what
 * it still copies. A change to one of these lines fails here: bring the copy into step, and then see
 * which finding the change fixed.
 */
const PINS: Record<string, string[]> = {
  "src/ui/NoteView.tsx": [
    /* putNote and fetchNote */
    "if (r.status === 409) return { ok: false, conflict: (await r.json()) as { text: string; base: string } };",
    "if (!r.ok) return { ok: false, retry: r.status >= 500 };",
    'if (r.status === 404) return { ok: false, problem: { reason: "missing" }, again: false };',
    /* flush */
    'if (!ed || !l || !h || statusRef.current.kind === "conflict") return;',
    "if (text === h.text) return;",
    "const retry = !p.ok && p.retry === true && !leaving;",
    'setStatus((st) => (st.kind === "deleted" ? st : { kind: "failed", retrying: retry }));',
    "if (!retry || timer.current) return;",
    "timer.current = setTimeout(() => void again.current(false), wait);",
    "const put = await putNote(name, text, h.base, leaving);",
    'setStatus((st) => (st.kind === "failed" ? { kind: "ready" } : st));',
    "if (!put.conflict) return failed(put);",
    "const merged = merge3(h.text, text, theirs.text);",
    "if (merged === null) return ask(theirs, text);",
    'setStatus({ kind: "conflict", theirs: heldOf(theirs.text, theirs.base), mine: onScreenRef.current() ?? sent });',
    "const second = await putNote(name, merged, theirs.base);",
    "if (!second.ok) return failed(second);",
    "landed(text, merged, second.base);",
    /* landed: what was typed while the merge was out is folded onto it (#884) */
    "if (!now || typed === sent) return adopt(merged, base);",
    "const folded = merge3(sent, typed, merged);",
    "hush();",
    'setStatus({ kind: "conflict", theirs: heldOf(merged, base), mine: typed });',
    "adopt(folded, base);",
    "if (held.current) held.current = { ...held.current, text: merged };",
    "if (!timer.current) timer.current = setTimeout(() => void again.current(false), WRITE_AFTER_MS);",
    /* hush: no write goes while the page asks (#1105, #1103) */
    "const hush = useCallback(() => {",
    "if (!timer.current) return;",
    /* adopt: the editor is made to hold the new body, whatever was typed into it */
    "const next = plan(l, ed.document(), h.body);",
    "ed.apply(next.steps);",
    /* onChange */
    "if (applying.current) return;",
    "timer.current = setTimeout(() => void flush(false), WRITE_AFTER_MS);",
    /* the onNote listener */
    "if (change.sha1 === null) return gone();",
    /* gone: what was typed and not yet written has no file to go to */
    "clearTimeout(timer.current);",
    'setStatus({ kind: "deleted" });',
    'if (statusRef.current.kind === "deleted") return;',
    "if (change.sha1 === held.current?.base) return;",
    "if (timer.current || writing.current) return;",
    /* the editor holding what no save carries: a save now, never an adopt over it (#887) */
    "if (unsavedHere()) return void flush(false);",
    'if (statusRef.current.kind === "conflict") return false;',
    "return mine !== null && mine !== held.current?.text;",
    "if (!got.ok || got.base === held.current?.base) return;",
    /* a write while the question stands moves its theirs, never the editor (#588) */
    'if (statusRef.current.kind === "conflict") return askAgain(got);',
    'st.kind === "conflict" && st.theirs.base !== got.base ? { ...st, theirs: heldOf(got.text, got.base) } : st,',
    "adopt(got.text, got.base);",
    /* the read that opens it: what a page left unsaved is put back (#923) */
    "openRead(name, got.text, got.base);",
    'const left = snapshot ? null : takeUnsaved("note", name);',
    "if (!left || left.text === text) return openText(text, base);",
    "openText(left.text, left.from.base);",
    "if (held.current) held.current = { ...held.current, text: left.from.text };",
    /* leave: what is not on disk is kept until the write sent as the page goes answers (#923) */
    'if (snapshot || !h || st.kind === "loading" || st.kind === "problem") return void flush(true);',
    'const mine = st.kind === "conflict" ? st.mine : onScreenRef.current();',
    "if (mine === null || mine === h.text) return void flush(true);",
    'const entry = left(st.kind !== "ready");',
    "keepUnsaved(entry);",
    'if (st.kind === "conflict" || st.kind === "deleted") return;',
    ".then(() => settleUnsaved(entry, held.current === h ? left(true) : null))",
    ".catch(() => settleUnsaved(entry, left(true)));",
    /* keepMine and takeTheirs */
    "let put = await putNote(nameRef.current, mine, status.theirs.base);",
    "if (!put.ok && put.conflict) put = await putNote(nameRef.current, mine, put.conflict.base);",
    "if (!put.ok && put.conflict) return askAgain(put.conflict);",
    "if (r.status === 404) return { ok: false, missing: true };",
    "if (!put.ok && put.missing) return gone();",
    'if (!put.ok) return setStatus((st) => (st.kind === "deleted" ? st : { kind: "failed", retrying: false }));',
    "openText(mine, put.base);",
    "openText(status.theirs.text, status.theirs.base);",
    /* what takes typing */
    'editable={!locked && status.kind !== "conflict" && status.kind !== "deleted"}',
  ],
  "src/note/markdown.ts": [
    /* plan: a block somebody typed into is not intact, so it is taken out and the new body's put in */
    "const intact = new Set(",
    "const gone = oldTop.filter((id) => !keptIds.has(id));",
  ],
  "src/ui/EventRow.tsx": [
    "useEffect(() => setRow(null), [of.first, of.last, of.view]);",
    "if (now.current?.busy) return;",
    "const type = useCallback((words: string) => setRow((was) => was && { ...was, words }), []);",
    "if (!was || was.busy) return;",
    "const event = typedEvent(was.words, was.day, was.last);",
    "told.current();",
    "setRow({ ...was, busy: true });",
    "const made = await makeEvent(event, home);",
    'if (!("error" in made)) return setComing({ name: made.name, day: was.day, seq: was.seq });',
    "setRow((r) => (r?.seq === was.seq ? { ...r, busy: false } : r));",
    "const again = () => now.current?.seq === was.seq && (void remake.current(), true);",
    "told.current = tellRefused({ event, home, day: was.day, why: made.error, again });",
    "readOnly={row.busy}",
  ],
  "src/ui/capture.tsx": [
    "if (!again()) makeOn(event, day, home, remake);",
    'const n = say({ kind: "event", title: event.title, error: why, retry: remake });',
    "return () => drop(n);",
  ],
  /* The quiz editor is drawn while the conflict bar is up, and builds each edit from the hook's \`text\`. */
  "src/App.tsx": ["<QuizEditor name={name} scheme={scheme} text={file.text} onChange={file.change}"],
  "src/ui/quiz/Editor.tsx": ["onCommit={(md) => onChange(setDescription(text, md))}"],
  "src/ui/table/TablePage.tsx": [
    "latest.current = file.text;",
    "const before = latest.current;",
    "latest.current = next;",
    'const ready = file.state.status === "ready" || file.state.status === "conflict" || gone;',
  ],
};

describe("the copies the model runs", () => {
  const flat = (text: string) => text.replace(/\s+/g, " ");
  for (const [file, lines] of Object.entries(PINS))
    it(`still copy ${file}`, () => {
      const source = flat(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"));
      for (const line of lines) expect(source, `${file} no longer has: ${line}`).toContain(flat(line));
    });
});

/* ------------------------------------------------------------------------------------------------ */
/* The findings                                                                                      */

/**
 * The scheduler a shrunk case printed (`schedulerFor()` with its task numbers), as an ordering, and
 * then every task still to come in the order it was scheduled — so the same case runs on, the same
 * way every time, once the bug is fixed and the run goes past where it used to break.
 */
function order(...ids: number[]): fc.Scheduler {
  const max = Math.max(...ids);
  const rest = Array.from({ length: max }, (_, i) => i + 1).filter((i) => !ids.includes(i));
  return fc.schedulerFor([...ids, ...rest, ...Array.from({ length: 500 }, (_, i) => max + 1 + i)]);
}

/**
 * A finding: the model run on the case it shrank to, written out. It throws while the bug is there,
 * with the property the bug breaks. Anything else — the property holding, or the replay failing some
 * other way — returns, so the `it.fails` goes red and says which.
 */
async function replay(property: string, kind: Kind, s: fc.Scheduler, list: Step[], planned: AnswerKind[] = []) {
  try {
    await model(kind, s, list, planned);
  } catch (e) {
    if (e instanceof Broken && e.property === property) throw e;
    console.error(`the case no longer breaks ${property} the way it was filed:`, e);
  }
}

describe("findings", () => {
  for (const kind of ["quiz", "table"] as const) {
    it(`#583 a ${kind} whose file is deleted while its save is out stops saying it is saving`, () =>
      /* The put used to be answered 404 and the page stayed "ready, saving" for good. Now the page says the
         file was deleted, what was typed on screen with *Restore* (fixed by #583). */
      model(kind, order(1, 2, 3, 4, 5, 6, 7, 8), [type(0), remove()], []));
    it(`#583 a ${kind} whose save is refused says it was not saved, and the next change saves`, () =>
      /* A 400 used to leave the page "ready, saving" with nothing on its way. */
      model(kind, order(1, 2, 3, 4, 5, 6, 7, 8), [type(0), tick(250), tick(50)], ["400"]));
    it(`#584 what is typed into a ${kind} while its conflict bar is up is drawn`, () =>
      /* The edit used to go into the controller's hidden \`mine\`, the screen kept the conflict's text,
         and the next edit was built on that (fixed by #584). */
      model(kind, order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), [type(0), outside(0), tick(16_000), type(0)], []));
    finding("F-16", 888, `Use theirs on a ${kind} takes the file as it is now, not as it was at the conflict`, () =>
      /* P3: another write after the conflict was raised; *Use theirs* draws the older text and says "saved". */
      replay("P3", kind, order(1, 2, 3, 4, 5, 6, 8, 7, 9, 10, 11, 12, 13, 14, 15), [
        type(1),
        outside(1),
        tick(250),
        outside(0),
        useTheirs(),
      ]),
    );
  }
  it("#588 an outside write while a note's conflict is unanswered keeps the person's text", () =>
    /* The second outside write used to be adopted over the editor, and *Keep mine* met a 409 and dropped
       the question. Now it moves the question's theirs, and *Keep mine* writes over the newest file. */
    model(
      "note",
      order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 16, 17),
      [type(0), outside(0), tick(250), outside(0), keepMine()],
      [],
    ));
  it("#450 a note deleted while its save is out says it was deleted (fixed by #853)", () =>
    /* P4: the save's 404 used to replace "deleted" with "tried again with the next one", and every next save 404ed. */
    model("note", order(1, 2, 3, 4, 5, 6, 7, 8, 9), [type(0), remove()], []));
  for (const kind of KINDS) {
    it(`F-60 (#923) a ${kind} left after its save was refused keeps the text, says so, and saves it when opened again`, () =>
      /* The save is refused 400; the page is left; P1 finds m1 in the keeper, P2 finds it said, and the
         page opened again puts it back and saves it. */
      model(kind, order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10), [type(0), tick(250), tick(50), leave()], ["400", "400"]));
    it(`F-60 (#923) a ${kind} left while it asks Keep mine or Use theirs keeps the text, and asks again when opened`, () =>
      /* Both writers changed line 0: the page asks, and is left. Opened again, it puts m1 back, meets the
         other writer's change again, and asks; *Keep mine* writes it. */
      model(
        kind,
        order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14),
        [type(0), outside(0), tick(250), tick(50), leave(), back()],
        [],
      ));
    it(`F-60 (#923) a ${kind} left with a save on its way into a server that is gone says what it kept`, () =>
      /* Typed and left before the debounce: the write sent as it goes gets no answer, and the keeper says so. */
      model(kind, order(1, 2, 3, 4, 5, 6, 7, 8), [type(0), leave()], ["drop"]));
  }
  it("F-12 (#884) what is typed into a note while a save that merges is out is kept", () =>
    /* m3 is typed after the save left and before its 409 merges: it is folded onto the merge and saved
       next, where \`adopt\` used to put the merged text over it (fixed by #884). */
    model("note", order(1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 7, 13, 14), [type(1), tick(1_000), outside(0), type(0)], []));
  it("F-12 (#884) what is typed into a note while a save that then asks is out is what Keep mine writes", () =>
    /* m4 is typed after the save left; the 409 cannot merge, and the question's "mine" was the text the
       save sent, so *Keep mine* wrote it without m4. Mine is the editor as it is now. */
    model(
      "note",
      order(1, 2, 3, 4, 5, 6, 7, 9, 8, 10, 11, 12, 13, 14, 15, 17, 18, 16, 19, 20, 21, 22),
      [useTheirs(), outside(0), type(0), outside(0), tick(250), type(0), keepMine()],
      [],
    ));
  finding("F-13", 885, "a note whose re-read after an outside write fails says it may be out of date", () =>
    /* P3: the third outside write's read is answered 500; the note keeps the second's text and says nothing. */
    replay(
      "P3",
      "note",
      order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14),
      [outside(0), outside(0), outside(0)],
      ["ok", "ok", "500"],
    ),
  );
  finding("F-14", 886, "a note save that lands through the merge takes back the failed notice", () =>
    /* P4: a lost answer, then a 400; the next save merges and lands, and "could not be saved" stays up. */
    replay("P4", "note", order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), [type(1), useTheirs()], ["lost", "400"]),
  );
  it("F-15 (#887) an outside write after a note save failed keeps the person's unsaved text", () =>
    /* The save is refused 413; the next outside write used to be adopted over m2, which no save held.
       Now a save goes instead, meets it as a 409, and merges or asks (fixed by #887). */
    model(
      "note",
      order(1, 2, 3, 4, 6, 5, 8, 7, 9, 10, 11, 12, 13, 15, 16, 14, 17),
      [outside(0), type(0), tick(16_000), outside(0), tick(50)],
      ["ok", "413"],
    ));
  it("F-16 (#888) Use theirs on a note takes the file as it is now, not as it was at the conflict", () =>
    /* The outside write during the conflict used to be adopted, and *Use theirs* went back to the older
       text. Now it moves the question's theirs, which *Use theirs* takes (the note's part, fixed by #588). */
    model(
      "note",
      order(1, 2, 3, 4, 5, 6, 8, 9, 7, 10, 11, 12, 13, 14, 15, 17, 16, 18),
      [type(2), outside(2), tick(16_000), tick(50), outside(0), useTheirs()],
      [],
    ));
  it("F-101 (#1103) an outside write just after Use theirs, while the typing's debounce stood, is drawn on the note", () =>
    /* m3 is typed while the merged write is out; its fold fails, so the page asks. The debounce m3 set used to stand,
       and after *Use theirs* the listener left o4 to that timer, whose save found nothing to write. Now the question
       drops the debounce (fixed by #1105's change). */
    model(
      "note",
      order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 11, 13, 15, 14, 16, 17, 19, 18, 20, 21, 22, 23),
      [tick(50), tick(50), type(0), outside(1), tick(1_000), type(1), useTheirs(), outside(0)],
      [],
    ));
  it("#1105 a note asking after a failed fold writes nothing until the person answers, and Use theirs keeps theirs", () =>
    /* P5: m3 is typed on o2's line while the merged write is out; the fold fails, so the page asks, with \`held\` at the
       file's current base. The debounce m3 set used to fire while the question stood and write mine over o2 with a
       200; *Use theirs* then said "saved" over a file without o2. */
    model(
      "note",
      order(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 11, 13, 15, 14, 16, 17, 19, 18),
      [tick(50), tick(50), type(0), outside(1), tick(1_000), type(1), tick(50), tick(1_000), useTheirs()],
      [],
    ));
  it("F-72 (#961) Keep mine on a note's conflict whose file was then deleted says the file is gone", () =>
    /* The *Keep mine* write meets a 409, then a 404, after the feed's delete: the page used to stay "failed,
       not retrying" over the deleted notice. Now the 404 is the file gone, and "failed" never covers it. */
    model(
      "note",
      order(1, 2, 3, 4, 6, 5, 7, 8, 9, 10, 12, 11, 13, 15, 14, 16, 17, 18, 20, 19, 21, 23, 24, 25, 22, 26),
      [outside(0), keepMine(), outside(0), type(0), useTheirs(), tick(1_000), remove(), keepMine()],
      [],
    ));
});
