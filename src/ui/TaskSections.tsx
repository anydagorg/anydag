import { NotebookPen, Plus } from "lucide-react";
import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";

import type { BoardTree } from "@/board/useBoard";
import { logOf, type LogEntry } from "@/note/log";
import { relationFacts, tasksByNumber } from "@/note/relations";
import { numberText, type TaskState } from "@/note/task";
import { byApp } from "@/note/tasklog";
import { LOCK_HINT } from "@/settings/lock";
import { middle } from "@/ui/tabs/intent";

import { ListRow } from "./ListRow";
import { NotDoneToast } from "./NotMade";
import { StatusButton } from "./TaskGlyph";
import type { ParentLine } from "./TaskPanel";

/**
 * A task's page under its description (#727, decision T5.2): **the sub-tasks as rows, with a row to
 * add one, then the log with a field to add a line** — one column, in the order the file has them,
 * beside the list and as a page alike.
 *
 * Neither is the editor's. The sub-tasks are other files, read off the listing (#718): a row is
 * one of them, and its mark writes that file through `POST /__board/task`. The log is the last
 * section of this file, cut out of what the editor holds (`logParts`, `src/note/log.ts`), drawn here
 * from the text as the server holds it, and a line is added by `POST /__board/task/log` — the one
 * append at the end of the file, the server's — which the page then adopts as any outside write. So
 * typing in the description never rewrites a byte of either.
 */

/** One sub-task as its parent's page draws it: a row with its mark, its number and its title. */
interface SubtaskRow {
  name: string;
  number?: number;
  title: string;
  state: TaskState;
  /** The task it waits on, while that one is listed and not finished (#718). */
  blockedBy?: number;
}

/** A task's sub-tasks, off the listing, and the parent's count of them — done of all, cancelled left out. */
export interface Subtasks {
  rows: readonly SubtaskRow[];
  count?: { done: number; total: number };
}

const NO_SUBTASKS: Subtasks = { rows: [] };

/**
 * The sub-tasks of the task `name`, numbered `number`: every task whose `parent:` names that number
 * and resolves to this file, as a `#31` does (`tasksByNumber`), in the order they were numbered.
 */
export function useSubtasks(list: BoardTree, name: string, number: number | undefined): Subtasks {
  return useMemo(() => {
    if (number === undefined || tasksByNumber(list.tasks).get(number) !== name) return NO_SUBTASKS;
    const facts = relationFacts(list.tasks);
    const rows: SubtaskRow[] = [];
    for (const [n, t] of Object.entries(list.tasks)) {
      if (t.parent !== number || n === name) continue;
      rows.push({
        name: n,
        number: t.number,
        title: list.titles[n] ?? n.slice(n.lastIndexOf("/") + 1),
        state: t.state,
        blockedBy: facts.get(n)?.blockedBy,
      });
    }
    rows.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.name.localeCompare(b.name));
    return { rows, count: facts.get(name)?.subtasks };
  }, [list.tasks, list.titles, name, number]);
}

/**
 * The task a sub-task's `parent:` names (#718), resolved off the listing as a `#31` is: its number,
 * and its title — `null` once no task in the vault carries that number.
 */
export function useParentLine(list: BoardTree, parent: number | undefined): ParentLine | undefined {
  return useMemo(() => {
    if (parent === undefined) return undefined;
    const at = tasksByNumber(list.tasks).get(parent);
    return { number: parent, title: at === undefined ? null : (list.titles[at] ?? at.slice(at.lastIndexOf("/") + 1)) };
  }, [parent, list.tasks, list.titles]);
}

/** A heading of the task's column: its name, and quiet after it what it holds. */
function SectionHead({ id, children, count }: { id: string; children: ReactNode; count?: string }) {
  return (
    <h2 className="dag-tasksec__head" id={id}>
      {children}
      {count ? <span className="dag-tasksec__count dag-voice-fact">{count}</span> : null}
    </h2>
  );
}

/**
 * A field at the foot of a section that adds one thing on Enter: a sub-task's title, a line of the
 * log. Escape empties it, then leaves it. What did not land is said by `problem`, under the field
 * unless it says otherwise, and the words stay so nothing typed is lost. The words are the section's,
 * which keeps the field drawn while it holds any: a lock that arrives takes no typing with it.
 */
function AddField({
  label,
  placeholder,
  hook,
  editable,
  locked,
  icon,
  text,
  setText,
  problem = underField,
  onAdd,
}: {
  label: string;
  placeholder: string;
  hook: Readonly<Record<`data-${string}`, string>>;
  editable: boolean;
  locked: boolean;
  icon?: ReactNode;
  text: string;
  setText(next: string): void;
  problem?(why: string, text: string, retry: () => void, dismiss: () => void): ReactNode;
  /** Resolves to why it was refused, or `null` once it landed. */
  onAdd(text: string): Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    const why = await onAdd(value).catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
    setBusy(false);
    setRefused(why);
    if (why === null) setText("");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void submit();
    } else if (e.key === "Escape" && text) {
      e.preventDefault();
      e.stopPropagation();
      setText("");
      setRefused(null);
    }
  };
  return (
    <div className="dag-tasksec__add">
      <label className="dag-tasksec__field" title={locked ? LOCK_HINT : undefined}>
        {icon}
        <input
          type="text"
          className="dag-tasksec__input"
          aria-label={label}
          placeholder={placeholder}
          value={text}
          readOnly={!editable || busy}
          aria-disabled={!editable || undefined}
          data-dag-readonly-blocked={locked ? "" : undefined}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          {...hook}
        />
      </label>
      {refused
        ? problem(
            refused,
            text,
            () => void submit(),
            () => setRefused(null),
          )
        : null}
    </div>
  );
}

