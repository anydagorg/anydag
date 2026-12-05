import { X } from "lucide-react";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

import { IconButton } from "@/ui/controls";
import { DetailsSlot, useDetailsPanel, type DetailsPanel } from "@/ui/details";

/** Wider than this the changes stand beside the chat without being asked for; narrower, they wait for **Details**. */
const WIDE = "(min-width: 1101px)";

const wide = (): boolean => matchMedia(WIDE).matches;

function listen(tell: () => void): () => void {
  const query = matchMedia(WIDE);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
}

/**
 * What the chat changed, as the Assistant page's **Details** (#680, #669): drawn in the side panel,
 * which the window row's button opens and shuts. It stands open by itself on a wide window; once
 * the person has said either way, that holds while the page is up. Before the chat's first message
 * there is nothing it could list, so the button is refused and says why.
 */
export function Changes({ begun, children }: { begun: boolean; children: ReactNode }) {
  const roomy = useSyncExternalStore(listen, wide, () => false);
  const [asked, setAsked] = useState<boolean | null>(null);
  const open = begun && (asked ?? roomy);
  const panel = useMemo<DetailsPanel>(() => {
    if (!begun) return { open: false, why: "Changes are listed here once the chat has begun" };
    return { open, toggle: () => setAsked(!open), close: () => setAsked(false) };
  }, [begun, open]);
  useDetailsPanel(panel);
  if (!open) return null;
  return (
    <DetailsSlot>
      <aside className="dag-chat-changes" aria-label="Changes" data-dag-chat-changes="">
        <header className="dag-chat-changes__head">
          <h2 className="dag-voice-label">Changes</h2>
          <IconButton aria-label="Close the changes" data-dag-chat-changes-close="" onClick={() => setAsked(false)}>
            <X size={14} strokeWidth={2} aria-hidden="true" />
          </IconButton>
        </header>
        <div className="dag-chat-changes__list">{children}</div>
      </aside>
    </DetailsSlot>
  );
}
