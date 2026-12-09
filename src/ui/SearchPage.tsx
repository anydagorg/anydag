import { LayoutTemplate, Plus, Search, X } from "lucide-react";
import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import { itemName } from "@/board/types";
import type { BoardTree, FileKind } from "@/board/useBoard";
import { tagKey } from "@/note/tags";
import { hueVars } from "@/render/hue";
import { docKey, groupsOf } from "@/search/results";
import { useSearch } from "@/search/useSearch";
import type { Found, FoundDoc } from "@/search/wire";

import { best, fileHay, termsOf } from "./findMatch";
import { ICON, KindMark } from "./KindMark";
import { ListRow } from "./ListRow";
import { useSidebar } from "./Shell";
import { LoadingLine, StateForm } from "./StateForm";
import { useTagList, hueOfTag, type TagInfo } from "./tags/tagStore";
import { openTemplates } from "./templates";
import { Toolbar } from "./Toolbar";
import { entriesOf, keyOf, leaf, type Entry } from "./tree";
import { IconButton } from "./controls";

/** What a match is in, in the words of the person reading the list rather than the file's. */
const WHAT: Record<string, string> = {
  title: "title",
  md: "text",
  note: "sticky note",
  image: "caption",
  prompt: "prompt",
  question: "question",
  file: "file name",
  heading: "heading",
  paragraph: "paragraph",
  list: "list",
  quote: "quote",
  code: "code",
  table: "table",
  equation: "equation",
};

/** A diagram's kind as a word in the result line, lower case like the rest of it — "git graph", "C4". */
function kindWord(what: string): string {
  const name = itemName(what);
  return /^[A-Z0-9]+$/.test(name) ? name : name.toLowerCase();
}

/** What is typed when a tag is being picked: `#` and the start of its name. */
const TAG_TYPED = /^#([^\s#]*)$/;
/** What is typed to open a task by its number (#716): `#31`. A tag needs a letter, so digits alone are never one. */
const TASK_TYPED = /^#(\d{1,9})$/;

/** What `#31` typed into the box names: the number, and the task carrying it — of two, the shortest name. */
function typedTask(
  query: string,
  tasks: Readonly<Record<string, { number?: number }>>,
): { number: number; name: string | null } | null {
  const m = TASK_TYPED.exec(query.trim());
  if (!m) return null;
  const number = Number(m[1]);
  let name: string | null = null;
  /* Two tasks with one number: the shortest name, then the lesser, as a `#31` in a note resolves. */
  for (const [n, t] of Object.entries(tasks))
    if (t.number === number && (name === null || n.length < name.length || (n.length === name.length && n < name))) name = n;
  return { number, name };
}

/** Each kind the switch offers, in the order the server's records carry them. */
const KINDS: readonly { id: FileKind; label: string }[] = [
  { id: "board", label: "Boards" },
  { id: "note", label: "Notes" },
  { id: "quiz", label: "Quizzes" },
  { id: "table", label: "Tables" },
  { id: "file", label: "Files" },
];

/** How many name matches the page draws: the server's own ceiling on a query's hits, so one answer
 * is one list. */
const NAMES = 40;

type Kind = "all" | FileKind;

/** What Enter opens, in the order the page draws the rows. */
type Opening =
  | { type: "note"; name: string }
  | { type: "tag"; name: string }
  | { type: "hit"; hit: Found }
  | { type: "file"; entry: Entry }
  | { type: "doc"; doc: FoundDoc }
  | { type: "board" }
  | null;

function openingOf(n: {
  numbered: { name: string | null } | null;
  picking: boolean;
  offered: readonly TagInfo[];
  groups: readonly Found[][];
  names: readonly Entry[];
  docs: readonly FoundDoc[];
  miss: boolean;
}): Opening {
  if (n.numbered?.name) return { type: "note", name: n.numbered.name };
  if (n.picking) return n.offered[0] ? { type: "tag", name: n.offered[0].name } : null;
  const first = n.groups[0]?.[0];
  if (first) return { type: "hit", hit: first };
  if (n.names[0]) return { type: "file", entry: n.names[0] };
  if (n.docs[0]) return { type: "doc", doc: n.docs[0] };
  return n.miss ? { type: "board" } : null;
}

