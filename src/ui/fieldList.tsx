import { X } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent } from "react";

/**
 * The board browser's shape, for a dialog that is a field over a list of buttons — the template
 * picker, the task picker (#718) and find and run (#676) — written once: the caret in the field as it opens, the arrow
 * keys moving from the field into the list and along it, back up into the field from the first row,
 * and Enter in the field taking a row when the dialog knows which (`take` answers whether it did) or
 * else going to the first. `selector` names the list's buttons.
 */
export function useFieldList(selector: string) {
  const field = useRef<HTMLInputElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  useEffect(() => field.current?.focus(), []);
  const buttons = () => Array.from(rows.current?.querySelectorAll<HTMLElement>(selector) ?? []);
  const onField = (take: () => boolean) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      buttons()[0]?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!take()) buttons()[0]?.focus();
    }
  };
  const onRow = (e: KeyboardEvent<HTMLElement>) => {
    const all = buttons();
    const i = all.indexOf(e.target as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      all[Math.min(all.length - 1, i + 1)]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (i <= 0) field.current?.focus();
      else all[i - 1]?.focus();
    }
  };
  return { field, rows, onField, onRow };
}

/** The field's close button, at its end: the board browser's. */
export function FieldClose({ onClose, data }: { onClose(): void; data?: Record<`data-${string}`, string> }) {
  return (
    <button className="dag-panel__clear" {...data} aria-label="Close" title="Close (Escape)" onClick={onClose}>
      <X size={14} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" />
    </button>
  );
}
