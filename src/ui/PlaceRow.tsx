import { EyeOff, MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";

import { IconButton } from "./controls";
import type { Place, PlaceId } from "./places";

/** Lucide at one size and weight, stated once — the sidebar's rule. */
const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const SMALL = { ...ICON, size: 14 } as const;

/** The hook each place's row has kept since before the list had a name, which the suite presses. */
const PLACE_HOOK = {
  home: null,
  tasks: "data-dag-sidebar-tasks",
  calendar: "data-dag-sidebar-calendar",
  quizzes: "data-dag-sidebar-quizzes",
  graph: "data-dag-sidebar-graph",
} satisfies Record<PlaceId, string | null>;

/**
 * One place of the sidebar: its row, and the menu that puts it away.
 *
 * **A place is a row of the Places list, not a file row.** It wears the label voice and the
 * sidebar's row height, and its own `⋯` — always drawn on a phone, where a hover does not exist —
 * opens one menu with one entry, *Put away*. The menu is also the keyboard's: `shift+F10` on the
 * row opens it, its entry is focused when it does, and Escape puts the focus back on the `⋯`. The
 * entry is `tabIndex`-free (unlike a file row's tools) because a place is not inside the tree's one
 * Tab stop, so the pointer's control is also a Tab away.
 *
 * Putting a place away is a preference (`useAwayPlaces`), not a file's business: the row says so
 * to its parent, which remembers it and moves the focus to the next place that is still drawn.
 */
export function PlaceRow({
  place,
  current,
  sheet,
  aside,
  onOpen,
  onAway,
}: {
  place: Place;
  /** Whether this place is the page in front, which the row marks as current. */
  current: boolean;
  /** The whole-window sheet on a phone: its Home row is the only way home, so it keeps its hook. */
  sheet: boolean;
  /** A fact at the row's end — the open tasks' count, the questions still in Mistakes. */
  aside?: ReactNode;
  onOpen(): void;
  onAway(id: PlaceId): void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const Icon = place.icon;
  const hook = PLACE_HOOK[place.id];

  /* A press anywhere else shuts it, as every popover here does. Escape is the menu's own, so the
     focus goes back to the control that opened it. */
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [open]);

  return (
    <div
      ref={box}
      className="dag-sidebar__line dag-sidebar__line--place"
      /* Tab out of the menu and it shuts: the next control is the next one in the column, not a
         card left open behind the focus. */
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        type="button"
        className="dag-sidebar__act"
        data-dag-sidebar-place={place.id}
        {...(hook ? { [hook]: "" } : {})}
        {...(sheet && place.id === "home" ? { "data-dag-sidebar-sheet-home": "" } : {})}
        aria-current={current ? "page" : undefined}
        title={place.label}
        onClick={onOpen}
        onContextMenu={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "F10" && e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }
        }}
      >
        <Icon {...ICON} aria-hidden="true" />
        <span>{place.label}</span>
        {aside}
      </button>
      <span className="dag-sidebar__tools">
        <IconButton
          ref={more}
          size="sm"
          className="dag-sidebar__tool"
          data-dag-sidebar-place-more={place.id}
          aria-label={`More for ${place.label}`}
          aria-haspopup="menu"
          aria-expanded={open}
          tip="Put this place away"
          onClick={() => setOpen((was) => !was)}
        >
          <MoreHorizontal {...SMALL} aria-hidden="true" />
        </IconButton>
      </span>
      {open ? (
        <PlaceMenu
          place={place}
          onAway={() => {
            setOpen(false);
            onAway(place.id);
          }}
          onClose={(focus) => {
            setOpen(false);
            if (focus) more.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}

/** The one menu a place has: what it is, and the way to put it away. */
function PlaceMenu({ place, onAway, onClose }: { place: Place; onAway(): void; onClose(focus: boolean): void }) {
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    onClose(true);
  };
  return (
    <div
      className="dag-sidebar__menu dag-sidebar__menu--place"
      role="menu"
      aria-label={place.label}
      data-dag-sidebar-place-menu={place.id}
      onKeyDown={onKey}
    >
      <button
        type="button"
        role="menuitem"
        className="dag-more__item"
        data-dag-sidebar-place-away={place.id}
        autoFocus
        onClick={onAway}
      >
        <EyeOff {...ICON} aria-hidden="true" />
        <span>Put away</span>
      </button>
    </div>
  );
}
