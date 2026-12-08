import type { LucideIcon } from "lucide-react";

import { Button } from "@/ui/controls";

import { Toast, ToastName, ToastWords } from "./Toast";

/**
 * A write that did not land, said under a page that still stands (#665, #208): a toast in the alert
 * role, *<lead> <name>. <why>*, with *Try again* and a ×. `name` is shown as the capture's names are
 * (it gives way in the middle). `why` is `boardCall`'s sentence: the server's own for a refusal, the
 * app's for a server that did not answer. `data` carries the hooks the suite finds the toast and its
 * button by.
 */
export function NotDoneToast({
  icon,
  lead,
  name,
  why,
  data,
  retryData,
  onRetry,
  onDismiss,
}: {
  icon: LucideIcon;
  lead: string;
  name: string;
  why: string;
  data: Record<`data-${string}`, string>;
  retryData: Record<`data-${string}`, string>;
  /** *Try again*: the caller drops the toast and writes again. */
  onRetry(): void;
  onDismiss(): void;
}) {
  return (
    <Toast
      icon={icon}
      tone="danger"
      role="alert"
      {...data}
      title={`${lead}: ${name}. ${why}`}
      onDismiss={onDismiss}
      actions={
        <Button size="sm" {...retryData} onClick={onRetry}>
          Try again
        </Button>
      }
    >
      <ToastWords>{`${lead}: `}</ToastWords>
      <ToastName text={name} />
      <ToastWords>{`. ${why}`}</ToastWords>
    </Toast>
  );
}

/**
 * What a create that did not land says, wherever it was typed: *Not made: <title>. <why>*. The quick
 * capture (`capture.tsx`) and the New task row of All tasks (`NewTask.tsx`) draw this one, so a
 * refusal reads the same from both and the suite finds it by one hook, `data-dag-caught-refused`.
 */
export function NotMadeToast({
  icon,
  title,
  why,
  onRetry,
  onDismiss,
}: {
  icon: LucideIcon;
  title: string;
  why: string;
  onRetry(): void;
  onDismiss(): void;
}) {
  return (
    <NotDoneToast
      icon={icon}
      lead="Not made"
      name={title}
      why={why}
      data={{ "data-dag-caught-refused": "" }}
      retryData={{ "data-dag-caught-retry": "" }}
      onRetry={onRetry}
      onDismiss={onDismiss}
    />
  );
}
