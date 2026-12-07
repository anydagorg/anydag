/**
 * The document routes: listing, reading and writing a text, making, renaming, copying and deleting
 * any kind, a title, a task, a project, an event, a table's cells, and what reads the whole vault —
 * the index, the corpus, the search. `main.py`'s, ported, with three local differences:
 *
 * - **A name is the title** (decision 14). A text made with a `title:` is filed under that title,
 *   verbatim, and the line is dropped when the file's name says it exactly; `/retitle` with
 *   `follow` renames the file to the title and keeps the line only where the name cannot say it.
 * - **Nothing is shared.** `shared` is always empty; the routes that shared are gone.
 * - **Ids are in the files** (decision 5); `vault.ident` mints one lazily when somebody asks.
 */

import { setImmediate as yieldNow } from "node:timers/promises";

import type { Context, Hono } from "hono";

import { isDay, eventOf, whereOf, withEvent, type EventChange, type NoteEvent } from "../../src/note/event";
import { logStamp, withLogEntry } from "../../src/note/log";
import { remindOf, remindProblem, withRemind } from "../../src/note/remind";
import { repeatOf, untilOf, withSeries, withSkipped, type SeriesChange } from "../../src/note/repeat";
import { detachedText, endKept, occurrences, untilProblem } from "../../src/note/series";
import { joinOf, projectNames, projectOf, withJoin, type JoinChange } from "../../src/note/project";
import { tagKey, tagOf } from "../../src/note/tags";
import { dueOf, indexedTask, taskChangeFor, taskOf, withTask, type Task, type TaskChange } from "../../src/note/task";
import { placeOf, projectLogWords, taskLogWords } from "../../src/note/tasklog";
import { inTemplates } from "../../src/note/template";
import { resolveWikiRefs, titleOf, type Ref } from "../../src/refs/extract";
import { type WikiCandidate, type WikiIndex, wikiIndexer } from "../../src/refs/wikilinks";
import type { Session } from "../context";
import { endsBeforeItStarts, placed, withTitle, withoutTitle, zoneIn } from "../frontmatter";
import { type Doc, grammar, type Over, type Parsed } from "../grammar";
import type { Entry } from "../parsing";
import { type Listed, listed, overOfVault } from "../upkeep";
import { anyKind, bodyAs, err, Http, mustExist, mustRead, outsideComponents, recompute, textKind, writeEdit } from "../http";
import { extOf, folderOf, leafOf, titleName, type Kind, type TextKind } from "../names";
import { paced } from "../pace";
import { mimeOf } from "../uploads";
import { Conflict, NotFound, Refused, TAGS_FILE, byKind, type Tree } from "../vault";
import { trashAnswer, trashDays } from "../trash";
import { readPrefs } from "./prefs";
import { relinking } from "../relink";
import { keepingMembers, projectName, refuseClash } from "../projects";
import { graphJson, graphOf } from "../graph";
import { registryOf } from "../tags";
import { CountRefused, TASKS_FILE, highestIn, keepCounted, lastOf, mintNumber } from "../tasknumber";
import {
  CreateBody,
  DeleteBody,
  DraftBody,
  EventBody,
  OccurrenceBody,
  PatchBody,
  PutBody,
  QuizBody,
  RenameBody,
  RetitleBody,
  TableBody,
  TaskBody,
  TaskLogBody,
} from "../schema/docs";

const str = (v: unknown): string => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One attachment as every file route describes it. */
export const fileAnswer = (name: string, id: string | null | undefined, title: string | null | undefined, bytes: number) => {
  const ext = extOf(name);
  return { name, id: id ?? null, title: title ?? null, ext, mime: mimeOf(ext), bytes };
};

/* The texts an answer holds, per answer: `Parsed` hands the same one back while nothing moved. */
const presentOf = new WeakMap<ReadonlyMap<string, Doc | null>, { all: Listed[]; docs: Listed[] }>();

/**
 * What `parsed` made of every listed text that could be read, and those texts — read where the
 * grammar runs, so no text is read on this thread (#287), and not read at all while the kept listing
 * says it has not moved (#280). The stamps are read now, not with the tree: a text written in place
 * whose frontmatter did not move leaves the tree as it was, and only its stamp says so.
 */
async function parsedOf(
  s: Session,
  parsed: Parsed,
  tree: Tree,
): Promise<{ docs: Listed[]; found: ReadonlyMap<string, Doc | null> }> {
  const all = listed(tree);
  const stamps = s.vault.textStamps(tree);
  const entries: Entry[] = [];
  await paced(all, (d) => {
    const stamp = stamps?.get(d.key);
    entries.push(stamp === undefined ? [d.key, d.name, d.kind] : [d.key, d.name, d.kind, stamp]);
  });
  const found = await parsed.of(entries);
  // A text gone between the listing and its reading is not in the answer.
  const had = presentOf.get(found);
  if (had?.all === all) return { docs: had.docs, found };
  const docs: Listed[] = [];
  await paced(all, (d) => {
    if (found.has(d.key)) docs.push(d);
  });
  presentOf.set(found, { all, docs });
  return { docs, found };
}

function fileDocs(tree: Tree) {
  return tree.files
    .filter((n) => tree.ids[n])
    .map((n) => ({
      id: tree.ids[n]!,
      name: n,
      kind: "file",
      title: tree.titles[n] ?? null,
      bytes: tree.sizes[n] ?? 0,
      refs: [],
    }));
}

interface IndexDoc {
  id: string;
  name: string;
  kind: string;
  title: string | null;
  refs: Ref[];
  [more: string]: unknown;
}

/* The last index each vault answered, the listing and parse it was made from, and its JSON once
   asked for: the same answer while neither moved, which is most of the time a page asks (#280). */
const indexes = new WeakMap<
  Parsed,
  { tree: Tree; found: ReadonlyMap<string, Doc | null>; docs: IndexDoc[]; json: Promise<string> | null }
>();

/** Every document with what it says about itself and its references, each `[[wikilink]]` resolved. */
async function indexDocs(s: Session): Promise<IndexDoc[]> {
  return (await indexOf(s)).docs;
}

async function indexOf(s: Session): Promise<{ docs: IndexDoc[]; json: Promise<string> | null }> {
  const tree = await s.vault.tree();
  const parsed = s.index;
  const { docs, found } = await parsedOf(s, parsed, tree);
  const had = indexes.get(parsed);
  if (had && had.tree === tree && had.found === found) return had;
  const now = { tree, found, docs: await indexAnswer(parsed, tree, docs, found, s.vault.templatesFolder()), json: null };
  indexes.set(parsed, now);
  return now;
}

