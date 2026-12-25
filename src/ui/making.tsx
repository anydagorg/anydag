import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";

import { isLocked, refuseLocked } from "@/settings/lock";

import type { Making } from "./NewMenu";
import type { SidebarFiles } from "./Sidebar";
import { openTemplates } from "./templates";

/** What *New* does with a pick, and what the column says of it, wherever the pick was made. */
export interface Make {
  /** Make this in that folder; `upload` asks for the files first, and `template` for the template. */
  pick(what: Making, folder: string): void;
  /** Upload these files into a folder: what was dropped on the column, or chosen in the picker. */
  send(list: readonly File[], folder: string): void;
  /** How many uploads are on their way, or `null` with none. */
  uploading: { done: number; total: number } | null;
  /** The last create the server refused, in its own words; the column says it under the tree. */
  problems: readonly string[];
}

/**
 * Everything *New* makes, kept in the shell (#1206): the button is in the window row, which is there
 * while the column is not, and the column's own menus make the same things the same way.
 *
 * **`show` brings the column up** for the picks whose answer is only drawn in it: a new folder, whose
 * name is asked for in its row; an upload's rows and its count; and a refusal, which is said under the
 * tree, so a press with the column hidden is never a dead one. A file is not one of them: it opens.
 */
export function useMaking(files: SidebarFiles, show: () => void): { make: Make; picker: ReactNode } {
  const [uploading, setUploading] = useState<Make["uploading"]>(null);
  const [problems, setProblems] = useState<readonly string[]>([]);
  /* The folder the picker's files go into. Held in a ref because the picker answers after the click
     that opened it. */
  const into = useRef("");
  const input = useRef<HTMLInputElement>(null);

  const send = useCallback(
    (list: readonly File[], folder: string) => {
      if (!list.length) return;
      if (isLocked()) return void refuseLocked();
      setUploading({ done: 0, total: list.length });
      void files.upload(list, folder, (done, total) => setUploading({ done, total })).finally(() => setUploading(null));
    },
    [files],
  );

  const pick = useCallback(
    (what: Making, folder: string) => {
      if (what === "upload") {
        into.current = folder;
        input.current?.click();
        return;
      }
      /* Not a file yet: the picker asks for a title and a template first. */
      if (what === "template") return openTemplates({ folder });
      if (what === "folder") show();
      setProblems([]);
      void (what === "folder" ? files.newFolder(folder) : files.newFile(what, folder)).then((problem) => {
        if (!problem) return;
        setProblems([problem]);
        show();
      });
    },
    [files, show],
  );

  const make = useMemo<Make>(() => ({ pick, send, uploading, problems }), [pick, send, uploading, problems]);
  const picker = (
    <input
      ref={input}
      type="file"
      multiple
      hidden
      data-dag-sidebar-upload-input=""
      onChange={(e) => {
        const list = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (list.length) show();
        send(list, into.current);
      }}
    />
  );
  return { make, picker };
}
