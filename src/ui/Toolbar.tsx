import { Link as LinkMark, Lock, PanelRight, Pencil, Tags } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { FileKind } from "@/board/useBoard";
import { appLink } from "@/refs/link";
import { LOCK_KEYS, toggleLock, useLocked } from "@/settings/lock";

import { chordName } from "./appKeys";
import { copyText } from "./clipboard";
import { useCommands, type RunCommand } from "./commands";
import { useDetails, type DetailsPanel } from "./details";
import { foldHeader, type Fold, type HeaderParts } from "./headerFold";
import { MoreList, PageMore, type MoreItem } from "./PageMore";
import { useSidebar } from "./Shell";
import { useTabActive } from "./tabs/keep";
import { ancestors, leaf } from "./tree";

/* A file just made from the sidebar, whose title comes next — asked in its page's controls, once its
   page opens. `NoteTitle`'s `nameWhenOpened`, for the kinds whose title is only in its tab (#1150). */
let naming: { name: string; title: string } | null = null;

/**
 * Ask the top bar to take the title of `name` as soon as the page opening it draws one, starting
 * from `title` — what the file was made with. Said by the caller because the page cannot know it
 * yet: the board page stays up from one board to the next, and until the new file is read the title
 * it holds is the last file's.
 */
export function nameInBar(name: string, title: string): void {
  naming = { name, title };
}

function takeNaming(name: string): string | null {
  if (naming?.name !== name) return null;
  const { title } = naming;
  naming = null;
  return title;
}

/** The action a header draws as its one filled button: its whole label, or `verb` alone once it is short of room. */
interface HeaderAction {
  label: string;
  verb: string;
  render(words: string): ReactNode;
}

/**
 * What a page hands its header: everything but where it is, which the app says (#668). A page whose
 * controls live in its own state (Tasks, the Calendar, the Graph, Quizzes, the Trash) is given a
 * `PageHeader` and calls it with its parts, so the header is drawn once, above the page, and never
 * as a second bar inside it.
 */
export interface PageHeaderParts {
  /**
   * What stands where the page's name is, when the page is a place in time rather than a file: the
   * Calendar's range, with its arrows and Today (#741). `label` is the words it shows, which the
   * header measures again when they change; the page's name stays the tab's.
   */
  where?: { label: string; node: ReactNode };
  /** The page's rows for the `⋯`, above the bar's own. */
  more?: MoreItem[];
  /** The page's views, right after where it is: the switch that says which of its things it shows (the Tasks page's tabs). */
  views?: ReactNode;
  /** The page's other view controls, which move into Display when the header runs out of room. A page with them passes `display`. */
  others?: ReactNode;
  /** Display, given what has moved into it (`null` while there is room for it beside it). */
  display?: (folded: ReactNode | null) => ReactNode;
  /** The page's main action, the one filled button: drawn with its whole label, or with `verb` alone once the header is short of room. */
  action?: HeaderAction;
  /** The page's own controls at the end, before Display and the main action: the backlinks, Export, a field. */
  children?: ReactNode;
  /**
   * The page's corner as one button (the Graph's, #1150): handed More's rows, drawn as a list for
   * the foot of its card, it draws the button and the floating menu that holds everything else. Only
   * read where the page's place is `menu`.
   */
  menu?: (rows: ReactNode) => ReactNode;
}

/** A page's header, as the app draws it for that page: `null` in a snapshot, which has none. */
export type PageHeader = (parts: PageHeaderParts) => ReactNode;

/**
 * Where a page's controls are drawn (#1150, decision 3.5). Only the Calendar and the Tasks pages
 * keep the page header, the `bar` under the window row. A document's are the `corner`: floating
 * buttons at the page's top right, over it. The Graph's corner is one button, a `menu`. A listing
 * page's are its `head`: the first line of its own column, with no fill and no rule.
 */
export type PagePlace = "bar" | "corner" | "menu" | "head";

/**
 * What a title typed in the header is handed to: the page's own `onRename`, or the file's retitle.
 * `null` where the title is not one to type.
 */
function titleWriter(
  sidebar: ReturnType<typeof useSidebar>,
  kind: FileKind | undefined,
  boardName: string | null,
  onRename: ((next: string) => void) | undefined,
): ((next: string) => void) | null {
  if (onRename) return onRename;
  if (!sidebar || !kind || !boardName) return null;
  return (next) => sidebar.retitle(kind, boardName, next);
}

