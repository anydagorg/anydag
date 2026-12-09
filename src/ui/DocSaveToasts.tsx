import { AlertCircle, GitMerge, Trash2 } from "lucide-react";
import { useState } from "react";

import type { DocFile, DocFileKind } from "./docFile";
import { Button } from "./controls";
import { Toast } from "./Toast";
import { readTrash, restoreFromTrash } from "./trashApi";

/**
 * What a table or a quiz says of a save that did not land (#849): the note's two toasts, in the
 * alert role and the app's one stack (#208), where each used to have a line or a box of its own.
 *
 * - **The server did not answer**: *Not saved yet*, which says the page tries again by itself, as
 *   the note's does. It stays for as long as it is true. What was typed stays on the screen.
 * - **The server refused it** (a 4xx that is not a conflict, #583): *could not be saved*, tried again
 *   with the next change, as the note's says. Nothing is on its way, so nothing says it is saving.
 * - **The file was deleted with a change pending** (#583): the note's deleted notice, with *Restore*.
 *   What was typed stays on screen; once the file is back the page saves it over it, merged or asked.
 * - **Both writers changed the same lines**: *Keep mine* or *Use theirs*, and nothing is written
 *   until one is chosen.
 *
 * A note's own are in `NoteView.tsx` (its editor holds blocks, so its state is its own); the words
 * and the hooks here are the same, with the kind of file in the sentence.
 */

const NOUN: Record<DocFileKind, string> = { quiz: "quiz", table: "table" };

/** `saving` is a retry on its way; without one the save was refused, and waits for the next change. */
const docFailedLine = (saving: boolean): string =>
  saving
    ? "Not saved yet: the server did not answer. Trying again in a moment."
    : "Your last change could not be saved. It is tried again with the next one.";
const docConflictLine = (kind: DocFileKind): string => `This ${NOUN[kind]} was changed somewhere else, where you were writing.`;

const docDeletedLine = (kind: DocFileKind): string => `This ${NOUN[kind]} was deleted. What is on screen is not saved anywhere.`;

/** *Restore*: the newest trash entry of this name and kind comes back; the feed then tells the page. */
async function restore(kind: DocFileKind, name: string): Promise<string | null> {
  const list = await readTrash();
  if (!list) return "The trash could not be read. Try again.";
  const entry = list.entries.find((e) => e.kind === kind && e.name === name);
  if (!entry) return `It is not in the trash any more. Copy what is on screen into a new ${NOUN[kind]}.`;
  const back = await restoreFromTrash(entry.id);
  return typeof back === "string" ? back : null;
}

export function DocSaveToasts({ kind, name, file }: { kind: DocFileKind; name: string; file: DocFile }) {
  const state = file.state;
  if (state.status === "deleted") return <DocDeleted kind={kind} name={name} />;
  if (state.status === "ready" && state.failed) {
    const line = docFailedLine(state.saving);
    return (
      <Toast icon={AlertCircle} tone="danger" role="alert" data-dag-doc-failed="" title={line}>
        {line}
      </Toast>
    );
  }
  if (state.status === "conflict") {
    const line = docConflictLine(kind);
    return (
      <Toast
        icon={GitMerge}
        tone="accent"
        role="alert"
        data-dag-doc-conflict=""
        title={line}
        actions={
          <>
            <Button data-dag-doc-keep="" onClick={file.keepMine}>
              Keep mine
            </Button>
            <Button data-dag-doc-theirs="" onClick={file.useTheirs}>
              Use theirs
            </Button>
          </>
        }
      >
        {line}
      </Toast>
    );
  }
  return null;
}

/** The deleted notice, with the sentence *Restore* answered with when it could not. */
function DocDeleted({ kind, name }: { kind: DocFileKind; name: string }) {
  const [said, setSaid] = useState<{ problem: string | null; busy: boolean }>({ problem: null, busy: false });
  const line = said.problem ?? docDeletedLine(kind);
  const press = async () => {
    setSaid({ problem: null, busy: true });
    setSaid({ problem: await restore(kind, name), busy: false });
  };
  return (
    <Toast
      icon={Trash2}
      tone="danger"
      role="alert"
      data-dag-doc-deleted=""
      title={line}
      actions={
        <Button data-dag-doc-restore="" disabled={said.busy} onClick={() => void press()}>
          Restore
        </Button>
      }
    >
      {line}
    </Toast>
  );
}