/** Whether what is typed found nothing at all: a name, a passage or a folder. */
function isMiss(n: {
  tag: boolean;
  picking: boolean;
  numbered: boolean;
  words: string;
  settled: boolean;
  groups: number;
  names: number;
  docs: number;
}): boolean {
  return (
    !n.tag &&
    !n.picking &&
    !n.numbered &&
    n.words.trim().length > 0 &&
    n.settled &&
    n.groups === 0 &&
    n.names === 0 &&
    n.docs === 0
  );
}

/** Whether the first answer is still on its way and nothing is drawn yet. */
const isSearching = (words: string, settled: boolean, passages: number, docs: number): boolean =>
  words.trim().length > 0 && !settled && passages === 0 && docs === 0;

/** What Enter opens, run against the page's own doors. */
function openOpening(
  opening: Opening,
  on: {
    open(kind: FileKind, name: string): void;
    pickTag(name: string): void;
    openHit(hit: Found): void;
    create(kind: "board" | "note"): void;
  },
): void {
  if (!opening) return;
  if (opening.type === "note") {
    on.open("note", opening.name);
    return;
  }
  if (opening.type === "tag") {
    on.pickTag(opening.name);
    return;
  }
  if (opening.type === "hit") {
    on.openHit(opening.hit);
    return;
  }
  if (opening.type === "file") {
    on.open(opening.entry.kind, opening.entry.name);
    return;
  }
  if (opening.type === "doc") {
    on.open(opening.doc.kind, opening.doc.name);
    return;
  }
  on.create("board");
}

/** The keys the query's field owns: Enter opens, Down goes to the rows, Escape lets go. */
function fieldKey(
  e: KeyboardEvent<HTMLInputElement>,
  on: { query: string; tag: string | null; enter(): void; firstRow(): void; clear(): void; dropTag(): void },
): void {
  if (e.key === "Enter") {
    e.preventDefault();
    on.enter();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    on.firstRow();
  } else if (e.key === "Backspace" && on.tag && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) {
    e.preventDefault();
    on.dropTag();
  } else if (e.key === "Escape" && (on.query || on.tag)) {
    e.preventDefault();
    if (on.query) on.clear();
    else on.dropTag();
  }
}

