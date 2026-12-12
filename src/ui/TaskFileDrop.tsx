import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { planTask, setTask, setTaskRelation, type BoardTree } from "@/board/useBoard";
import { memberOf, projectNames } from "@/note/project";
import { inTemplates } from "@/note/template";

import { Button } from "./controls";
import { hintOn, markDrop, placeUnder, type ProjectCalled } from "./taskDropDom";
import { leftWords, movedWords, runMove, type MoveIo } from "./taskMove";
import { fileDropOf, isRefused, type HeldFile, type Target, type Verdict } from "./taskMoves";
import { usePlanNow } from "./TaskPlan";
import { Toast, ToastWords } from "./Toast";
import { leaf } from "./tree";

/**
 * **A note of the files dropped on a place of Tasks** (#729, decision T6.0): onto *Inbox* or *This
 * week* it is made a task there, a task note is brought into the week, and onto a project pinned
 * under Tasks it joins it. The drag is the sidebar's own (`Sidebar.tsx`); this holds what a drop
 * means, off the listing the shell has, and says what it did, with its Undo. *Turn into* in the
 * file's menu, and a task's `W` and `M`, are the same by key and menu.
 */

/** A file the sidebar has lifted. */
export interface LiftedFile {
  kind: string;
  name: string;
}

interface Host {
  /** Whether every file held is a task, which a project's row in the tree takes as one of its own (#1171). */
  tasks(files: readonly LiftedFile[]): boolean;
  called: ProjectCalled;
  verdict(files: readonly LiftedFile[], target: Target): Verdict | null;
  run(verdict: Verdict): void;
}

let host: Host | null = null;

/**
 * The sidebar's aim at Tasks, kept for one drag: `aim` marks the place of Tasks or the project under
 * `hit`, writes under the chip what letting go there would do, and answers with the drop; `null`
 * over none. `clear` takes the mark and the words off.
 */
export function taskAim() {
  let unmark: (() => void) | null = null;
  let chip: HTMLElement | null = null;
  const clear = () => {
    unmark?.();
    unmark = null;
    if (chip) hintOn(chip, null);
  };
  const aim = (files: readonly LiftedFile[], hit: Element | null, ghost: HTMLElement | null): (() => void) | null => {
    const at = host;
    /* A project's row in the tree holds its tasks (#1171), so a task let go on it joins the project. Any
       other file is moved into the folder the project is in, as on every other row. */
    const spot = at ? placeUnder(hit, at.called, at.tasks(files)) : null;
    if (!at || !spot) return null;
    const verdict = at.verdict(files, spot.target);
    unmark = markDrop(spot.el, verdict);
    chip = ghost;
    if (chip) hintOn(chip, verdict);
    return () => void (verdict && at.run(verdict));
  };
  return { aim, clear };
}

function heldFiles(list: BoardTree, files: readonly LiftedFile[]): HeldFile[] {
  const owners = projectNames(list.projects, list.titles);
  return files.map((f) => {
    const task = f.kind === "note" ? list.tasks[f.name] : undefined;
    const is = inTemplates(f.name, list.templates)
      ? "template"
      : list.projects[f.name]
        ? "project"
        : list.events[f.name]
          ? "event"
          : undefined;
    const owner = memberOf(list.joins[f.name], owners);
    return {
      name: f.name,
      title: list.titles[f.name] ?? leaf(f.name),
      kind: f.kind,
      task: is === "template" ? undefined : task,
      is,
      project: owner ? { name: owner } : undefined,
    };
  });
}

interface Said {
  text: string;
  undo?(): void;
}

const SAID_MS = 5000;

export function TaskFileDrop({ list }: { list: BoardTree }) {
  const [said, setSaid] = useState<Said | null>(null);
  const now = usePlanNow();
  const latest = useRef({ list, now });
  latest.current = { list, now };

  useEffect(() => {
    const io = (): MoveIo => ({
      weekStart: latest.current.now.weekStart,
      task: (name) => latest.current.list.tasks[name],
      join: (name) => latest.current.list.joins[name],
      plan: (name, change) => planTask(name, change),
      project: async (name, change) => (await setTask(name, change)) !== undefined,
      parent: async (name, parent) => {
        const got = await setTaskRelation(name, "parent", parent);
        return "error" in got ? got.error : null;
      },
    });
    const run = async (verdict: Verdict) => {
      if (isRefused(verdict)) return setSaid({ text: verdict.refused });
      const moved = await runMove(verdict.writes, io());
      const text = movedWords(verdict.said, moved, verdict.writes.length);
      if (!moved.done) return setSaid({ text });
      setSaid({ text, undo: () => void moved.undo().then((left) => left && setSaid({ text: leftWords(left) })) });
    };
    const mine: Host = {
      tasks: (files) => files.length > 0 && heldFiles(latest.current.list, files).every((f) => f.task && !f.is),
      called: (name) => (latest.current.list.projects[name] ? (latest.current.list.titles[name] ?? leaf(name)) : null),
      verdict: (files, target) => fileDropOf(heldFiles(latest.current.list, files), target, latest.current.now),
      run: (verdict) => void run(verdict),
    };
    host = mine;
    return () => {
      if (host === mine) host = null;
    };
  }, []);

  if (!said) return null;
  const { undo } = said;
  return (
    <Toast
      icon={undo ? CircleCheck : CircleAlert}
      timeout={SAID_MS}
      renew={said}
      onTimeout={() => setSaid(null)}
      onDismiss={() => setSaid(null)}
      title={said.text}
      data-dag-filedrop-notice=""
      actions={
        undo ? (
          <Button
            size="sm"
            data-dag-filedrop-undo=""
            onClick={() => {
              undo();
              setSaid(null);
            }}
          >
            Undo
          </Button>
        ) : undefined
      }
    >
      <ToastWords>{said.text}</ToastWords>
    </Toast>
  );
}