/** The index's answer as the JSON it is sent as, made once per answer. */
async function indexJson(s: Session): Promise<string> {
  const at = await indexOf(s);
  return (at.json ??= jsonListPaced(at.docs).then((list) => `{"docs":${list}}`));
}

/* The graph's JSON, per index answer and the tag list it was coloured with: the same text while
   neither moved, as `indexJson` keeps the index's (#457). */
const graphs = new WeakMap<readonly IndexDoc[], { tags: string | undefined; json: Promise<string> }>();

/**
 * `/__board/graph`: the index as a graph (`server/graph.ts`), a fraction of its size. Nothing is
 * read but the tag list, a few hundred bytes, for the tags' colours.
 */
async function graphText(s: Session): Promise<string> {
  const at = await indexOf(s);
  const tags = s.vault.readRaw(TAGS_FILE)?.toString("utf8");
  const had = graphs.get(at.docs);
  if (had && had.tags === tags) return had.json;
  const json = graphOf(at.docs, registryOf(tags)).then(graphJson);
  graphs.set(at.docs, { tags, json });
  json.catch(() => {
    if (graphs.get(at.docs)?.json === json) graphs.delete(at.docs);
  });
  return json;
}

/* What each vault's index last answered for each text, with the parse and the names it resolved its
   links against: a document whose parse did not move, in a vault whose names did not, answers as it
   did — so a burst of saves resolves the links of what was saved, not of all 50,000 (#280). */
const answered = new WeakMap<
  Parsed,
  {
    named: WikiCandidate[];
    ix: WikiIndex<WikiCandidate>;
    docs: Map<string, { f: Doc | null | undefined; own: boolean; out: IndexDoc }>;
  }
>();

const sameCandidates = (a: readonly WikiCandidate[], b: readonly WikiCandidate[]): boolean =>
  a.length === b.length &&
  a.every((x, i) => {
    const y = b[i]!;
    return x.id === y.id && x.name === y.name && x.kind === y.kind && x.title === y.title && x.task?.number === y.task?.number;
  });

async function indexAnswer(
  parsed: Parsed,
  tree: Tree,
  docs: Listed[],
  found: ReadonlyMap<string, Doc | null>,
  templates: string | null,
): Promise<IndexDoc[]> {
  const files = fileDocs(tree);
  // A `[[wikilink]]` names a document by name (decision 7): which one is the vault's answer now.
  // Every document, then every attachment: built in slices, as is everything below (#287).
  const fresh: WikiCandidate[] = [];
  await paced(docs, (d) =>
    fresh.push({
      id: d.id,
      name: d.name,
      kind: d.kind,
      title: (found.get(d.key)?.title as string | undefined) ?? tree.titles[d.name] ?? null,
      /* What a `#31` names: a task's number — never a template's, which is no task (#716). */
      task: inTemplates(d.name, templates) ? null : ((found.get(d.key)?.task as { number?: number } | undefined) ?? null),
    }),
  );
  for (const f of files) fresh.push(f);
  const prev = answered.get(parsed);
  // The names did not move: the index built over them last time, and every answer it resolved.
  const unmoved = !!prev && sameCandidates(prev.named, fresh);
  let ix: WikiIndex<WikiCandidate>;
  if (unmoved) ix = prev.ix;
  else {
    const building = wikiIndexer<WikiCandidate>();
    await paced(fresh, (c) => building.add(c));
    ix = building;
  }
  const now = new Map<string, { f: Doc | null | undefined; own: boolean; out: IndexDoc }>();
  const out: IndexDoc[] = [];
  await paced(docs, (d) => {
    const f = found.get(d.key);
    const title = (f?.title as string | undefined) ?? tree.titles[d.name] ?? leafOf(d.name);
    /* A template is no task, project or event, here as in the list. */
    const own = !inTemplates(d.name, templates);
    const had = unmoved ? prev.docs.get(d.key) : undefined;
    if (had && had.f === f && had.own === own && had.out.id === d.id && had.out.name === d.name && had.out.title === title) {
      now.set(d.key, had);
      out.push(had.out);
      return;
    }
    const doc: IndexDoc = {
      id: d.id,
      name: d.name,
      kind: d.kind,
      title,
      task: (own && f?.task) || null,
      project: (own && f?.project) || null,
      joins: (own && f?.joins) || null,
      event: (own && f?.event) || null,
      tags: (own && (f?.tags as string[] | undefined)) || null,
      questions: f?.questions ?? null,
      refs: resolveWikiRefs((f?.refs as Ref[] | undefined) ?? [], ix),
    };
    now.set(d.key, { f, own, out: doc });
    out.push(doc);
  });
  answered.set(parsed, { named: unmoved ? prev.named : fresh, ix, docs: now });
  for (const f of files) out.push(f);
  return out;
}

/** What a corpus and a search are asked over, for this request's vault (`server/upkeep.ts`). */
const overOf = (s: Session): Promise<Over> => overOfVault(s.vault);

/**
 * `/__board/corpus`, streamed as the worker cuts it: its parts are the JSON of their docs already,
 * handed on as they come and asked for one at a time as the answer is read (#279) — the corpus of
 * 50,000 files is 140 MB, and nothing of it is held here.
 */