/**
 * A page's controls, drawn where the page's `place` says (#1150, decision 3.5): the page header
 * under the window row on the Calendar and the Tasks pages; the corner floating at a document's top
 * right; the Graph's corner as one button; or the head of a listing page's column. Whatever the
 * place, it holds the same parts in the same order and publishes the same `⋯` rows, so a page hands
 * its controls over once and does not know where they land. Only the header draws the title: on
 * every other page the tab says it.
 *
 * **The header** (`bar`; #667, decisions 3.2 and 5.0) holds only the page's things, always in one
 * order: where you are (the title, or the Calendar's range), the page's views, then the page's own
 * controls, Display, the main action and More. History, the tabs, the lock and the Assistant are the
 * window's, in `WindowRow`.
 *
 * **It never wraps.** It is 40px (`ui.row.bar`) and one line; when the line does not fit it gives
 * things up in a fixed order — the main action shortens to its verb, the other view controls move
 * into Display, the folders drop from the path — and then the title runs out in an ellipsis. The
 * order is `foldHeader` (`headerFold.ts`), arithmetic over widths measured once per part; the
 * header carries how far it folded as `data-dag-fold`. Under 720px every step is taken, the views
 * take a row of their own, and the rest folds into the `⋯` (Export, as before).
 *
 * **A board, a quiz or a table is renamed where its controls are.** *Rename* in the `⋯`, or a file
 * just made (`nameInBar`), puts the title into a box: in the header's title, or at the head of the
 * corner or the page's head. In the header a press on the title opens Search and a double-click
 * renames.
 *
 * The header's class stays `dag-toolbar`, which every page's own controls are styled inside; the
 * corner is `dag-corner` and the head `dag-pagehead`, and all three are `data-dag-pageheader`, the
 * region `F6` stops on (decision 6.4).
 */
