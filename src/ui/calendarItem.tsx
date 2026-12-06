import {
  useCallback,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

import { assertNever } from "@/board/useBoard";
import { menuKey } from "@/calendar/menu";
import { momentWords, repeatWords, whenWords, type CalItem } from "@/calendar/model";
import { withVault } from "@/vault/current";

import type { OpenCard } from "./cardPress";
import { startDrag } from "./pointerDrag";
import { middle } from "./tabs/intent";

/**
 * What every drawing of the calendar shares about one thing on it — the month and the hours' items
 * (`Calendar.tsx`) and the lists' rows (`CalendarList.tsx`): where a press goes, how it asks for its
 * menu, what its tooltip says, and the drag over empty days that asks for an event.
 */

/** Where a click on an item goes: its note, in this tab's workspace, as a link a modifier can open in a tab. */
export const hrefOf = (name: string) => withVault(`?note=${encodeURIComponent(name)}`);

/** Open an item's menu at a point on the glass, having been asked by that item. */
export type AskMenu = (item: CalItem, at: { x: number; y: number }, source: HTMLElement) => void;

/**
 * A click on a link to a note: opened here, unless the browser's own modifier is meant for it — or,
 * where the thing opens a card (#745, `card`), a plain press or `Enter` opens that beside it, and
 * Ctrl/⌘ and the middle button still open the file.
 */
export function openingClick(name: string, onOpen: (name: string) => void, card?: OpenCard) {
  return {
    onClick: (e: ReactMouseEvent) => {
      /* Shift alone is the browser's new window; Ctrl/⌘ is a tab of this window, which `open`
         hears from the press itself (`tabs/intent.ts`). */
      if ((e.shiftKey && !(e.metaKey || e.ctrlKey)) || e.button !== 0) return;
      e.preventDefault();
      if (card && !(e.metaKey || e.ctrlKey || e.altKey)) return card(e.currentTarget, e.detail === 0);
      onOpen(name);
    },
    onAuxClick: middle(() => onOpen(name)),
  };
}

/**
 * How an item that is no link — another calendar's event — opens its card: a press, `Enter` or the
 * space bar. Its menu's keys go on to the menu (`menuAsked`).
 */
export function cardButton(card: OpenCard | undefined, menu: ReturnType<typeof menuAsked>) {
  return {
    onContextMenu: menu.onContextMenu,
    onClick: (e: ReactMouseEvent) => card?.(e.currentTarget, e.detail === 0),
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (card && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return card(e.currentTarget, true);
      }
      menu.onKeyDown(e);
    },
  };
}

/**
 * How an item asks for its menu: the browser's own menu off it, and ours in its place, and `shift+F10`
 * or the context-menu key on its focus, under it. On empty time neither the calendar nor this answers
 * one, so a right-drag there is still nothing at all.
 */
export function menuAsked(item: CalItem, onMenu: AskMenu | undefined) {
  return {
    onContextMenu: (e: ReactMouseEvent<HTMLElement>) => {
      if (!onMenu) return;
      e.preventDefault();
      e.stopPropagation();
      onMenu(item, { x: e.clientX, y: e.clientY }, e.currentTarget);
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (!onMenu || !menuKey(e.key, e.shiftKey)) return;
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      /* Under the item rather than at an imaginary pointer: the keyboard has none, and the item
         is where the person is looking. */
      onMenu(item, { x: r.left, y: r.bottom }, e.currentTarget);
    },
  };
}

/** What a kept event's row and card say of the outside event it was kept from (#739), in words. */
export function keptWords(kept: NonNullable<CalItem["kept"]>): string {
  switch (kept.state) {
    case "same":
      return `Kept from ${kept.calendar}`;
    case "moved":
      return `Moved in ${kept.calendar}: the note still holds its old time — its menu updates it`;
    case "gone":
      return `Gone from ${kept.calendar}: the note stays`;
    default:
      return assertNever(kept);
  }
}

/**
 * What an item's tooltip says after its title: when it is — a task's day it is picked for, or its
 * dates, *Due* for its deadline (#720) — and, an event, where (#735).
 */
export function itemWords(item: CalItem): string {
  if (!item.event) {
    if (!item.task) return "Made that day";
    if (item.as === "day") return `Picked for ${item.first}`;
    const days = item.first === item.last ? item.last : `${item.first} – ${item.last}`;
    return item.as === "deadline" ? `Due ${days}` : days;
  }
  const words = whenWords(item.event);
  const placed = item.event.where ? `${words} · ${item.event.where}` : words;
  /* An occurrence says its series repeats, and how (#736). */
  const said = item.series?.repeat ? `${placed} · ${repeatWords(item.series)}` : placed;
  return item.kept ? `${said} · ${keptWords(item.kept)}` : said;
}

/** What an event from another calendar says of itself: its title, when it is, and where it is from. */
export const outsideWords = (item: CalItem, from: NonNullable<CalItem["outside"]>): string =>
  `${item.title} — ${itemWords(item)}. From ${from.calendar}${from.read ? `, read ${momentWords(from.read)}` : ""}`;

/**
 * A drag across days — a month's cells, or the days of a list — that asks for an all-day event over
 * them. The cells under the pointer are read out of the DOM
 * (`data-dag-cal-day`), the way a drop target is everywhere on this app, and marked while the drag
 * lasts; a click is one day.
 */
export function useDayRange(host: RefObject<HTMLElement | null>, ask: (from: string, to: string, x: number, y: number) => void) {
  return useCallback(
    (e: ReactPointerEvent) => {
      const at = (x: number, y: number) =>
        document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-dag-cal-day]")?.dataset.dagCalDay;
      const from = at(e.clientX, e.clientY);
      if (!from || e.button !== 0) return;
      e.preventDefault();
      let to = from;
      const paint = () => {
        const [a, b] = from <= to ? [from, to] : [to, from];
        for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-day]") ?? []) {
          const d = cell.dataset.dagCalDay!;
          if (d >= a && d <= b) cell.dataset.dagCalPicked = "";
          else delete cell.dataset.dagCalPicked;
        }
      };
      paint();
      let x = e.clientX;
      let y = e.clientY;
      const done = () => {
        const [a, b] = from <= to ? [from, to] : [to, from];
        ask(a, b, x, y);
      };
      startDrag(e, {
        onMove(ev) {
          x = ev.clientX;
          y = ev.clientY;
          const d = at(ev.clientX, ev.clientY);
          if (d && d !== to) {
            to = d;
            paint();
          }
        },
        onDrop: done,
        onClick: done,
        onEnd() {
          for (const cell of host.current?.querySelectorAll<HTMLElement>("[data-dag-cal-picked]") ?? [])
            delete cell.dataset.dagCalPicked;
        },
      });
    },
    [host, ask],
  );
}
