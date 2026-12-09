/**
 * The page's half of practice: answers going to the server,
 * and Mistakes coming back.
 *
 * **The rule is the server's and this reports events.** Where an answer was given — a run of one quiz,
 * or the Mistakes run — is all this says; `server/practice.ts` decides what that means,
 * `inPool` included. A copy of the threshold here would be the copy that disagrees the day somebody
 * changes it in Settings.
 *
 * **An answer is an event, so the queue is a list and never a map.** "Wrong, then right" on one
 * question is how a retake reads, and folding the two into the last would lose the miss that put the
 * question into Mistakes. The queue flushes on a short debounce, as soon as a run ends, and as the
 * page goes away — with `keepalive` only while the body fits, the note's 64 KB rule.
 *
 * **Every flush that lands says so on the window, `dag:practice`**, and every reader of Mistakes —
 * the sidebar's count, the Quizzes page, a quiz's page, a card on a board — asks again when it hears
 * it. The change feed carries files, and a practice record is not one.
 */
import { useEffect, useState } from "react";

import { registerPendingWrites } from "@/ui/pendingWrites";

type Run = "quiz" | "mistakes";

export interface Answer {
  /** The quiz's permanent id. */
  quiz: string;
  /** The question's `{#id}`. */
  question: string;
  correct: boolean;
  run: Run;
}

interface Stat {
  wrong: number;
  right: number;
  streak: number;
  at: string;
}

interface PoolEntry extends Stat {
  quiz: string;
  question: string;
}

export interface Practice {
  /** How many right in a row, in the Mistakes run, take a question out of it. */
  graduate: number;
  /** Every question in Mistakes, in the order the Mistakes run asks them. */
  pool: PoolEntry[];
  /** How many of those each quiz has, by quiz id. */
  counts: Readonly<Record<string, number>>;
}

/** The window event a landed flush announces, and anything that changes the threshold. */
const PRACTICE_EVENT = "dag:practice";

const told = () => dispatchEvent(new CustomEvent(PRACTICE_EVENT));

/** Mistakes and the threshold, or `null` when the server could not say. */
export async function readPractice(): Promise<Practice | null> {
  try {
    const r = await fetch("/api/practice");
    if (!r.ok) return null;
    const d = (await r.json()) as Partial<Practice>;
    return { graduate: d.graduate ?? 2, pool: d.pool ?? [], counts: d.counts ?? {} };
  } catch {
    return null;
  }
}

/** Set the threshold. Resolves to what the server holds now, or `null` when it refused. */
export async function setGraduate(n: number): Promise<number | null> {
  try {
    const r = await fetch("/api/practice", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ graduate: n }),
    });
    if (!r.ok) return null;
    const got = ((await r.json()) as { graduate: number }).graduate;
    told();
    return got;
  } catch {
    return null;
  }
}

/* ---- the queue ------------------------------------------------------------------------------ */

/** A burst of answers is a handful; a run is at most a few dozen. The server takes a hundred at a time. */
const BATCH = 100;
const DEBOUNCE_MS = 400;
const RETRY_FIRST_MS = 1_000;
const RETRY_LAST_MS = 15_000;
/** `keepalive`'s ceiling, the note's (`NoteView.tsx`): a larger one is refused before it is sent. */
const KEEPALIVE_MAX = 60_000;

/**
 * What became of an answer once its batch was answered: `recorded`; `gone`, its quiz no longer in the
 * vault — deleted while the answer waited (#931); or `refused`, a batch the server will never take.
 * An answer still waiting has none yet: a batch that found no server is sent again.
 */
export type Fate = "recorded" | "gone" | "refused";

interface Queued {
  answer: Answer;
  settle(fate: Fate): void;
}

const queue: Queued[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
/* The batch out, resolving to whether the server answered it: one at a time, so answers land in the
   order they were given. Every way out waits for it rather than finding it busy (#932). */
let sending: Promise<boolean> | null = null;
let backoff = RETRY_FIRST_MS;

function schedule(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, ms);
}

/**
 * Record one answer. It reaches the server on the next flush, in the order it was given, and the
 * promise says what became of it — so a run's end says what was recorded, not what was answered.
 */
export function answer(a: Answer): Promise<Fate> {
  return new Promise((settle) => {
    queue.push({ answer: a, settle });
    schedule(DEBOUNCE_MS);
  });
}

/**
 * One batch's request, and each of its answers' fate — or `null` when it should go again: no
 * answer, or a 5xx. The server records the answers to every quiz it lists and names the rest in
 * `gone`; a 404 is a batch none of whose quizzes it lists. Any other 4xx is about the request, and
 * sent for ever it would be refused for ever.
 *
 * Every batch goes with `keepalive` while its body fits, not only one sent on `pagehide`: the page
 * may close while any batch is out, and a request without it dies with the page (#932).
 */