export function Toolbar({
  place = "corner",
  boardName,
  title,
  kind,
  onBoards,
  onRename,
  where,
  more = [],
  views,
  others,
  display,
  action,
  children,
  menu,
}: {
  /** Where the controls are drawn: the page header (`bar`) only on the Calendar and the Tasks pages. */
  place?: PagePlace;
  /** What is open. `null` before anything has been, which is where `Welcome` takes over. */
  boardName: string | null;
  title?: string;
  /** What kind of file is open, when one is: what makes its title renameable here. */
  kind?: FileKind;
  onBoards(): void;
  /** Name what the page is about, where that is no file of the vault: a chat. A file's title is `kind`'s. */
  onRename?(next: string): void;
} & PageHeaderParts) {
  const sidebar = useSidebar();
  const crumbs = boardName ? ancestors(boardName) : [];
  /* With nothing open there is no title to show: the welcome card says what to do, and a title
     reading "Open a board" was a button pretending to be a name. */
  const shown = title ?? (boardName ? (sidebar ? leaf(boardName) : boardName) : null);
  const locked = useLocked();
  /* Renaming a file is a change to it, so the lock takes it; the row stays, greyed, so the menu
     says what unlocking would give back. A chat is no file of the vault, and the lock leaves it. */
  const write = titleWriter(sidebar, kind, boardName, onRename);
  const renameable = write !== null;
  const frozen = locked && !onRename;
  /* What the box starts from while it is open: the title the file was made with, when it was just
     made, or what the bar shows. `null` is shut. */
  const [renaming, setRenaming] = useState<string | null>(null);

  /* A file made a moment ago is named here the first time its page draws this bar. Remembered, because
     StrictMode runs this twice and the second run finds the request already taken. */
  const took = useRef<string | null>(null);
  useEffect(() => {
    if (!boardName || !renameable || locked) return setRenaming(null);
    const made = takeNaming(boardName);
    if (made !== null) {
      took.current = boardName;
      setRenaming(made);
    } else if (took.current !== boardName) setRenaming(null);
  }, [boardName, renameable, locked]);

  /* *Copy link* on every file: the app's link by the file's id, which a rename does not
     break and which opens on this machine. What it says for a moment after is the
     bar's, because the menu has shut by then. */
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  const id = boardName && kind ? sidebar?.idOf(boardName) : undefined;

  const rows: MoreItem[] = [...more];
  if (id)
    rows.push({
      key: "copy-link",
      label: "Copy link",
      icon: LinkMark,
      hook: "data-dag-toolbar-copy-link",
      onSelect: () => void copyText(appLink(id)).then((ok) => setCopied(ok ? "yes" : "no")),
      split: more.length > 0,
    });
  if (renameable)
    rows.push({
      key: "rename",
      label: "Rename",
      icon: Pencil,
      hook: "data-dag-toolbar-rename",
      onSelect: () => setRenaming(shown ?? ""),
      split: more.length > 0 && !id,
      disabled: frozen,
    });
  /* *Tags…* on a board, a quiz or a table — a note has its Tags row under its title (#327). The card
     hangs from the `⋯` the row was in. */
  if (sidebar && boardName && (kind === "board" || kind === "quiz" || kind === "table"))
    rows.push({
      key: "tags",
      label: "Tags…",
      icon: Tags,
      hook: "data-dag-toolbar-tags",
      onSelect: (from) => sidebar.editTags(kind, boardName, from ?? null),
      disabled: locked,
    });
  /* The lock's switch lives here while the page is editable (the UI review): an open padlock in the
     bar said nothing about which state it was in. Locked, the bar says *Read only* in so many words. */
  if (sidebar && !locked)
    rows.push({
      key: "lock",
      label: "Lock: read only",
      icon: Lock,
      hook: "data-dag-readonly-lock",
      title: `Browse without changing anything (${LOCK_KEYS})`,
      onSelect: () => toggleLock(),
      split: rows.length > 0,
    });

  /* Details, which lost its button in the window row (#1150): a row here, beside its chord. Not one
     of find and run's commands from here: the shell lists it already. */
  const details = useDetails();
  const menuRows = [...rows, detailsItem(details, rows.length > 0)];

  /* The rows are this page's commands too: find and run lists them while this page is in front. */
  usePageCommands(rows, locked);
  const { bar, fold } = useFold(foldKeys({ crumbs, action, others, views, shown: where?.label ?? shown, renaming }));
  const folders = sidebar && crumbs.length && !fold.noFolders ? crumbs : [];
  /* With nothing open there is no page to have a menu: the `⋯` held Lock and nothing else. */
  const moreRows = sidebar && (boardName || title) ? menuRows : null;
  const status = copied ? (
    <span className="dag-toolbar__copied" role="status" data-dag-toolbar-copied={copied}>
      {copied === "yes" ? "Link copied" : "Could not copy"}
    </span>
  ) : null;
  const box =
    renaming !== null && write ? (
      <TitleBox
        key={boardName}
        value={renaming}
        onDone={(v) => {
          setRenaming(null);
          if (v && v !== renaming) write(v);
        }}
        onCancel={() => setRenaming(null)}
      />
    ) : null;

  if (place !== "bar")
    return (
      <PageControls
        place={place}
        menu={menu}
        rows={moreRows}
        start={
          box || status || views || others ? (
            <>
              {box}
              {status}
              {views}
              {others}
            </>
          ) : null
        }
      >
        {children}
        {display ? display(null) : null}
        {/* The action's box is the header's, so it is a finger's on a phone wherever it is drawn (#857). */}
        {action ? (
          <div className="dag-toolbar__action" data-dag-part="action">
            {action.render(action.label)}
          </div>
        ) : null}
      </PageControls>
    );

  return (
    <header className="dag-toolbar" data-dag-toolbar="" data-dag-pageheader="" data-dag-fold={fold.level} ref={bar}>
      <div className="dag-toolbar__where">
        {folders.length ? <Crumbs folders={folders} onReveal={(folder) => sidebar?.reveal(folder)} /> : null}

        {where ? (
          /* The page's own place, measured as the title is: the part that gives up the rest. */
          <div className="dag-toolbar__place" data-dag-part="title">
            {where.node}
          </div>
        ) : box ? (
          box
        ) : shown !== null ? (
          <TitleButton
            shown={shown}
            onBoards={onBoards}
            onRename={renameable && !frozen ? () => setRenaming(shown) : undefined}
          />
        ) : null}
      </div>

      <HeaderViews views={views} others={fold.intoDisplay ? null : others} />

      <HeaderEnd fold={fold} others={others} display={display} action={action} more={moreRows}>
        {status}
        {children}
      </HeaderEnd>
    </header>
  );
}

