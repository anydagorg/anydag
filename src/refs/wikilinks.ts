/**
 * `[[wikilinks]]` and `![[embeds]]` — a vault is somebody's Obsidian folder,
 * and its notes link the way Obsidian's do. `[[Meeting notes]]`, `[[Projects/Plan]]`,
 * `[[Plan#Budget]]`, `[[Plan|the plan]]` and `![[diagram.png]]` are drawn and followed **by name**,
 * and never rewritten to `dag:` — the file is the person's, and a second editor that changed their
 * links under them would be a reason not to open it here at all.
 *
 * So a wikilink holds a name and not an id. What it points at is decided by whoever has the vault's
 * list — the server for the index (and so the backlinks), the page for drawing — through one
 * function, `resolveWiki`, so the two cannot come to disagree about what `[[Plan]]` means.
 *
 * **`#31` is a link too** (#716): a task named by the vault's number for it. Written in a note's text
 * it is drawn and followed like a wikilink, and resolved the same way — by whoever has the list, here
 * — so it is in the task's backlinks. An inline `#tag` is not a tag in this format (tags are a line
 * in the frontmatter), so a `#` and digits are free to mean a task.
 *
 * Browser-free and alias-free: `extract.ts` imports it, and the grammar runs that.
 */
import type { Nodes, Parent, PhrasingContent, Root } from "mdast";

import { quizNameOf } from "../board/oldQuiz";

/** One `[[…]]` in a text: what it names, the heading or block after `#`, and the words after `|`. */
export interface Wikilink {
  embed: boolean;
  target: string;
  part?: string;
  alias?: string;
  /** Exactly what was written, brackets and `!` included. */
  raw: string;
  index: number;
}

/** `!?[[…]]`, on one line, holding no bracket. The inside is split by `parseInner`. */
export const WIKILINK = /(!?)\[\[([^[\]\n]+?)\]\]/g;

/** `target#part|alias` — the alias at the first `|` (or `\|`, a table's spelling), the part at the first `#`. */
function parseInner(inner: string): { target: string; part?: string; alias?: string } {
  const bar = inner.search(/\\?\|/);
  const head = bar < 0 ? inner : inner.slice(0, bar);
  const alias =
    bar < 0
      ? undefined
      : inner
          .slice(bar)
          .replace(/^\\?\|/, "")
          .trim();
  const hash = head.indexOf("#");
  const target = (hash < 0 ? head : head.slice(0, hash)).trim();
  const part = hash < 0 ? undefined : head.slice(hash + 1).trim();
  return { target, ...(part ? { part } : {}), ...(alias ? { alias } : {}) };
}

/** Every wikilink in a run of plain text, in order. `[[#Heading]]` names this note, and has no target. */
export function wikilinksIn(text: string): Wikilink[] {
  const out: Wikilink[] = [];
  for (const m of text.matchAll(WIKILINK)) {
    const inner = parseInner(m[2]!);
    if (!inner.target && !inner.part) continue;
    out.push({ embed: m[1] === "!", ...inner, raw: m[0], index: m.index! });
  }
  return out;
}

/* -- `#31`, a task by its number -------------------------------------------------------------- */

/**
 * `#` and one to nine digits, standing on their own: not after a letter, a digit, `_`, `&` (an HTML
 * entity, `&#31;`), `#`, `/` or `\` (a path or a URL's fragment, an escape), and not followed by a
 * letter, a digit or `_` (`#31a`, a colour like `#1e1e1e`).
 */
