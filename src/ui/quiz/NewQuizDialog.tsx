import { useState } from "react";

import { Button, TextField } from "@/ui/controls";
import { Dialog } from "@/ui/Dialog";

/**
 * *New quiz* from the Quizzes page's header (#680): its title, and nothing written until it has one.
 * The quiz it makes is named after what is typed, as the box that stood among the cards did, and the
 * page opens it.
 */
export function NewQuizDialog({ onClose, onCreate }: { onClose(): void; onCreate(title: string): void }) {
  const [draft, setDraft] = useState("");
  const create = () => {
    const title = draft.trim();
    if (!title) return;
    onClose();
    onCreate(title);
  };
  return (
    <Dialog scrim={{ "data-dag-quizzes-dialog": "" }} onClose={onClose} className="dag-settings dag-purge" aria-label="New quiz">
      <div className="dag-settings__head">
        <h2>New quiz</h2>
      </div>
      <div className="dag-quizzes__new">
        <TextField
          wide
          autoFocus
          placeholder="Quiz title"
          aria-label="New quiz title"
          value={draft}
          data-dag-quizzes-new=""
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              create();
            }
          }}
        />
      </div>
      <div className="dag-settings__foot dag-purge__foot">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" data-dag-quizzes-create="" disabled={!draft.trim()} onClick={create}>
          Create quiz
        </Button>
      </div>
    </Dialog>
  );
}