/** The rows are buttons: the arrows, Home and End move between them as any list's do. */
function rowKey(e: KeyboardEvent<HTMLDivElement>, all: readonly HTMLElement[]): void {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const at = all.indexOf(e.target as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
  const to = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : Math.min(Math.max(at + step, 0), all.length - 1);
  all[to]?.focus();
}

/** Why a file row says what it is: a task and an event are notes with a frontmatter that says so. */
function factOf(name: string, kind: FileKind, list: BoardTree): string {
  if (list.tasks[name]) return "task";
  return list.events[name] ? "event" : kind;
}

/** One passage: its words around the match, marked, and what the match is. */
function HitRow({ hit, onOpen }: { hit: Found; onOpen(hit: Found): void }) {
  return (
    <ListRow
      as="li"
      className="dag-search__row"
      mark={<KindMark kind={hit.kind} name={hit.name} />}
      name={
        <button
          type="button"
          className="dag-search__go dag-listrow__main"
          data-dag-search-row=""
          data-dag-hit={hit.name}
          data-dag-hit-kind={hit.kind}
          data-dag-hit-part={hit.part ?? ""}
          title={hit.title ?? leaf(hit.name)}
          onClick={() => onOpen(hit)}
          onAuxClick={(e) => {
            if (e.button !== 1) return;
            e.preventDefault();
            onOpen(hit);
          }}
        >
          <span className="dag-search__snippet">
            {hit.runs.map((r, i) => (r.hit ? <mark key={i}>{r.text}</mark> : <span key={i}>{r.text}</span>))}
          </span>
        </button>
      }
      facts={WHAT[hit.what] ?? kindWord(hit.what)}
    />
  );
}

/** A file's own row: its name opens it, and its kind is the fact. */
function FileRow({
  kind,
  name,
  title,
  list,
  onOpen,
}: {
  kind: FileKind;
  name: string;
  title: string | null;
  list: BoardTree;
  onOpen(kind: FileKind, name: string): void;
}) {
  return (
    <ListRow
      as="li"
      className="dag-search__row"
      mark={<KindMark kind={kind} name={name} />}
      name={
        <button
          type="button"
          className="dag-search__go dag-listrow__main"
          data-dag-search-row=""
          {...{ [`data-dag-${kind}`]: name }}
          title={name}
          onClick={() => onOpen(kind, name)}
          onAuxClick={(e) => {
            if (e.button !== 1) return;
            e.preventDefault();
            onOpen(kind, name);
          }}
        >
          {title ?? leaf(name)}
        </button>
      }
      facts={factOf(name, kind, list)}
    />
  );
}

/** A file that matched by its name only. */
const NameRow = ({ entry, list, onOpen }: { entry: Entry; list: BoardTree; onOpen(kind: FileKind, name: string): void }) => (
  <FileRow kind={entry.kind} name={entry.name} title={entry.title ?? null} list={list} onOpen={onOpen} />
);

/** A document carrying a tag and no words: the same row, with no passage to show. */
const DocRow = ({ doc, list, onOpen }: { doc: FoundDoc; list: BoardTree; onOpen(kind: FileKind, name: string): void }) => (
  <FileRow kind={doc.kind} name={doc.name} title={doc.title} list={list} onOpen={onOpen} />
);

/** A group of rows under one heading: a file's passages, the names, or the documents under a tag. */
function GroupSection({
  label,
  facts,
  hook,
  children,
}: {
  label: string;
  facts: string | null;
  hook?: Record<string, string>;
  children: ReactNode;
}) {
  return (
    <section className="dag-search__section" {...hook}>
      <h2 className="dag-search__heading">
        <span className="dag-voice-label">{label}</span>
        {facts ? <span className="dag-voice-fact">{facts}</span> : null}
      </h2>
      <ul className="dag-search__rows">{children}</ul>
    </section>
  );
}

/** The query a `#31` names, as one row: the task carrying it, or a line saying no task does. */
function NumberedTask({
  number,
  name,
  titles,
  onOpen,
}: {
  number: number;
  name: string | null;
  titles: Readonly<Record<string, string>>;
  onOpen(name: string): void;
}) {
  return (
    <section className="dag-search__section" aria-label="Task" data-dag-search-numbered={number}>
      <h2 className="dag-search__heading">
        <span className="dag-voice-label">Task</span>
      </h2>
      {name ? (
        <ul className="dag-search__rows">
          <ListRow
            as="li"
            className="dag-search__row"
            mark={<KindMark kind="note" name={name} />}
            name={
              <button
                type="button"
                className="dag-search__go dag-listrow__main"
                data-dag-search-row=""
                data-dag-search-task={name}
                onClick={() => onOpen(name)}
              >
                {titles[name] ?? leaf(name)}
              </button>
            }
            facts={`#${number}`}
          />
        </ul>
      ) : (
        <StateForm
          heading="h2"
          title={`No task is #${number}`}
          sentence="Task numbers are set on a task's own page."
          data={{ "data-dag-search-task-none": "" }}
          className="dag-search__state"
        />
      )}
    </section>
  );
}

/** The tags `#` offers while one is being picked, or a line saying none matches. */
function TagOptions({
  offered,
  reading,
  typed,
  onPick,
}: {
  offered: readonly TagInfo[];
  reading: boolean;
  typed: string;
  onPick(name: string): void;
}) {
  return (
    <section className="dag-search__section" aria-label="Tags" data-dag-search-tags="">
      <h2 className="dag-search__heading">
        <span className="dag-voice-label">Tags</span>
      </h2>
      {offered.length > 0 ? (
        <ul className="dag-search__rows">
          {offered.map((t) => (
            <ListRow
              key={t.name}
              as="li"
              className="dag-search__row"
              mark={<span className="dag-tag__dot" style={hueVars(t.hue)} aria-hidden="true" />}
              name={
                <button
                  type="button"
                  className="dag-search__go dag-listrow__main"
                  data-dag-search-row=""
                  data-dag-search-tag-option={t.name}
                  onClick={() => onPick(t.name)}
                >
                  {t.name}
                </button>
              }
              facts={t.count === 1 ? "1 document" : `${t.count} documents`}
            />
          ))}
        </ul>
      ) : reading ? (
        <LoadingLine label="Reading the tags…" className="dag-panel__loading" />
      ) : (
        <StateForm
          heading="h2"
          title={`No tag matches “${typed}”`}
          sentence="Tags come from a document's frontmatter."
          data={{ "data-dag-search-tags-empty": "" }}
          className="dag-search__state"
        />
      )}
    </section>
  );
}

/** What a miss offers: the words as a board or a note, and a note from a template. */
function MakeRows({ word, onCreate }: { word: string; onCreate(kind: "board" | "note"): void }) {
  return (
    <div className="dag-search__make">
      {/* The board first: it is what Enter on a miss makes. */}
      <button type="button" className="dag-search__new" data-dag-hits-new-board="" onClick={() => onCreate("board")}>
        <Plus {...ICON} aria-hidden="true" />
        <span className="dag-search__make-name">New board “{word}”</span>
      </button>
      <button type="button" className="dag-search__new" data-dag-hits-new-note="" onClick={() => onCreate("note")}>
        <Plus {...ICON} aria-hidden="true" />
        <span className="dag-search__make-name">New note “{word}”</span>
      </button>
      {/* The words typed are the title, and the template is chosen next. */}
      <button
        type="button"
        className="dag-search__new"
        data-dag-hits-new-from-template=""
        onClick={() => openTemplates({ title: word })}
      >
        <LayoutTemplate {...ICON} aria-hidden="true" />
        <span className="dag-search__make-name">New note “{word}” from template…</span>
      </button>
    </div>
  );
}

/**
 * **Search** (#677, decision 2.2): the page the find-and-run field's last row opens, in a tab of its
 * own. Its header is the page header's contract — where you are (*Search*), then the query and the
 * switch by kind — and its body is one list:
 *
 * - **Every passage, grouped by the file it is in**; the file is the group's heading in the label
 *   voice, and each passage is a `ListRow` (#664) that opens the file at it.
 * - **The files that matched by name only**, under *Names*: a file that matched both ways is its
 *   passage group and is not listed twice.
 * - **A tag narrows it** (`#` offers the vault's tags), and `#31` names the task carrying that
 *   number, as the card did before it (#327, #716). A query that matches nothing offers to make the
 *   file (#665).
 *
 * The server does the matching and ranking (`GET /__board/search`, `useSearch`); this page draws
 * what it answers and never changes the order. The only client-side narrowing is the kind switch:
 * it hides rows, it never re-ranks them.
 */
export function SearchPage({
  query,
  list,
  snapshot = false,
  onQuery,
  onOpen,
  onOpenAt,
  onField,
}: {
  query: string;
  list: BoardTree;
  snapshot?: boolean;
  onQuery(query: string): void;
  onOpen(kind: FileKind, name: string): void;
  onOpenAt(kind: FileKind, name: string, part?: string): void;
  onField(): void;
}) {
  /* The tag chip in the box (#327): only the documents carrying it, names and text alike. */
  const [tag, setTag] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("all");
  const known = useTagList();
  const sidebar = useSidebar();
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);

  /* `#` and the start of a name: the tags to pick from, and no search until one is picked. */
  const picking = TAG_TYPED.exec(query);
  const pickingWhat = picking ? (picking[1] ?? "") : null;
  const offered = useMemo(() => {
    if (pickingWhat === null) return [];
    const typed = tagKey(pickingWhat);
    return (known ?? [])
      .filter((t) => t.count > 0 && tagKey(t.name).includes(typed) && (!tag || tagKey(t.name) !== tagKey(tag)))
      .sort((a, b) => Number(!tagKey(a.name).startsWith(typed)) - Number(!tagKey(b.name).startsWith(typed)))
      .slice(0, 8);
  }, [pickingWhat, known, tag]);
  /* `#31`: the task carrying that number, opened with Enter (#716). */
  const numbered = useMemo(() => typedTask(query, list.tasks), [query, list.tasks]);
  const words = picking ? "" : query;
  const { hits, docs, settled } = useSearch(words, tag);

  /* The passages, grouped by the file they are in — the server's order kept — then the files that
     matched by name and have none: one row per file either way. */
  const passages = useMemo(() => hits.filter((h) => h.what !== "title"), [hits]);
  const grouped = useMemo(() => groupsOf(hits), [hits]);
  const groupKeys = useMemo(() => new Set(grouped.map((g) => docKey(g[0]!))), [grouped]);
  /* Names are the listing's, matched by the same words the field uses (`findMatch.ts`): a file
     without a title in its frontmatter is still found by its name, as the card found it. */
  const entries = useMemo(
    () =>
      entriesOf(
        { boards: list.boards, notes: list.notes, quizzes: list.quizzes, tables: list.tables, files: list.files },
        list.titles,
      ),
    [list],
  );
  const nameHays = useMemo(() => entries.map(fileHay), [entries]);
  const terms = useMemo(() => termsOf(words), [words]);
  const named = useMemo(() => {
    if (picking || terms.length === 0) return [];
    const found = best(nameHays, terms, NAMES).filter((e) => !groupKeys.has(keyOf(e)));
    if (!tag) return found;
    /* A tag keeps the names carrying it, as the card did (#327); an attachment carries none. */
    return found.filter((e) => e.kind !== "file" && (list.tags[e.name] ?? []).some((t) => tagKey(t) === tagKey(tag)));
  }, [picking, terms, nameHays, groupKeys, tag, list.tags]);
  const count = useMemo(() => {
    const out = new Map<FileKind, number>();
    for (const h of passages) out.set(h.kind, (out.get(h.kind) ?? 0) + 1);
    for (const d of docs) out.set(d.kind, (out.get(d.kind) ?? 0) + 1);
    for (const e of named) out.set(e.kind, (out.get(e.kind) ?? 0) + 1);
    return out;
  }, [passages, docs, named]);
  const offeredKinds = KINDS.filter((k) => (count.get(k.id) ?? 0) > 0);
  const total = passages.length + docs.length + named.length;

  const kindMatches = useCallback((k: FileKind) => kind === "all" || kind === k, [kind]);
  const shownGroups = useMemo(() => grouped.filter((g) => kindMatches(g[0]!.kind)), [grouped, kindMatches]);
  const shownNames = useMemo(() => named.filter((e) => kindMatches(e.kind)), [named, kindMatches]);
  const shownDocs = useMemo(() => (picking ? [] : docs.filter((d) => kindMatches(d.kind))), [picking, docs, kindMatches]);
  const shownResults = shownGroups.reduce((n, g) => n + g.length, 0) + shownNames.length + shownDocs.length;
  const shownFiles = shownGroups.length + shownNames.length + shownDocs.length;

  const miss = isMiss({
    tag: !!tag,
    picking: picking !== null,
    numbered: numbered !== null,
    words,
    settled,
    groups: shownGroups.length,
    names: shownNames.length,
    docs: shownDocs.length,
  });

  const openHit = useCallback((h: Found) => onOpenAt(h.kind, h.name, h.part ?? undefined), [onOpenAt]);

  const create = useCallback(
    (made: "board" | "note") => {
      const title = query.trim();
      if (!title || !sidebar) return;
      sidebar.create(made, "", title);
    },
    [query, sidebar],
  );

  const pickTag = (name: string) => {
    setTag(name);
    onQuery("");
    input.current?.focus();
  };

  const dropTag = () => {
    setTag(null);
    input.current?.focus();
  };

  const open = (opening: Opening) => openOpening(opening, { open: onOpen, pickTag, openHit, create });

  const enter = () =>
    open(
      openingOf({ numbered, picking: picking !== null, offered, groups: shownGroups, names: shownNames, docs: shownDocs, miss }),
    );

  const firstRow = () => results.current?.querySelector<HTMLElement>("[data-dag-search-row]")?.focus();

  return (
    <div className="dag-search" data-dag-search-page="">
      {!snapshot ? (
        <SearchHeader
          query={query}
          tag={tag}
          known={known}
          offeredKinds={offeredKinds}
          count={count}
          total={total}
          kind={kind}
          input={input}
          onQuery={onQuery}
          onKind={setKind}
          onField={onField}
          onDropTag={dropTag}
          onKey={(e) => fieldKey(e, { query, tag, enter, firstRow, clear: () => onQuery(""), dropTag })}
        />
      ) : null}

      <main className="dag-search__main">
        <div
          className="dag-search__scroll"
          ref={results}
          onKeyDown={(e) => rowKey(e, Array.from(results.current?.querySelectorAll<HTMLElement>("[data-dag-search-row]") ?? []))}
        >
          <SearchBody
            numbered={numbered}
            titles={list.titles}
            onOpenNote={(name) => onOpen("note", name)}
            picking={picking !== null}
            query={query}
            offered={offered}
            known={known}
            onPickTag={pickTag}
            docs={shownDocs}
            list={list}
            groups={shownGroups}
            names={shownNames}
            words={words}
            settled={settled}
            searching={isSearching(words, settled, passages.length, docs.length)}
            miss={miss}
            tag={tag}
            onOpen={onOpen}
            onOpenHit={openHit}
            onCreate={create}
            onQuery={onQuery}
            onDropTag={dropTag}
          />
        </div>

        <p className="dag-search__count" data-dag-search-count="">
          {countLabel({ tag: tag !== null, words, docs: shownDocs.length, results: shownResults, files: shownFiles, settled })}
        </p>
      </main>
    </div>
  );
}