/**
 * The `⋯`'s *Details* row: what the window row's button did, one menu deeper (#1150). It says
 * whether Details is open as a ticked row, keeps the attributes the page gave the button (`hook`),
 * and is refused, with the reason, where the page has nothing to open it on.
 */
function detailsItem(details: DetailsPanel | null, split: boolean): MoreItem {
  const toggle = details?.toggle;
  return {
    key: "details",
    label: "Details",
    icon: PanelRight,
    hook: "data-dag-details-toggle",
    attrs: details?.hook,
    checked: details?.ticked ?? details?.open ?? false,
    title: toggle ? `Details (${chordName("details")})` : (details?.why ?? "Nothing on this page has details yet"),
    disabled: !toggle,
    split,
    onSelect: () => toggle?.(),
  };
}

/**
 * A page's controls where there is no bar (#1150, decision 3.5). The `corner` floats at the page's
 * top right, over it, on the zoom bar's surface; the `menu` is the same corner given to the page as
 * one button and its card; the `head` is the first line of the page's column, with no surface at
 * all, its fields at its start (`start`: the views and the other view controls, a title being typed)
 * and its actions at its end. Each is `data-dag-pageheader`, so `F6` stops on it as it did on the
 * header (decision 6.4).
 */
function PageControls({
  place,
  menu,
  rows,
  start,
  children,
}: {
  place: Exclude<PagePlace, "bar">;
  menu?: (rows: ReactNode) => ReactNode;
  rows: MoreItem[] | null;
  start: ReactNode;
  children: ReactNode;
}) {
  if (place === "menu" && menu)
    return (
      <div
        className="dag-corner dag-corner--menu"
        data-dag-corner="menu"
        data-dag-pageheader=""
        role="region"
        aria-label="Page controls"
      >
        {menu(rows?.length ? <MoreList items={rows} /> : null)}
      </div>
    );
  const head = place === "head";
  const more = rows ? <PageMore items={rows} /> : null;
  return (
    <div
      className={head ? "dag-pagehead" : "dag-corner"}
      data-dag-corner={head ? undefined : "corner"}
      data-dag-pagehead={head ? "" : undefined}
      data-dag-pageheader=""
      /* A landmark, as the header was (a `banner`): a screen reader's way to it, and nothing on the
         page is left outside one. */
      role="region"
      aria-label="Page controls"
    >
      {start}
      {head ? (
        <div className="dag-pagehead__end">
          {children}
          {more}
        </div>
      ) : (
        <>
          {children}
          {more}
        </>
      )}
    </div>
  );
}

/** The page's name, which opens search, and a double-click renames when the file can be. */
function TitleButton({ shown, onBoards, onRename }: { shown: string; onBoards(): void; onRename: (() => void) | undefined }) {
  return (
    <button
      type="button"
      className="dag-toolbar__board"
      data-dag-open-boards=""
      /* The name *and* what pressing it does, because the two are not the same sentence and a
         screen reader gets only this one. */
      aria-label={`${shown}: search everything`}
      title={onRename ? "Search. Double-click to rename" : "Search"}
      onClick={onBoards}
      onDoubleClick={onRename}
    >
      <span className="dag-toolbar__title">{shown}</span>
    </button>
  );
}

/** The page's views, after where it is, and its other view controls while there is room for them beside them. */
function HeaderViews({ views, others }: { views?: ReactNode; others?: ReactNode }) {
  return (
    <>
      {views ? (
        <div className="dag-toolbar__views" data-dag-part="views">
          {views}
        </div>
      ) : null}
      {others ? (
        <div className="dag-toolbar__others" data-dag-part="others">
          {others}
        </div>
      ) : null}
    </>
  );
}

/**
 * What `useFold` watches: `content` makes the widths it remembers of folded parts stale (another
 * path, another action), `drawn` only changes a part that is always drawn (the title).
 */
function foldKeys(p: {
  crumbs: string[];
  action?: { label: string; verb: string };
  others?: ReactNode;
  views?: ReactNode;
  shown: string | null;
  renaming: string | null;
}): { content: string; drawn: string } {
  return {
    content: [p.crumbs.join("/"), p.action?.label, p.action?.verb, p.others ? "others" : ""].join("\n"),
    drawn: [p.shown, p.renaming, p.views ? "views" : ""].join("\n"),
  };
}

