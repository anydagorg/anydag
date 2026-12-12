import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { BacklinksLine } from "@/refs/Backlinks";

import { PropertiesPopover } from "./HeaderPopover";
import { PropLine } from "./PropLine";
import { foldedLines, TaskLines, type TaskProps } from "./TaskPanel";

interface SheetProps {
  /** Null on a note that is not a task: no sheet. */
  task: TaskProps | null;
  all: boolean;
  onAll?(): void;
  tags: ReactNode;
  hasTags: boolean;
  id?: string | null;
  /** The scrolling page the sheet sits in, and the corner's room for *Properties* once it has scrolled away. */
  root: RefObject<HTMLElement | null>;
  corner: HTMLElement | null;
  /** The card's name: the task's title. */
  heading: string;
}

/**
 * A task's sheet (#1167): its properties under its title, as property lines, where the line of words
 * and the side panel's Details both were — once, so nothing on the page says a property twice. The
 * five a task is planned by and anything set show; the rest — the number the title already says, a
 * date not given, check items, when it changed, tags while it has none, what links here — fold under
 * *Show N more*, this browser's choice (`dag:task-panel`). Once the sheet has scrolled away, the
 * page's corner has a *Properties* card with every line ({@link TaskSheetLines}).
 *
 * Names grepped first: `dag-tasksheet*` and `data-dag-tasksheet*` were nobody's.
 */
export function TaskSheet({ task, ...rest }: SheetProps) {
  return task ? <Sheet task={task} {...rest} /> : null;
}

function Sheet({ task, all, onAll, tags, hasTags, id, root, corner, heading }: SheetProps & { task: TaskProps }) {
  const sheet = useRef<HTMLElement>(null);
  const away = useAway(sheet, root);
  /* The task's own folded lines, then the file's: tags while there are none, and what links here. */
  const more = foldedLines(task).length + (hasTags || !tags ? 0 : 1) + 1;
  return (
    <section
      ref={sheet}
      className="dag-tasksheet"
      aria-label="Properties"
      data-dag-tasksheet={all ? "all" : "few"}
      data-dag-taskbar={task.task.state}
    >
      <TaskSheetLines task={task} few={!all} tags={tags} hasTags={hasTags} id={id} />
      {onAll ? (
        <button type="button" className="dag-tasksheet__more" data-dag-tasksheet-more="" aria-expanded={all} onClick={onAll}>
          {all ? "Show less" : `Show ${more} more`}
        </button>
      ) : null}
      {away && corner
        ? createPortal(
            <PropertiesPopover card={`Properties of ${heading}`}>
              <div className="dag-tasksheet dag-tasksheet--card">
                {/* Its own ids: the sheet's date fields are still on the page, out of sight. */}
                <TaskSheetLines
                  task={{ ...task, id: `${id ?? "task"}-card` }}
                  few={false}
                  tags={tags}
                  hasTags={hasTags}
                  id={id}
                />
              </div>
            </PropertiesPopover>,
            corner,
          )
        : null}
    </section>
  );
}

/**
 * Whether the sheet has scrolled up out of sight under the page's corner: the corner's 56px are taken
 * off the top of the page, so the sheet is away once the corner would cover it.
 */
function useAway(sheet: RefObject<HTMLElement | null>, root: RefObject<HTMLElement | null>): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = sheet.current;
    if (!el || !root.current || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry) setAway(!entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0));
      },
      { root: root.current, rootMargin: "-56px 0px 0px 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [sheet, root]);
  return away;
}

/** The sheet's lines: the task's, then the file's tags and what links here. */
function TaskSheetLines({
  task,
  few,
  tags,
  hasTags,
  id,
}: {
  task: TaskProps;
  few: boolean;
  tags: ReactNode;
  hasTags: boolean;
  id?: string | null;
}) {
  return (
    <>
      <TaskLines {...task} few={few} />
      {tags && (!few || hasTags) ? (
        <PropLine name="Tags" hook="tags">
          <span data-dag-note-tags="">{tags}</span>
        </PropLine>
      ) : null}
      {few ? null : <BacklinksLine id={id} />}
    </>
  );
}
