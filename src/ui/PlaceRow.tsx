import {
  Briefcase,
  ChevronRight,
  EyeOff,
  Layers,
  MoreHorizontal,
  PencilLine,
  PinOff,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode, RefObject } from "react";

import { IconButton } from "./controls";
import { nextRow, useMenuCard } from "./menuCard";
import type { Place, PlaceId } from "./places";
import type { TaskPlace } from "./taskPlaces";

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
 * A row's menu, from the pointer's second button and from `shift+F10`: the two routes every place
 * and file row already has, shared so a pinned row's menu is the same row's menu.
 */
function menuTriggers(setOpen: (open: boolean) => void) {
  return {
    onContextMenu: (e: ReactMouseEvent) => {
      e.preventDefault();
      setOpen(true);
    },
    onKeyDown: (e: ReactKeyboardEvent) => {
      if (e.key === "F10" && e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(true);
      }
    },
  };
}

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
  twisty,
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
  /** The fold control a place with places inside it has (#724): Tasks is the only one today. */
  twisty?: { expanded: boolean; onToggle(): void };
  onOpen(): void;
  onAway(id: PlaceId): void;
}) {
  const { open, setOpen, box, toggle: more, menu } = useMenuCard(true);
  const Icon = place.icon;
  const hook = PLACE_HOOK[place.id];

  return (
    <div
      ref={box}
      className={
        twisty
          ? "dag-sidebar__line dag-sidebar__line--place dag-sidebar__line--twisty"
          : "dag-sidebar__line dag-sidebar__line--place"
      }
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
        {...menuTriggers(setOpen)}
      >
        <Icon {...ICON} aria-hidden="true" />
        <span>{place.label}</span>
        {aside}
      </button>
      {twisty ? (
        <IconButton
          size="sm"
          className="dag-sidebar__twisty"
          data-dag-sidebar-tasks-twisty=""
          aria-expanded={twisty.expanded}
          aria-controls="dag-sidebar-task-places"
          aria-label={twisty.expanded ? "Fold the places under Tasks" : "Open the places under Tasks"}
          tip={twisty.expanded ? "Fold the places under Tasks" : "Open the places under Tasks"}
          onClick={twisty.onToggle}
        >
          <ChevronRight {...SMALL} aria-hidden="true" />
        </IconButton>
      ) : null}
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
          menu={menu}
          place={place}
          onAway={() => {
            setOpen(false);
            onAway(place.id);
          }}
        />
      ) : null}
    </div>
  );
}