/** The folders above the open file, each a press that shows it in the sidebar. */
function Crumbs({ folders, onReveal }: { folders: string[]; onReveal(folder: string): void }) {
  return (
    <nav className="dag-toolbar__crumbs" aria-label="Folders" data-dag-part="folders">
      {folders.map((folder) => (
        <span key={folder} className="dag-toolbar__crumb-wrap">
          <button
            type="button"
            className="dag-toolbar__crumb"
            data-dag-crumb={folder}
            title={`Show ${folder} in the sidebar`}
            onClick={() => onReveal(folder)}
          >
            {leaf(folder)}
          </button>
          <span className="dag-toolbar__sep" aria-hidden="true">
            /
          </span>
        </span>
      ))}
    </nav>
  );
}

/**
 * The header's end, in its order: the page's own controls (`children`), Display, the main action,
 * More. Each is a box of its own, because the fold measures each whole.
 */
function HeaderEnd({
  fold,
  others,
  display,
  action,
  more,
  children,
}: {
  fold: Fold;
  others?: ReactNode;
  display?: (folded: ReactNode | null) => ReactNode;
  action?: HeaderAction;
  /** The `⋯`'s rows; `null` with nothing open, where there is no page to have a menu. */
  more: MoreItem[] | null;
  children?: ReactNode;
}) {
  return (
    <div className="dag-toolbar__end">
      <div className="dag-toolbar__own" data-dag-part="end">
        {children}
      </div>
      {display ? (
        <div className="dag-toolbar__display" data-dag-part="display">
          {display(fold.intoDisplay ? others : null)}
        </div>
      ) : null}
      {action ? (
        <div className="dag-toolbar__action" data-dag-part="action" data-dag-action-verb={fold.verb ? "" : undefined}>
          {action.render(fold.verb ? action.verb : action.label)}
        </div>
      ) : null}
      {/* With nothing open there is no page to have a menu: the `⋯` held Lock and nothing else,
          over a card whose whole job is to say what can be done. Listing pages pass a title and
          keep theirs; a file passes its name. */}
      {more ? (
        <div className="dag-toolbar__more" data-dag-part="more">
          <PageMore items={more} />
        </div>
      ) : null}
    </div>
  );
}

/** Under this a header takes every step: the window's phone width, the one breakpoint the chrome has. */
const NARROW = "(max-width: 719px)";

const NONE: Fold = { level: 0, verb: false, intoDisplay: false, noFolders: false };

/**
 * How far the header has folded, and the ref that measures it.
 *
 * Each part is measured where it is drawn, once per change of size (a `ResizeObserver` on the header
 * and on the parts that are always drawn), and a part that is folded keeps the width it had when it
 * was last drawn whole: the header asks `foldHeader` with numbers, and never draws itself again to
 * see whether a step worked. `content` is what makes those remembered widths stale — another path,
 * another action — and drawing it again unfolded measures them afresh before anything is painted.
 */
function useFold({ content, drawn }: { content: string; drawn: string }): { bar: (el: HTMLElement | null) => void; fold: Fold } {
  const [fold, setFold] = useState<Fold>(NONE);
  const el = useRef<HTMLElement | null>(null);
  /* The width of each part as last drawn whole, and the action's verb as last drawn short. */
  const kept = useRef<Kept>({});
  const foldRef = useRef(fold);
  foldRef.current = fold;

  const measure = useCallback(() => {
    const bar = el.current;
    if (!bar) return;
    const next = foldHeader(readParts(bar, kept.current, foldRef.current), matchMedia(NARROW).matches);
    const was = foldRef.current;
    if (
      next.level !== was.level ||
      next.verb !== was.verb ||
      next.intoDisplay !== was.intoDisplay ||
      next.noFolders !== was.noFolders
    )
      setFold(next);
  }, []);

  /* Another path or action: unfold, so the next measure sees each part whole. */
  const last = useRef(content);
  if (last.current !== content) {
    last.current = content;
    kept.current = {};
    if (fold !== NONE) setFold(NONE);
  }
  /* `drawn` is what changes a part's width without making a remembered one stale: the title. */
  useLayoutEffect(measure, [measure, content, drawn, fold]);

  const watch = useRef<ResizeObserver | null>(null);
  const bar = useCallback(
    (node: HTMLElement | null) => {
      watch.current?.disconnect();
      watch.current = null;
      el.current = node;
      if (!node || typeof ResizeObserver === "undefined") return;
      const ro = new ResizeObserver(() => measure());
      ro.observe(node);
      /* The end's controls change width on their own: a count of backlinks arrives, *Link copied* shows. */
      for (const part of node.querySelectorAll(".dag-toolbar__end")) ro.observe(part);
      watch.current = ro;
    },
    [measure],
  );
  return { bar, fold };
}

