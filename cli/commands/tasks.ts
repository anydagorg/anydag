import { canonical, lf } from "../../src/board/eol";
import { lcs } from "../../src/note/lcs";
import { nameKey } from "../../src/note/project";
import { inTemplates } from "../../src/note/template";

import { ApiError, EXIT } from "../api";
import { bool } from "../args";
import { type Named, type Plan, planConversion, type Source, type Step, textFor } from "../convert";
import { emit, type Command, type Ctx } from "../context";

/**
 * `anydag tasks convert` (#722): the task, project and event files written before v0.2, made the new
 * ones. A person runs it; nothing else does.
 *
 * **An op list over routes**: the listing, each note's text and sha1, a task number minted a task at
 * a time, and one whole-text write per file under the sha1 it was read at. A write refused because the
 * file changed is reported and never sent again. `--dry-run` sends only reads.
 */

interface Listed {
  notes: string[];
  titles?: Record<string, string>;
  projects?: Record<string, unknown>;
  created?: Record<string, string>;
  templates?: string | null;
}

interface Count {
  last: number;
  next: number;
}

/** What a file's lines were and are. */
interface Change {
  name: string;
  what: Step["what"];
  template: boolean;
  number?: number;
  project?: string;
  before: string[];
  after: string[];
  /** The lines as a diff, `- ` for one that goes and `+ ` for one that comes, in order. */
  lines: string[];
  /** What the person is told about it. */
  notes: string[];
  /** What the store does to the file beside the lines (#649): said by a dry run. */
  form: string[];
}

/** The lines that differ, and what the store does to a file beside them (#649). */
function changed(s: Step, text: string, number: number | undefined): Change {
  const old = s.source.text;
  const a = canonical(old).split("\n");
  const b = canonical(text).split("\n");
  const lines: string[] = [];
  const before: string[] = [];
  const after: string[] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...lcs(a, b), [a.length, b.length] as [number, number]]) {
    for (; i < x; i++) {
      before.push(a[i]!);
      lines.push(`- ${a[i]}`);
    }
    for (; j < y; j++) {
      after.push(b[j]!);
      lines.push(`+ ${b[j]}`);
    }
    i++;
    j++;
  }
  const form: string[] = [];
  if (lf(old) !== old) form.push("its line endings become LF, as in every file the app writes");
  if (old.charCodeAt(0) === 0xfeff) form.push("its byte-order mark goes, as in every file the app writes");
  return {
    name: s.source.name,
    what: s.what,
    template: s.template,
    ...(number === undefined ? {} : { number }),
    ...(s.project === undefined ? {} : { project: s.project }),
    before,
    after,
    lines,
    notes: s.notes,
    form,
  };
}

/** Every note of the vault, as it is now, and the ones that went between the listing and the read. */
async function readVault(ctx: Ctx) {
  const listed = await ctx.api.get<Listed>("/__board/list");
  const sources: Source[] = [];
  const gone: Named[] = [];
  for (const name of listed.notes) {
    try {
      const got = await ctx.api.get<{ text: string; base: string }>("/__board/get", { name, kind: "note" });
      sources.push({
        name,
        text: got.text,
        base: got.base,
        title: listed.titles?.[name] ?? name.slice(name.lastIndexOf("/") + 1),
        created: listed.created?.[name] ?? "",
        template: inTemplates(name, listed.templates),
      });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      gone.push({ name, why: "it went away while the command ran" });
    }
  }
  const existing = new Map<string, string>();
  for (const name of Object.keys(listed.projects ?? {}).sort()) {
    const key = nameKey(listed.titles?.[name] ?? name.slice(name.lastIndexOf("/") + 1));
    if (!existing.has(key)) existing.set(key, name);
  }
  return { plan: planConversion(sources, existing), gone };
}

/** Why a write that failed is a file skipped rather than a run that cannot go on. */
function skipped(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null;
  /* A write's 409 hands back the text that won; the task count's, which has none, says itself. */
  if (e.status === 409) return "base" in e.body ? "it changed while the command ran, and was not overwritten" : e.message;
  if (e.status === 404) return "it went away while the command ran";
  return null;
}

interface Run {
  dry: boolean;
  files: Change[];
  skipped: Named[];
  /** The vault's task count, before and after: written to `.anydag/tasks.json` by each number minted. */
  count?: { last: number; becomes: number };
}

/** What `--dry-run` would write, each numbered task given the numbers the vault would give next. */
async function preview(ctx: Ctx, plan: Plan): Promise<Run> {
  const tasks = plan.steps.filter((s) => s.numbered).length;
  const count = tasks ? await ctx.api.get<Count>("/__board/task/number") : undefined;
  let next = count?.next ?? 0;
  const files = plan.steps.map((s) => {
    const number = s.numbered ? next++ : undefined;
    return changed(s, textFor(plan, s, number), number);
  });
  return { dry: true, files, skipped: [], ...(count ? { count: { last: count.last, becomes: next - 1 } } : {}) };
}

