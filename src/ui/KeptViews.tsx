/**
 * What stands over the page for the kept views (#731): the name dialog — *Keep view* and *Rename
 * view* — and the toast of a view just removed. See *Kept views* in
 * `docs/architecture/tasks-projects-calendar.md`.
 */

import { CircleAlert, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { VIEW_NAME_LIMIT, viewNameOf } from "@/note/keptview";

import { Button, Check, TextField } from "./controls";
import { Dialog } from "./Dialog";
import { renameKeptView, settleViewAsk, undoRemove, useViewAsk, type Changed } from "./keptStore";
import { Toast, ToastName, ToastWords } from "./Toast";

/** How long a removed view's toast stays. */
const REMOVED_MS = 8000;

/**
 * The name a view is kept by, asked for once: Enter or the button sends it, and a name that is
 * refused — another view has it — is said under the field, with the words still in it. `pin` draws
 * the box that pins the new view under Tasks, ticked.
 */
export function ViewNameDialog({
  title,
  initial = "",
  verb,
  pin = false,
  note,
  onClose,
  onSave,
}: {
  title: string;
  initial?: string;
  verb: string;
  pin?: boolean;
  /** A sentence under the field: what is being kept. */
  note?: ReactNode;
  onClose(): void;
  onSave(name: string, pinned: boolean): Promise<Changed>;
}) {
  const [draft, setDraft] = useState(initial);
  const [pinned, setPinned] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = viewNameOf(draft);
  const save = async () => {
    if (!name || busy) return;
    setBusy(true);
    const done = await onSave(name, pin && pinned);
    setBusy(false);
    if (done.ok) onClose();
    else setProblem(done.error);
  };
  return (
    <Dialog
      scrim={{ "data-dag-kept-dialog": "" }}
      onClose={busy ? undefined : onClose}
      className="dag-settings dag-purge dag-keptview"
      aria-label={title}
    >
      <div className="dag-settings__head">
        <h2>{title}</h2>
      </div>
      <form
        className="dag-keptview__body"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <TextField
          wide
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          placeholder="Name of the view"
          aria-label="Name of the view"
          maxLength={VIEW_NAME_LIMIT}
          value={draft}
          problem={problem}
          data-dag-kept-name=""
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
        />
        {note ? <p className="dag-purge__what">{note}</p> : null}
        {pin ? (
          <label className="dag-keptview__pin">
            <Check checked={pinned} data-dag-kept-pin="" onChange={(e) => setPinned(e.target.checked)} />
            Pin under Tasks
          </label>
        ) : null}
        <div className="dag-settings__foot dag-purge__foot">
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" data-dag-kept-save-name="" disabled={!name} busy={busy}>
            {verb}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The rename question and the removed view's toast, drawn once for the whole window. */
export function KeptViewLayers({ onRemoved }: { onRemoved(id: string): void }) {
  const { renaming, removed, failed } = useViewAsk();
  /* The page of a view that went is told once: it has nothing left to draw. */
  const gone = useRef(onRemoved);
  gone.current = onRemoved;
  useEffect(() => {
    if (removed) gone.current(removed.id);
  }, [removed]);
  return (
    <>
      {renaming ? (
        <ViewNameDialog
          key={renaming.id}
          title="Rename view"
          initial={renaming.name}
          verb="Rename"
          onClose={() => settleViewAsk({ renaming: null })}
          onSave={(name) => renameKeptView(renaming.id, name)}
        />
      ) : null}
      {removed ? (
        <Toast
          icon={Trash2}
          timeout={REMOVED_MS}
          renew={removed}
          onTimeout={() => settleViewAsk({ removed: null })}
          onDismiss={() => settleViewAsk({ removed: null })}
          title={`View removed: ${removed.name}`}
          data-dag-kept-removed={removed.id}
          actions={
            <Button size="sm" data-dag-kept-undo="" onClick={() => void undoRemove(removed)}>
              Undo
            </Button>
          }
        >
          <ToastWords>View removed: </ToastWords>
          <ToastName text={removed.name} />
        </Toast>
      ) : null}
      {failed ? (
        <Toast icon={CircleAlert} tone="danger" role="alert" onDismiss={() => settleViewAsk({ failed: null })} title={failed}>
          <ToastWords>{failed}</ToastWords>
        </Toast>
      ) : null}
    </>
  );
}