const TASK_REF = /(?<![\p{L}\p{N}_&#/\\])#(\d{1,9})(?![\p{L}\p{N}_])/gu;

/** One `#31` in a text: the number, exactly what was written, and where. */
export interface TaskRef {
  number: number;
  raw: string;
  index: number;
}

/** Every `#31` in a run of plain text, in order. */
export function taskRefsIn(text: string): TaskRef[] {
  const out: TaskRef[] = [];
  for (const m of text.matchAll(TASK_REF)) {
    const number = Number(m[1]);
    if (number >= 1) out.push({ number, raw: m[0], index: m.index! });
  }
  return out;
}

const TASK_PROTOCOL = "task:";

/** What the remark plugin puts on the link a `#31` becomes. */
export const taskUrl = (number: number): string => `${TASK_PROTOCOL}${number}`;

/** The number a `task:` URL names, or `null` for any other URL. */
export function parseTaskUrl(url: string): number | null {
  const m = /^task:(\d{1,9})$/.exec(url);
  return m ? Number(m[1]) : null;
}

/** Whether a reference's URL is one written by name or number — a wikilink or a `#31` — which goes back as typed. */
export const typedRef = (href: string): boolean => parseWikiUrl(href) !== null || parseTaskUrl(href) !== null;

/** A wikilink or a `#31`, as one run of text holds them, in order: what the plugin and the writer walk. */
type Found = ({ type: "wiki" } & Wikilink) | ({ type: "task" } & TaskRef);

export function linksIn(text: string): Found[] {
  const wikis = wikilinksIn(text).map((w) => ({ type: "wiki" as const, ...w }));
  /* A `#31` inside a `[[…]]` is part of what the wikilink names (`[[Plan#31]]`), never a link of its own. */
  const tasks = taskRefsIn(text)
    .filter((t) => !wikis.some((w) => t.index >= w.index && t.index < w.index + w.raw.length))
    .map((t) => ({ type: "task" as const, ...t }));
  return [...wikis, ...tasks].sort((a, b) => a.index - b.index);
}

/* -- the URL a drawn wikilink carries ---------------------------------------------------------- */

const PROTOCOL = "wiki:";

/** What the remark plugin puts on the link it makes: the target, and the part after a `#`. */
export const wikiUrl = (target: string, part?: string): string =>
  `${PROTOCOL}${encodeURIComponent(target)}${part ? `#${encodeURIComponent(part)}` : ""}`;

export function parseWikiUrl(url: string): { target: string; part?: string } | null {
  if (!url.startsWith(PROTOCOL)) return null;
  const rest = url.slice(PROTOCOL.length);
  const hash = rest.indexOf("#");
  try {
    const target = decodeURIComponent(hash < 0 ? rest : rest.slice(0, hash));
    const part = hash < 0 ? undefined : decodeURIComponent(rest.slice(hash + 1));
    return { target, ...(part ? { part } : {}) };
  } catch {
    return null;
  }
}

/* -- the remark plugin --------------------------------------------------------------------------- */

/** The text of a link: its alias, else what it names — `Plan › Budget` for `[[Plan#Budget]]`. */
export const wikiLabel = (w: Pick<Wikilink, "target" | "part" | "alias">): string =>
  w.alias ?? (w.part ? (w.target ? `${w.target} › ${w.part}` : w.part) : w.target);

/** One text node's value as the phrasing it stands for: text, and a link or an image per wikilink or `#31`. */
function split(value: string): PhrasingContent[] | null {
  const found = linksIn(value);
  return found.length ? around(value, found, drawn) : null;
}

/** What a wikilink or a `#31` is drawn as: a link, or an image for an embed. */
function drawn(w: Found): PhrasingContent {
  if (w.type === "task")
    return {
      type: "link",
      url: taskUrl(w.number),
      children: [{ type: "text", value: w.raw }],
      data: { hProperties: { "data-dag-task-ref": String(w.number) } },
    };
  const url = wikiUrl(w.target, w.part);
  return w.embed
    ? { type: "image", url, alt: w.alias ?? w.target, data: { hProperties: { "data-dag-wiki": w.raw } } }
    : {
        type: "link",
        url,
        children: [{ type: "text", value: wikiLabel(w) }],
        data: { hProperties: { "data-dag-wiki": w.raw } },
      };
}

/** `value` as phrasing: the text between the links `found` in it, and `each` of them made a node. */
function around(value: string, found: readonly Found[], each: (w: Found) => PhrasingContent): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  let at = 0;
  for (const w of found) {
    if (w.index > at) out.push({ type: "text", value: value.slice(at, w.index) });
    out.push(each(w));
    at = w.index + w.raw.length;
  }
  if (at < value.length) out.push({ type: "text", value: value.slice(at) });
  return out;
}

/**
 * Turns every `[[…]]` in text into a link, and every `![[…]]` into an image, both with a `wiki:` URL,
 * and every `#31` into a link with a `task:` one.
 * Code is code: an inline code span or a fenced block is a different node and is never looked in. A
 * link's own text is not either — `[see [[x]]](https://…)` is one link, not two.
 */
export function wikilinkTree(tree: Root): void {
  const walk = (n: Nodes) => {
    if (n.type === "link" || n.type === "linkReference") return;
    if (!("children" in n)) return;
    const parent = n as Parent;
    for (let i = 0; i < parent.children.length; i++) {
      const c = parent.children[i] as Nodes;
      if (c.type === "text") {
        const parts = split(c.value);
        if (parts) {
          parent.children.splice(i, 1, ...(parts as Parent["children"]));
          i += parts.length - 1;
        }
      } else walk(c);
    }
  };
  walk(tree);
}

/** The plugin, for `remarkPlugins={[remarkGfm, remarkWikilinks]}`. */
export function remarkWikilinks() {
  return (tree: Root) => wikilinkTree(tree);
}

/* -- what a wikilink names ----------------------------------------------------------------------- */

/** A document as resolution needs it: its vault path (a note's without `.md`), its kind and its title. */
export interface WikiCandidate {
  id: string;
  name: string;
  kind: string;
  title?: string | null;
  /** A task's own fields: its number is what a `#31` names. */
  task?: { number?: number } | null;
}

const fold = (s: string): string =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/\\/g, "/")
    .replace(/^\.?\/+/, "");

