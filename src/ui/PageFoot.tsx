import { useEffect, useRef, useState } from "react";

import { dropBefore } from "@/board/pages";
import type { BoardPage } from "@/board/types";
import type { Spot } from "@/calendar/menu";
import { startDrag } from "./pointerDrag";
import { tablistKeyDown } from "./tablistKeys";
import { TasksMenu } from "./TasksMenu";

interface Props {
  pages: BoardPage[];
  page: string;
  onPage(id: string): void;
  /** The page controls. Absent when the document cannot be written. */
  edit?: {
    add(): void;
    rename(id: string, name: string): void;
    remove(id: string): void;
    reorder(id: string, before: string | null): void;
  };
  /** How many problems a page has, by page id: a count beside its name, so one on a page nobody is looking at shows. Pages absent or at 0 show none. */
  flags?: Readonly<Record<string, number>>;
  /** What one is called, in the labels: a board's pages, a table's tabs. */
  noun?: "page" | "tab";
}

/**
 * A document's pages, along the foot: a board's pages and a table's tabs (#672, decision 3.3).
 *
 * **Plain words, not tabs.** A 32px bar with a quiet rule on top (44px on a phone, a finger's), the
 * pages set in the row voice, and no box, border or fill around one — the window row's tabs are
 * boxes, and two strips of boxes read as the same thing (F4). The current page is the heavy one,
 * with a 2px rule under it; the others are quiet. That is the whole mark, so weight and the rule
 * carry it with the colour taken out. *Add page* is a word at the end, not a `+`.
 *
 * **Parts of a document are here; ways of looking at one are the header's switch** (Open, Done, All;
 * Month, Week), the rule decision 3.3 sorts the two kinds by.
 *
 * **A page is renamed and removed from its own menu** — a right-click, Shift+F10 or the context-menu
 * key on its word — so no `×` sits in the foot. Double-click or F2 starts its name in place; a drag
 * or Shift and an arrow reorders, the gestures the strip always had. A document with one page draws
 * no foot at all, and its canvas or grid gains the height.
 *
 * It is a sibling of `.dag-body` rather than a child, so it spans the window under the inspector
 * alike. Wrapping the viewport instead would put a new element between `.dag-body` and
 * `.dag-viewport`, whose `flex: 1; min-width: 0` contract every selector in `canvas.css` is written
 * against — a real risk for a cosmetic gain.
 */
