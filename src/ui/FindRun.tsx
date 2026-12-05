import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  File as FileGlyph,
  FileText,
  GraduationCap,
  Search,
  Table2,
  TerminalSquare,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";

import type { FileKind } from "@/board/useBoard";
import { FileIcon } from "@/files/FileIcon";
import { byDocument } from "@/search/results";
import { useSearch } from "@/search/useSearch";
import type { Found } from "@/search/wire";

import { BoardBrowser, type BrowserProps } from "./BoardBrowser";
import { commandsNow, type RunCommand } from "./commands";
import { Dialog } from "./Dialog";
import { best, fileHay, folderOf, labelHay, termsOf } from "./findMatch";
import { ListRow } from "./ListRow";
import { TaskGlyph } from "./TaskGlyph";
import { PLACES, type Place } from "./places";
import { readRecent } from "./recents";
import { useSidebar } from "./Shell";
import { LoadingLine } from "./StateForm";
import { entriesOf, keyOf, labelOf, leaf, type Entry } from "./tree";

/** Lucide at one size and weight, stated once — the search card's. */
const ICON = { size: 14, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** How many of each group the field shows: a glance, not a list. Search, as its last row, has the rest. */
const FILES = 6;
const PLACE_ROWS = 5;
const COMMANDS = 6;
const PASSAGES = 4;

const KIND_ICON = { board: Workflow, note: FileText, quiz: GraduationCap, table: Table2, file: FileGlyph } satisfies Record<
  FileKind,
  LucideIcon
>;

function KindMark({ kind, name }: { kind: FileKind; name: string }) {
  if (kind === "file") return <FileIcon name={name} {...ICON} />;
  const Mark = KIND_ICON[kind];
  return <Mark {...ICON} aria-hidden="true" />;
}

/** Which surface a way in asked for. */
export type Finding = "field" | "search";

/**
 * The field's door: what a page draws where it drew the search card. `opens` is which surface the
 * way in asked for — the field (the sidebar's *Search*, `space O`) or Search itself (the top bar's
 * name, a file that could not be opened) — and the field's last row moves from the one to the other
 * with what was typed. Search as a page is #677; until then the last row opens today's card.
 */
export function Finder({ opens, ...props }: BrowserProps & { opens: Finding }) {
  const [deep, setDeep] = useState<string | null>(opens === "search" ? "" : null);
  if (deep !== null) return <BoardBrowser {...props} initialQuery={deep} />;
  return <FindRun {...props} onSearch={setDeep} />;
}

/** One row of the field, in the order the arrows walk them and Enter takes the first. */
type Row =
  | { type: "file"; entry: Entry; recent?: boolean }
  | { type: "place"; place: Place }
  | { type: "command"; command: RunCommand }
  | { type: "hit"; hit: Found }
  | { type: "search" };

/** What the names matched, group by group. */
interface Named {
  terms: string[];
  places: Place[];
  files: Entry[];
  commands: RunCommand[];
}

/**
 * What Enter runs: the first row — a place, a file, a command, a passage whose answer is to this
 * query — and otherwise the last row, Search. With nothing typed, the most recent file.
 */
function firstOf(now: Named, passage: Found | undefined, recent: Entry | undefined): Row {
  if (now.terms.length === 0) return recent ? { type: "file", entry: recent } : { type: "search" };
  if (now.places[0]) return { type: "place", place: now.places[0] };
  if (now.files[0]) return { type: "file", entry: now.files[0] };
  if (now.commands[0]) return { type: "command", command: now.commands[0] };
  return passage ? { type: "hit", hit: passage } : { type: "search" };
}

/**
 * **Find and run** (#676, decision 2.2): one field for getting to a file or a place, running a command,
 * and finding the words — the three groups divided by quiet labels, and a last row that opens Search
 * for everything else.
 *
 * - **Nothing typed shows the recent files**, never the vault as a second tree: the tree is the
 *   sidebar's, and the files somebody opened last are the likeliest next.
 * - **Files, places and commands are matched in the page's memory** (`findMatch.ts`) against a
 *   deferred copy of what is typed, so a 10,000-file vault never holds a key back; **passages are
 *   the server's** (`useSearch`: debounced, aborted when a newer query replaces it).
 * - **The rows are real buttons**, walked by the arrows and pressed by Enter, each a `ListRow` whose
 *   name is the button (`dag-listrow__main`), so the one ring is the list row's. A letter typed
 *   while a row has the focus goes back to the field.
 */
function FindRun({
  boards,
  notes = [],
  quizzes = [],
  tables = [],
  files = [],
  titles = {},
  tasks = {},
  events = {},
  board,
  note = null,
  quiz = null,
  table = null,
  file = null,
  onOpen,
  onOpenAt,
  onClose,
  onSearch,
}: BrowserProps & { onSearch(query: string): void }) {
  const [query, setQuery] = useState("");
  /* The names are matched against this, which React lets lag behind a burst of keys: the field
     itself is never held up by the list under it. */
  const deferred = useDeferredValue(query);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const sidebar = useSidebar();
  useEffect(() => input.current?.focus(), []);

  const entries = useMemo(
    () => entriesOf({ boards, notes, quizzes, tables, files }, titles),
    [boards, notes, quizzes, tables, files, titles],
  );
  /* Folded once per listing, not once per key. */
  const fileHays = useMemo(() => entries.map(fileHay), [entries]);
  const placeHays = useMemo(() => PLACES.map((p) => labelHay<Place>(p, p.label)), []);
  /* What is published when the field opens: the front page's rows, the board's chords, the app's. */
  const commandHays = useMemo(() => commandsNow().map((c) => labelHay(c, c.label)), []);
  const recent = useMemo(() => {
    const byKey = new Map(entries.map((e) => [keyOf(e), e]));
    return readRecent()
      .map((r) => byKey.get(`${r.kind}:${r.name}`))
      .filter((e): e is Entry => e !== undefined);
  }, [entries]);

  const named = useCallback(
    (q: string): Named => {
      const terms = termsOf(q);
      return {
        terms,
        places: best(placeHays, terms, PLACE_ROWS),
        files: best(fileHays, terms, FILES),
        commands: best(commandHays, terms, COMMANDS),
      };
    },
    [placeHays, fileHays, commandHays],
  );
  const found = useMemo(() => named(deferred), [named, deferred]);

  const { hits, settled } = useSearch(query);
  /* A file listed by its name is not listed again for its words: the name is its best match. */
  const passages = useMemo(() => byDocument(hits, new Set(found.files.map(keyOf))).hits.slice(0, PASSAGES), [hits, found.files]);

  const typed = found.terms.length > 0;
  const rows: Row[] = useMemo(
    () =>
      typed
        ? [
            ...found.places.map((place): Row => ({ type: "place", place })),
            ...found.files.map((entry): Row => ({ type: "file", entry })),
            ...found.commands.map((command): Row => ({ type: "command", command })),
            ...passages.map((hit): Row => ({ type: "hit", hit })),
            { type: "search" },
          ]
        : [...recent.map((entry): Row => ({ type: "file", entry, recent: true })), { type: "search" }],
    [typed, found, passages, recent],
  );

  const current = board ?? note ?? quiz ?? table ?? file;

  const run = useCallback(
    (row: Row) => {
      switch (row.type) {
        case "file":
          onOpen(row.entry.kind, row.entry.name);
          return onClose();
        case "place":
          sidebar?.openPlace(row.place.id);
          return onClose();
        case "command":
          if (row.command.refused) return;
          /* The field goes first, so what the command opens — a dialog, a menu, the focus on the
             board — is not under it. */
          onClose();
          return row.command.run();
        case "hit":
          if (onOpenAt) onOpenAt(row.hit.kind, row.hit.name, row.hit.part ?? undefined);
          else onOpen(row.hit.kind, row.hit.name);
          return onClose();
        case "search":
          return onSearch(query.trim());
      }
    },
    [onOpen, onOpenAt, onClose, onSearch, sidebar, query],
  );

  /**
   * Enter in the field: the first row for what is in it **now**, not for the deferred copy a burst of
   * keys may have left behind — and a passage only once its answer is to this query.
   */
  const enter = () => run(firstOf(query === deferred ? found : named(query), settled ? passages[0] : undefined, recent[0]));

  const buttons = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>("[data-dag-find-row]") ?? []);

  const onFieldKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      buttons()[0]?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      enter();
    }
  };

  /** The arrows between rows; up from the first is the field again; a letter goes back to the field. */
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = buttons();
    const at = all.indexOf(e.target as HTMLButtonElement);
    if (at < 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = at + (e.key === "ArrowDown" ? 1 : -1);
      if (next < 0) input.current?.focus();
      else all[Math.min(next, all.length - 1)]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      (e.key === "Home" ? all[0] : all[all.length - 1])?.focus();
    } else if ((e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) || e.key === "Backspace") {
      /* The key lands in the field: the focus moves before the browser types it. */
      input.current?.focus();
    }
  };

  /* One Escape, the innermost thing first: what is typed, then the field. */
  const onEscape = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape" || !query) return;
    e.preventDefault();
    setQuery("");
    input.current?.focus();
  };

  const go = (row: Row, label: ReactNode, hook: Record<string, string>) => (
    <button type="button" className="dag-find__go dag-listrow__main" data-dag-find-row="" {...hook} onClick={() => run(row)}>
      {label}
    </button>
  );

  const fileRow = (row: Extract<Row, { type: "file" }>) => {
    const { entry } = row;
    const task = tasks[entry.name];
    const fact = task ? "task" : events[entry.name] ? "event" : entry.kind;
    const where = folderOf(entry.name);
    return (
      <ListRow
        as="li"
        key={`file:${keyOf(entry)}`}
        className="dag-find__row"
        current={entry.name === current}
        title={entry.name}
        /* A task wears its state's mark, as it does everywhere a task is drawn. */
        mark={task?.state ? <TaskGlyph state={task.state} /> : <KindMark kind={entry.kind} name={entry.name} />}
        name={go(row, labelOf(entry), {
          [row.recent ? "data-dag-find-recent" : "data-dag-find-file"]: entry.name,
          "data-dag-find-kind": entry.kind,
        })}
        facts={
          <>
            {where ? <span className="dag-find__where">{where}</span> : null}
            <span>{fact}</span>
          </>
        }
      />
    );
  };

  const placeRow = (place: Place) => (
    <ListRow
      as="li"
      key={`place:${place.id}`}
      className="dag-find__row"
      mark={<place.icon {...ICON} aria-hidden="true" />}
      name={go({ type: "place", place }, place.label, { "data-dag-find-place": place.id })}
      facts="place"
    />
  );

  const commandRow = (command: RunCommand) => {
    const Mark = command.icon ?? TerminalSquare;
    return (
      <ListRow
        as="li"
        key={`command:${command.id}`}
        className="dag-find__row"
        refused={command.refused}
        mark={<Mark {...ICON} aria-hidden="true" />}
        name={go({ type: "command", command }, command.label, { "data-dag-find-command": command.id })}
        end={
          command.keys ? (
            <span className="dag-find__keys" aria-label={`Shortcut: ${command.keys}`}>
              {command.keys.split(" ").map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </span>
          ) : null
        }
      />
    );
  };

  const hitRow = (hit: Found, i: number) => (
    <ListRow
      as="li"
      key={`hit:${hit.id}#${hit.part ?? ""}#${i}`}
      className="dag-find__row dag-find__row--hit"
      title={hit.name}
      mark={<KindMark kind={hit.kind} name={hit.name} />}
      name={go({ type: "hit", hit }, hit.title ?? leaf(hit.name), {
        "data-dag-find-hit": hit.name,
        "data-dag-find-hit-part": hit.part ?? "",
      })}
      facts={
        <span className="dag-find__snippet">
          {hit.runs.map((r, j) => (r.hit ? <mark key={j}>{r.text}</mark> : <span key={j}>{r.text}</span>))}
        </span>
      }
    />
  );

  const words = query.trim();
  const section = (id: string, label: string, children: ReactNode) => (
    <section className="dag-find__group" aria-labelledby={`dag-find-${id}`} data-dag-find-group={id}>
      <h2 id={`dag-find-${id}`} className="dag-find__label dag-voice-label">
        {label}
      </h2>
      <ul className="dag-find__rows">{children}</ul>
    </section>
  );

  const fileRows = rows.filter((r): r is Extract<Row, { type: "file" }> => r.type === "file");
  const searching = typed && passages.length === 0 && !settled;

  return (
    <Dialog scrim={{ "data-dag-find": "" }} onClose={onClose} className="dag-find" aria-label="Find and run" onKeyDown={onEscape}>
      <div className="dag-panel__search">
        <Search {...ICON} aria-hidden="true" />
        <input
          ref={input}
          type="text"
          className="dag-panel__input"
          data-dag-find-input=""
          placeholder="Find a file, a place or a command"
          aria-label="Find a file, a place or a command, or search the text"
          spellCheck={false}
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onFieldKey}
        />
        <button
          type="button"
          className="dag-panel__clear"
          data-dag-find-close=""
          aria-label={query ? "Clear" : "Close"}
          title={query ? "Clear (Escape)" : "Close (Escape)"}
          onClick={() => {
            if (!query) return onClose();
            setQuery("");
            input.current?.focus();
          }}
        >
          <X {...ICON} aria-hidden="true" />
        </button>
      </div>

      <div className="dag-panel__list dag-find__list" ref={list} onKeyDown={onListKey}>
        {!typed && fileRows.length > 0 ? section("recent", "Recent", fileRows.map(fileRow)) : null}
        {typed && (found.places.length > 0 || found.files.length > 0)
          ? section("files", "Files and places", [...found.places.map(placeRow), ...fileRows.map(fileRow)])
          : null}
        {typed && found.commands.length > 0 ? section("commands", "Commands", found.commands.map(commandRow)) : null}
        {typed && passages.length > 0 ? section("text", "In the text", passages.map(hitRow)) : null}
        {searching ? <LoadingLine label="Searching the text…" className="dag-panel__loading dag-find__loading" /> : null}
        <ul className="dag-find__rows dag-find__last">
          <ListRow
            as="li"
            className="dag-find__row"
            mark={<Search {...ICON} aria-hidden="true" />}
            name={go(
              { type: "search" },
              words ? (
                <>
                  Search the vault for <span className="dag-find__typed">“{words}”</span>
                </>
              ) : (
                "Search the vault"
              ),
              { "data-dag-find-search": "" },
            )}
          />
        </ul>
      </div>
    </Dialog>
  );
}
