import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";

/**
 * What the shell's three hanging menus do alike — *New*'s, a file row's and a selection's: drawn at a
 * point and kept inside the window, the first item focused, walked by the arrows, and closed by Tab or
 * by a press anywhere else. `from` is the button that opened it, which closes it by itself.
 */
export function useMenuBox(
  at: { x: number; y: number },
  onClose: () => void,
  from?: HTMLElement | null,
): { ref: RefObject<HTMLDivElement | null>; style: CSSProperties; onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>): void } {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(at);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(8, Math.min(at.x, innerWidth - r.width - 8)),
      y: Math.max(8, Math.min(at.y, innerHeight - r.height - 8)),
    });
    el.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [at]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !from?.contains(t)) onClose();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [onClose, from]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = Array.from(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);
      const i = items.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === "Tab") {
      e.preventDefault();
      onClose();
    }
  };

  return { ref, style: { left: pos.x, top: pos.y }, onKeyDown };
}
