import { CircleSlash, Link2Off, Search } from "lucide-react";
import { useMemo, useState } from "react";

import type { RelationRefused } from "@/board/useBoard";
import type { Relation } from "@/note/relations";
import { numberText } from "@/note/task";
import { isLocked, refuseLocked } from "@/settings/lock";

import { Dialog } from "./Dialog";
import { FieldClose, useFieldList } from "./fieldList";
import { NotDoneToast } from "./NotMade";
import { TaskGlyph } from "./TaskGlyph";
import { pickable, type TaskChoice } from "./taskModel";

/** Lucide at one size and weight, stated once — the picker panel's. */
const ICON = { size: 14, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** How many rows the list draws: the field narrows the rest. */
const SHOWN = 50;

const WORDS: Record<Relation, { label: string; none: string; placeholder: string }> = {
  parent: { label: "Make a sub-task of", none: "No parent", placeholder: "The parent's number or title" },
  blockedBy: { label: "Blocked by", none: "Not blocked", placeholder: "The blocking task's number or title" },
};

/**
 * **Make a sub-task of…** and **Blocked by…** (#718): the other task, picked by its number or its
 * title. The dialog is the picker panel's shape, as `TemplatePicker`'s is — the field, then the
 * list, the arrow keys moving between them, Enter in the field taking the first row. A task with
 * no number cannot be named by a line, so only numbered tasks are offered, and never the task
 * itself. A relation already set offers its *No parent* / *Not blocked* row first.
 *
 * Picking writes through `onPick`, which resolves to why when it did not, the dialog up. A task that
 * cannot be picked — a loop through a chain, refused by the server in words that name it — is said
 * under the list; a write that failed is said by the one toast, with *Try again*.
 */
export function TaskPicker({
  relation,
  of,
  now,
  choices,
  onPick,
  onClose,
}: {
  relation: Relation;
  /** The task being changed: its title, for the dialog's name. */
  of: { name: string; title: string };
  /** The number its line names now, or `null`. */
  now: number | null;
  /** Every task in the vault, this one among them. */
  choices: readonly TaskChoice[];
  onPick(other: number | null): Promise<RelationRefused | null>;
  onClose(): void;
}) {
  const words = WORDS[relation];
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<(RelationRefused & { other: number | null }) | null>(null);
  const [busy, setBusy] = useState(false);
  const { field, rows, onField: fieldKeys, onRow } = useFieldList("[data-dag-taskpick]");

  const offered = useMemo(
    () =>
      pickable(
        choices.filter((c) => c.name !== of.name),
        typed,
      ),
    [choices, of.name, typed],
  );

  const pick = async (other: number | null) => {
    if (busy) return;
    if (isLocked()) return void refuseLocked();
    if (other === now) return onClose();
    setBusy(true);
    setProblem(null);
    const refused = await onPick(other);
    setBusy(false);
    if (refused) setProblem({ ...refused, other });
    else onClose();
  };

  /* Enter in the field takes the first task found, once something is typed. */
  const onField = fieldKeys(() => {
    const first = offered[0];
    if (!first || !typed.trim()) return false;
    void pick(first.task.number!);
    return true;
  });

  return (
    <Dialog
      scrim={{ "data-dag-taskpick-dialog": relation }}
      onClose={onClose}
      className="dag-browser dag-taskpick"
      aria-label={`${of.title}: ${words.label.toLowerCase()}`}
      aria-busy={busy || undefined}
    >
      <div className="dag-panel__search">
        <Search {...ICON} aria-hidden="true" />
        <input
          ref={field}
          type="text"
          className="dag-panel__input"
          data-dag-taskpick-field=""
          placeholder={words.placeholder}
          aria-label={words.label}
          spellCheck={false}
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={onField}
        />
        <FieldClose onClose={onClose} />
      </div>

      <div className="dag-panel__list" ref={rows} onKeyDown={onRow} role="group" aria-label="Tasks">
        {now !== null ? (
          <div className="dag-board-row">
            <button type="button" className="dag-board" data-dag-taskpick="none" disabled={busy} onClick={() => void pick(null)}>
              <CircleSlash {...ICON} className="dag-board__kind" aria-hidden="true" />
              {words.none}
            </button>
          </div>
        ) : null}
        {offered.slice(0, SHOWN).map((c) => (
          <div key={c.name} className="dag-board-row">
            <button
              type="button"
              className="dag-board"
              data-dag-taskpick={c.task.number}
              aria-current={c.task.number === now ? "true" : undefined}
              title={c.name}
              disabled={busy}
              onClick={() => void pick(c.task.number!)}
            >
              <TaskGlyph state={c.task.state} />
              <span className="dag-taskpick__number">{numberText(c.task.number!)}</span>
              {c.title}
            </button>
          </div>
        ))}
        {offered.length === 0 ? (
          <p className="dag-panel__empty" data-dag-taskpick-empty="">
            {!typed.trim()
              ? "No other task has a number yet."
              : /^#?\d+$/.test(typed.trim())
                ? `No task is #${typed.trim().replace(/^#/, "")}.`
                : `No task's title holds “${typed.trim()}”.`}
          </p>
        ) : null}
        {problem?.choice ? (
          <p className="dag-panel__empty dag-taskpick__problem" role="alert" data-dag-taskpick-problem="">
            {problem.error}
          </p>
        ) : null}
      </div>

      <p className="dag-panel__count">
        {offered.length > SHOWN ? `${SHOWN} of ${offered.length} shown. ` : ""}
        Type a number (#31) or words from a title.
      </p>
      {problem && !problem.choice ? (
        <NotDoneToast
          icon={Link2Off}
          lead="Not changed"
          name={of.title}
          why={problem.error}
          data={{ "data-dag-taskpick-failed": "" }}
          retryData={{ "data-dag-taskpick-retry": "" }}
          onRetry={() => void pick(problem.other)}
          onDismiss={() => setProblem(null)}
        />
      ) : null}
    </Dialog>
  );
}
