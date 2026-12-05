/**
 * What `anydag tasks convert` does to a whole vault (#722), decided from what the routes answered and
 * with nothing sent: which notes change, how, and in what order; which are left alone, and why. One
 * note's lines are `src/note/convert.ts`'s; this adds the rules that take more than one note.
 *
 * - **A project was a folder.** The old project note directly in it — the first by name when there
 *   are two — becomes the project, and every task under it, the innermost folder winning, gains a
 *   `project:` line with its name. A task already `kind: task` gains it too: it is in the folder. No
 *   other kind of document is put in a project, and no file moves.
 * - **Two projects cannot share a name** (#719). Of two old ones the first by file name is converted;
 *   one named like a `kind: project` the vault has is left. Its tasks are converted with no line, and
 *   gain it on a run after one of the two is renamed.
 * - **Numbers go to the oldest task first**, by the listing's `created`, then the name.
 * - **Project notes are written last**, so a folder is still an old project while any of its tasks is
 *   unwritten: a run that skipped one holds the project back, and the next run finishes both.
 * - **A template** is converted so the notes made from it are what they were: with no number, which is
 *   given to the note made, in no project, and without making its folder one.
 */
import { type Convertible, convertible, convertNote, joinable, type OldNote, readOld } from "../src/note/convert";
import { folderOf, joinOf, nameKey } from "../src/note/project";
import { taskOf } from "../src/note/task";

/** One note as `GET /__board/get` and the listing say it. */
export interface Source {
  name: string;
  text: string;
  base: string;
  /** What it is called: the listing's title. */
  title: string;
  created: string;
  /** Whether it is in the vault's templates folder. */
  template: boolean;
}

/** One write the conversion makes. */
export interface Step {
  source: Source;
  /** What it becomes; `member` is a task already `kind: task` that gains its project's line. */
  what: Convertible["is"] | "member";
  template: boolean;
  /** Whether it is given the vault's next number. */
  numbered: boolean;
  /** The project it is put in. */
  project?: string;
  /** The old project note of the folder it is in, which waits for it. */
  folder?: string;
  /** What the person is told about it. */
  notes: string[];
}

export interface Named {
  name: string;
  why: string;
}

export interface Plan {
  /** In the order they are written. */
  steps: Step[];
  left: Named[];
  /** Notes whose `kind:` already says what they are. */
  kinded: number;
  /** Notes and events in a converting project's folder that are in no project: only tasks are put in one. */
  others: number;
  /** The keys of the projects the vault has already, which {@link textFor} reads each note by. */
  projects: ReadonlySet<string>;
}

/** An old project's folder: its note, what it is called, and whether it is being converted. */
interface Folder {
  note: string;
  title: string;
  converts: boolean;
}

interface Read {
  source: Source;
  old: OldNote;
}

const byName = (a: Read, b: Read): number => (a.source.name < b.source.name ? -1 : 1);
const byAge = (a: Step, b: Step): number =>
  a.source.created.localeCompare(b.source.created) || (a.source.name < b.source.name ? -1 : 1);

const isProject = (old: OldNote): boolean => old.is === "project" || (old.is === "left" && old.was === "project");

const step = (source: Source, what: Step["what"], extra: Partial<Step> = {}): Step => ({
  source,
  what,
  template: source.template,
  numbered: what === "task" && !source.template,
  notes: [],
  ...extra,
});

/** The innermost old project folder `name` is under, or `undefined`. */
function folderFor(name: string, folders: ReadonlyMap<string, Folder>): Folder | undefined {
  for (let at = folderOf(name); at; at = folderOf(at)) {
    const found = folders.get(at);
    if (found) return found;
  }
  return undefined;
}

