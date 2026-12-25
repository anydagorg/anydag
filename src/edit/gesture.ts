/**
 * How a pointer gesture on the board ends, and the one rule about it: **only a release writes.**
 *
 * - `release` — the button came up (`pointerup`). The gesture commits what it painted.
 * - `escape` — the person pressed Escape mid-gesture. It abandons; the button is still down, so a
 *   `click` will follow the eventual release and a gesture may still eat it.
 * - `cancel` — the browser took the pointer away (`pointercancel`: a touch scroll, a pinch's second
 *   finger, a pen out of range, a long-press menu), or the gesture was ended from outside. Nothing
 *   is written, and no `click` follows, so none may be eaten either: an eater left armed would
 *   swallow the next real click on the page.
 *
 * Seven gestures once registered one handler for `pointerup` and `pointercancel`, and that handler
 * wrote — a drag the browser cancelled moved the item anyway (#598). Every board gesture is armed
 * here instead, so the difference is read in one place.
 */
export type GestureEnd = "release" | "escape" | "cancel";

/**
 * Arm a gesture's listeners: `move` paints, `end` finishes it exactly once with how it ended (and
 * the `pointerup` on a release, for its modifier keys). Escape is captured, because the board's own
 * key handler would take the key first and read it as "let go of the pick", which is the one thing
 * that must not happen mid-gesture.
 *
 * Returns the way to end it from outside — a pinch taking over the pointer — which is a `cancel`.
 * `on` is the window; a test hands in its own target.
 */
export function armGesture(
  move: (e: PointerEvent) => void,
  end: (how: GestureEnd, ev: PointerEvent | null) => void,
  on: EventTarget = window,
): () => void {
  let over = false;
  const finish = (how: GestureEnd, ev: PointerEvent | null) => {
    if (over) return;
    over = true;
    on.removeEventListener("pointermove", onMove);
    on.removeEventListener("pointerup", onPointer);
    on.removeEventListener("pointercancel", onPointer);
    on.removeEventListener("keydown", onKey, true);
    end(how, ev);
  };
  const onMove = (ev: Event) => move(ev as PointerEvent);
  const onPointer = (ev: Event) => finish(ev.type === "pointerup" ? "release" : "cancel", ev as PointerEvent);
  const onKey = (ev: Event) => {
    if ((ev as KeyboardEvent).key !== "Escape") return;
    ev.preventDefault();
    ev.stopPropagation();
    finish("escape", null);
  };
  on.addEventListener("pointermove", onMove);
  on.addEventListener("pointerup", onPointer);
  on.addEventListener("pointercancel", onPointer);
  on.addEventListener("keydown", onKey, true);
  return () => finish("cancel", null);
}

/**
 * `armGesture` for a pull that reads Shift: pressed or let go of in the middle of a drag, it repaints
 * at once from where the pointer already is, rather than at the pointer's next move. What a release
 * writes is what was painted last.
 */
export function armShiftGesture(
  move: (e: PointerEvent, shift: boolean) => void,
  end: (how: GestureEnd, ev: PointerEvent | null) => void,
  on: EventTarget = window,
): () => void {
  let last: PointerEvent | null = null;
  const onShift = (ev: Event) => {
    if ((ev as KeyboardEvent).key === "Shift" && last) move(last, ev.type === "keydown");
  };
  on.addEventListener("keydown", onShift);
  on.addEventListener("keyup", onShift);
  return armGesture(
    (ev) => {
      last = ev;
      move(ev, ev.shiftKey);
    },
    (how, ev) => {
      on.removeEventListener("keydown", onShift);
      on.removeEventListener("keyup", onShift);
      end(how, ev);
    },
    on,
  );
}

/** Eat the `click` that ends a released gesture, so the release does not also pick what is under it. */
export function eatClick(): void {
  addEventListener("click", (c) => c.stopPropagation(), { capture: true, once: true });
}

/**
 * An `end` for `armGesture` that commits on a release and only puts the painting back otherwise:
 * the gesture's own commit stays one function with no word about how it ended.
 */
export function onRelease(
  commit: (ev: PointerEvent | null) => void,
  abandon: () => void,
): (how: GestureEnd, ev: PointerEvent | null) => void {
  return (how, ev) => (how === "release" ? commit(ev) : abandon());
}
