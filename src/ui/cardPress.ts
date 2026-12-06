import { createContext, useContext } from "react";

import type { CalItem } from "@/calendar/model";

/**
 * What a card is opened for (#745, decision C5.1): a thing of the calendar — an event, a task, an
 * outside calendar's event — or a project's mark. A note has none: a press on it opens it.
 */
export type CardTarget =
  | { kind: "item"; item: CalItem }
  | { kind: "project"; name: string; mark: "milestone" | "target"; milestone?: string; day: string };

/** What tells one target from another: the file, which of its dates, and which occurrence. */
export function cardKey(target: CardTarget): string {
  if (target.kind === "project") return `project:${target.name}:${target.mark}:${target.milestone ?? ""}`;
  const { item } = target;
  return `${item.outside ? "outside" : item.kind}:${item.name}:${item.as ?? ""}:${item.occurrence ?? ""}`;
}

/** Open the card of `target` beside `anchor`, pressed by the pointer or by `keyboard`. */
type PressCard = (target: CardTarget, anchor: Element, keyboard: boolean) => void;

/** The page's card, for whatever draws a thing that opens one; `null` where a press opens the file itself. */
export const CardPress = createContext<PressCard | null>(null);

/** What a press on a thing does when it opens a card. */
export type OpenCard = (anchor: Element, keyboard: boolean) => void;

/** The attributes a thing that opens a card carries: it says so, and the card finds it again once it moves. */
export const cardHooks = (target: CardTarget) => ({ "data-dag-card-for": cardKey(target), "aria-haspopup": "dialog" }) as const;

/** How one thing opens its card here: its press and its attributes, or neither where it has none. */
export function useCardOpener(target: CardTarget | null): { open?: OpenCard; hooks: Partial<ReturnType<typeof cardHooks>> } {
  const press = useContext(CardPress);
  if (!press || !target || (target.kind === "item" && target.item.kind === "note")) return { hooks: {} };
  return { open: (anchor, keyboard) => press(target, anchor, keyboard), hooks: cardHooks(target) };
}