/** The one menu a place has: what it is, and the way to put it away. */
function PlaceMenu({ menu, place, onAway }: { menu: RefObject<HTMLDivElement | null>; place: Place; onAway(): void }) {
  return (
    <div
      ref={menu}
      className="dag-sidebar__menu dag-sidebar__menu--place"
      role="menu"
      aria-label={place.label}
      data-dag-sidebar-place-menu={place.id}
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

/**
 * One place inside Tasks (#724, decision T4.1): its mark and its name, indented under the Tasks row,
 * and the count beside it when the place has one. It is a row of the same height and voice as a
 * place; the indent is what says it is inside one. Every row of the column has a mark (#995): the
 * four are `TASK_PLACES`' own.
 */
export function TaskPlaceRow({
  place,
  current,
  count,
  onOpen,
}: {
  place: TaskPlace;
  current: boolean;
  /** The number beside it, or `null` for a place that says none; zero draws no badge. */
  count: number | null;
  onOpen(): void;
}) {
  const Icon = place.icon;
  return (
    <div className="dag-sidebar__line dag-sidebar__line--place">
      <button
        type="button"
        className="dag-sidebar__act dag-sidebar__act--sub"
        data-dag-sidebar-task-place={place.id}
        aria-current={current ? "page" : undefined}
        title={place.label}
        onClick={onOpen}
      >
        <Icon {...ICON} aria-hidden="true" />
        <span>{place.label}</span>
        {count ? (
          <span className="dag-sidebar__badge" data-dag-sidebar-task-count={place.id} aria-label={`${count} ${place.count}`}>
            {count}
          </span>
        ) : null}
      </button>
    </div>
  );
}

/** One entry of a pinned row's menu. */
interface PinnedAct {
  label: string;
  icon: LucideIcon;
  /** The attribute the suite finds it by. */
  data: Record<`data-${string}`, string>;
  onSelect(): void;
}

/**
 * A row pinned under Tasks (#724, decision T4.1): one press opens it, and its own `⋯` — the pointer's
 * second button and `shift+F10` too — has what can be done to the pin. A pin is the person's
 * preference, by an id, so the row keeps its place when what it names is renamed; one that names
 * nothing is not drawn at all.
 */
function PinnedRow({
  icon: Mark,
  title,
  current,
  data,
  more: moreData,
  menu: menuData,
  tip,
  acts,
  onOpen,
}: {
  /** Its mark: a project's briefcase, as the tree draws it, or a kept view's stack (#995). */
  icon: LucideIcon;
  title: string;
  current: boolean;
  /** The row's, its `⋯`'s and its menu's attributes, which the suite finds them by. */
  data: Record<`data-${string}`, string>;
  more: Record<`data-${string}`, string>;
  menu: Record<`data-${string}`, string>;
  tip: string;
  acts: readonly PinnedAct[];
  onOpen(): void;
}) {
  const { open, setOpen, box, toggle: more, menu } = useMenuCard(true);

  return (
    <div
      ref={box}
      className="dag-sidebar__line dag-sidebar__line--place"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        type="button"
        className="dag-sidebar__act dag-sidebar__act--sub"
        {...data}
        aria-current={current ? "page" : undefined}
        title={title}
        onClick={onOpen}
        {...menuTriggers(setOpen)}
      >
        <Mark {...ICON} aria-hidden="true" />
        <span>{title}</span>
      </button>
      <span className="dag-sidebar__tools">
        <IconButton
          ref={more}
          size="sm"
          className="dag-sidebar__tool"
          {...moreData}
          aria-label={`More for ${title}`}
          aria-haspopup="menu"
          aria-expanded={open}
          tip={tip}
          onClick={() => setOpen((was) => !was)}
        >
          <MoreHorizontal {...SMALL} aria-hidden="true" />
        </IconButton>
      </span>
      {open ? (
        <div
          ref={menu}
          className="dag-sidebar__menu dag-sidebar__menu--place"
          role="menu"
          aria-label={title}
          {...menuData}
          onKeyDown={(e) => {
            const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
            const at = nextRow(rows, e.key);
            if (at === null) return;
            e.preventDefault();
            e.stopPropagation();
            rows[at]!.focus();
          }}
        >
          {acts.map(({ label, icon: Icon, data: hook, onSelect }, i) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              className="dag-more__item"
              {...hook}
              autoFocus={i === 0}
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
            >
              <Icon {...ICON} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A project pinned under Tasks: it opens the project's note, and its `⋯` unpins it. */
export function PinnedTaskRow({
  name,
  title,
  current,
  onOpen,
  onUnpin,
}: {
  /** The project note's name, which is what the row opens and its hooks carry. */
  name: string;
  /** What the project is called now. */
  title: string;
  current: boolean;
  onOpen(): void;
  onUnpin(): void;
}) {
  return (
    <PinnedRow
      icon={Briefcase}
      title={title}
      current={current}
      data={{ "data-dag-sidebar-task-pin": name }}
      more={{ "data-dag-sidebar-task-pin-more": name }}
      menu={{ "data-dag-sidebar-task-pin-menu": name }}
      tip="Unpin from Tasks"
      acts={[{ label: "Unpin from Tasks", icon: PinOff, data: { "data-dag-sidebar-task-unpin": name }, onSelect: onUnpin }]}
      onOpen={onOpen}
    />
  );
}

/** A kept view pinned under Tasks (#731): it opens the view, and its `⋯` renames, unpins or removes it. */
export function PinnedViewRow({
  id,
  title,
  current,
  locked,
  onOpen,
  onRename,
  onUnpin,
  onRemove,
}: {
  id: string;
  title: string;
  current: boolean;
  /** Read only: the pin is the person's and still moves; the view is the vault's and does not. */
  locked: boolean;
  onOpen(): void;
  onRename(): void;
  onUnpin(): void;
  onRemove(): void;
}) {
  const unpin = { label: "Unpin from Tasks", icon: PinOff, data: { "data-dag-sidebar-view-unpin": id }, onSelect: onUnpin };
  return (
    <PinnedRow
      icon={Layers}
      title={title}
      current={current}
      data={{ "data-dag-sidebar-view-pin": id }}
      more={{ "data-dag-sidebar-view-pin-more": id }}
      menu={{ "data-dag-sidebar-view-pin-menu": id }}
      tip="Rename, unpin or remove"
      acts={
        locked
          ? [unpin]
          : [
              { label: "Rename view…", icon: PencilLine, data: { "data-dag-sidebar-view-rename": id }, onSelect: onRename },
              unpin,
              { label: "Remove view", icon: Trash2, data: { "data-dag-sidebar-view-remove": id }, onSelect: onRemove },
            ]
      }
      onOpen={onOpen}
    />
  );
}