/** Write each step under the sha1 it was read at; `run` fills as it goes, so a run that stops can still say how far it got. */
async function apply(ctx: Ctx, plan: Plan, run: Run): Promise<void> {
  /* Each project note that is waiting, with the task that was skipped. */
  const held = new Map<string, string>();
  for (const s of plan.steps) {
    const { name, base } = s.source;
    const waiting = s.what === "project" ? held.get(name) : undefined;
    if (waiting !== undefined) {
      run.skipped.push({ name, why: `not converted yet: ${waiting} in its folder was skipped` });
      continue;
    }
    try {
      const number = s.numbered ? (await ctx.api.post<{ number: number }>("/__board/task/number")).number : undefined;
      const text = textFor(plan, s, number);
      await ctx.api.post("/__board/put", { text, base }, { name, kind: "note" });
      run.files.push(changed(s, text, number));
    } catch (e) {
      const why = skipped(e);
      if (why === null) throw e;
      run.skipped.push({ name, why });
      if (s.folder !== undefined) held.set(s.folder, name);
    }
  }
}

const some = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

const counts = (files: readonly Change[]) => {
  const of = (what: Step["what"]) => files.filter((f) => f.what === what && !f.template).length;
  return {
    tasks: of("task"),
    projects: of("project"),
    events: of("event"),
    templates: files.filter((f) => f.template).length,
    joined: of("member"),
  };
};

/** The report's closing lines: how many of each, and everything left alone or skipped, with why. */
function summary(plan: Plan, run: Run): string[] {
  const n = counts(run.files);
  const what = `${some(n.tasks, "task")}, ${some(n.projects, "project")} and ${some(n.events, "event")}`;
  const out = [run.dry ? `Would convert ${what}. Nothing was written.` : `Converted ${what}.`];
  const be = (count: number) => (run.dry ? "would be" : count === 1 ? "was" : "were");
  if (n.templates) out.push(`${some(n.templates, "template")} ${be(n.templates)} converted too, with no number.`);
  if (n.joined) out.push(`${some(n.joined, "task")} already in the new form ${be(n.joined)} given a project's line.`);
  if (plan.kinded) out.push(plan.kinded === 1 ? "1 note says its kind already." : `${plan.kinded} notes say their kind already.`);
  if (plan.others)
    out.push(
      `${some(plan.others, "other note or event", "other notes and events")} in a project's folder ${be(plan.others)} put in no project: only tasks are. Add a \`project:\` line to one that belongs.`,
    );
  if (!run.dry) for (const f of run.files) for (const note of f.notes) out.push(`${f.name}: ${note}`);
  if (plan.left.length) out.push("", "Left alone:", ...plan.left.map((l) => `  ${l.name} — ${l.why}`));
  if (run.skipped.length)
    out.push("", "Skipped — run the command again to convert them:", ...run.skipped.map((l) => `  ${l.name} — ${l.why}`));
  return out;
}

/** Every file a dry run would write, each with the lines that go and the lines that come. */
function previewLines(run: Run): string[] {
  const out: string[] = [];
  for (const f of run.files) {
    const as = f.what === "member" ? "task, given its project's line" : f.what;
    out.push(`${f.name}  (${f.template ? `${as} template` : as})`);
    out.push(...f.lines.map((l) => `  ${l}`.trimEnd()), ...[...f.notes, ...f.form].map((note) => `  (${note})`), "");
  }
  if (run.count)
    out.push(
      ".anydag/tasks.json  (the vault's task count)",
      `  - "last": ${run.count.last}`,
      `  + "last": ${run.count.becomes}`,
      "",
    );
  return out;
}

function print(ctx: Ctx, plan: Plan, run: Run): void {
  const answer = {
    dryRun: run.dry,
    ...counts(run.files),
    files: run.files,
    ...(run.count ? { count: run.count } : {}),
    leftAlone: plan.left,
    skipped: run.skipped,
    kinded: plan.kinded,
    others: plan.others,
  };
  emit(ctx, answer, () => {
    for (const line of run.dry ? previewLines(run) : []) ctx.io.out(line);
    for (const line of summary(plan, run)) ctx.io.out(line);
  });
}

export const TASKS: Command[] = [
  {
    name: ["tasks", "convert"],
    args: "",
    summary: "make the old task, project and event files the new ones — try --dry-run first",
    help: [
      "For a vault written before `kind:` lines. A note with `status: todo`, `in-progress` or `done` becomes `kind: task` with the next number and that state; a note with `project: active`, `paused` or `done` becomes `kind: project` (its `hue:` goes), and the tasks in its folder gain a `project:` line; an event with no kind gains `kind: event`. No file is moved or renamed, and a line of yours that is in the way leaves the file as it is.",
      "--dry-run prints every file and every line that would change, and writes nothing. A file that changes while the command runs is skipped and named (exit 3): run it again. A second run changes nothing. There is no undo: copy the folder, or commit it, first.",
    ].join("\n\n"),
    flags: [{ name: "dry-run", type: "boolean", help: "print every file and line that would change, and write nothing" }],
    routes: [
      "GET /__board/list",
      "GET /__board/get",
      "GET /__board/task/number",
      "POST /__board/task/number",
      "POST /__board/put",
    ],
    async run(ctx, p) {
      const { plan, gone } = await readVault(ctx);
      if (bool(p, "dry-run")) {
        const run = await preview(ctx, plan);
        run.skipped.push(...gone);
        print(ctx, plan, run);
        return gone.length ? EXIT.conflict : EXIT.ok;
      }
      const run: Run = { dry: false, files: [], skipped: [...gone] };
      try {
        await apply(ctx, plan, run);
      } catch (e) {
        /* What was written stays written: say how far it got before saying what stopped it. */
        print(ctx, plan, run);
        throw e;
      }
      print(ctx, plan, run);
      return run.skipped.length ? EXIT.conflict : EXIT.ok;
    },
  },
];