/** The old project notes: the ones converted, those refused a taken name, and the folders they name. */
function projectsOf(reads: readonly Read[], existing: ReadonlyMap<string, string>) {
  const taken = new Map(existing);
  const steps: Step[] = [];
  const left: Named[] = [];
  const folders = new Map<string, Folder>();
  for (const { source, old } of reads.filter((r) => !r.source.template && isProject(r.old)).sort(byName)) {
    const key = nameKey(source.title);
    const other = taken.get(key);
    let converts = false;
    if (old.is === "left") left.push({ name: source.name, why: old.why });
    else if (other !== undefined)
      left.push({
        name: source.name,
        why: `a project is called ${source.title} already (${other}): two cannot share a name, so rename one and run again`,
      });
    else if (old.is === "project") {
      taken.set(key, source.name);
      converts = true;
      steps.push(step(source, "project", { notes: old.notes }));
    }
    const folder = folderOf(source.name);
    if (folder && !folders.has(folder)) folders.set(folder, { note: source.name, title: source.title, converts });
  }
  return { steps, left, folders };
}

/** A task, old or new, as it stands in an old project's folder: the line it gains, or why it gains none. */
function placed(source: Source, folder: Folder | undefined): Partial<Step> {
  if (!folder) return {};
  if (!folder.converts) return { notes: [`it is in the folder of ${folder.note}, which stays as it is: no \`project:\` line`] };
  if (!joinable(source.text, folder.title)) return { folder: folder.note, notes: ["it keeps its own `project:` line"] };
  return { folder: folder.note, project: folder.title };
}

/** A note in `others` is one a person might have expected the folder's project to hold, and it does not. */
const unjoined = (r: Read, folder: Folder | undefined): boolean =>
  !!folder?.converts && !joinOf(r.source.text) && !taskOf(r.source.text);

/** What one note that is no old project comes to. */
function sorted(r: Read, folder: Folder | undefined, plan: Plan): void {
  const { source, old } = r;
  switch (old.is) {
    case "task":
      plan.steps.push(step(source, "task", placed(source, folder)));
      return;
    case "event":
      plan.steps.push(step(source, "event"));
      break;
    case "kinded": {
      plan.kinded++;
      const into = taskOf(source.text) ? placed(source, folder) : {};
      if (into.project !== undefined) {
        plan.steps.push(step(source, "member", into));
        return;
      }
      break;
    }
    case "left": {
      const hint =
        old.was === "task" && folder?.converts
          ? ` — it is in the project ${folder.title}, so give it \`project: ${folder.title}\` when you put this right`
          : "";
      plan.left.push({ name: source.name, why: `${old.why}${hint}` });
      return;
    }
    /* An old project note is `projectsOf`'s, and never reaches here. */
    case "project":
    case "none":
      break;
  }
  if (unjoined(r, folder)) plan.others++;
}

/**
 * The conversion of a vault: `sources` every note in it, `existing` the projects it has already,
 * `kind: project`, each name's key to its note.
 */
export function planConversion(sources: readonly Source[], existing: ReadonlyMap<string, string>): Plan {
  const keys = new Set(existing.keys());
  const reads = sources.map((source) => ({ source, old: readOld(source.text, keys) }));
  const found = projectsOf(reads, existing);
  const plan: Plan = { steps: [], left: found.left, kinded: 0, others: 0, projects: keys };
  for (const r of reads) {
    if (r.source.template) {
      if (convertible(r.old)) plan.steps.push(step(r.source, r.old.is, r.old.is === "project" ? { notes: r.old.notes } : {}));
      else if (r.old.is === "left") plan.left.push({ name: r.source.name, why: r.old.why });
      else if (r.old.is === "kinded") plan.kinded++;
    } else if (!isProject(r.old)) sorted(r, folderFor(r.source.name, found.folders), plan);
  }
  plan.steps.sort(byAge);
  plan.steps.push(...found.steps);
  plan.left.sort((a, b) => (a.name < b.name ? -1 : 1));
  return plan;
}

/** The text a step writes, with the number it was given. */
export function textFor(plan: Plan, s: Step, number: number | undefined): string {
  return convertNote(s.source.text, { number, project: s.project, projects: plan.projects })!;
}