/** What `useFold` remembers of the parts it has folded: each one's width as last drawn whole, and the action's as last drawn short. */
type Kept = Partial<Record<"folders" | "others" | "action" | "actionVerb", number>>;

/** The header's parts, as drawn now and as remembered, for `foldHeader`. One read of each part. */
function readParts(bar: HTMLElement, kept: Kept, now: Fold): HeaderParts {
  const width = (part: string) => {
    const node = bar.querySelector<HTMLElement>(`[data-dag-part="${part}"]`);
    return node ? node.getBoundingClientRect().width : null;
  };
  if (!now.noFolders) kept.folders = width("folders") ?? 0;
  if (!now.intoDisplay) kept.others = width("others") ?? 0;
  const drawn = width("action");
  if (drawn !== null) kept[now.verb ? "actionVerb" : "action"] = drawn;
  const action = drawn === null ? 0 : (kept.action ?? 0);
  const style = getComputedStyle(bar);
  const gap = parseFloat(style.columnGap) || 0;
  const display = width("display") ?? 0;
  return {
    width: bar.clientWidth,
    padding: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
    gap,
    folders: kept.folders ?? 0,
    title: titleWidth(bar),
    views: width("views") ?? 0,
    others: kept.others ?? 0,
    display,
    displayFolded: display,
    action,
    /* Not yet drawn short: as much shorter as its words are, which the first fold then measures. */
    actionVerb: action ? (kept.actionVerb ?? action * 0.6) : 0,
    end: [width("end"), width("more")].reduce<number>((a, w) => (w ? a + w + (a ? gap : 0) : a), 0),
  };
}

/** The title's whole width: the button as drawn, plus whatever of the title its ellipsis is hiding. */
function titleWidth(bar: HTMLElement): number {
  const box = bar.querySelector<HTMLElement>('[data-dag-part="title"], .dag-toolbar__board, .dag-toolbar__name');
  if (!box) return 0;
  const words = box.querySelector<HTMLElement>(".dag-toolbar__title");
  const hidden = words ? Math.max(0, words.scrollWidth - words.clientWidth) : 0;
  return box.getBoundingClientRect().width + hidden;
}

/**
 * A page's `⋯` rows, published as find and run's commands while the page is in front (#676): the same
 * callbacks, under the words the row says out of its menu (`phrase`). A greyed row is listed refused,
 * in words. A row that hangs a card from the `⋯` gets no anchor from the field, and places it itself.
 */
function usePageCommands(rows: MoreItem[], locked: boolean): void {
  const live = useTabActive();
  const list = useMemo<RunCommand[]>(
    () =>
      rows.map((r) => ({
        id: r.key,
        label: r.phrase ?? r.label,
        icon: r.icon,
        refused: r.disabled ? (locked ? "Read only" : "Not available here") : undefined,
        run: () => r.onSelect(null),
      })),
    [rows, locked],
  );
  useCommands(list, 0, live);
}

/**
 * The title being typed where it is drawn. Enter or leaving the box keeps what was typed — a name
 * somebody typed and then clicked away from is a name they meant — and Escape takes it back. The text
 * arrives selected, so typing replaces *Untitled*.
 */
function TitleBox({ value, onDone, onCancel }: { value: string; onDone(v: string): void; onCancel(): void }) {
  const [text, setText] = useState(value);
  const box = useRef<HTMLInputElement>(null);
  const settled = useRef(false);
  useEffect(() => {
    box.current?.focus();
    box.current?.select();
  }, []);
  const finish = (keep: boolean) => {
    if (settled.current) return;
    settled.current = true;
    if (keep) onDone(text.trim());
    else onCancel();
  };
  return (
    <input
      ref={box}
      className="dag-toolbar__name"
      data-dag-toolbar-name=""
      spellCheck={false}
      autoComplete="off"
      aria-label="Title"
      value={text}
      size={Math.max(8, Math.min(40, text.length + 2))}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        }
      }}
    />
  );
}