/** What the footer says: how many results and files, or why there are none. */
function countLabel(n: { tag: boolean; words: string; docs: number; results: number; files: number; settled: boolean }): string {
  const words = n.words.trim();
  if (n.tag && words === "" && n.docs > 0) return `${n.docs} ${n.docs === 1 ? "document" : "documents"}`;
  if (n.results > 0)
    return `${n.results} ${n.results === 1 ? "result" : "results"} · ${n.files} ${n.files === 1 ? "file" : "files"}`;
  if (n.tag && words === "") return "No documents";
  if (words && n.settled) return "No results";
  if (words || n.tag) return "Searching…";
  return "The vault's names and text";
}

/** The page's body: the groups and the states, with no state of its own. */
function SearchBody({
  numbered,
  titles,
  onOpenNote,
  picking,
  query,
  offered,
  known,
  onPickTag,
  docs,
  list,
  groups,
  names,
  words,
  settled,
  searching,
  miss,
  tag,
  onOpen,
  onOpenHit,
  onCreate,
  onQuery,
  onDropTag,
}: {
  numbered: { number: number; name: string | null } | null;
  titles: Readonly<Record<string, string>>;
  onOpenNote(name: string): void;
  picking: boolean;
  query: string;
  offered: readonly TagInfo[];
  known: TagInfo[] | null;
  onPickTag(name: string): void;
  docs: readonly FoundDoc[];
  list: BoardTree;
  groups: readonly Found[][];
  names: readonly Entry[];
  words: string;
  settled: boolean;
  searching: boolean;
  miss: boolean;
  tag: string | null;
  onOpen(kind: FileKind, name: string): void;
  onOpenHit(hit: Found): void;
  onCreate(kind: "board" | "note"): void;
  onQuery(query: string): void;
  onDropTag(): void;
}) {
  const empty = !query.trim() && !tag && !numbered && !picking;
  const texts = groups.reduce((n, g) => n + g.length, 0) + docs.length;
  const nothing = settled && !picking && !numbered && words.trim().length > 0 && texts === 0;
  const nothingTagged = settled && tag !== null && words.trim() === "" && docs.length === 0;
  return (
    <>
      {numbered ? <NumberedTask {...numbered} titles={titles} onOpen={onOpenNote} /> : null}
      {picking ? <TagOptions offered={offered} reading={known === null} typed={query.slice(1)} onPick={onPickTag} /> : null}
      {docs.length > 0 ? (
        <GroupSection
          label="Documents"
          facts={docs.length === 1 ? "1 file" : `${docs.length} files`}
          children={docs.map((d) => <DocRow key={`${d.kind}:${d.name}`} doc={d} list={list} onOpen={onOpen} />)}
        />
      ) : null}
      {groups.map((g) => (
        <GroupSection
          key={docKey(g[0]!)}
          label={g[0]!.title ?? leaf(g[0]!.name)}
          facts={`${g[0]!.kind} · ${g.length === 1 ? "1 passage" : `${g.length} passages`}`}
          hook={{ "data-dag-search-file": g[0]!.name }}
          children={g.map((hit, i) => <HitRow key={`${hit.id}#${hit.part ?? ""}#${i}`} hit={hit} onOpen={onOpenHit} />)}
        />
      ))}
      {names.length > 0 ? (
        <GroupSection
          label="Names"
          facts={names.length === 1 ? "1 file" : `${names.length} files`}
          children={names.map((entry) => <NameRow key={keyOf(entry)} entry={entry} list={list} onOpen={onOpen} />)}
        />
      ) : null}
      {searching ? <LoadingLine label="Searching the text…" className="dag-search__loading" /> : null}
      {miss ? <MakeRows word={query.trim()} onCreate={onCreate} /> : null}
      {empty ? (
        <StateForm
          heading="h1"
          title="Search the vault"
          sentence="Type to find a name or a passage in every board, note, quiz and table."
          data={{ "data-dag-search-empty": "" }}
          className="dag-search__state"
        />
      ) : null}
      {nothing ? (
        <StateForm
          heading="h2"
          title={names.length > 0 ? `No text matches “${words.trim()}”` : `Nothing matches “${words.trim()}”`}
          sentence={
            names.length > 0
              ? "The files above match by name; none has that in its text."
              : "No file in this vault has that in its name or text."
          }
          actions={[{ label: "Clear", onClick: () => onQuery("") }]}
          data={{ "data-dag-hits-empty": "" }}
          className="dag-search__state"
        />
      ) : null}
      {nothingTagged ? (
        <StateForm
          heading="h2"
          title={`Nothing is tagged ${tag}`}
          sentence="Tags come from a document's frontmatter."
          actions={[{ label: "Remove the tag", onClick: onDropTag }]}
          data={{ "data-dag-search-tag-empty": "" }}
          className="dag-search__state"
        />
      ) : null}
    </>
  );
}