async function post(batch: readonly Answer[]): Promise<((a: Answer) => Fate) | null> {
  const body = JSON.stringify({ events: batch });
  let r: Response;
  try {
    r = await fetch("/api/practice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: new Blob([body]).size < KEEPALIVE_MAX,
    });
  } catch {
    return null;
  }
  if (r.status >= 500) return null;
  if (!r.ok) return () => (r.status === 404 ? "gone" : "refused");
  const gone = new Set(((await r.json().catch(() => ({}))) as { gone?: string[] }).gone ?? []);
  return (a) => (gone.has(a.quiz) ? "gone" : "recorded");
}

/**
 * Send one batch. One the server answered settles each of its answers, so one deleted quiz costs
 * only its own answers; one that found no server is put back at the head of the queue and goes
 * again on a backoff. Resolves to whether the server answered.
 */
async function send(batch: Queued[]): Promise<boolean> {
  const fate = await post(batch.map((q) => q.answer));
  if (!fate) {
    queue.unshift(...batch);
    schedule(backoff);
    backoff = Math.min(backoff * 2, RETRY_LAST_MS);
    return false;
  }
  backoff = RETRY_FIRST_MS;
  const fates = batch.map((q) => fate(q.answer));
  batch.forEach((q, i) => q.settle(fates[i]!));
  if (fates.includes("recorded")) told();
  if (queue.length && !timer) schedule(0);
  return true;
}

/** Start the next batch, as the one out. */
function start(): Promise<boolean> {
  const out: Promise<boolean> = send(queue.splice(0, BATCH)).finally(() => {
    if (sending === out) sending = null;
  });
  sending = out;
  return out;
}

/**
 * Send what is queued now, one batch, after the one already out — waited for, never skipped: a run's
 * end that opens Mistakes must find its answers there. `leaving` is the page going away
 * ({@link leave}).
 */
export async function flush(leaving = false): Promise<void> {
  if (leaving) return leave();
  while (sending) await sending;
  if (queue.length) await start();
}

/**
 * The page is going away: everything still queued goes now, every batch with `keepalive`, beside the
 * one already out (itself `keepalive`) rather than behind it — nothing runs after `pagehide` to send
 * it later (#932). Out of order with the batch out is the price of not losing them.
 */
function leave(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const batches: Queued[][] = [];
  while (queue.length) batches.push(queue.splice(0, BATCH));
  for (const b of batches) void send(b);
}

/**
 * Before the app restarts into an update: wait for the batch out — its answers are in no queue
 * while it is (#932) — and send every one behind it. Gives up after two rounds in a row the server
 * did not answer, so a server that is not answering cannot hold the restart for ever, but a batch
 * that failed once while out is tried again before the restart.
 */
async function drain(): Promise<void> {
  let failed = 0;
  while ((sending || queue.length) && failed < 2) {
    const answered = await (sending ?? start());
    failed = answered ? 0 : failed + 1;
  }
}

registerPendingWrites(drain);

if (typeof window !== "undefined") addEventListener("pagehide", () => void flush(true));

/* ---- reading it ----------------------------------------------------------------------------- */

/*
 * **One copy per page, however many readers.** The sidebar's count, the gallery, a quiz's page and
 * every quiz card on a board read Mistakes; asked for by each, a board with ten cards would be ten
 * requests at every answer. So the answer is kept here, asked for once when the first reader
 * arrives and once per `dag:practice` however many are listening, and handed to each — the index's
 * rule (`useIndex`), for the same reason.
 */
let held: Practice | null = null;
let asking: Promise<void> | null = null;
let askAgain = false;
const readers = new Set<(p: Practice) => void>();

function refresh(): void {
  if (asking) {
    askAgain = true;
    return;
  }
  asking = readPractice()
    .then((p) => {
      if (!p) return;
      held = p;
      for (const r of [...readers]) r(p);
    })
    .finally(() => {
      asking = null;
      if (askAgain && readers.size) {
        askAgain = false;
        refresh();
      }
    });
}

if (typeof window !== "undefined") addEventListener(PRACTICE_EVENT, () => readers.size && refresh());

/**
 * Mistakes and the threshold, kept current: asked for when the first reader mounts and again
 * whenever a flush lands or the threshold moves. `null` until the first answer, so a count is never
 * drawn from nothing. `enabled: false` asks for nothing at all — a share link's visitor has no
 * account to ask about.
 */
export function usePractice(enabled = true): Practice | null {
  const [practice, setPractice] = useState<Practice | null>(held);
  useEffect(() => {
    if (!enabled) return;
    readers.add(setPractice);
    if (held) setPractice(held);
    refresh();
    return () => {
      readers.delete(setPractice);
    };
  }, [enabled]);
  return enabled ? practice : null;
}
