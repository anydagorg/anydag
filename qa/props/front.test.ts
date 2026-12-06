/**
 * J-NOTES — where a note's frontmatter ends (`src/note/front.ts`). Obsidian leaves `---\n---` at the
 * top of a note whose properties were all removed; the note's first `---` rule further down must not
 * turn the text between into frontmatter.
 */
import { finding } from "../finding";
import { describe, expect } from "vitest";

import { leadingFront, readFront } from "../../src/note/front";

const OBSIDIAN = "---\n---\n# Meeting\nAgenda: budget\n\n---\n\nMore\n";

describe("findings", () => {
  finding("F-05", 816, "an empty frontmatter block is a block, and the body under it stays body", () => {
    /* Actual: the block runs to the `---` rule, so `# Meeting` and `Agenda: budget` are frontmatter, hidden. */
    expect(readFront(OBSIDIAN).data).toBeUndefined();
    expect(leadingFront(OBSIDIAN).front).toBe("---\n---\n");
  });
});