const underField = (why: string) => (
  <p className="dag-tasksec__refused" role="alert" data-dag-tasksec-refused="">
    {why}
  </p>
);

/** A line the log did not take: the one toast, with *Try again*, the words still in the field. */
const lineNotAdded = (why: string, text: string, retry: () => void, dismiss: () => void) => (
  <NotDoneToast
    icon={NotebookPen}
    lead="Not added to the log"
    name={text.trim()}
    why={why}
    data={{ "data-dag-tasklog-problem": "" }}
    retryData={{ "data-dag-tasklog-retry": "" }}
    onRetry={retry}
    onDismiss={dismiss}
  />
);

/**
 * The sub-tasks as rows (`ListRow`, the one list row): the mark, which finishes or reopens that task,
 * its number, its title, which opens it, and *Blocked by #37* while it waits — then a row to add one.
 * A task with none and nothing to add (read only) draws no section.
 */
export function SubtaskSection({
  subtasks,
  editable,
  locked,
  onOpen,
  onState,
  onAdd,
}: {
  subtasks: Subtasks;
  editable: boolean;
  locked: boolean;
  onOpen(name: string): void;
  onState(name: string, state: TaskState): void;
  onAdd(title: string): Promise<string | null>;
}) {
  const { rows, count } = subtasks;
  const id = useId();
  const [text, setText] = useState("");
  const noField = locked && !text;
  if (!rows.length && noField) return null;
  return (
    <section className="dag-tasksec" aria-labelledby={id} data-dag-subtasks={rows.length}>
      <SectionHead id={id} count={count ? `${count.done} of ${count.total}` : undefined}>
        Sub-tasks
      </SectionHead>
      {rows.length ? (
        <ul className="dag-tasksec__rows" aria-labelledby={id}>
          {rows.map((r) => (
            <ListRow
              key={r.name}
              as="li"
              className="dag-tasksec__row"
              data-dag-subtask={r.name}
              done={r.state === "done" || r.state === "cancelled"}
              mark={
                <>
                  <StatusButton
                    state={r.state}
                    label={r.title}
                    onState={editable ? (next) => onState(r.name, next) : undefined}
                  />
                  <span className="dag-tasks__num" data-dag-subtask-number={r.number ?? ""}>
                    {r.number ? numberText(r.number) : null}
                  </span>
                </>
              }
              name={
                <button
                  type="button"
                  className="dag-tasksec__title dag-listrow__main"
                  data-dag-subtask-open={r.name}
                  title={r.name}
                  onClick={() => onOpen(r.name)}
                  onAuxClick={middle(() => onOpen(r.name))}
                >
                  {r.title}
                </button>
              }
              end={
                r.blockedBy ? (
                  <span className="dag-tasksec__blocked" data-dag-subtask-blocked={r.blockedBy}>
                    Blocked by {numberText(r.blockedBy)}
                  </span>
                ) : undefined
              }
            />
          ))}
        </ul>
      ) : null}
      {noField ? null : (
        <AddField
          text={text}
          setText={setText}
          label="Add a sub-task"
          placeholder="Add a sub-task"
          hook={{ "data-dag-subtask-add": "" }}
          editable={editable}
          locked={locked}
          icon={<Plus size={14} strokeWidth={2} aria-hidden="true" />}
          onAdd={onAdd}
        />
      )}
    </section>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A stamp as the log's rows say it: *30 Nov*, and the year when it is not this one. */
function stampWords(at: string, thisYear: number = new Date().getFullYear()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(at);
  if (!m) return at;
  const [, y, mo, d] = m;
  const day = `${Number(d)} ${MONTHS[Number(mo) - 1] ?? mo}`;
  return Number(y) === thisYear ? day : `${day} ${y}`;
}

/**
 * The log (#717, T2.3) as rows: the day, then the words — quiet for a line the app wrote on a change
 * (`byApp`), in ink for one a person or an agent wrote — oldest first, as the file has them; then a
 * field to add a line, which lands as the file's last. A task with no log and nothing to add (read
 * only) draws no section.
 */
export function TaskLogSection({
  log,
  editable,
  locked,
  onAdd,
}: {
  /** The log's part of the file (`logParts`), `""` when it has none. */
  log: string;
  editable: boolean;
  locked: boolean;
  onAdd(text: string): Promise<string | null>;
}) {
  const entries: LogEntry[] = useMemo(() => (log ? (logOf(log) ?? []) : []), [log]);
  const id = useId();
  const [text, setText] = useState("");
  const noField = locked && !text;
  if (!entries.length && noField) return null;
  return (
    <section className="dag-tasksec dag-tasklog" aria-labelledby={id} data-dag-tasklog={entries.length}>
      <SectionHead id={id}>Log</SectionHead>
      {entries.length ? (
        <ol className="dag-tasklog__lines" aria-labelledby={id}>
          {entries.map((e, i) => (
            <li key={i} className="dag-tasklog__line" data-dag-tasklog-line="" data-by={byApp(e.text) ? "app" : "person"}>
              <span className="dag-tasklog__at dag-voice-fact">
                {e.at ? (
                  <time dateTime={e.at.replace(" ", "T")} title={e.at}>
                    {stampWords(e.at)}
                  </time>
                ) : null}
              </span>
              <span className="dag-tasklog__text">{e.text}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {noField ? null : (
        <AddField
          text={text}
          setText={setText}
          problem={lineNotAdded}
          label="Add a line to the log"
          placeholder="Add a line"
          hook={{ "data-dag-tasklog-add": "" }}
          editable={editable}
          locked={locked}
          onAdd={onAdd}
        />
      )}
    </section>
  );
}
