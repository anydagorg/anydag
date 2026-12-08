import { CircleAlert } from "lucide-react";

import { Said } from "@/files/Said";
import { isLocked, refuseLocked } from "@/settings/lock";
import { Button } from "@/ui/controls";

import { Toast, ToastName, ToastWords } from "./Toast";

/**
 * An upload, a move to the trash or a restore that did not land (#1114), in the app's one form for a
 * write that failed under a page that still stands: a toast in the alert role, *Not uploaded: <name>.
 * <why>*, with *Try again* and a ×. It stays until it is answered or put away.
 *
 * `name` is what the person chose and `why` the sentence saying why: the server's own for a refusal,
 * the app's for a server that did not answer. A `why` that names the thing itself is the whole line,
 * since a name said twice leaves no room for the first. *Try again* while the app is locked is refused
 * by the lock and keeps the toast, so what it would send is not dropped.
 */
export function NotDoneToast({
  did,
  name,
  why,
  onRetry,
  onDismiss,
  ...data
}: {
  did: "Not uploaded" | "Not moved to the trash" | "Not restored";
  name: string;
  why: string;
  onRetry(): void;
  onDismiss(): void;
} & Record<`data-${string}`, string>) {
  const named = why.includes(`\`${name}\``);
  return (
    <Toast
      {...data}
      icon={CircleAlert}
      tone="danger"
      role="alert"
      title={named ? why : `${did}: ${name}. ${why}`}
      onDismiss={onDismiss}
      actions={
        <Button
          size="sm"
          data-dag-not-done-retry=""
          onClick={() => {
            if (isLocked()) return void refuseLocked();
            onDismiss();
            onRetry();
          }}
        >
          Try again
        </Button>
      }
    >
      {named ? null : (
        <>
          <ToastWords>{`${did}: `}</ToastWords>
          <ToastName text={name} />
        </>
      )}
      <ToastWords>
        {named ? null : ". "}
        <Said text={why} />
      </ToastWords>
    </Toast>
  );
}
