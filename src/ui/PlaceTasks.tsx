/**
 * All tasks and a kept view (#731, decision T4.3): one list, each place with its own Filter, Order
 * and Display (`viewMemory.ts`), and what keeping a view adds to the page — *Keep view*, *Keep
 * changes*, *Rename view*, *Remove view* and the pin. See *Kept views* in
 * `docs/architecture/tasks-projects-calendar.md`.
 */

import { BookmarkPlus, Pencil, Pin, PinOff, RotateCcw, Save, Trash2 } from "lucide-react";
import { useLayoutEffect, useState } from "react";

import type { BoardTree } from "@/board/useBoard";
import type { KeptView } from "@/note/keptview";
import { refuseLocked } from "@/settings/lock";

import { Button } from "./controls";
import { ViewNameDialog } from "./KeptViews";
import { askRename, keepView, removeKeptView, settleViewAsk, useKeptList } from "./keptStore";
import type { MoreItem } from "./PageMore";
import { PageLoading, StateForm } from "./StateForm";
import type { Split } from "./TaskBeside";
import { useListPlace, type ListPlace } from "./taskLayout";
import { isPinned, useTaskPins, type TaskPin } from "./taskPins";
import { keptIdOf, keptPlace, type KeptPlace } from "./taskPlaces";
import { TasksView } from "./Tasks";
import type { PageHeader, PageHeaderParts } from "./Toolbar";
import { usePlaceView } from "./viewMemory";

interface Props {
  query: URLSearchParams;
  setQuery(pairs: Record<string, string | null>): void;
  list: BoardTree;
  header: PageHeader;
  onOpen(name: string): void;
  /** The task open beside the list (#727), and what the split does with the list's keys. */
  split: Split;
  /** Whether the place is drawn as a board, which nothing opens beside. */
  onBoard(board: boolean): void;
  locked: boolean;
  /** Whether the New task dialog is up, as every Tasks place is told. */
  asking: boolean;
  onAsk(open: boolean): void;
  onOpenPlace(place: "all" | KeptPlace): void;
  /** A press on the page's name: search, as every header's title does. */
  onSearch(): void;
}

export function PlaceTasks({ place, ...props }: Props & { place: "all" | KeptPlace }) {
  const id = keptIdOf(place);
  const listed = useKeptList(id !== null);
  if (id === null) return <Place {...props} kept={null} />;
  if (!listed)
    return (
      <>
        {props.header({})}
        <main className="dag-tasks">
          <PageLoading label="Reading the view…" />
        </main>
      </>
    );
  const kept = listed.views.find((v) => v.id === id);
  if (kept) return <Place {...props} kept={kept} />;
  return (
    <>
      {props.header({})}
      <main className="dag-tasks" data-dag-kept-missing="">
        <StateForm
          title="That view is not here"
          sentence={listed.problem ?? "It was removed, here or on another device. No task was touched."}
          actions={[{ label: "All tasks", onClick: () => props.onOpenPlace("all") }]}
        />
      </main>
    </>
  );
}

/** Where a place keeps its board's folded columns. */
const boardsOf = (kept: KeptView | null): ListPlace => (kept ? { kind: "view", id: kept.id } : { kind: "all" });

