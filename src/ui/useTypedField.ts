import { useEffect, useRef, useState } from "react";

/**
 * A field whose words are written when the person is done with them — on blur or Enter, never a
 * keystroke at a time (the callout's title, an event's time of day). `read` turns what was typed
 * into what is written, or `undefined` when it is nothing the field takes: the field is put back and
 * `onRefused` hears what was typed. `cancel()` is Escape: the blur that follows writes nothing.
 */
export function useTypedField(
  value: string,
  read: (typed: string) => string | undefined,
  onCommit: (next: string) => void,
  onRefused?: (typed: string) => void,
) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  const commit = () => {
    setEditing(false);
    const typed = draft;
    if (cancelled.current) {
      cancelled.current = false;
      return setDraft(value);
    }
    const next = read(typed);
    if (next === undefined) {
      onRefused?.(typed.trim());
      return setDraft(value);
    }
    setDraft(next);
    if (next !== value) onCommit(next);
  };
  return {
    draft,
    setDraft,
    focus: () => setEditing(true),
    commit,
    cancel: () => {
      cancelled.current = true;
    },
  };
}
