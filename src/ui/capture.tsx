import { SquareCheckBig } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";

import { guess } from "@/board/guess";
import { blankTaskText, createTask, type MadeTask } from "@/board/useBoard";
import { landingOf, numberText } from "@/note/task";
import { isLocked, refuseLocked } from "@/settings/lock";
import { Button } from "@/ui/controls";

import { Toast, ToastName, ToastWords } from "./Toast";
import { freeName } from "./tree";

/**
 * A task from anywhere (#730, decision T6.1): `Ctrl/⌘+K`, the task's title, `Ctrl/⌘+Enter`, or the
 * *New task* row of find and run. **It is made in Inbox and nothing is opened**: the person stays on
 * what they were doing, and a notice says which task it was, with *Open*.
 *
 * - **One write, through the route every new task goes through** (`POST /__board/create`, which mints
 *   the number): the state is #725's landing rule for a task made from anywhere (`landingOf`), and
 *   the text is the sidebar's New task's (`blankTaskText`), in the vault's tasks folder.
 * - **The count beside Inbox moves at once**: the file is guessed onto the list (`board/guess.ts`)
 *   with the state it will have, and taken off if the server refuses it.
 * - **A create that did not land keeps the words**: the notice says why and stays until it is read,
 *   with *Try again*.
 *
 * `Shell`'s, above every page: the field that asks is a dialog that has gone by the time the server
 * answers.
 */

/** How long the notice of a task made stays when nobody is near it: the trash notice's. */
const SHOWN = 8000;

type Said = { n: number; title: string } & MadeTask;

export function useCapture(on: {
  /** The vault's tasks folder, where a task made in no project goes. */
  folder: string;
  /** Every file's name now, so the one asked for is free. */
  taken(): string[];
  /** Open the task that was made: the notice's *Open*. */
  open(name: string): void;
}): { capture(title: string): void; notices: ReactNode } {
  const at = useRef(on);
  at.current = on;
  const [said, setSaid] = useState<readonly Said[]>([]);
  const count = useRef(0);

  const capture = useCallback((title: string) => {
    if (isLocked()) return void refuseLocked();
    const name = freeName(at.current.folder, title, at.current.taken());
    const { state } = landingOf({});
    const done = guess({ op: "add", kind: "note", name, title, task: { state, changed: Date.now() } });
    const n = ++count.current;
    void createTask(name, blankTaskText(state, title)).then((made) => {
      done(!("error" in made));
      setSaid((had) => [...had, { n, title, ...made }]);
    });
  }, []);

  const drop = (n: number) => setSaid((had) => had.filter((s) => s.n !== n));

  const notices = said.map((s) => {
    if ("error" in s)
      return (
        <Toast
          key={s.n}
          icon={SquareCheckBig}
          tone="danger"
          role="alert"
          data-dag-caught-refused=""
          title={`Not made: ${s.title}. ${s.error}`}
          onDismiss={() => drop(s.n)}
          actions={
            <Button
              size="sm"
              data-dag-caught-retry=""
              onClick={() => {
                drop(s.n);
                capture(s.title);
              }}
            >
              Try again
            </Button>
          }
        >
          <ToastWords>Not made: </ToastWords>
          <ToastName text={s.title} />
          <ToastWords>{`. ${s.error}`}</ToastWords>
        </Toast>
      );
    const lead = s.number === undefined ? "Task in Inbox: " : `Task ${numberText(s.number)} in Inbox: `;
    return (
      <Toast
        key={s.n}
        icon={SquareCheckBig}
        data-dag-caught={s.name}
        title={`${lead}${s.title}`}
        timeout={SHOWN}
        onTimeout={() => drop(s.n)}
        onDismiss={() => drop(s.n)}
        actions={
          <Button
            size="sm"
            data-dag-caught-open=""
            onClick={() => {
              drop(s.n);
              at.current.open(s.name);
            }}
          >
            Open
          </Button>
        }
      >
        <ToastWords>{lead}</ToastWords>
        <ToastName text={s.title} />
      </Toast>
    );
  });

  return { capture, notices };
}
