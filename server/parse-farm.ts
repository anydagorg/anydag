/**
 * A cold read's parsing spread over several processes (#657). The grammar's worker
 * (`server/grammar-worker.ts`) reads, hashes and keeps every text as it always did — one reader, one
 * writer to `parse.sqlite`, the answer put together in its own order — and hands the texts it has to
 * parse to **helpers**: copies of itself started with `HELPER`, each parsing a batch at a time and
 * sending the docs back. Parsing is nine tenths of a cold `/index` (the grammar's `indexTexts` and
 * `corpusTexts`, one text at a time, each on its own), so it is the part worth spreading.
 *
 * - **Only a big read farms.** A `Reader` asks for helpers once it has a full chunk to parse with
 *   most of the vault still to read (`Reader.steps`); a warm question, one document changed, or a
 *   small vault, never starts one.
 * - **Helpers end when the reads that needed them are done** (`hold` and `release`), so their
 *   memory comes back as the one worker's does when it ends (#279: a process that exits is the only
 *   way). Every read on the worker shares the same few, so two cold reads at once do not start twice
 *   as many.
 * - **A helper that fails is not a read that fails**: its batch is parsed here instead, and once as
 *   many have gone as the farm holds, none is started again until it closes (`lost`). One that
 *   takes longer than `JOB_DEADLINE_MS` on a batch is killed, and the read fails as a grammar stuck
 *   on the worker itself would (#9) — before the server's own deadline ends the worker, which would
 *   leave a helper caught in a loop running with nobody to end it.
 *
 * Plain Node and pure `src/` imports only: it is bundled into the worker.
 */

import { type ChildProcess, fork } from "node:child_process";
import os from "node:os";

import type { Doc, Parse, Question } from "./parsing";

/** The argument a helper is started with: the worker's own file, answering batches to parse. */
export const HELPER = "--parse-helper";

/** What a helper is sent: a batch of texts to parse, by key, for one question. */
interface HelperAsk {
  job: number;
  question: Question;
  texts: Record<string, string>;
}

/** What it answers. */
type HelperAnswer = { job: number; docs: Record<string, Doc> } | { job: number; error: string };

/** The most helpers a read is spread over, whatever the machine: each is a process of its own, with its own heap. */
const MOST = 4;

/**
 * How many processes parse a big cold read: `ANYDAG_GRAMMAR_WORKERS`, else one fewer than the
 * machine's cores (the server's thread keeps one), at most `MOST`. One is the worker alone.
 */
export function farmWidth(env: NodeJS.ProcessEnv = process.env): number {
  const asked = Math.floor(Number(env.ANYDAG_GRAMMAR_WORKERS));
  if (Number.isFinite(asked) && asked >= 1) return asked;
  return Math.max(1, Math.min(MOST, os.availableParallelism() - 1));
}

/**
 * How long a helper may take on one batch before it is taken for a grammar stuck on something:
 * below the 60 s the server gives the worker between two signs of life (`server/grammar.ts`), so
 * the helper is ended before the worker is.
 */
const JOB_DEADLINE_MS = 45_000;

/** Batches sent to one helper before it has answered the first: one parsing, one waiting, so it never stands idle. */
const PER_HELPER = 2;

interface Job {
  id: number;
  question: Question;
  texts: Record<string, string>;
  ok: (docs: Record<string, Doc>) => void;
  no: (e: Error) => void;
  /** Its deadline, once it is out with a helper. */
  timer?: NodeJS.Timeout;
}

interface Helper {
  c: ChildProcess;
  out: Set<Job>;
}

export class Farm {
  private helpers: Helper[] = [];
  private queue: Job[] = [];
  private holders = 0;
  private next = 1;
  /**
   * How many helpers went before their time since the farm was last closed: once as many as it
   * holds have, none is started again until it is — helpers that cannot run are not started again
   * for every batch, which is then parsed here.
   */
  private lost = 0;
  /** How many helpers were started, how many batches they parsed, and how many were parsed here — for the tests. */
  started = 0;
  farmed = 0;
  fellBack = 0;

  /**
   * `file` is the worker's own file, run again with `HELPER`; `width` how many processes parse,
   * so `width` helpers while the worker reads and writes. `local` is the parse a failed helper's
   * batch falls back to.
   */
  constructor(
    private readonly file: string,
    readonly width: number,
    private readonly local: Record<Question, Parse>,
    private readonly deadlineMs = JOB_DEADLINE_MS,
  ) {}

  /** Whether reads may farm at all: one process parsing is the worker alone. */
  get open(): boolean {
    return this.width > 1;
  }

  /** How many batches a read keeps out at once: enough that no helper waits for the reader. */
  get window(): number {
    return this.width * (PER_HELPER + 1);
  }

  /** The helpers up, by pid — for the tests. */
  get pids(): number[] {
    return this.helpers.map((h) => h.c.pid!).filter(Boolean);
  }

  /** A read that may farm begins: the helpers it starts stay up until every such read is done. */
  hold(): void {
    this.holders++;
  }