async function corpusAnswer(c: Context, s: Session): Promise<Response> {
  const parts = s.corpus.corpus(await overOf(s));
  const enc = new TextEncoder();
  let opened = false;
  let any = false;
  const stream = new ReadableStream<Uint8Array>({
    async pull(ctl) {
      const head = opened ? "" : '{"docs":[';
      opened = true;
      const got = await parts.next();
      if (got.done) {
        ctl.enqueue(enc.encode(`${head}]}`));
        ctl.close();
        return;
      }
      ctl.enqueue(enc.encode(head + (any ? "," : "") + got.value));
      any = true;
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
  return c.body(stream, 200, { "content-type": "application/json" });
}

/** The zone a time with no offset is read in: the vault's settings, else the app's, else this machine's. */
/**
 * The times an occurrence moved alone is given: what the body sends, read in the vault's zone, else
 * the occurrence's own — an end left out keeping its length when only the start moved.
 */
function occurrenceTimes(
  body: { start?: unknown; end?: unknown },
  was: { start: string; end?: string },
  zone: string,
): { start: string; end: string | null } {
  try {
    const start = typeof body.start === "string" ? placed("start", body.start, zone) : was.start;
    if ("end" in body)
      return { start, end: body.end === null || body.end === undefined ? null : placed("end", str(body.end), zone) };
    return { start, end: start === was.start ? (was.end ?? null) : endKept(was, start, zone) };
  } catch (e) {
    throw err(400, (e as Error).message);
  }
}

/**
 * The file one occurrence becomes (`detachedText`): the series without its three lines, at `at`, with
 * its own place when one is sent, and titled as the series — checked as an event is.
 */
function occurrenceText(
  series: string,
  name: string,
  at: { start: string; end: string | null },
  body: { where?: unknown },
): string {
  let text = detachedText(series, at);
  if ("where" in body) text = withEvent(text, { where: whereOf(body.where) ?? null });
  const occurrence = eventOf(text);
  if (!occurrence || (at.end !== null && occurrence.end !== at.end))
    throw err(400, "an all-day event ends on a date, and a timed one at a time: send `end` in `start`'s form");
  if (endsBeforeItStarts(occurrence))
    throw err(400, `\`${occurrence.end}\` is before \`${occurrence.start}\`: an event ends after it starts`);
  return titleOf(text) ? text : withTitle(text, leafOf(name), "note");
}

/**
 * The second of *this one*'s two writes: the series with the date skipped, over the sha1 it was read
 * at. Refused, the first — the file `copy` — is taken back, so a copy is never left beside a date the
 * series still has; and if even that fails, the answer says which two files to look at.
 */
async function skipOrTakeBack(s: Session, read: { name: string; text: string; base: string }, next: string, copy: string) {
  try {
    await s.vault.write(read.name, "note", next, read.base);
  } catch (e) {
    try {
      await s.vault.delete(copy, "note");
    } catch {
      throw err(
        500,
        `made \`${copy}\` but could not skip its date in \`${read.name}\`, nor take \`${copy}\` back: delete one of the two`,
      );
    }
    if (e instanceof Conflict)
      throw err(409, `\`${read.name}\` changed while its occurrence was being moved; nothing was written, try again`, {
        base: e.base,
        text: e.text,
      });
    throw e;
  }
}

/** The `start` and `end` an event write asks for, each read in the vault's zone; `null` takes one out. */
function timesOf(body: { start?: unknown; end?: unknown }, zone: string): EventChange {
  const change: EventChange = {};
  for (const key of ["start", "end"] as const) {
    if (!(key in body)) continue;
    const raw = body[key];
    if (raw === null) {
      change[key] = null;
      continue;
    }
    try {
      change[key] = placed(key, raw, zone);
    } catch (e) {
      throw err(400, (e as Error).message);
    }
  }
  return change;
}

/**
 * What an event write must leave true of the file it wrote: refused with the reason when it does not.
 * `zone` is the vault's, where a timed start's day is read for a series' `until` (#818).
 */
function eventCheck(name: string, event: NoteEvent | undefined, asked: EventChange, series: SeriesChange, zone: string): void {
  if ((asked.start || asked.end || asked.where || series.repeat) && !event)
    throw err(400, `\`${name}\` is not an event: give it a start as well`);
  /* `until:` and `skip:` belong to a series: on an event that does not repeat they would be lines nobody reads. */
  if ((series.until || series.skip?.length) && !event?.repeat)
    throw err(400, `\`${name}\` does not repeat: give it a \`repeat\` as well as \`until\` or \`skip\``);
  if (!event) return;
  if (asked.end && event.end !== asked.end)
    throw err(400, "an all-day event ends on a date, and a timed one at a time: send `end` in `start`'s form");
  if ((asked.start || asked.end) && endsBeforeItStarts(event))
    throw err(400, `\`${event.end}\` is before \`${event.start}\`: an event ends after it starts — send \`end\` too`);
  /* A series stops on its first day or after, or it is on no day at all (#818). Refused only where the
     write can make one: it sets the rule, sets the stop, or moves the start. A file already written
     that way by hand is still editable in every other line, and still reads as a series on no day. */
  if (asked.start !== undefined || series.until !== undefined || series.repeat !== undefined) {
    const problem = untilProblem(event, zone);
    if (problem) throw err(400, problem);
  }
}

/**
 * The series lines a body asks for, each checked: a `repeat` that is one of the words, an `until`
 * that is a date, a `skip` of dates. `repeat: null` makes it one event again, its `until` and `skip`
 * going with it.
 */
function seriesChangeOf(body: { repeat?: unknown; until?: unknown; skip?: unknown }): SeriesChange {
  const out: SeriesChange = {};
  if ("repeat" in body) {
    if (body.repeat === null) return { repeat: null, until: null, skip: null };
    const repeat = repeatOf(body.repeat);
    if (!repeat)
      throw err(400, `\`${str(body.repeat)}\` is not a repeat: daily, weekdays, weekly, every N weeks, monthly or yearly`);
    out.repeat = repeat;
  }
  if ("until" in body) {
    const until = body.until === null ? null : untilOf(body.until);
    if (until === undefined) throw err(400, `\`${str(body.until)}\` is not a date: write \`until\` YYYY-MM-DD`);
    out.until = until;
  }
  if ("skip" in body) {
    const raw = body.skip === null ? [] : body.skip;
    if (!Array.isArray(raw) || raw.some((d) => dueOf(d) === undefined))
      throw err(400, "`skip` is a list of dates, each YYYY-MM-DD");
    out.skip = raw.length ? (raw as string[]) : null;
  }
  return out;
}

export function zoneOf(s: Session): string {
  return (
    zoneIn(readPrefs(s, "vault")) ?? zoneIn(readPrefs(s, "app")) ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC"
  );
}

/** The vault's next task number, never below one a task in it carries (`server/tasknumber.ts`). */
export async function mint(s: Session): Promise<number> {
  const floor = highestIn((await s.vault.tree()).tasks);
  return mintSync(s, floor);
}

/** {@link mint} with the highest number in the vault already read: one synchronous compare-and-set. */
export function mintSync(s: Session, highest: number): number {
  try {
    return mintNumber(s.vault, highest);
  } catch (e) {
    if (e instanceof CountRefused) throw err(409, e.message);
    throw e;
  }
}

/** Keep the vault's count at or above `numbers`, the tasks about to go to the trash. */
function keepTaskCounted(s: Session, numbers: readonly number[]): void {
  try {
    keepCounted(s.vault, numbers);
  } catch (e) {
    if (e instanceof CountRefused) throw err(409, e.message);
    throw e;
  }
}

/** `text` with an entry for each of `words` at the end of its log, stamped `at` (`src/note/log.ts`, #717). */
function logged(text: string, words: readonly string[], at: string): string {
  return words.reduce((t, w) => withLogEntry(t, { at, text: w }) ?? t, text);
}

/**
 * A change to the task note `name`, recomputed over the text that beat it, with the log's lines for
 * what it changed — the state, the week, the owner (#717, `src/note/tasklog.ts`) — in the same write,
 * so a line somebody added meanwhile stays above them. `edit` is given the text and the task it holds
 * (none for a plain note) and gives the text changed. Answers the task as the routes do.
 */
export async function taskWrite(
  s: Session,
  name: string,
  edit: (text: string, was: Task | undefined) => string,
): Promise<{ name: string; task: ReturnType<typeof indexedTask> | null }> {
  const stamp = logStamp(Date.now(), zoneOf(s));
  const text = await recompute(
    s.vault,
    name,
    "note",
    (t) => {
      const was = taskOf(t);
      const next = edit(t, was);
      return logged(next, taskLogWords(was, taskOf(next)), stamp);
    },
    "the task",
  );
  return { name, task: indexedTask(text, Date.now()) ?? null };
}

/**
 * The line a change of project gives a task's log (#717), from the text before to the text after,
 * with the projects read in `tree`: `Moved to Launch`, `Moved out of Launch` (`placeOf`, #719).
 */
function projectMove(tree: Tree): (from: string, to: string) => string | undefined {
  const names = projectNames(tree.projects, tree.titles);
  return (from, to) => projectLogWords(placeOf(joinOf(from), names, tree.titles), placeOf(joinOf(to), names, tree.titles));
}

/** A note just copied: a task in it is given a number of its own, in place of the one it was copied with. */
async function renumbered(s: Session, name: string): Promise<void> {
  const v = await s.vault.read(name, "note");
  if (!v || taskOf(v.text)?.number === undefined) return;
  const number = await mint(s);
  await recompute(s.vault, name, "note", (t) => (taskOf(t) ? withTask(t, { number }) : t), "the copy's number");
}

/**
 * The name a text made with a title is filed under, and the text it is written with (decision 14):
 * the title verbatim in the asked folder, and the `title:` line dropped when the name says it exactly.
 */
export function titled(asked: string, text: string): { name: string; text: string } {
  const title = titleOf(text);
  if (!title || asked.startsWith("components/")) return { name: asked, text };
  const name = titleName(title, folderOf(asked));
  return { name, text: leafOf(name) === title ? withoutTitle(text) : text };
}

/** A new note made with `text`, filed under its title in `asked`'s folder (`titled`): the name it settled on. A name the store refuses is a 400. */
export async function createTitled(s: Session, asked: string, text: string): Promise<string> {
  const filed = titled(asked, text);
  try {
    return await s.vault.create(filed.name, "note", filed.text);
  } catch (e) {
    if (e instanceof Refused) throw err(400, e.message);
    throw e;
  }
}

/**
 * `c.json`, written a key at a time with the thread handed back between: the listing of 50,000 files
 * is 9 MB of JSON, and in one `JSON.stringify` that is 50 ms every other request waits (#283). The
 * text is the same.
 */
async function jsonPaced(body: Record<string, unknown>): Promise<string> {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined) continue;
    parts.push(`${JSON.stringify(key)}:${JSON.stringify(value)}`);
    await yieldNow();
  }
  return `{${parts.join(",")}}`;
}

/** About how much text an answer is written in at a time. */
const CHUNK = 256 * 1024;

/**
 * A JSON text made already, streamed a slice at a time with the thread handed back between: one
 * encoding of the index's 12 MB on 50,000 files is a pause every other request waits through (#287).
 */
function jsonText(c: Context, text: string): Response {
  const enc = new TextEncoder();
  let i = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(ctl) {
      await yieldNow();
      ctl.enqueue(enc.encode(text.slice(i, (i += CHUNK))));
      if (i >= text.length) ctl.close();
    },
  });
  return c.body(stream, 200, { "content-type": "application/json" });
}