/** What resolution reads off one document, folded once. */
interface Entry<D> {
  doc: D;
  /** The name it is filed by: the document's, or what a `.quiz.md` note was called as a quiz. */
  name: string;
  at: number;
}

/**
 * The vault's list arranged for resolution: each document under its folded name, under every tail
 * of its path that starts after a `/` (its leaf among them), and under its title. Built once per list
 * and kept beside it (`indexOf`), so resolving a link is a few map lookups — it used to be three
 * passes over every document per link, and a 5,000-note vault with 150,000 links took five minutes
 * of the server's only thread to answer `/__board/index`.
 */
export interface WikiIndex<D extends WikiCandidate> {
  resolve(target: string): D | undefined;
  /** The task a `#31` names: the one carrying that number — the shortest name of two that both do. */
  task(number: number): D | undefined;
}

const push = <D>(m: Map<string, Entry<D>[]>, k: string, e: Entry<D>) => {
  const had = m.get(k);
  if (had) had.push(e);
  else m.set(k, [e]);
};

function wikiIndex<D extends WikiCandidate>(docs: readonly D[]): WikiIndex<D> {
  const ix = wikiIndexer<D>();
  for (const doc of docs) ix.add(doc);
  return ix;
}

/**
 * Whether `a` is what a name means before `b`: the shortest path wins a tie, then the first by name,
 * then a name that is the document's own — a note `plan` beside `plan.quiz.md` — then the first in
 * the list.
 */
function nearer<D extends WikiCandidate>(a: Entry<D>, b: Entry<D>): boolean {
  if (a.name.length !== b.name.length) return a.name.length < b.name.length;
  if (a.name !== b.name) return a.name < b.name;
  const own = Number(a.name === a.doc.name) - Number(b.name === b.doc.name);
  return own === 0 ? a.at < b.at : own > 0;
}

/**
 * A `WikiIndex` filled a document at a time, in the list's order — for the server, which builds one
 * over 50,000 documents in slices rather than hold its one thread for the whole of it (#287).
 */