  /** A read that may have farmed is done: with none left, the helpers end, and their memory with them. */
  release(): void {
    this.holders = Math.max(0, this.holders - 1);
    if (!this.holders) this.close();
  }

  /** `texts` parsed for `question` by a helper — started now if none is up. */
  parse(question: Question, texts: Record<string, string>): Promise<Record<string, Doc>> {
    return new Promise((ok, no) => {
      this.queue.push({ id: this.next++, question, texts, ok, no });
      this.start();
      this.pump();
    });
  }

  private start(): void {
    while (this.helpers.length < this.width && this.lost < this.width) {
      let c: ChildProcess;
      try {
        c = fork(this.file, [HELPER], {
          execArgv: [],
          serialization: "advanced",
          stdio: ["ignore", "inherit", "inherit", "ipc"],
          windowsHide: true,
        });
      } catch {
        break; // none could be started: the queue is parsed here (`pump`)
      }
      this.started++;
      const h: Helper = { c, out: new Set() };
      c.on("message", (m: HelperAnswer) => this.answered(h, m));
      c.on("error", () => this.gone(h));
      c.on("exit", () => this.gone(h));
      // A helper never holds the worker open: the worker ends when its channel closes, and so do they.
      c.unref();
      (c.channel as { unref?: () => void } | null | undefined)?.unref?.();
      this.helpers.push(h);
    }
  }

  /** Batches to the helpers with room — or, with no helper up at all, parsed here. */
  private pump(): void {
    if (!this.helpers.length) {
      for (const job of this.queue.splice(0)) this.here(job);
      return;
    }
    for (;;) {
      const job = this.queue[0];
      if (!job) return;
      let h: Helper | undefined;
      for (const x of this.helpers) if (x.c.connected && x.out.size < PER_HELPER && (!h || x.out.size < h.out.size)) h = x;
      if (!h) return;
      this.queue.shift();
      this.send(h, job);
    }
  }

  private send(h: Helper, job: Job): void {
    h.out.add(job);
    job.timer = setTimeout(() => {
      // A grammar caught in a loop: its helper is ended, and the read fails as it would on the worker.
      h.out.delete(job);
      job.no(new Error(`the grammar took longer than ${Math.round(this.deadlineMs / 1000)} s on a batch of texts`));
      h.c.kill("SIGKILL");
      this.gone(h);
    }, this.deadlineMs);
    job.timer.unref();
    h.c.send({ job: job.id, question: job.question, texts: job.texts } satisfies HelperAsk, (e) => {
      if (e) this.gone(h);
    });
  }

  private answered(h: Helper, m: HelperAnswer): void {
    const job = [...h.out].find((j) => j.id === m.job);
    if (!job) return;
    h.out.delete(job);
    clearTimeout(job.timer);
    if ("docs" in m) {
      this.farmed++;
      job.ok(m.docs);
    } else this.here(job);
    this.pump();
  }

  /** A helper gone — it crashed, or could not be started: what was out with it is parsed here. */
  private gone(h: Helper): void {
    const at = this.helpers.indexOf(h);
    if (at < 0) return; // ended by `close`, or gone once already
    this.helpers.splice(at, 1);
    this.lost++;
    for (const job of h.out) {
      clearTimeout(job.timer);
      this.here(job);
    }
    h.out.clear();
    this.pump();
  }

  /** One batch parsed on this thread, as it would have been with no helpers. */
  private here(job: Job): void {
    this.fellBack++;
    try {
      job.ok(this.local[job.question](job.texts));
    } catch (e) {
      job.no(e as Error);
    }
  }

  /**
   * Every helper ended: an idle one by closing its channel, which is how it ends itself
   * (`serveHelper`). A batch still out belongs to a read that failed and let go: nobody waits for
   * it, and its helper — which may be caught in a loop on it, and would never hear its channel
   * close — is killed. A helper writes nothing, so nothing is cut short.
   */
  close(): void {
    const helpers = this.helpers;
    this.helpers = [];
    this.lost = 0;
    const dropped = new Error("the parse was let go of");
    for (const h of helpers) {
      const busy = h.out.size > 0;
      for (const job of h.out) {
        clearTimeout(job.timer);
        job.no(dropped);
      }
      h.out.clear();
      if (busy) h.c.kill("SIGKILL");
      else if (h.c.connected) h.c.disconnect();
    }
    for (const job of this.queue.splice(0)) job.no(dropped);
  }

  /** Every helper killed, now: the worker is exiting. */
  kill(): void {
    for (const h of this.helpers) h.c.kill("SIGKILL");
  }
}

/** A helper's whole life: parse each batch it is sent, answer, and end when the worker lets go of it. */
export function serveHelper(local: Record<Question, Parse>): void {
  process.on("message", (m: HelperAsk) => {
    let answer: HelperAnswer;
    try {
      answer = { job: m.job, docs: local[m.question](m.texts) };
    } catch (e) {
      answer = { job: m.job, error: (e as Error)?.stack ?? String(e) };
    }
    if (process.connected) process.send!(answer);
  });
  process.on("disconnect", () => process.exit(0));
}