/* Each object's JSON once: an index answer keeps the object of every document that did not move. */
const itemJson = new WeakMap<object, string>();

/** A long array of objects as JSON, a few hundred at a time with the thread handed back between. */
async function jsonListPaced(items: readonly object[]): Promise<string> {
  const parts: string[] = [];
  for (let i = 0; i < items.length; i += 500) {
    parts.push(
      items
        .slice(i, i + 500)
        .map((x) => {
          let json = itemJson.get(x);
          if (json === undefined) itemJson.set(x, (json = JSON.stringify(x)));
          return json;
        })
        .join(","),
    );
    await yieldNow();
  }
  return `[${parts.join(",")}]`;
}

/* The listing's JSON, made once per tree: a kept listing answers the same tree while nothing moved,
   and its 9 MB of JSON was most of what a warm `/__board/list` on 50,000 files cost (#280). */
const listJson = new WeakMap<Tree, { templates: string | null; taskFolder: string; json: Promise<string> }>();

function listOf(t: Tree, templates: string | null, taskFolder: string): Promise<string> {
  const had = listJson.get(t);
  if (had && had.templates === templates && had.taskFolder === taskFolder) return had.json;
  const json = jsonPaced({
    boards: t.boards,
    folders: t.folders,
    notes: t.notes,
    ids: t.ids,
    shared: [],
    titles: t.titles,
    tasks: t.tasks,
    projects: t.projects,
    joins: t.joins,
    events: t.events,
    tags: t.tags,
    templates,
    taskFolder,
    created: t.created,
    quizzes: t.quizzes,
    questions: Object.fromEntries(Object.entries(t.questions).map(([n, q]) => [n, q.length])),
    tables: t.tables,
    files: t.files,
    sizes: t.sizes,
  });
  listJson.set(t, { templates, taskFolder, json });
  return json;
}

/**
 * The `remind` a body asks for: `undefined` when it names none, `null` to take the line out, else the
 * value as it is written (`remindOf`). One that does not read is a 400 that says why (#737).
 */
