import { Folder, FolderOpen } from "lucide-react";

import { PLACES } from "./places";

const SMALL = { size: 14, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** The Tasks place's own mark, read from the list of places so the folder and the place cannot come apart. */
const TasksMark = PLACES.find((p) => p.id === "tasks")!.icon;

/**
 * A folder's mark, **wherever the sidebar draws one for a folder that is there** (#1219): the tree's
 * rows and the New menu's head. The folder the vault saves its tasks in wears the Tasks place's mark,
 * so it reads as that place's storage rather than as a second Tasks; every other folder is a folder,
 * open or shut. A shape alone, in the row's own colour. What a screen reader is told is `spoken`'s.
 */
export function FolderMark({ path, open = false, taskFolder }: { path: string; open?: boolean; taskFolder: string }) {
  const Mark = path === taskFolder ? TasksMark : open ? FolderOpen : Folder;
  return <Mark {...SMALL} aria-hidden="true" />;
}
