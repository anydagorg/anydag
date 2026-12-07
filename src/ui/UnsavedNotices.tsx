import { CircleAlert } from "lucide-react";

import type { FileKind } from "@/board/useBoard";
import { Button } from "@/ui/controls";

import { Toast, ToastName, ToastWords } from "./Toast";
import { dropUnsaved, useUnsaved } from "./unsaved";

/**
 * A note, a quiz or a table left with text no file has (#923): its save had failed, it was asking
 * *Keep mine* or *Use theirs*, or the write it sent as it went did not land. The text is kept
 * (`unsaved.ts`), and this says where: in the file, once it is opened again — *Open* does that, and
 * the page puts the text back and saves it. *Discard* gives it up. In the app's one toast form, in
 * the alert role, for as long as it is true.
 */
export function UnsavedNotices({
  titles,
  onOpen,
}: {
  titles: Readonly<Record<string, string>>;
  onOpen(kind: FileKind, name: string): void;
}) {
  return useUnsaved().map((u) => {
    const title = titles[u.name] ?? u.name.slice(u.name.lastIndexOf("/") + 1);
    const line = `Not saved: ${title}. What you typed is kept until you open it again.`;
    return (
      <Toast
        key={`${u.kind}:${u.name}`}
        icon={CircleAlert}
        tone="danger"
        role="alert"
        data-dag-unsaved={u.name}
        title={line}
        actions={
          <>
            <Button size="sm" variant="primary" data-dag-unsaved-open="" onClick={() => onOpen(u.kind, u.name)}>
              Open
            </Button>
            <Button size="sm" data-dag-unsaved-discard="" onClick={() => dropUnsaved(u.kind, u.name)}>
              Discard
            </Button>
          </>
        }
      >
        <ToastWords>Not saved: </ToastWords>
        <ToastName text={title} />
        <ToastWords>. What you typed is kept until you open it again.</ToastWords>
      </Toast>
    );
  });
}
