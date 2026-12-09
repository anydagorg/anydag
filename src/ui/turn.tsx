import { CalendarPlus, FolderKanban, NotebookPen, Shapes, SquareCheckBig, Undo2, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { boardCall } from "@/board/useBoard";
import { TURN_KINDS, TURN_LABEL, type TurnKind } from "@/note/turn";
import { isLocked, refuseLocked } from "@/settings/lock";
import { Button } from "@/ui/controls";

import { Toast, ToastName, ToastWords } from "./Toast";
import { leaf } from "./tree";

/**
 * *Turn into* on the page (#721): the call, its Undo, and the rows every place draws it with — the
 * page's More menu, a row's menu in the sidebar and on the Tasks page, and through them find and run.
 *
 * **One call for every place**: `POST /__board/turn`, which writes the note and, for a task made a
 * project, its sub-tasks. **Undo is a version of each file** (*Undo* in `editing.md`): the answer says
 * what every file held before and the sha1 it holds now, and the notice's Undo puts each one back with
 * `/__board/put` under that sha1 — so a file somebody changed since is not undone over their change,
 * and is said instead. The several files of a project's sub-tasks are one Undo.
 *
 * The notice is `Shell`'s (`TurnNotice`), above every page, because the sidebar that turns a file is:
 * a place says what it turned with the `dag:turned` event, `dag:place-file`'s way.
 */

/** The icon each kind's row wears: the ones *New task*, *New event* and *Make it a project* wore. */
export const TURN_ICON: Readonly<Record<TurnKind, LucideIcon>> = {
  note: NotebookPen,
  task: SquareCheckBig,
  event: CalendarPlus,
  project: FolderKanban,
};

/** A row's words: *Turn into a task*. */
export const turnLabel = (to: TurnKind): string => `Turn into ${TURN_LABEL[to]}`;

/** The kinds a file of kind `now` can be turned into, in the menu's order. */
export const turnsFrom = (now: TurnKind): TurnKind[] => TURN_KINDS.filter((k) => k !== now);

/** A file a conversion wrote: what it held before, and the sha1 it holds now. */
export interface TurnedFile {
  name: string;
  was: string;
  base: string;
}

/** What the server says a conversion did. */
export interface TurnAnswer {
  name: string;
  from: TurnKind;
  to: TurnKind;
  files: TurnedFile[];
  missed: string[];
}

/** What `dag:turned` carries: what was turned, and what to say about it. */
export interface Turned {
  answer?: TurnAnswer;
  name: string;
  to: TurnKind;
  error?: string;
}

const TURNED = "dag:turned";

/**
 * Turn the note `name` into `to`, and say so in the notice with its Undo. `base`, when the caller read
 * the note, makes a stale read a refusal. Resolves to the answer, or `null` when it was refused —
 * which the notice says too. Locked, nothing is sent and the lock's notice answers.
 */
export async function turnFile(name: string, to: TurnKind, base?: string): Promise<TurnAnswer | null> {
  if (isLocked()) return refuseLocked() || null;
  const done = await boardCall<TurnAnswer>("turn", { name, to, ...(base ? { base } : {}) });
  const detail: Turned = done.ok ? { answer: done.data, name, to } : { name, to, error: done.error };
  dispatchEvent(new CustomEvent<Turned>(TURNED, { detail }));
  return done.ok ? done.data : null;
}

/**
 * *Turn into a task* without the notice, for a drop that says its own (#729): the note made a task,
 * in `week` when one is named. Resolves to what was written, or to the server's sentence.
 */
export async function turnQuietly(name: string, week?: string): Promise<{ files: TurnedFile[] } | { error: string }> {
  const done = await boardCall<TurnAnswer>("turn", { name, to: "task", ...(week ? { week } : {}) });
  return done.ok ? { files: done.data.files } : { error: done.error };
}

/**
 * Put back every file a conversion wrote, last first, each under the sha1 the conversion left it at.
 * Resolves to the names that could not be: changed since, or gone.
 */
export async function undoTurn(files: readonly TurnedFile[]): Promise<string[]> {
  const refused: string[] = [];
  for (const f of [...files].reverse()) {
    try {
      const r = await fetch(`/__board/put?name=${encodeURIComponent(f.name)}&kind=note`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: f.was, base: f.base }),
      });
      if (!r.ok) refused.push(f.name);
    } catch {
      refused.push(f.name);
    }
  }
  return refused;
}

/** How long the notice stays when nobody is near it: the trash notice's. */
const SHOWN = 8000;

/**
 * *Turned into a task: Plan the launch · Undo*. A refusal says why and stays until it is read; an Undo
 * that met a file changed since says which.
 */
export function TurnNotice({ titles }: { titles: Readonly<Record<string, string>> }) {
  const [said, setSaid] = useState<{ turned: Turned; n: number; state: "shown" | "undoing" | { failed: string } } | null>(null);
  const n = useRef(0);
  useEffect(() => {
    const on = (e: Event) => {
      const turned = (e as CustomEvent<Turned>).detail;
      /* Nothing to say for a note that was that kind already. */
      if (turned.answer && turned.answer.files.length === 0) return;
      setSaid({ turned, n: ++n.current, state: "shown" });
    };
    addEventListener(TURNED, on);
    return () => removeEventListener(TURNED, on);
  }, []);
  if (!said) return null;
  const { turned, state } = said;
  const title = titles[turned.name] ?? leaf(turned.name);
  const close = () => setSaid((had) => (had?.n === said.n ? null : had));
  const undo = async () => {
    const files = turned.answer?.files ?? [];
    setSaid({ ...said, state: "undoing" });
    const refused = await undoTurn(files);
    if (!refused.length) return close();
    setSaid({
      ...said,
      state: {
        failed:
          refused.length === files.length
            ? "It could not be turned back: it changed since."
            : `${refused.length} of ${files.length} files could not be put back: they changed since.`,
      },
    });
  };
  if (turned.error)
    return (
      <Toast icon={Shapes} tone="danger" role="alert" data-dag-turn-notice="refused" title={turned.error} onDismiss={close}>
        <ToastWords>{`Not turned into ${TURN_LABEL[turned.to]}: ${turned.error}`}</ToastWords>
      </Toast>
    );
  const lead = `Turned into ${TURN_LABEL[turned.to]}: `;
  const more = turned.answer?.missed.length ? ` (${turned.answer.missed.length} sub-tasks kept changing)` : "";
  const sub = (turned.answer?.files.length ?? 1) - 1;
  const tail = sub > 0 ? `, with ${sub === 1 ? "1 sub-task" : `${sub} sub-tasks`}${more}` : more;
  const text = typeof state === "object" ? state.failed : state === "undoing" ? "Turning it back…" : `${lead}${title}${tail}`;
  return (
    <Toast
      key={said.n}
      icon={TURN_ICON[turned.to]}
      data-dag-turn-notice={turned.to}
      title={text}
      timeout={state === "shown" ? SHOWN : undefined}
      renew={said.n}
      onTimeout={close}
      onDismiss={state === "undoing" ? undefined : close}
      actions={
        state === "shown" ? (
          <Button size="sm" data-dag-turn-undo="" onClick={() => void undo()}>
            <Undo2 size={14} strokeWidth={2} aria-hidden="true" />
            Undo
          </Button>
        ) : undefined
      }
    >
      {state === "shown" ? (
        <>
          <ToastWords>{lead}</ToastWords>
          <ToastName text={title} />
          {tail ? <ToastWords>{tail}</ToastWords> : null}
        </>
      ) : (
        <ToastWords>{text}</ToastWords>
      )}
    </Toast>
  );
}