function remindAsked(body: { remind?: unknown }): string | null | undefined {
  if (!("remind" in body) || body.remind === undefined) return undefined;
  const raw = body.remind;
  if (raw === null || (typeof raw === "string" && raw.trim() === "")) return null;
  const problem = remindProblem(raw);
  if (problem) throw err(400, problem);
  return remindOf(raw)!;
}

export function docRoutes(app: Hono, s: Session): void {
  app.get("/__board/list", async (c) =>
    c.body(await listOf(await s.vault.tree(), s.vault.templatesFolder(), s.vault.tasksFolder()), 200, {
      "content-type": "application/json",
    }),
  );

  app.get("/__board/get", async (c) => {
    const kind = textKind(c.req.query("kind"));
    const name = c.req.query("name") ?? "";
    const v = await mustRead(s.vault, name, kind);
    return c.json({ name, id: await s.vault.peekId(name, kind), text: v.text, base: v.base });
  });

  app.get("/__board/index", async (c) => jsonText(c, await indexJson(s)));

  /* The vault as a graph for the graph view: documents, links and fields, without the references' text. */
  app.get("/__board/graph", async (c) => jsonText(c, await graphText(s)));

  /* One document's references out, each with what it names, and its backlinks — the index read for
     one name, so a client asking about one document is not sent every document's. */
  app.get("/__board/refs", async (c) => {
    const kind = anyKind(c.req.query("kind") ?? "board");
    const name = c.req.query("name") ?? "";
    const docs = await indexDocs(s);
    const me = docs.find((d) => d.name === name && d.kind === kind);
    if (!me) throw err(404, `no ${kind} \`${name}\``);
    const byId = new Map(docs.map((d) => [d.id, d]));
    const brief = (d: IndexDoc) => ({ id: d.id, name: d.name, kind: d.kind, title: d.title ?? null });
    return c.json({
      ...brief(me),
      refs: me.refs.map((r) => ({ ...r, target: byId.has(r.id) ? brief(byId.get(r.id)!) : null })),
      backlinks: docs.flatMap((d) => {
        const r = d === me ? undefined : d.refs.find((x) => x.id === me.id);
        return r ? [{ ...brief(d), type: r.type }] : [];
      }),
    });
  });

  app.get("/__board/corpus", async (c) => corpusAnswer(c, s));

  /* `tag=` keeps the hits in documents carrying that tag (#327), from the listing's tags — so a
     template is left out, as it is from every filter — and with no words lists those documents, by
     title. It narrows what is ranked, before `limit` counts. */
  app.get("/__board/search", async (c) => {
    const q = c.req.query("q") ?? "";
    const asked = c.req.query("tag");
    const tag = asked ? tagOf(asked) : undefined;
    if (asked && !tag) throw err(400, `\`${asked}\` is not a tag: letters, digits, \`_\`, \`-\` and \`/\`, with a letter`);
    const raw = c.req.query("limit");
    const limit = raw === undefined ? undefined : Number(raw);
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) throw err(400, "`limit` is a whole number above zero");
    if (!tag) {
      if (!q.trim()) return c.json({ query: q, hits: [] });
      return c.json(await s.corpus.search(await overOf(s), q, limit));
    }
    const tree = await s.vault.tree();
    const names = Object.keys(tree.tags).filter((n) => tree.tags[n]!.some((t) => tagKey(t) === tagKey(tag)));
    if (q.trim()) return c.json({ ...(await s.corpus.search(await overOf(s), q, limit, names)), tag });
    const carrying = new Set(names);
    const docs: { id: string | null; name: string; kind: TextKind; title: string | null }[] = [];
    for (const kind of ["board", "note", "quiz", "table"] as const)
      for (const name of byKind(tree)[kind])
        if (carrying.has(name)) docs.push({ id: tree.ids[name] ?? null, name, kind, title: tree.titles[name] ?? null });
    const label = (d: (typeof docs)[number]) => d.title ?? leafOf(d.name);
    docs.sort(
      (a, b) =>
        label(a).localeCompare(label(b), undefined, { numeric: true, sensitivity: "base" }) || a.name.localeCompare(b.name),
    );
    return c.json({ query: q, tag, hits: [], docs: limit ? docs.slice(0, limit) : docs, count: docs.length });
  });

  app.get("/__board/resolve", async (c) => {
    const id = c.req.query("id") ?? "";
    const found = await s.vault.resolve(id);
    if (!found) throw err(404, `nothing has the id \`${id}\``);
    return c.json({ id, name: found.name, kind: found.kind });
  });

  /* -- writing a text ---------------------------------------------------------------------- */

  app.post("/__board/patch", async (c) => {
    const name = c.req.query("name") ?? "";
    const current = await mustRead(s.vault, name, "board");
    const { ops, base } = await bodyAs(c, PatchBody);
    if (base !== null && base !== current.base) {
      return c.json({ error: "the board changed underneath this edit", base: current.base, text: current.text }, 409);
    }
    /* An op the board refuses — an id it does not declare, most often an item another writer has
       just deleted — is a 400 about the edit, as the schema says, not the 404 that means the board
       is gone: the page draws a missing board for that one (#930, #997). */
    const { text } = await grammar.patch(current.text, ops).catch((e: unknown) => {
      throw e instanceof Http && e.status === 404 ? err(400, e.message) : e;
    });
    try {
      const after = await s.vault.write(name, "board", text, current.base);
      return c.json({ base: after.base, text: after.text });
    } catch (e) {
      if (e instanceof Conflict)
        return c.json({ error: "the board changed underneath this edit", base: e.base, text: e.text }, 409);
      throw e;
    }
  });

  app.post("/__board/put", async (c) => {
    const kind = textKind(c.req.query("kind"));
    const name = c.req.query("name") ?? "";
    await mustRead(s.vault, name, kind);
    const body = await bodyAs(c, PutBody);
    const after = await s.vault.write(name, kind, body.text, body.base);
    return c.json({ base: after.base, text: after.text });
  });

  app.post("/__board/create", async (c) => {
    const body = await bodyAs(c, CreateBody);
    const kind = body.kind;
    outsideComponents(kind, body.name);
    let text = body.text;
    if (kind === "board") text = await grammar.stamp(text);
    else if (kind === "table") text = (await grammar.table(text, { stamp: true })).text;
    /* A new task is given the vault's next number in the same write that makes it (#716): whatever
       `number:` the text came with — a template's, a copy's, a guess — is somebody else's. */ else if (
      kind === "note" &&
      taskOf(text)
    )
      text = withTask(text, { number: await mint(s) });
    const asked = titled(str(body.name) || kind, text);
    /* Two projects cannot have one name (#719): a project is called its title, else its file's name. */
    if (kind === "note" && projectOf(asked.text)) refuseClash(await s.vault.tree(), titleOf(asked.text) ?? leafOf(asked.name));
    let settled: string;
    try {
      settled = await s.vault.create(asked.name, kind, asked.text, typeof body.id === "string" ? { id: body.id } : {});
    } catch (e) {
      if (e instanceof Refused) throw err(400, e.message);
      throw e;
    }
    const v = await mustRead(s.vault, settled, kind);
    return c.json({ name: settled, id: await s.vault.peekId(settled, kind), base: v.base, text: v.text });
  });

  const rename = (copy: boolean) => async (c: Context) => {
    const body = await bodyAs(c, RenameBody);
    const name = str(body.name);
    const kind = body.kind;
    await mustExist(s.vault, name, kind);
    const to = body.to === undefined || body.to === null ? name : str(body.to);
    outsideComponents(kind, to);
    try {
      if (copy) {
        const settled = await s.vault.rename(name, kind, to, { copy });
        /* A copy of a task is a new task: it keeps nothing of the number but that it has one (#716). */
        if (kind === "note") await renumbered(s, settled);
        return c.json({ name: settled, id: await s.vault.peekId(settled, kind) });
      }
      /* A project called by its file's name is renamed by renaming the file (#719). */
      const tree = await s.vault.tree();
      if (kind === "note" && tree.projects[name] && titleOf((await mustRead(s.vault, name, kind)).text) === undefined)
        refuseClash(tree, leafOf(to), name);
      // A rename keeps the vault's `[[wikilinks]]` to it naming it (`server/relink.ts`), and a project's
      // members naming it (`server/projects.ts`).
      const { result, rejoined } = await keepingMembers(s, name, async () => {
        const got = await relinking(s, () => s.vault.rename(name, kind, to));
        return { name: got.result, relinked: got.relinked };
      });
      return c.json({ name: result.name, id: await s.vault.peekId(result.name, kind), relinked: result.relinked, rejoined });
    } catch (e) {
      if (e instanceof Refused) throw err(400, e.message);
      throw e;
    }
  };
  app.post("/__board/rename", rename(false));
  app.post("/__board/duplicate", rename(true));

  app.post("/__board/delete", async (c) => {
    const body = await bodyAs(c, DeleteBody);
    const name = str(body.name);
    const kind = body.kind;
    await mustExist(s.vault, name, kind);
    /* A number is never given again, also after its task is trashed: the count is kept above it. */
    if (kind === "note") keepTaskCounted(s, [(await s.vault.tree()).tasks[name]?.number ?? 0]);
    // Not a delete for good: the file, its images and its id go into the trash entry
    // `trash` names, and `/__board/trash/restore` puts them back. Only the trash deletes for good.
    const entry = await s.vault.trash(name, kind);
    return c.json({ name: body.name, kind, trash: trashAnswer(entry, trashDays()) });
  });

  /* -- a title ----------------------------------------------------------------------------- */

  app.post("/__board/retitle", async (c) => {
    const body = await bodyAs(c, RetitleBody);
    const name = str(body.name);
    const { kind, title } = body;
    const follow = body.follow === true;
    // A new title is a new name to every `[[wikilink]]` that names it by title, and with `follow` a
    // new file name too: either way the links that named it are kept naming it (`server/relink.ts`).
    /* A project's title is its name, which no other project may have (#719); its members follow it. */
    const tree = await s.vault.tree();
    if (kind === "note" && tree.projects[name] && projectName(tree, name) !== title) refuseClash(tree, title, name);
    const { result, rejoined } = await keepingMembers(s, name, async () => {
      const got = await relinking(s, () =>
        kind === "file" ? retitleFile(s, name, title, follow) : retitleText(s, name, kind, title, follow),
      );
      return { ...got.result, relinked: got.relinked };
    });
    return c.json({ ...result, rejoined });
  });

  /* -- a task, a project, an event -------------------------------------------------------------- */

  app.post("/__board/task", async (c) => {
    const body = await bodyAs(c, TaskBody);
    const name = str(body.name);
    const change: TaskChange = {};
    // Each one read already (`TaskBody`): a field left out is not in `body`.
    for (const key of ["kind", "state", "due", "start", "priority", "who"] as const)
      if (key in body) (change as Record<string, unknown>)[key] = body[key] ?? null;
    /* The project it is in and the milestone it names (#719): two lines of their own, `withJoin`'s. */
    const join: JoinChange = {};
    for (const key of ["project", "milestone"] as const) if (key in body) join[key] = body[key] ?? null;
    if (!Object.keys(change).length && !Object.keys(join).length)
      throw err(400, "expected `kind`, `state`, `due`, `start`, `priority`, `who`, `project` or `milestone`");
    /* A state given to a plain note makes it a task, as a status used to. */
    if (change.state && !("kind" in change)) change.kind = "task";
    if (change.kind === null) {
      for (const k of ["state", "due", "start", "priority", "who"] as const) delete change[k];
      delete join.project;
      delete join.milestone;
    }
    /* Minted once, outside the retries, and only when the task it is for has none: a recomputed edit
       reuses it rather than spending another. */
    let number: number | undefined;
    const tree = await s.vault.tree();
    const highest = highestIn(tree.tasks);
    const moved = projectMove(tree);
    const stamp = logStamp(Date.now(), zoneOf(s));
    const text = await recompute(
      s.vault,
      name,
      "note",
      (t) => {
        const was = taskOf(t);
        const asks =
          Object.entries(change).some(([k, v]) => k !== "kind" && v !== null) || Object.values(join).some((v) => v !== null);
        if (!was && !change.kind && asks)
          throw err(400, `\`${name}\` is not a task: send \`kind: "task"\` or a \`state\` as well`);
        let next = withTask(t, taskChangeFor(t, change));
        if (Object.keys(join).length) next = withJoin(next, join);
        const now = taskOf(next);
        if (now && now.number === undefined) next = withTask(next, { number: (number ??= mintSync(s, highest)) });
        /* The log's lines for a change of state, owner or project, in the same write (#717): recomputed
           with the rest, so a line somebody added meanwhile stays above them. */
        const move = was && now ? moved(t, next) : undefined;
        return logged(next, [...taskLogWords(was, now), ...(move ? [move] : [])], stamp);
      },
      "the task",
    );
    return c.json({ name, task: indexedTask(text, Date.now()) ?? null, joins: joinOf(text) ?? null });
  });

  app.post("/__board/task/log", async (c) => {
    // One line at the end of the task's log, a person's or an agent's words (#717): recomputed over
    // the text that beat it on a conflict, so two lines added at once both land.
    const body = await bodyAs(c, TaskLogBody);
    const name = str(body.name);
    const entry = { at: logStamp(Date.now(), zoneOf(s)), text: body.text };
    await recompute(
      s.vault,
      name,
      "note",
      (t) => {
        if (!taskOf(t)) throw err(400, `\`${name}\` is not a task: only a task keeps a log`);
        return withLogEntry(t, entry) ?? t;
      },
      "the log",
    );
    return c.json({ name, entry });
  });

  /* What the next mint would give, read and not written: what a dry run of `anydag tasks convert` shows. */
  app.get("/__board/task/number", async (c) => {
    const floor = highestIn((await s.vault.tree()).tasks);
    const last = lastOf(s.vault.readRaw(TASKS_FILE)?.toString("utf8"));
    return c.json({ last, next: Math.max(last, floor) + 1 });
  });

  app.post("/__board/task/number", async (c) => {
    // A writer that makes a task in its own text — the task's own page — asks for its number here.
    return c.json({ number: await mint(s) });
  });

  app.post("/__board/event", async (c) => {
    const body = await bodyAs(c, EventBody);
    const name = str(body.name);
    const zone = zoneOf(s);
    const change = timesOf(body, zone);
    /* A place is a line, as written: an address, or a link the page opens (#735). A blank one is none. */
    if ("where" in body) change.where = whereOf(body.where) ?? null;
    const series = seriesChangeOf(body);
    /* A reminder is its own line, written after the event's (`withRemind`, #737). */
    const remind = remindAsked(body);
    if (!Object.keys(change).length && !Object.keys(series).length && remind === undefined)
      throw err(400, "expected `start`, `end`, `where`, `repeat`, `until`, `skip` or `remind`");
    /* A writer that read the file says so — the calendar, or an agent answering *all* for a series —
       and a stale read is a 409, at once with another write as after it (`writeEdit`, #907). */
    const text = await writeEdit(
      s.vault,
      name,
      "note",
      (t) => {
        const other = Object.values(change).some((v) => v !== null) || remind ? otherKind(name, t) : undefined;
        if (other) throw err(400, other);
        const asked = { ...change };
        const was = eventOf(t);
        if (asked.start && !("end" in asked) && was?.end !== undefined && isDay(was.end) !== isDay(asked.start)) asked.end = null;
        /* A plain note made an event is written `kind: event` with its start (`eventChangeFor`), and an
           event made a plain note again loses that line with its times — its place stays, unread. */
        const lines = withSeries(withEvent(t, asked), series);
        const next = remind === undefined ? lines : withRemind(lines, remind);
        eventCheck(name, eventOf(next), asked, series, zone);
        if (remind && !eventOf(next)) throw err(400, `\`${name}\` is not an event: give it a start as well`);
        return next;
      },
      body.base,
      "the event",
    );
    return c.json({ name, event: eventOf(text) ?? null });
  });

  /* One occurrence of a series moved or changed alone — *this one* (#736): two writes, the new file
     and then the series' `skip:`, and the first taken back when the second is refused, so a copy is
     never left beside a day the series still has. *All* is the route above, on the series' file. */
  app.post("/__board/event/occurrence", async (c) => {
    const body = await bodyAs(c, OccurrenceBody);
    const name = str(body.name);
    const date = dueOf(body.date);
    if (!date) throw err(400, `\`${str(body.date)}\` is not a date: write it YYYY-MM-DD`);
    const zone = zoneOf(s);
    const current = await mustRead(s.vault, name, "note");
    if (body.base != null && body.base !== current.base) throw new Conflict(current.base, current.text);
    const event = eventOf(current.text);
    if (!event?.repeat) throw err(400, `\`${name}\` does not repeat: change it with /__board/event`);
    const was = occurrences(event, date, date, zone).find((o) => o.date === date);
    if (!was) throw err(400, `\`${name}\` has no occurrence on ${date}`);
    const remind = remindAsked(body);
    const detached = occurrenceText(current.text, name, occurrenceTimes(body, was, zone), body);
    const text = remind === undefined ? detached : withRemind(detached, remind);
    /* Named after the series' title, and dated: its title says what it is, its name which day. */
    const copy = await s.vault.create(titleName(`${titleOf(text) ?? leafOf(name)} ${date}`, folderOf(name)), "note", text);
    await skipOrTakeBack(s, { name, text: current.text, base: current.base }, withSkipped(current.text, event.skip, date), copy);
    return c.json({
      name,
      event: eventOf((await mustRead(s.vault, name, "note")).text) ?? null,
      copy,
      id: await s.vault.peekId(copy, "note"),
      occurrence: eventOf((await mustRead(s.vault, copy, "note")).text),
    });
  });

  /* -- a table ----------------------------------------------------------------------------- */

  app.get("/__board/table", async (c) => {
    const name = c.req.query("name") ?? "";
    const tab = c.req.query("tab") || undefined;
    const view = ["1", "true", "yes"].includes(c.req.query("view") ?? "");
    const stamp = ["1", "true", "yes"].includes(c.req.query("stamp") ?? "");
    let current = await mustRead(s.vault, name, "table");
    let got: Awaited<ReturnType<typeof grammar.table>> | null = null;
    if (stamp) {
      for (let i = 0; ; i++) {
        if (i === 4) throw err(409, `\`${name}\` kept changing; try again`);
        current = await mustRead(s.vault, name, "table");
        got = await grammar.table(current.text, { stamp: true });
        if (!got.changed) break;
        try {
          current = await s.vault.write(name, "table", got.text, current.base);
          break;
        } catch (e) {
          if (!(e instanceof Conflict)) throw e;
        }
      }
    }
    if (!got || tab || view) got = await grammar.table(current.text, { view, ...(tab ? { tab } : {}) });
    if (tab && !got.table.tabs.length) throw err(404, `no tab \`${tab}\` in \`${name}\``);
    return c.json({
      name,
      id: await s.vault.peekId(name, "table"),
      base: current.base,
      ...got.table,
      title: (got.table.title as string | null | undefined) ?? leafOf(name),
    });
  });

  app.post("/__board/table", async (c) => {
    const body = await bodyAs(c, TableBody);
    const name = str(body.name);
    const { ops, base } = body;
    for (let i = 0; i < 4; i++) {
      const current = await mustRead(s.vault, name, "table");
      if (base !== null && base !== current.base) {
        return c.json({ error: "the table changed underneath this edit", base: current.base, text: current.text }, 409);
      }
      const got = await grammar.table(current.text, { ops });
      const answer = {
        name,
        changed: got.changed,
        minted: got.minted ?? { tabs: [], columns: [], rows: [] },
        diagnostics: got.table.diagnostics,
      };
      if (!got.changed) return c.json({ ...answer, base: current.base, text: current.text });
      try {
        const after = await s.vault.write(name, "table", got.text, current.base);
        return c.json({ ...answer, base: after.base, text: after.text });
      } catch (e) {
        if (!(e instanceof Conflict)) throw e;
        if (base !== null) return c.json({ error: "the table changed underneath this edit", base: e.base, text: e.text }, 409);
      }
    }
    throw err(409, `\`${name}\` kept changing underneath the edit; try again`);
  });

  /*
   * `{name, base?, ops}`: a quiz edited one question at a time, by its `{#id}` —
   * `src/quiz/ops.ts` through the grammar, and every other byte of the quiz left alone. The table's
   * loop: with no `base` a write that meets a moved text is recomputed from the text that beat it.
   */
  app.post("/__board/quiz", async (c) => {
    const body = await bodyAs(c, QuizBody);
    const name = str(body.name);
    const { ops, base } = body;
    for (let i = 0; i < 4; i++) {
      const current = await mustRead(s.vault, name, "quiz");
      if (base !== null && base !== current.base) {
        return c.json({ error: "the quiz changed underneath this edit", base: current.base, text: current.text }, 409);
      }
      const got = await grammar.quiz(current.text, false, ops);
      const answer = { name, changed: got.changed, ids: got.ids ?? [], diagnostics: got.diagnostics ?? [] };
      if (!got.changed) return c.json({ ...answer, base: current.base, text: current.text });
      try {
        const after = await s.vault.write(name, "quiz", got.text, current.base);
        return c.json({ ...answer, base: after.base, text: after.text });
      } catch (e) {
        if (!(e instanceof Conflict)) throw e;
        if (base !== null) return c.json({ error: "the quiz changed underneath this edit", base: e.base, text: e.text }, 409);
      }
    }
    throw err(409, `\`${name}\` kept changing underneath the edit; try again`);
  });

  /* -- what the grammar says about one text ---------------------------------------------------- */

  app.get("/__board/diagnostics", async (c) => {
    const kind = textKind(c.req.query("kind"));
    if (kind === "note") throw err(400, "a note has no diagnostics: it is Markdown, and any Markdown is a note");
    const name = c.req.query("name") ?? "";
    const v = await mustRead(s.vault, name, kind);
    return c.json(await grammar.diagnose(name, v.text, kind));
  });

  /*
   * What is wrong with a text that is not a file yet: `{text, kind?, name?}`, answered
   * exactly as `GET` answers for a file of that kind, and nothing read or written — so an agent
   * drafting documents that name each other can check each before any is written. `name` only
   * labels the answer.
   */
  app.post("/__board/diagnostics", async (c) => {
    const body = await bodyAs(c, DraftBody);
    const kind = body.kind;
    const name = typeof body.name === "string" && body.name ? body.name : "draft";
    return c.json(await grammar.diagnose(name, body.text, kind));
  });

  app.get("/__board/fences", async (c) => {
    const v = await mustRead(s.vault, c.req.query("name") ?? "", "board");
    return c.json(await grammar.fences(v.text));
  });
}

