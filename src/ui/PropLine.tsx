import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import { ChevronDown, X } from "lucide-react";

import { IconButton } from "./controls";

/**
 * The parts Details is made of (#670, decisions 3.0 and 5.0 of the design refresh): **a property is
 * one line**, 32px at the Default text size (`ui.row.prop`), its name quiet on the left in the fact
 * voice and its value on the right, **pressed to change**. One component, used for every property
 * Details shows — a board's item and its file, a note, a task, a project, an event — so a property
 * looks the same whatever it belongs to.
 *
 * Details is in two parts at most, **the selected thing first, then the file**: each a
 * {@link PropSection} under a label in the label voice, the space above it the divider.
 *
 * Only the look is here. A line's value is the control that already wrote that property before
 * Details was its home — the task's menus, the event's date inputs, the board's flow fields — so
 * every write still goes through the one writer it had, with the file's sha1 `base` and the 409 that
 * writer answers (*Every write carries a sha1 base* in `things-that-will-bite.md`).
 */

/**
 * Details' own column: what the side panel's Details half holds, scrolled as one. Under 720px the
 * panel is a sheet over the whole window, so the column draws a head there with the way out.
 */
export function DetailsColumn({
  label,
  hook,
  className,
  onClose,
  children,
}: {
  label: string;
  /** What `data-dag-details` says: `board`, `note`. */
  hook: string;
  className?: string;
  /** Close Details, from the head a phone's sheet draws. */
  onClose?(): void;
  children: ReactNode;
}) {
  return (
    <aside className={className ? `dag-details ${className}` : "dag-details"} data-dag-details={hook} aria-label={label}>
      {onClose ? (
        <div className="dag-details__head">
          <span className="dag-voice-label">Details</span>
          <IconButton aria-label="Close Details" data-dag-details-close="" onClick={onClose}>
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        </div>
      ) : null}
      {children}
    </aside>
  );
}

/**
 * A run of properties under a label: the selected thing's, or the file's. The label is the label
 * voice, with the space above it as the divider and no rule.
 */
export function PropSection({
  label,
  hook,
  data,
  children,
}: {
  label: string;
  /** What `data-dag-details-section` says: `item`, `file`, `task`, `project`, `event`. */
  hook: string;
  /** The section's own attributes, which the checks find it by (`data-dag-taskbar`). */
  data?: Readonly<Record<`data-${string}`, string>>;
  children: ReactNode;
}) {
  return (
    <section className="dag-details__section" data-dag-details-section={hook} aria-label={label} {...data}>
      <h3 className="dag-details__label dag-voice-label">{label}</h3>
      {children}
    </section>
  );
}

/**
 * One property: its name, quiet, on the left; its value on the right. The value is whatever changes
 * it — a {@link PropPress} that opens a menu, a field that reads as text until it is pressed, a
 * switch — or words, where the property is a fact nobody types. A value that cannot fit wraps, and
 * the line grows with it: 32px is its least, never a clip.
 */
export function PropLine({
  name,
  hook,
  htmlFor,
  nameId,
  said,
  saidId,
  children,
}: {
  name: ReactNode;
  /** What `data-dag-propline` says, so a check finds one line by its property. */
  hook: string;
  /** The value's own control, which the name labels (a date input, a field). */
  htmlFor?: string;
  /** An id for the name, for a value that is labelled by it rather than by `htmlFor`. */
  nameId?: string;
  /** A sentence under the value: what is wrong with it, or the range it has to be in. */
  said?: ReactNode;
  /** The sentence's id, for the field it describes (`aria-describedby`). */
  saidId?: string;
  children: ReactNode;
}) {
  const Name = htmlFor ? "label" : "span";
  return (
    <div className="dag-propline" data-dag-propline={hook}>
      <Name className="dag-propline__name dag-voice-fact" htmlFor={htmlFor} id={nameId}>
        {name}
      </Name>
      <span className="dag-propline__value">{children}</span>
      {said ? (
        <span className="dag-propline__said" id={saidId} role="note">
          {said}
        </span>
      ) : null}
    </div>
  );
}

/**
 * A value pressed to change it: quiet words that take the lightest fill under the pointer, show the
 * focus ring, and open the property's menu. Refused (`disabled`), it is the words alone.
 */
export const PropPress = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { menu?: boolean }>(
  function PropPress({ menu = true, className, children, ...rest }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        className={className ? `dag-propline__press ${className}` : "dag-propline__press"}
        aria-haspopup={menu ? "menu" : undefined}
        {...rest}
      >
        {children}
        {menu ? <ChevronDown size={12} strokeWidth={2} className="dag-propline__chevron" aria-hidden="true" /> : null}
      </button>
    );
  },
);

/** No value, said quietly: *None*, *Empty*. */
export function PropNone({ children = "None" }: { children?: ReactNode }) {
  return <span className="dag-propline__none">{children}</span>;
}
