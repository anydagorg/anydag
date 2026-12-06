import { CircleAlert } from "lucide-react";

import type { FileKind } from "@/board/useBoard";
import { Button } from "@/ui/controls";

import { Toast, ToastName, ToastWords } from "./Toast";

/**
 * A rename that did not land (#852): the sidebar's Rename and the page header's title, both
 * `files.retitle`. The row snaps back to its old title, so the title that was typed is kept here —
 * in the line, and in *Try again*, which asks for it again — and the server's own words say why:
 * refused, the file gone elsewhere, or no answer. It stays until it is read, in the app's one toast
 * form (`Toast`, the alert role), the way the quick capture's *Not made* does (`capture.tsx`).
 */
export interface NotRenamed {
  /** Which notice, so a second failure is a second toast and a dismissed one is not drawn again. */
  n: number;
  kind: FileKind;
  name: string;
  /** What was typed. */
  title: string;
  /** The sentence saying why. */
  error: string;
}

export function NotRenamedNotices({
  said,
  onRetry,
  onDrop,
}: {
  said: readonly NotRenamed[];
  onRetry(s: NotRenamed): void;
  onDrop(n: number): void;
}) {
  return said.map((s) => (
    <Toast
      key={s.n}
      icon={CircleAlert}
      tone="danger"
      role="alert"
      data-dag-rename-refused=""
      title={`Not renamed: ${s.title}. ${s.error}`}
      onDismiss={() => onDrop(s.n)}
      actions={
        <Button
          size="sm"
          data-dag-rename-retry=""
          onClick={() => {
            onDrop(s.n);
            onRetry(s);
          }}
        >
          Try again
        </Button>
      }
    >
      <ToastWords>Not renamed: </ToastWords>
      <ToastName text={s.title} />
      <ToastWords>{`. ${s.error}`}</ToastWords>
    </Toast>
  ));
}