/** One place's list. Keyed by the place above it, so what one remembers is never drawn as another's. */
function Place({
  kept,
  query,
  setQuery,
  list,
  header,
  onOpen,
  split,
  onBoard,
  locked,
  asking,
  onAsk,
  onOpenPlace,
  onSearch,
}: Props & { kept: KeptView | null }) {
  const view = usePlaceView(kept ? keptPlace(kept.id) : "all", kept, list, query, setQuery);
  /* The board's columns folded by hand are this place's too (#732); its layout is the view's. */
  const { folds, chooseFolds } = useListPlace(boardsOf(kept));
  const [pins, setPin] = useTaskPins();
  const [keeping, setKeeping] = useState(false);
  /* Told before the paint, so a task is never drawn beside a board. */
  const board = view.layout === "board";
  useLayoutEffect(() => {
    onBoard(board);
    return () => onBoard(false);
  }, [board, onBoard]);
  const pin: TaskPin | null = kept ? { kind: "view", id: kept.id } : null;
  const pinned = pin !== null && isPinned(pins, pin);

  const unlessLocked = (act: () => void) => () => (locked ? refuseLocked() : act());
  const keep = unlessLocked(() => setKeeping(true));
  const keepChanges = unlessLocked(() => {
    if (!kept) return;
    void keepView(view.asKept, { id: kept.id }).then((done) => (done.ok ? view.reset() : settleViewAsk({ failed: done.error })));
  });

  /* The page's rows for the `⋯`, which find and run lists too: every act is one the keyboard reaches. */
  const keepRow: MoreItem = {
    key: "view-keep",
    label: kept ? "Keep as new view…" : "Keep view…",
    phrase: kept ? "Keep as new view…" : "Keep view…",
    icon: BookmarkPlus,
    hook: "data-dag-kept-keep",
    onSelect: keep,
    disabled: locked,
  };
  const rows: MoreItem[] =
    kept && pin
      ? [
          ...(view.changed
            ? [
                {
                  key: "view-keep-changes",
                  label: "Keep changes",
                  phrase: "Keep changes to the view",
                  icon: Save,
                  onSelect: keepChanges,
                  disabled: locked,
                },
                { key: "view-reset", label: "Reset view", icon: RotateCcw, onSelect: () => view.reset() },
              ]
            : []),
          keepRow,
          {
            key: "view-rename",
            label: "Rename view…",
            icon: Pencil,
            hook: "data-dag-kept-rename",
            onSelect: () => askRename(kept),
            disabled: locked,
          },
          {
            key: "view-pin",
            label: pinned ? "Unpin from Tasks" : "Pin under Tasks",
            phrase: pinned ? "Unpin view from Tasks" : "Pin view under Tasks",
            icon: pinned ? PinOff : Pin,
            hook: "data-dag-kept-pin-here",
            onSelect: () => setPin(pin, !pinned),
          },
          {
            key: "view-remove",
            label: "Remove view",
            icon: Trash2,
            hook: "data-dag-kept-remove",
            onSelect: unlessLocked(() => void removeKeptView(kept)),
            disabled: locked,
            split: true,
          },
        ]
      : [keepRow];

  const where: PageHeaderParts["where"] = kept
    ? {
        label: `${kept.name} a kept view of All tasks`,
        node: (
          <span className="dag-tasks__place">
            <button
              type="button"
              className="dag-toolbar__board"
              data-dag-open-boards=""
              aria-label={`${kept.name}: search everything`}
              title="Search"
              onClick={onSearch}
            >
              <span className="dag-toolbar__title">{kept.name}</span>
            </button>
            <span className="dag-tasks__place-kind">a kept view of All tasks</span>
          </span>
        ),
      }
    : undefined;

  return (
    <>
      <TasksView
        header={(parts) => header({ ...parts, where, more: [...(parts.more ?? []), ...rows] })}
        list={list}
        view={view}
        folds={folds}
        onFolds={chooseFolds}
        onOpen={onOpen}
        split={split}
        locked={locked}
        asking={asking}
        onAsk={onAsk}
        filterAct={
          <Button variant="quiet" size="sm" data-dag-kept-keep-here="" disabled={locked} onClick={keep}>
            {keepRow.label}
          </Button>
        }
        notice={
          view.changed ? (
            <div className="dag-tasks__changed" data-dag-kept-changed="">
              <span>Changed from the kept view</span>
              <Button size="sm" data-dag-kept-keep-changes="" disabled={locked} onClick={keepChanges}>
                Keep changes
              </Button>
              <Button variant="quiet" size="sm" data-dag-kept-reset="" onClick={() => view.reset()}>
                Reset
              </Button>
            </div>
          ) : null
        }
      />
      {keeping ? (
        <ViewNameDialog
          title="Keep view"
          verb="Keep view"
          pin
          note={
            kept
              ? `A new view. “${kept.name}” stays as it was kept.`
              : "The filter, the order and the display, kept in this vault under a name."
          }
          onClose={() => setKeeping(false)}
          onSave={async (name, andPin) => {
            const done = await keepView(view.asKept, { name });
            if (!done.ok) return done;
            if (andPin) setPin({ kind: "view", id: done.view.id }, true);
            /* The place the new one was made from is left as it was kept. */
            if (kept) view.reset();
            onOpenPlace(keptPlace(done.view.id));
            return done;
          }}
        />
      ) : null}
    </>
  );
}