/** The page's own controls, at the head of its results: the query, its clear × or tag chip, and the switch by kind. */
function SearchHeader({
  query,
  tag,
  known,
  offeredKinds,
  count,
  total,
  kind,
  input,
  onQuery,
  onKind,
  onField,
  onDropTag,
  onKey,
}: {
  query: string;
  tag: string | null;
  known: TagInfo[] | null;
  offeredKinds: readonly { id: FileKind; label: string }[];
  count: ReadonlyMap<FileKind, number>;
  total: number;
  kind: Kind;
  input: RefObject<HTMLInputElement | null>;
  onQuery(query: string): void;
  onKind(kind: Kind): void;
  onField(): void;
  onDropTag(): void;
  onKey(e: KeyboardEvent<HTMLInputElement>): void;
}) {
  return (
    <Toolbar
      /* The query heads the results it finds, as the page's own first line (#1150, decision 3.5). */
      place="head"
      boardName={null}
      title="Search"
      onBoards={onField}
      views={
        <div className="dag-search__views">
          <div className="dag-panel__search dag-search__search" role="search">
            <Search {...ICON} aria-hidden="true" />
            {tag ? (
              <span className="dag-tag dag-tag--x" data-dag-search-tag={tag}>
                <span className="dag-tag__dot" style={hueVars(hueOfTag(known, tag))} aria-hidden="true" />
                <span className="dag-tag__name">{tag}</span>
                <IconButton
                  size="sm"
                  className="dag-tag__remove"
                  data-dag-search-tag-remove=""
                  aria-label={`Remove the tag ${tag}`}
                  onClick={onDropTag}
                >
                  <X size={14} strokeWidth={2} aria-hidden="true" />
                </IconButton>
              </span>
            ) : null}
            <input
              ref={input}
              type="text"
              className="dag-panel__input"
              data-dag-search-input=""
              placeholder="Search the vault"
              aria-label={tag ? `Search the vault tagged ${tag}` : "Search the vault"}
              spellCheck={false}
              autoComplete="off"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={onKey}
            />
            {query || tag ? (
              <button
                type="button"
                className="dag-panel__clear"
                data-dag-search-clear=""
                aria-label={query ? "Clear search" : "Remove the tag"}
                title={query ? "Clear (Escape)" : `Remove the tag ${tag ?? ""}`}
                onClick={() => (query ? onQuery("") : onDropTag())}
              >
                <X {...ICON} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {offeredKinds.length > 0 || total > 0 ? (
            <div className="dag-search__kinds" role="group" aria-label="Show in the results">
              <button
                type="button"
                className="dag-search__kind"
                data-dag-search-kind="all"
                aria-pressed={kind === "all"}
                onClick={() => onKind("all")}
              >
                All {total}
              </button>
              {offeredKinds.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  className="dag-search__kind"
                  data-dag-search-kind={k.id}
                  aria-pressed={kind === k.id}
                  onClick={() => onKind(k.id)}
                >
                  {k.label} {count.get(k.id) ?? 0}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      }
    />
  );
}
