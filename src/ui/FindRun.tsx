import { useCallback, useDeferredValue, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { CalendarPlus, ListFilter, ListTodo, Search, TerminalSquare, X } from "lucide-react";

import type { FileKind } from "@/board/useBoard";
import { readTyped } from "@/calendar/typed";
import type { KeptView } from "@/note/keptview";
import type { TaskState } from "@/note/task";
import { byDocument } from "@/search/results";
import { useSearch } from "@/search/useSearch";
import type { Found } from "@/search/wire";
import { refuseLocked, useLocked } from "@/settings/lock";

import { chordCaps, chordName, isAppChord } from "./appKeys";
import { commandsNow, type RunCommand } from "./commands";
import { Dialog } from "./Dialog";
import { useFieldList } from "./fieldList";
import { best, fileHay, folderOf, labelHay, termsOf } from "./findMatch";
import { ICON, KindMark } from "./KindMark";
import { ListRow } from "./ListRow";
import { TaskGlyph } from "./TaskGlyph";
import { useKeptList } from "./keptStore";
import { PLACES, type Place } from "./places";
import { readRecent } from "./recents";
import { useSidebar } from "./Shell";
import { LoadingLine } from "./StateForm";
import { entriesOf, keyOf, labelOf, leaf, type Entry } from "./tree";

/** How many of each group the field shows: a glance, not a list. Search, as its last row, has the rest. */
const FILES = 6;
const PLACE_ROWS = 5;
const COMMANDS = 6;
const PASSAGES = 4;

/**
 * What the field needs from the page that draws it (#676): the listing it matches names in, the file
 * a task's state comes from, where the person is, and the three things it does with a row.
 *
 * It is a dialog over whatever is open, so it is drawn by the page: `onOpen` and `onOpenAt` are that
 * page's own, and `onSearch` hands the words to the Search page (#677).
 */
export interface FindRunProps {
  boards: string[];
  notes?: string[];
  quizzes?: string[];
  tables?: string[];
  files?: string[];
  /** What each file is called, by name: a row says this, and the field matches it. */
  titles?: Readonly<Record<string, string>>;
  /** Which notes are tasks and which are events: a row says what it is. */
  tasks?: Readonly<Record<string, { number?: number; state?: TaskState }>>;
  events?: Readonly<Record<string, unknown>>;
  board: string | null;
  note?: string | null;
  quiz?: string | null;
  table?: string | null;
  file?: string | null;
  /** Open a file of any kind. */
  onOpen(kind: FileKind, name: string): void;
  /** Open a document at one part of it — a passage: an item on a board, a block in a note. */
  onOpenAt?(kind: FileKind, name: string, part?: string): void;
  /** Open Search, the page, with the words typed (#677). */
  onSearch(query: string): void;
  onClose(): void;
}

/** One row of the field, in the order the arrows walk them and Enter takes the first. */
type Row =
  | { type: "file"; entry: Entry; recent?: boolean }
  | { type: "place"; place: Place }
  /* A kept view of the tasks (#731) is a place, pinned under Tasks or not. */
  | { type: "view"; view: KeptView }
  | { type: "command"; command: RunCommand }
  | { type: "hit"; hit: Found }
  | { type: "task" }
  | { type: "event" }
  | { type: "search" };

/** What the names matched, group by group. */
interface Named {
  terms: string[];
  places: Place[];
  views: KeptView[];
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
  if (now.views[0]) return { type: "view", view: now.views[0] };
  if (now.files[0]) return { type: "file", entry: now.files[0] };
  if (now.commands[0]) return { type: "command", command: now.commands[0] };
  return passage ? { type: "hit", hit: passage } : { type: "search" };
}

/** The rows are behind the words: the names wait on a deferred copy of them, the passages on an answer. */
function behind(query: string, deferred: string, settled: boolean): boolean {
  return query !== deferred || (query.trim() !== "" && !settled);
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
 * - **The field does two jobs, told apart by the key that ends it** (#730, T6.1): Enter opens what
 *   is listed, and `Ctrl/⌘+Enter` — or the *New task* row — makes a task in Inbox out of what is
 *   typed and closes the field (`capture.tsx`).
 * - **An event is made the same way** (#746): the *New event* row above it, which reads a time typed
 *   first as the Calendar's row does, and is not drawn where nothing but a time is typed.
 * - **The rows are real buttons**, walked by the arrows and pressed by Enter, each a `ListRow` whose
 *   name is the button (`dag-listrow__main`), so the one ring is the list row's. A letter typed
 *   while a row has the focus goes back to the field.
 */
export function FindRun({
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
  onSearch,
  onClose,
}: FindRunProps) {
  const [query, setQuery] = useState("");
  /* The names are matched against this, which React lets lag behind a burst of keys: the field
     itself is never held up by the list under it. */
  const deferred = useDeferredValue(query);
  /* The caret in the field as it opens, and the arrows between the field and the rows: the picker's. */
  const { field: input, rows: list, onField, onRow } = useFieldList("[data-dag-find-row]");
  const sidebar = useSidebar();

  const entries = useMemo(
    () => entriesOf({ boards, notes, quizzes, tables, files }, titles),
    [boards, notes, quizzes, tables, files, titles],
  );
  /* Folded once per listing, not once per key. */
  const fileHays = useMemo(() => entries.map(fileHay), [entries]);
  const placeHays = useMemo(() => PLACES.map((p) => labelHay<Place>(p, p.label)), []);
  const kept = useKeptList()?.views;
  const viewHays = useMemo(() => (kept ?? []).map((v) => labelHay(v, v.name)), [kept]);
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
        views: best(viewHays, terms, PLACE_ROWS),
        files: best(fileHays, terms, FILES),
        commands: best(commandHays, terms, COMMANDS),
      };
    },
    [placeHays, viewHays, fileHays, commandHays],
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
            ...found.views.map((view): Row => ({ type: "view", view })),
            ...found.files.map((entry): Row => ({ type: "file", entry })),
            ...found.commands.map((command): Row => ({ type: "command", command })),
            ...passages.map((hit): Row => ({ type: "hit", hit })),
            { type: "search" },
          ]
        : [...recent.map((entry): Row => ({ type: "file", entry, recent: true })), { type: "search" }],
    [typed, found, passages, recent],
  );

  const current = board ?? note ?? quiz ?? table ?? file;
  const words = query.trim();
  const locked = useLocked();

  /* The words become a task in Inbox (#730), or an event (#746), and the field goes: nothing is
     opened. With nothing typed there is nothing to make; locked, the lock's notice answers and the
     words stay. */
  const make = useCallback(
    (as: "capture" | "captureEvent") => {
      if (!words || !sidebar) return;
      if (locked) return void refuseLocked();
      onClose();
      sidebar[as](words);
    },
    [words, sidebar, locked, onClose],
  );

  const run = useCallback(
    (row: Row) => {
      switch (row.type) {
        case "file":
          onOpen(row.entry.kind, row.entry.name);
          return onClose();
        case "place":
          sidebar?.openPlace(row.place.id);
          return onClose();
        case "view":
          sidebar?.openView(row.view.id);
          return onClose();
        case "command":
          if (row.command.refused) return;
          /* The field goes first, so what the command opens — a dialog, a menu, the focus on the
             board — is not under it. */
          onClose();
          return row.command.run();
        case "task":
          return make("capture");
        case "event":
          return make("captureEvent");
        case "hit":
          if (onOpenAt) onOpenAt(row.hit.kind, row.hit.name, row.hit.part ?? undefined);
          else onOpen(row.hit.kind, row.hit.name);
          return onClose();
        case "search":
          /* The field goes first, so the page it opens is not under it, and Back returns to it
             with the words in its own box (#677). */
          onClose();
          return onSearch(words);
      }
    },
    [onOpen, onOpenAt, onClose, onSearch, sidebar, words, make],
  );

  /**
   * Enter in the field: the first row for what is in it **now**, not for the deferred copy a burst of
   * keys may have left behind — and a passage only once its answer is to this query.
   */
  const enter = () => run(firstOf(query === deferred ? found : named(query), settled ? passages[0] : undefined, recent[0]));

  const onFieldKey = onField(() => {
    enter();
    return true;
  });

  /** The picker's arrows, and two of a list's own: Home and End, and a letter that goes back to the field. */
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = Array.from(list.current?.querySelectorAll<HTMLElement>("[data-dag-find-row]") ?? []);
    if (!all.includes(e.target as HTMLElement)) return;
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      (e.key === "Home" ? all[0] : all[all.length - 1])?.focus();
    } else if ((e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) || e.key === "Backspace") {
      /* The key lands in the field: the focus moves before the browser types it. */
      input.current?.focus();
    } else onRow(e);
  };

  /* `Ctrl/⌘+Enter` anywhere in the field — the input or a row — before either takes it as an
     Enter (#730): the shared keys' chord (`appKeys.ts`). A key held down makes one task. */
  const onChord = (e: KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing || !isAppChord(e, "newTask")) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) make("capture");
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

  const viewRow = (view: KeptView) => (
    <ListRow
      as="li"
      key={`view:${view.id}`}
      className="dag-find__row"
      mark={<ListFilter {...ICON} aria-hidden="true" />}
      name={go({ type: "view", view }, view.name, { "data-dag-find-view": view.id })}
      facts="view"
    />
  );

  /* A row that says what it does with the words typed: one run of text inside the button, which is a
     flex box, so the space before the words is kept and a long run ends in an ellipsis. */
  const saying = (what: string, typed: ReactNode) => (
    <span className="dag-find__say">
      {what} <span className="dag-find__typed">{typed}</span>
    </span>
  );

  /* A row's chord, as keycaps at its end. */
  const keycaps = (said: string, caps: readonly string[]) => (
    <span className="dag-find__keys" aria-label={`Shortcut: ${said}`}>
      {caps.map((k) => (
        <kbd key={k}>{k}</kbd>
      ))}
    </span>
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
        end={command.keys ? keycaps(command.keys, command.keys.split(" ")) : null}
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

  /* *New event* and *New task*, from what is typed: in the last group, before Search, and never what
     Enter in the field takes (`firstOf`). */
  const makingRow = (type: "event" | "task", Mark: typeof ListTodo, hook: string, end?: ReactNode) => (
    <ListRow
      as="li"
      className="dag-find__row"
      refused={locked ? "Read only" : undefined}
      mark={<Mark {...ICON} aria-hidden="true" />}
      name={go({ type }, saying(`New ${type}:`, words), { [hook]: "" })}
      end={end}
    />
  );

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
    <Dialog
      scrim={{ "data-dag-find": "" }}
      onClose={onClose}
      className="dag-find"
      aria-label="Find and run"
      onKeyDownCapture={onChord}
      onKeyDown={onEscape}
    >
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

      {/* Busy while the rows are behind the words: the names follow a deferred copy of them, and the
          passages an answer still to come. A reader (or a test) waits on it before trusting a row. */}
      <div
        className="dag-panel__list dag-find__list"
        ref={list}
        onKeyDown={onListKey}
        aria-busy={behind(query, deferred, settled) || undefined}
      >
        {!typed && fileRows.length > 0 ? section("recent", "Recent", fileRows.map(fileRow)) : null}
        {typed && (found.places.length > 0 || found.views.length > 0 || found.files.length > 0)
          ? section("files", "Files and places", [
              ...found.places.map(placeRow),
              ...found.views.map(viewRow),
              ...fileRows.map(fileRow),
            ])
          : null}
        {typed && found.commands.length > 0 ? section("commands", "Commands", found.commands.map(commandRow)) : null}
        {typed && passages.length > 0 ? section("text", "In the text", passages.map(hitRow)) : null}
        {searching ? <LoadingLine label="Searching the text…" className="dag-panel__loading dag-find__loading" /> : null}
        <ul className="dag-find__rows dag-find__last">
          {sidebar && readTyped(words).name ? makingRow("event", CalendarPlus, "data-dag-find-new-event") : null}
          {words && sidebar
            ? makingRow("task", ListTodo, "data-dag-find-new-task", keycaps(chordName("newTask"), chordCaps("newTask")))
            : null}
          <ListRow
            as="li"
            className="dag-find__row"
            mark={<Search {...ICON} aria-hidden="true" />}
            name={go({ type: "search" }, words ? saying("Search the vault for", `“${words}”`) : "Search the vault", {
              "data-dag-find-search": "",
            })}
          />
        </ul>
      </div>
    </Dialog>
  );
}
