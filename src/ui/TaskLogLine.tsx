import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { logTask } from "@/board/useBoard";

import { Dialog } from "./Dialog";
import { FieldClose } from "./fieldList";
import type { TaskWrites } from "./taskList";

/**
 * **`L`: a line for the log** (#729, decision T6.0), typed over the list for the task in hand or for
 * every task of the selection, and appended by `POST /__board/task/log` — the log's one write, which
 * adds the line at the file's end. Enter adds it; Escape leaves with nothing written. A task that
 * refused keeps the dialog up, with the words still there and only those left to ask again.
 */
export function TaskLogLine({ writes }: { writes: TaskWrites }) {
  const logging = writes.logging!;
  const [rows, setRows] = useState(logging.rows);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const about = rows.length === 1 ? rows[0]!.title : `${rows.length} tasks`;

  /* The focus goes back to what had it, as the rows under the dialog are the same ones. */
  const from = useRef(logging.from);
  useEffect(() => {
    field.current?.focus();
    const back = from.current;
    return () => void requestAnimationFrame(() => back?.isConnected && back.focus());
  }, []);

  const close = () => writes.setLogging(null);
  const add = async () => {
    const line = text.trim();
    if (!line || busy) return;
    setBusy(true);
    setRefused(null);
    const done = await Promise.all(rows.map((r) => logTask(r.name, line).catch(() => false)));
    const left = rows.filter((_, i) => !done[i]);
    setBusy(false);
    if (left.length) {
      setRows(left);
      setRefused(`The line could not be added to ${left.length === 1 ? left[0]!.title : `${left.length} tasks`}. Try again.`);
      return;
    }
    close();
    writes.setNotice({ text: `Added a line to the log: ${about}` });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void add();
  };

  return (
    <Dialog
      scrim={{ "data-dag-tasklog-dialog": "" }}
      onClose={busy ? undefined : close}
      className="dag-browser dag-taskpick dag-logline"
      aria-label={`${about}: add a line to the log`}
      aria-busy={busy || undefined}
    >
      <div className="dag-panel__search">
        <input
          ref={field}
          type="text"
          className="dag-panel__input"
          data-dag-tasklog-field=""
          placeholder={`A line for the log of ${about}`}
          aria-label="Add a line to the log"
          autoComplete="off"
          value={text}
          readOnly={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <FieldClose onClose={close} />
      </div>
      {refused ? (
        <p className="dag-panel__empty dag-taskpick__problem" role="alert" data-dag-tasklog-problem="">
          {refused}
        </p>
      ) : null}
      <p className="dag-panel__count">Enter adds it, with today’s date.</p>
    </Dialog>
  );
}
