import { File as FileGlyph, FileText, GraduationCap, Table2, Workflow, type LucideIcon } from "lucide-react";

import type { FileKind } from "@/board/useBoard";
import { FileIcon } from "@/files/FileIcon";

/**
 * One file kind's mark, for the surfaces that list more than one kind of file (#676, #677): find and
 * run, and the Search page. An attachment wears its own type's icon (`FileIcon`), and the other four
 * are the sidebar's marks, so a row says what it is before its name is read.
 *
 * `ICON` is the size and weight the field and the page draw every small mark at, so one constant is
 * where a change to it belongs.
 */
export const ICON = { size: 14, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const KIND_ICON = {
  board: Workflow,
  note: FileText,
  quiz: GraduationCap,
  table: Table2,
  file: FileGlyph,
} satisfies Record<FileKind, LucideIcon>;

export function KindMark({ kind, name }: { kind: FileKind; name: string }) {
  if (kind === "file") return <FileIcon name={name} {...ICON} />;
  const Mark = KIND_ICON[kind];
  return <Mark {...ICON} aria-hidden="true" />;
}
