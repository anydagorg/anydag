/**
 * A press on one of the library's entries, followed to its end: a click, or a drag out of the tray.
 *
 * The gesture only. What a click or a drop *means* — an item, a part appended to a diagram — is the
 * caller's, which is what holds the editor.
 */
import { DRAG_SLOP } from "@/canvas/geometry";

/** On the tray while a drag that has left it is under way, so the canvas under it can be reached. */
const ASIDE = "data-dag-library-aside";

export interface TrayPress {
  tray: HTMLElement | null;
  /** The chip that follows the pointer. */
  ghost: HTMLElement | null;
  /** What the chip says. */
  label: string;
  /** The dialect of a part, which only a diagram of that type takes; absent for anything else. */
  part?: string;
  /** The press never travelled. */
  click(): void;
  /** Let go after travelling: the diagram that was marked, if one was, and whether the paper is under it. */
  drop(over: HTMLElement | null, paper: boolean, at: PointerEvent): void;
  /** The way to give up the drag under way, and null once it is over. */
  running(cancel: (() => void) | null): void;
}

/** The diagram item under a client point, if it is of this type. */
const diagramAt = (x: number, y: number, type: string): HTMLElement | null => {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-dag-item]");
  return el?.dataset.dagType === type ? el : null;
};

const outside = (box: DOMRect, x: number, y: number) => x < box.left || x > box.right || y < box.top || y > box.bottom;

export function followPress(start: { clientX: number; clientY: number }, press: TrayPress): void {
  const { tray, ghost, label, part } = press;
  const { clientX: sx, clientY: sy } = start;
  /* Read at the press: where the tray is while it is still drawn. */
  const box = tray?.getBoundingClientRect();
  let moved = false;
  let target: HTMLElement | null = null;

  const mark = (el: HTMLElement | null) => {
    if (el === target) return;
    if (target) delete target.dataset.dagDrop;
    target = el;
    if (target) target.dataset.dagDrop = "";
  };

  /* The press has become a drag: the chip, the cursor, and an Escape that gives it up. */
  const lift = () => {
    moved = true;
    if (ghost) {
      ghost.textContent = label;
      ghost.hidden = false;
    }
    document.documentElement.dataset.dagDragging = "";
    press.running(end);
    addEventListener("keydown", onKey, true);
  };

  const onMove = (ev: PointerEvent) => {
    if (!moved) {
      if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < DRAG_SLOP) return;
      lift();
    }
    if (ghost) ghost.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 12}px)`;
    /* Out of the tray: it gets out of the way until the drag is over. */
    if (box && outside(box, ev.clientX, ev.clientY)) tray?.setAttribute(ASIDE, "");
    mark(part ? diagramAt(ev.clientX, ev.clientY, part) : null);
  };

  /* Over, however it ended: nothing left listening, painted or stepped aside. */
  const end = () => {
    removeEventListener("pointermove", onMove);
    removeEventListener("pointerup", onUp);
    removeEventListener("pointercancel", onUp);
    removeEventListener("keydown", onKey, true);
    press.running(null);
    if (ghost) ghost.hidden = true;
    tray?.removeAttribute(ASIDE);
    delete document.documentElement.dataset.dagDragging;
    mark(null);
  };

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    ev.stopPropagation();
    end();
  };

  const onUp = (ev: PointerEvent) => {
    const over = target;
    /* Asked while the tray is still aside: back, it would be the thing under a drop made over it. */
    const paper = moved && !!document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".dag-viewport");
    end();
    if (ev.type !== "pointerup") return;
    if (moved) press.drop(over, paper, ev);
    else press.click();
  };

  addEventListener("pointermove", onMove);
  addEventListener("pointerup", onUp);
  addEventListener("pointercancel", onUp);
}