export function PageFoot({ pages, page, onPage, edit, flags, noun = "page" }: Props) {
  /* Which page is being renamed, if any. Local: nothing outside the foot cares. */
  const [renaming, setRenaming] = useState<string | null>(null);
  /* The page whose menu is open, and where. */
  const [menu, setMenu] = useState<{ id: string; at: Spot; from: HTMLElement } | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  /*
   * Whether the gesture that is ending was a drag, so the `click` after it does not also open the
   * page somebody was only reordering.
   *
   * Cleared when a press *starts* rather than by the click that reads it: a reorder ends on a
   * different word than it began on, so no `click` is dispatched at all — and a flag waiting to be
   * consumed by an event that never comes stays set and swallows the next real click instead.
   */
  const dragged = useRef(false);

  /* Keep the page you are on in view. The foot scrolls rather than squeezing its words, so on a
     board with a dozen pages the current one can be off the end — including right after `add`,
     which opens the page it just appended. */
  useEffect(() => {
    scroll.current?.querySelector<HTMLElement>(`[data-dag-page="${CSS.escape(page)}"]`)?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [page, pages]);

  const focusWord = (id: string) => scroll.current?.querySelector<HTMLElement>(`[data-dag-page="${CSS.escape(id)}"]`)?.focus();

  const openMenu = (id: string, at: Spot, from: HTMLElement) => {
    if (!edit) return;
    setMenu({ id, at, from });
  };

  const clearMarks = () => {
    for (const el of scroll.current?.querySelectorAll<HTMLElement>("[data-dag-page-drop]") ?? []) {
      delete el.dataset.dagPageDrop;
    }
  };

  const onPointerDown = (id: string) => (e: React.PointerEvent<HTMLButtonElement>) => {
    dragged.current = false;
    if (!edit || pages.length < 2 || renaming) return;
    const word = e.currentTarget;
    const startX = e.clientX;
    let before: string | null = null;
    let ok = false;

    startDrag(e, {
      onMove(ev, first) {
        if (first) word.classList.add("dag-pagefoot__word--dragging");
        word.style.transform = `translateX(${ev.clientX - startX}px)`;

        /* The page under the pointer, not an index computed from where the drag began: the foot
           scrolls, so a drag across an overflowed foot passes words that were not on screen when it
           started. `pointer-events: none` on the dragged word is what stops it answering for
           itself — `elementFromPoint` would otherwise always find the thing being carried. */
        clearMarks();
        ok = false;
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-dag-page]");
        const target = over?.dataset.dagPage;
        if (!over || !target || target === id) return;
        const box = over.getBoundingClientRect();
        const after = ev.clientX > box.x + box.width / 2;
        over.setAttribute("data-dag-page-drop", after ? "after" : "before");
        before = dropBefore(pages, target, after);
        ok = true;
      },
      onDrop() {
        if (!ok) return;
        dragged.current = true;
        edit.reorder(id, before);
      },
      onEnd() {
        clearMarks();
        word.classList.remove("dag-pagefoot__word--dragging");
        word.style.transform = "";
      },
    });
  };

  /* Shift+arrows move a page, plain arrows rove the tablist, F2 renames one and Shift+F10 opens
     its menu: the tablist's keys, shared with the window's document tabs (`tablistKeys.ts`). */
  const onKeyDown = tablistKeyDown({
    ids: pages.map((p) => p.id),
    focus: focusWord,
    openMenu: (id, from) => {
      const r = from.getBoundingClientRect();
      openMenu(id, { x: r.left, y: r.bottom }, from);
    },
    rename: edit ? setRenaming : undefined,
    move: edit
      ? (id, to) => {
          /* A page moves *before* another, so the one moving right lands after the page it passes,
             and the one moving left lands before it. */
          const from = pages.findIndex((p) => p.id === id);
          if (to < 0 || to >= pages.length) return;
          edit.reorder(id, to < from ? pages[to]!.id : (pages[to + 1]?.id ?? null));
        }
      : undefined,
  });

  return (
    <footer className="dag-pagefoot" data-dag-pagefoot="">
      <div className="dag-pagefoot__scroll" ref={scroll}>
        <div className="dag-pagefoot__words" role="tablist" aria-label={noun === "tab" ? "Tabs" : "Pages"}>
          {pages.map((p, at) =>
            renaming === p.id && edit ? (
              <PageName
                key={p.id}
                name={p.name}
                noun={noun}
                onDone={(v) => {
                  setRenaming(null);
                  if (v && v !== p.name) edit.rename(p.id, v);
                }}
                onCancel={() => setRenaming(null)}
              />
            ) : (
              <PageWord
                key={p.id}
                id={p.id}
                name={p.name}
                current={p.id === page}
                flag={flags?.[p.id]}
                onPointerDown={onPointerDown(p.id)}
                onKeyDown={onKeyDown(p.id, at)}
                onClick={() => {
                  if (!dragged.current) onPage(p.id);
                }}
                onRename={() => edit && setRenaming(p.id)}
                onMenu={(x, y, from) => openMenu(p.id, { x, y }, from)}
              />
            ),
          )}
        </div>
        {edit ? (
          <button
            className="dag-pagefoot__add dag-voice-row"
            data-dag-page-add=""
            aria-label={`Add a ${noun}`}
            title={`Add a ${noun}`}
            onClick={edit.add}
          >
            {noun === "tab" ? "Add tab" : "Add page"}
          </button>
        ) : null}
      </div>
      {menu && edit ? (
        <TasksMenu
          at={menu.at}
          label={noun === "tab" ? "Tab" : "Page"}
          data={{ "data-dag-page-menu": menu.id }}
          onClose={() => {
            const back = menu.from;
            setMenu(null);
            if (back.isConnected) back.focus();
          }}
          footer={noun === "tab" ? "Its rows go with it; Ctrl+Z brings them back." : "What is on it moves to the first page."}
          rows={[
            {
              key: "rename",
              label: "Rename",
              hint: "F2",
              data: { "data-dag-page-menu-item": "rename" },
              onPick: () => setRenaming(menu.id),
            },
            { kind: "rule", key: "rule" },
            {
              key: "remove",
              label: noun === "tab" ? "Remove tab" : "Remove page",
              data: { "data-dag-page-remove": menu.id },
              onPick: () => edit.remove(menu.id),
            },
          ]}
        />
      ) : null}
    </footer>
  );
}

/** One page's word: the whole name, its problem count when it has one, and no box around either. */
function PageWord({
  id,
  name,
  current,
  flag,
  onPointerDown,
  onKeyDown,
  onClick,
  onRename,
  onMenu,
}: {
  id: string;
  name: string;
  current: boolean;
  flag?: number;
  onPointerDown(e: React.PointerEvent<HTMLButtonElement>): void;
  onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>): void;
  onClick(): void;
  onRename(): void;
  onMenu(x: number, y: number, from: HTMLElement): void;
}) {
  const classes = `dag-pagefoot__word dag-voice-row${current ? " dag-pagefoot__word--on" : ""}${
    flag ? " dag-pagefoot__word--flagged" : ""
  }`;
  return (
    <button
      type="button"
      role="tab"
      data-dag-page={id}
      aria-selected={current}
      tabIndex={current ? 0 : -1}
      className={classes}
      title={name}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onClick={onClick}
      onDoubleClick={onRename}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY, e.currentTarget);
      }}
    >
      {flag ? (
        <>
          <span className="dag-pagefoot__label">{name}</span>
          <span
            className="dag-pagefoot__flag"
            data-dag-page-flag={flag}
            aria-label={`${flag} ${flag === 1 ? "problem" : "problems"}`}
          >
            {flag}
          </span>
        </>
      ) : (
        name
      )}
    </button>
  );
}

/** The name being typed, in the place of its word: a field, because it is being typed in. */
function PageName({
  name,
  noun,
  onDone,
  onCancel,
}: {
  name: string;
  noun: "page" | "tab";
  onDone(value: string): void;
  onCancel(): void;
}) {
  return (
    <input
      className="dag-pagefoot__name dag-voice-row"
      data-dag-page-name=""
      autoFocus
      spellCheck={false}
      aria-label={noun === "tab" ? "Tab name" : "Page name"}
      defaultValue={name}
      onBlur={onCancel}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(e.currentTarget.value.trim());
        else if (e.key === "Escape") onCancel();
      }}
    />
  );
}
