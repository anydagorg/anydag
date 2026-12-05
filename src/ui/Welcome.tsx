import { FileText, LibraryBig, LockOpen, Sparkles } from "lucide-react";
import { useState } from "react";

import { chordFor } from "@/edit/bindings";
import { lockedAffordance, refuseLocked, setLocked } from "@/settings/lock";
import { Button } from "@/ui/controls";

import { StateForm } from "./StateForm";
import { CreateVaultForm, OpenFolderForm, RecentVaults, pickFolder, enterPath } from "./Vaults";

/** Lucide at one size and weight, stated once. */
const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * A board with nothing on it yet: the three ways a board begins, where the board is.
 *
 * **A new board used to arrive with a sentence already on it** — an `md` item saying to double-click
 * or press `space L` — shown at 205%, because a fit of one small note fills the screen. So the first
 * thing anybody did to a board they had just made was find that note and delete it. The file is empty
 * now and this card says the same thing without being in it: a note, the library, or a diagram
 * described in words. It goes the moment anything is on the page, and it is never in a snapshot.
 *
 * The welcome layer (`dag-welcome__layer`): `pointer-events` off, and back on for the card, so a double-click on the paper
 * around it still makes a note — the gesture the first button names.
 *
 * Locked, the card stays where it was and says why nothing can land on the board, with Unlock in
 * place. Hiding it left a locked empty board with no explanation at all, which is the same broken
 * page the lock exists to prevent.
 */
export function EmptyBoard({
  locked = false,
  onNote,
  onLibrary,
  onPrompt,
}: {
  locked?: boolean;
  onNote(): void;
  onLibrary(): void;
  /** Absent with prompt cards turned off (#296): the card offers the other two, and says so. */
  onPrompt?(): void;
}) {
  const chord = (c: "note" | "library" | "prompt") => chordFor(c);
  const blocked = lockedAffordance(locked);
  const acts: { key: string; label: string; hint: string; icon: typeof FileText; go(): void; lead?: boolean }[] = [
    { key: "note", label: "A note", hint: chord("note") ?? "Space N", icon: FileText, go: onNote },
    { key: "library", label: "The library", hint: chord("library") ?? "Space L", icon: LibraryBig, go: onLibrary },
    ...(onPrompt
      ? [
          {
            key: "prompt",
            label: "Describe a diagram",
            hint: chord("prompt") ?? "Space P",
            icon: Sparkles,
            go: onPrompt,
            lead: true,
          },
        ]
      : []),
  ];
  return (
    <div className="dag-welcome__layer" data-dag-empty-board="">
      <section className="dag-welcome dag-welcome--empty" aria-label="An empty board">
        <p className="dag-welcome__hint">
          {locked
            ? onPrompt
              ? "Read only: unlock to add a note, open the library, or describe a diagram."
              : "Read only: unlock to add a note or open the library."
            : "An empty board. Double-click anywhere for a note, or start with"}
        </p>
        <div className="dag-welcome__acts">
          {locked ? (
            <Button variant="primary" data-dag-empty-board-unlock="" onClick={() => setLocked(false)}>
              <LockOpen {...ICON} aria-hidden="true" />
              <span>Unlock</span>
            </Button>
          ) : null}
          {/* Tiles, not `Button`s: each is a card with its key under its name, which is what makes the
              card teach the keys it stands in for. */}
          {acts.map(({ key, label, hint, icon: Icon, go, lead }) => (
            <button
              key={key}
              type="button"
              className={
                lead ? "dag-welcome__act dag-welcome__act--tile dag-welcome__act--go" : "dag-welcome__act dag-welcome__act--tile"
              }
              data-dag-empty-board-act={key}
              {...blocked}
              onClick={() => (locked ? refuseLocked() : go())}
            >
              <Icon {...ICON} aria-hidden="true" />
              <span>{label}</span>
              <kbd>{hint}</kbd>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/**
 * What a person sees when no vault is open: the three ways to get one —
 * a folder to open, a folder to make, or one from the recent list. There is no canvas behind it,
 * because every request a canvas makes is about a vault; this is the whole page.
 *
 * **The card says which half it is showing**: *Create a vault* over the create form, *Open a vault*
 * over the chooser and the open form. It used to keep the open title while the create form was up,
 * so the form a person had just asked for sat under a heading for the other one.
 *
 * Opening asks the desktop shell's folder dialog when there is one, and otherwise for a path typed
 * in a field. **Neither ever removes a folder**: a vault is a folder the person already owns.
 */
export function NoVault() {
  const [asking, setAsking] = useState<"open" | "create" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function open() {
    setProblem(null);
    const picked = await pickFolder();
    if (picked === undefined) return setAsking("open");
    if (picked === null) return;
    try {
      await enterPath(picked);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That did not work.");
    }
  }

  return (
    <div className="dag-novault" data-dag-novault="">
      <StateForm
        title={asking === "create" ? "Create a vault" : "Open a vault"}
        sentence={
          asking === "create"
            ? "Give it a name and say which folder it lives in. A vault is that folder — its boards, notes and files."
            : "A vault is a folder of boards, notes and files. Open one you have, or start a new one."
        }
        actions={
          asking
            ? []
            : [
                {
                  label: "Open folder…",
                  onClick: () => void open(),
                  data: { "data-dag-welcome-open-folder": "" },
                },
                {
                  label: "Create vault…",
                  onClick: () => setAsking("create"),
                  data: { "data-dag-welcome-create-vault": "" },
                },
              ]
        }
        data={{ "data-dag-novault-state": "" }}
      >
        {asking === "open" ? (
          <OpenFolderForm onCancel={() => setAsking(null)} />
        ) : asking === "create" ? (
          <CreateVaultForm onCancel={() => setAsking(null)} />
        ) : null}
        {problem ? (
          <p className="dag-vault__problem" role="alert" data-dag-vault-problem="">
            {problem}
          </p>
        ) : null}
        <RecentVaults />
      </StateForm>
    </div>
  );
}
