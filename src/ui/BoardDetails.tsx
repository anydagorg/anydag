import { useCallback, useEffect, useId, useRef, useState } from "react";

import { FLOW_DEFAULT, FLOW_RANGE, flowMeta } from "@/board/settings";
import type { Board } from "@/board/types";
import { BacklinksLine } from "@/refs/Backlinks";
import { SETTLE } from "@/settings/feedback";

import { Button } from "./controls";
import { PropLine, PropSection } from "./PropLine";

type Row = "width" | "gap";

/**
 * A board's own properties in Details (#670), under the selected item's: its layout — how wide the
 * auto-flow wraps, and how far apart it leaves what it places — and what links here. The layout left
 * Settings for here (decision 2.3): it is a fact about this file, not how the app behaves.
 *
 * Both numbers live in the board's frontmatter and are written through `Editor.setMeta` — one
 * `MetaOp` on the file's sha1 `base`, one undo entry, and the editor's answer to a 409 — as the
 * Settings tab that held them did. A value is written when it settles (a pause, Enter, or the field
 * left), never on every keystroke; one that is not a number `flowMeta` will write stays in the field
 * and its line says what the range is.
 */
export function BoardDetails({
  board,
  editable,
  docId,
  onMeta,
}: {
  board: Pick<Board, "flow" | "title" | "name">;
  /** False while locked, or before the editor can write: the values are words then. */
  editable: boolean;
  /** The board's id, for what links here. */
  docId: string | null | undefined;
  /** `Editor.setMeta`: the keys to set in the frontmatter, `null` removing one. */
  onMeta(meta: Record<string, unknown>): Promise<boolean>;
}) {
  const [width, setWidth] = useState(String(board.flow.width));
  const [gap, setGap] = useState(String(board.flow.gap));
  const [bad, setBad] = useState<{ row: Row; text: string } | null>(null);
  /* The drafts are read at commit time rather than from a render: a pause waits for the typing to
     stop, and the timer must write what is in the field then, not what it held when it was set. */
  const drafts = useRef({ width: String(board.flow.width), gap: String(board.flow.gap) });
  /* The values the file last said, so a commit can tell whether it would write anything. */
  const file = useRef(board.flow);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const said = useId();

  /* The file has two writers. When another one changes the flow, a field nobody is editing follows
     it, so a later commit cannot put the old number back. A field with an unsaved edit keeps it. */
  useEffect(() => {
    const was = file.current;
    file.current = board.flow;
    const next = { ...drafts.current };
    if (timer.current === null && next.width === String(was.width)) next.width = String(board.flow.width);
    if (timer.current === null && next.gap === String(was.gap)) next.gap = String(board.flow.gap);
    drafts.current = next;
    setWidth(next.width);
    setGap(next.gap);
  }, [board.flow]);

  const cancel = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  const commit = useCallback(() => {
    cancel();
    const refusal = refused(drafts.current);
    setBad(refusal);
    if (refusal) return;
    /* What `flowMeta` rounds to is what the file will say, so the field says it too. */
    const rounded = { width: Math.round(Number(drafts.current.width)), gap: Math.round(Number(drafts.current.gap)) };
    drafts.current = { width: String(rounded.width), gap: String(rounded.gap) };
    setWidth(drafts.current.width);
    setGap(drafts.current.gap);
    const before = file.current;
    if (rounded.width === before.width && rounded.gap === before.gap) return;
    const op = flowMeta(rounded.width, rounded.gap);
    if (!op) return;
    void onMeta(op.meta).then((ok) => {
      if (ok) file.current = rounded;
    });
  }, [cancel, onMeta]);

  const schedule = useCallback(() => {
    cancel();
    timer.current = setTimeout(() => {
      timer.current = null;
      commit();
    }, SETTLE);
  }, [cancel, commit]);

  const applyDefaults = () => {
    drafts.current = { width: String(FLOW_DEFAULT.width), gap: String(FLOW_DEFAULT.gap) };
    setWidth(drafts.current.width);
    setGap(drafts.current.gap);
    commit();
  };
  const atDefaults = board.flow.width === FLOW_DEFAULT.width && board.flow.gap === FLOW_DEFAULT.gap;

  const field = (row: Row, value: string, set: (v: string) => void, label: string) => {
    const range = FLOW_RANGE[row];
    return (
      <>
        <input
          id={`dag-board-flow-${row}`}
          className="dag-propline__field"
          {...{ [`data-dag-board-flow-${row}`]: "" }}
          type="number"
          inputMode="numeric"
          min={range.min}
          max={range.max}
          step={10}
          value={value}
          disabled={!editable}
          aria-invalid={bad?.row === row ? true : undefined}
          aria-describedby={bad?.row === row ? said : undefined}
          title={label}
          onChange={(e) => {
            drafts.current[row] = e.target.value;
            set(e.target.value);
            schedule();
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
        />
        <span className="dag-propline__unit">px</span>
      </>
    );
  };

  return (
    <PropSection label={board.title || leafOf(board.name)} hook="file">
      <PropLine
        name="Row width"
        hook="flow-width"
        htmlFor="dag-board-flow-width"
        saidId={said}
        said={bad?.row === "width" ? <span data-dag-board-flow-problem="width">{bad.text}</span> : undefined}
      >
        {field("width", width, setWidth, "Items you haven't placed wrap past this")}
      </PropLine>
      <PropLine
        name="Spacing"
        hook="flow-gap"
        htmlFor="dag-board-flow-gap"
        saidId={said}
        said={bad?.row === "gap" ? <span data-dag-board-flow-problem="gap">{bad.text}</span> : undefined}
      >
        {field("gap", gap, setGap, "Between items you haven't placed")}
      </PropLine>
      {editable && !atDefaults ? (
        <div className="dag-details__acts">
          <Button
            size="sm"
            data-dag-board-flow-defaults=""
            title={`${FLOW_DEFAULT.width} px wide, ${FLOW_DEFAULT.gap} px apart`}
            onClick={applyDefaults}
          >
            Use the default layout
          </Button>
        </div>
      ) : null}
      <BacklinksLine id={docId} />
    </PropSection>
  );
}

/** Why the two drafts cannot be written, the first that is wrong, or `null` when both can. */
export function refused(drafts: { width: string; gap: string }): { row: Row; text: string } | null {
  for (const row of ["width", "gap"] as const) {
    const raw = drafts[row];
    const n = Number(raw);
    const { min, max } = FLOW_RANGE[row];
    if (raw.trim() === "" || !Number.isFinite(n) || n < min || n > max)
      return { row, text: `${row === "width" ? "Row width" : "Spacing"} has to be ${min}–${max} px.` };
  }
  return null;
}

/** A file's name without its folders, for the label over its properties while it has no title. */
const leafOf = (name: string): string => name.slice(name.lastIndexOf("/") + 1);
