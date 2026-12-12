import type { Target } from "./taskMoves";

/**
 * **What a drag of tasks is over, and what that looks like** (#729): the places a task, or a note of
 * the files, can be let go on — found by the attributes they already carry — the mark a target wears
 * while one is held over it, and the chip that follows the pointer with what letting go would do, or
 * why it will not. What a drop *means* is `taskMoves.ts`'s.
 */

/** A target under the pointer, and the element that says it is one. */
export interface Spot {
  el: HTMLElement;
  target: Target;
}

/** A project's note: what it is called, or `null` for a name that is no project. */
export type ProjectCalled = (name: string) => string | null;

/** The attributes of a project's row, wherever one is listed: a pin under Tasks, the Projects page's. */
const PROJECT_ROWS = ["data-dag-sidebar-task-pin", "data-dag-project-row"] as const;
/**
 * What of the tree is a project for a task held over it: its file's row, and what is drawn under that
 * while it is open — its tasks, each naming the project it is under, and the line that opens the rest
 * (#1171). For any other file they are the folder the project is in.
 */
const TREE_ROWS = ["data-dag-sidebar-under", "data-dag-sidebar-more-tasks", "data-dag-sidebar-file"] as const;

/** The place of Tasks or the project under `hit`; `tree` is whether a project's rows in the tree are one. */
export function placeUnder(hit: Element | null, called: ProjectCalled, tree: boolean): Spot | null {
  const place = hit?.closest<HTMLElement>("[data-dag-sidebar-task-place]");
  if (place) {
    const id = place.getAttribute("data-dag-sidebar-task-place");
    return id === "week" || id === "inbox" || id === "projects" ? { el: place, target: { kind: id } } : null;
  }
  for (const attr of tree ? [...PROJECT_ROWS, ...TREE_ROWS] : PROJECT_ROWS) {
    const el = hit?.closest<HTMLElement>(`[${attr}]`);
    const name = el?.getAttribute(attr);
    const title = name ? called(name) : null;
    if (el && name && title !== null) return { el, target: { kind: "project", name, title } };
  }
  return null;
}

/** What a held thing's chip and its target say: what letting go would do, or why it will not — a verdict's own words. */
export type Told = { hint: string } | { refused: string };

/** The chip that follows the pointer: what is held, and under it the hint or the refusal. */
export interface Chip {
  at(x: number, y: number): void;
  say(verdict: Told | null): void;
  remove(): void;
}

/** The line under a chip: what letting go would do, or why it would not. */
export function hintOn(chip: HTMLElement, verdict: Told | null): void {
  chip.querySelector(".dag-taskghost__hint")?.remove();
  if (!verdict) return;
  const line = document.createElement("span");
  line.className = "dag-taskghost__hint";
  line.dataset.dagTaskhint = "refused" in verdict ? "no" : "yes";
  line.textContent = "refused" in verdict ? verdict.refused : verdict.hint;
  chip.append(line);
}

const OFFSET = { x: 12, y: 14 } as const;
/** How near the window's edge the chip comes. */
const EDGE = 8;

export function taskChip(words: string): Chip {
  const el = document.createElement("div");
  el.className = "dag-taskghost";
  el.dataset.dagTaskghost = "";
  el.setAttribute("aria-hidden", "true");
  const name = document.createElement("span");
  name.className = "dag-taskghost__name";
  name.textContent = words;
  el.append(name);
  document.body.append(el);
  let pointer = { x: 0, y: 0 };
  /* Beside the pointer, and inside the window: a refusal is a sentence, and is read whole. */
  const place = () => {
    const x = Math.max(EDGE, Math.min(pointer.x + OFFSET.x, innerWidth - el.offsetWidth - EDGE));
    const y = Math.max(EDGE, Math.min(pointer.y + OFFSET.y, innerHeight - el.offsetHeight - EDGE));
    el.style.transform = `translate(${x}px, ${y}px)`;
  };
  return {
    at: (x, y) => {
      pointer = { x, y };
      place();
    },
    say: (verdict) => {
      hintOn(el, verdict);
      place();
    },
    remove: () => el.remove(),
  };
}

/** Mark a target with what a drop there would be; returns what takes the mark off. */
export function markDrop(el: HTMLElement, verdict: Told | null): () => void {
  if (!verdict) return () => undefined;
  el.dataset.dagTaskdrop = "refused" in verdict ? "no" : "yes";
  return () => void delete el.dataset.dagTaskdrop;
}