export function wikiIndexer<D extends WikiCandidate>(): WikiIndex<D> & { add(doc: D): void } {
  const names = new Map<string, Entry<D>[]>();
  const tails = new Map<string, Entry<D>[]>();
  const titles = new Map<string, Entry<D>[]>();
  const numbers = new Map<string, Entry<D>[]>();
  let count = 0;
  const add = (doc: D) => {
    const e = { doc, name: doc.name, at: count++ };
    const file = (at: Entry<D>) => {
      const n = fold(at.name);
      push(names, n, at);
      for (let i = n.indexOf("/"); i >= 0; i = n.indexOf("/", i + 1)) push(tails, n.slice(i + 1), at);
    };
    file(e);
    /* A quiz was named without its suffix (`board/oldQuiz.ts`), and a link written then still finds it. */
    const quiz = quizNameOf(doc.name);
    if (quiz) file({ ...e, name: quiz });
    if (doc.title) push(titles, fold(doc.title), e);
    if (doc.task?.number) push(numbers, String(doc.task.number), e);
  };
  const pick = (m: Map<string, Entry<D>[]>, wants: Set<string>): D | undefined => {
    let best: Entry<D> | undefined;
    for (const w of wants) {
      for (const e of m.get(w) ?? []) {
        if (!best || nearer(e, best)) best = e;
      }
    }
    return best?.doc;
  };
  return {
    add,
    resolve(target) {
      const t = fold(target.trim());
      if (!t) return undefined;
      const bare = t.replace(/\.md$/, "").replace(/\.(?:note|board|table)$/, "");
      const wants = new Set([t, bare]);
      return pick(names, wants) ?? pick(tails, wants) ?? pick(titles, wants);
    },
    task(number) {
      return pick(numbers, new Set([String(number)]));
    },
  };
}

/* One index per list, for as long as the list lives: the page's index and the server's list are
   replaced, never changed in place, so a list seen before is the same documents. */
const built = new WeakMap<readonly WikiCandidate[], WikiIndex<WikiCandidate>>();

function indexOf<D extends WikiCandidate>(docs: readonly D[]): WikiIndex<D> {
  let ix = built.get(docs) as WikiIndex<D> | undefined;
  if (!ix) {
    ix = wikiIndex(docs);
    built.set(docs, ix as unknown as WikiIndex<WikiCandidate>);
  }
  return ix;
}

/**
 * The document `[[target]]` names, Obsidian's way. A path matches a document's name exactly, or as
 * its tail (`[[Plan]]` finds `Projects/Plan`), case aside; the shortest path wins a tie, then the
 * first in order. A note may be named with its `.md` and a board with its suffix's `.board`; an
 * attachment always with its extension, which is part of its name. Failing a name, a title.
 *
 * `docs` must not be changed after it is first asked about: the index built for it is kept.
 */
export function resolveWiki<D extends WikiCandidate>(target: string, docs: readonly D[]): D | undefined {
  return indexOf(docs).resolve(target);
}

/** The task `#number` names in `docs`, through the same kept index as {@link resolveWiki}. */
export function resolveTask<D extends WikiCandidate>(number: number, docs: readonly D[]): D | undefined {
  return indexOf(docs).task(number);
}

/* -- writing them back --------------------------------------------------------------------------- */

/**
 * A run of text as mdast that keeps every wikilink and every `#31` exactly as written.
 * `remark-stringify` escapes a `[` in text, so a block somebody edited in the note editor came back
 * `\[\[Plan]]` — a link nobody else can follow any more — and a `#` that starts a line comes back
 * `\#31`. An `html` node is printed verbatim, which is what both need.
 */
export function keepWikilinks(value: string): PhrasingContent[] {
  const found = linksIn(value);
  return found.length ? around(value, found, (w) => ({ type: "html", value: w.raw })) : [{ type: "text", value }];
}