/** Why a note of another kind takes no event's lines (#719): a task's dates and a project's are its own. */
function otherKind(name: string, text: string): string | undefined {
  if (taskOf(text)) return `\`${name}\` is a task: its dates are its \`start\` and \`due\`, set through /__board/task`;
  if (projectOf(text)) return `\`${name}\` is a project: its date is its \`target\`, set through /__board/project`;
  return undefined;
}

/** `/retitle` for a text: the `title:` line, and with `follow` the file renamed to the title. */

export async function retitleText(s: Session, name: string, kind: TextKind, title: string, follow: boolean) {
  await mustRead(s.vault, name, kind);
  let settled = name;
  if (follow) {
    const want = titleName(title, folderOf(name));
    // A name already in the title's family — `Plan 2` titled `Plan` — is left alone, or titling a
    // document twice would walk it along the numbers.
    const family = new RegExp(`^${esc(want)} \\d+$`, "i").test(name);
    if (want !== name && !family) {
      // The line is rewritten where there is one, in the step that moves the file; whether one is
      // needed at all is known once the name is settled.
      const edit = (t: string) => (titleOf(t) !== undefined ? withTitle(t, title, kind) : t);
      try {
        settled = await s.vault.rename(name, kind, want, { edit });
      } catch (e) {
        if (e instanceof Refused) throw err(400, e.message);
        throw e;
      }
    }
  }
  const says = follow && leafOf(settled) === title;
  await recompute(s.vault, settled, kind, (t) => (says && titleOf(t) === undefined ? t : withTitle(t, title, kind)), "the title");
  return { name: settled, id: await s.vault.peekId(settled, kind), title };
}

/** `/retitle` for an attachment: its title is the vault's record, and `follow` renames its file. */
async function retitleFile(s: Session, name: string, title: string, follow: boolean) {
  await mustExist(s.vault, name, "file" as Kind);
  let settled = name;
  const ext = extOf(name);
  const said = title.toLowerCase().endsWith(`.${ext}`) ? title.slice(0, -ext.length - 1) : title;
  if (follow) {
    const want = `${titleName(said, folderOf(name))}.${ext}`;
    const family = new RegExp(`^${esc(want.slice(0, -ext.length - 1))} \\d+\\.${esc(ext)}$`, "i").test(name);
    if (!(want === name || family)) {
      try {
        settled = await s.vault.rename(name, "file", want);
      } catch (e) {
        if (e instanceof NotFound) throw err(404, `no file \`${name}\``);
        if (e instanceof Refused) throw err(400, e.message);
        throw e;
      }
    }
  }
  await s.vault.titleFile(settled, title);
  return { name: settled, id: await s.vault.peekId(settled, "file"), title };
}
