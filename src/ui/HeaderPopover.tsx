import { Info, ListFilter, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { Button } from "./controls";

/**
 * A page header's popover (#668, decisions 3.0 and 4.0): a quiet button with its word, and a card
 * that hangs from it holding controls of any kind — a field, a select, a slider, a switch. **Display**
 * (every page's view options, under that one name), Tasks' **Filter**, a run's **About** and the
 * Assistant's **Chats** (#680) are this.
 *
 * It is a non-modal dialog, not a menu, because what it holds is not a list of rows: the Graph's
 * sliders and the Tasks filter's field would be wrong inside `role="menu"`. Opening it puts the focus
 * on its first control; Escape shuts it and hands the focus back to the button, unless a control
 * inside took the key first (a field emptying itself); a press outside shuts it. **A press inside a
 * menu opened from the card does not**: the Tasks filter's fields open `TasksMenu`, which is
 * portalled to `<body>`, and choosing in it must leave the card where it was.
 *
 * `held` is how many of the options in it are not at rest (filters on, kinds hidden), drawn as a
 * quiet number after the word: what the card holds is out of sight, so the button says that it is
 * doing something. A number, never a hue (*State without hue*).
 */
function HeaderPopover({
  label,
  icon: Icon,
  held = 0,
  hook,
  mark,
  card,
  title,
  children,
  open: shown,
  onOpen,
}: {
  /** The button's word, which is also what the card is called. */
  label: string;
  icon: LucideIcon;
  held?: number;
  /** The page's own attributes for the button and for the card, kept from the controls it replaced. */
  hook?: { button?: `data-${string}`; card?: `data-${string}` };
  /** The button's attribute that says which header control it is, whatever the page calls it. */
  mark?: `data-${string}`;
  /** What a screen reader hears the card called, when it is more than the word. */
  card?: string;
  title?: string;
  /** A function is handed `close`, for a card where choosing something is the end of the visit. */
  children: ReactNode | ((close: () => void) => ReactNode);
  /** Whether it is open, where the page opens it by a key of its own (the Graph's `/`); absent, it keeps that itself. */
  open?: boolean;
  onOpen?(open: boolean): void;
}) {
  const [own, setOwn] = useState(false);
  const open = shown ?? own;
  const setOpen = (next: boolean) => (onOpen ? onOpen(next) : setOwn(next));
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    body.current?.querySelector<HTMLElement>("input, select, button, [tabindex]:not([tabindex='-1'])")?.focus();
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || box.current?.contains(t) || t.closest?.("[role='menu']")) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);

  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };

  /* Escape reaches here only when nothing inside took it: a field with words empties first. */
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  };

  return (
    <div className="dag-headerpop" ref={box} onKeyDown={onKey}>
      <Button
        ref={toggle}
        variant="quiet"
        size="sm"
        className="dag-headerpop__toggle"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={held ? `${label}, ${held} on` : label}
        title={title}
        data-on={held ? "" : undefined}
        {...(mark ? { [mark]: "" } : {})}
        {...(hook?.button ? { [hook.button]: "" } : {})}
        onClick={() => setOpen(!open)}
      >
        <Icon size={14} strokeWidth={2} aria-hidden="true" />
        <span className="dag-headerpop__word">{label}</span>
        {held ? (
          <span className="dag-headerpop__held" aria-hidden="true">
            {held}
          </span>
        ) : null}
      </Button>
      {open ? (
        <div
          id={id}
          ref={body}
          className="dag-headerpop__card"
          role="dialog"
          aria-label={card ?? label}
          {...(hook?.card ? { [hook.card]: "" } : {})}
        >
          {typeof children === "function" ? children(close) : children}
        </div>
      ) : null}
    </div>
  );
}

/**
 * **Display**: a page's view options, one name on every page. `folded` is what the header moved in
 * when it ran out of room (`foldHeader`'s second step), drawn at the top of the card.
 */
export function DisplayPopover({
  folded,
  held,
  hook,
  title,
  foot,
  open,
  onOpen,
  children,
}: {
  folded?: ReactNode | null;
  held?: number;
  hook?: { button?: `data-${string}`; card?: `data-${string}` };
  title?: string;
  /** What closes the card under its options: the Graph's More rows, where Display is its corner's one button (#1150). */
  foot?: ReactNode;
  open?: boolean;
  onOpen?(open: boolean): void;
  children: ReactNode;
}) {
  return (
    <HeaderPopover
      label="Display"
      icon={SlidersHorizontal}
      held={held}
      mark="data-dag-display"
      hook={hook}
      title={title}
      open={open}
      onOpen={onOpen}
    >
      {folded ? <div className="dag-headerpop__folded">{folded}</div> : null}
      {children}
      {foot ? <div className="dag-headerpop__foot">{foot}</div> : null}
    </HeaderPopover>
  );
}

/** A list to choose one of, behind one button — the Assistant's past **Chats**. Choosing shuts the card. */
export function ListPopover({
  label,
  icon,
  hook,
  children,
}: {
  label: string;
  icon: LucideIcon;
  hook?: { button?: `data-${string}`; card?: `data-${string}` };
  children: (close: () => void) => ReactNode;
}) {
  return (
    <HeaderPopover label={label} icon={icon} hook={hook}>
      {children}
    </HeaderPopover>
  );
}

/** Tasks' **Filter**: the field, the tag and the fields in use, behind one button (decision 3.2's accepted cost). */
export function FilterPopover({
  held,
  hook,
  children,
}: {
  held?: number;
  hook?: { button?: `data-${string}`; card?: `data-${string}` };
  children: ReactNode;
}) {
  return (
    <HeaderPopover label="Filter" icon={ListFilter} held={held} hook={hook}>
      {children}
    </HeaderPopover>
  );
}

/** A run's **About**: what its quiz says of itself, which is not on the page beside the question (#680). */
export function AboutPopover({ card, children }: { card: string; children: ReactNode }) {
  return (
    <HeaderPopover label="About" icon={Info} card={card} hook={{ button: "data-dag-run-about-show" }}>
      {children}
    </HeaderPopover>
  );
}

/**
 * A task's **Properties** in its page's corner (#1167): there only once the sheet under the title has
 * scrolled out of sight, so a long task's status, dates and project are one press away wherever the
 * reading is. The card holds every property line, nothing folded.
 */
export function PropertiesPopover({ card, children }: { card: string; children: ReactNode }) {
  return (
    <HeaderPopover
      label="Properties"
      icon={SlidersHorizontal}
      card={card}
      hook={{ button: "data-dag-tasksheet-corner", card: "data-dag-tasksheet-card" }}
    >
      {children}
    </HeaderPopover>
  );
}
