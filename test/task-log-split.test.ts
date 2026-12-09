import { describe, expect, it } from "vitest";

import { joinLog, logOf, logParts, withLogEntry } from "@/note/log";
import { load, save, saved, settle } from "@/note/markdown";
import { merge3 } from "@/note/merge";
import { byApp, taskLogWords } from "@/note/tasklog";
import type { Task } from "@/note/task";

/**
 * A task's page cuts its file in three (#727, T5.2): the frontmatter, the description the note's
 * editor holds, and the log the page draws as rows. The editor never holds a byte of the log, so
 * typing in the description cannot rewrite it; and the three joined back are the file, byte for byte.
 */

const task = "---\nkind: task\nnumber: 31\nstate: todo\n---\n";
const log = "## Log\n- 2026-11-30 09:12  Inbox to Todo\n- 2026-12-03 16:30  Two calls done.\n";

/** The file back from its parts, as the page writes it when nothing was touched. */
const whole = (p: { front: string; body: string; log: string }) => p.front + joinLog(p.body, p.log);

/** What the editor writes back for a description nobody typed in: the span map's own rule. */
const untouched = (body: string): string => {
  const { blocks, loaded } = load(body);
  return save(settle(loaded, blocks), blocks);
};

describe("the cut", () => {
  it("hands the editor the description and keeps the log out of it", () => {
    const text = `${task}Five calls.\n\n- [ ] Pick five\n\n${log}`;
    const p = logParts(text);
    expect(p.front).toBe(task);
    expect(p.body).toBe("Five calls.\n\n- [ ] Pick five\n");
    expect(p.log).toBe(`\n${log}`);
    expect(p.body).not.toContain("## Log");
    expect(whole(p)).toBe(text);
  });

  it("holds on a CRLF file", () => {
    const crlf = (s: string) => s.replace(/\n/g, "\r\n");
    const text = crlf(`${task}Five calls.\n\n${log}`);
    const p = logParts(text);
    expect(p.body).toBe("Five calls.\r\n");
    expect(p.log.startsWith("\r\n## Log\r\n")).toBe(true);
    expect(whole(p)).toBe(text);
    expect(logOf(p.log)).toEqual(logOf(text));
  });

  it("holds on a file that opens with a byte-order mark, with a frontmatter or none", () => {
    const fronted = `﻿${task}Five calls.\n\n${log}`;
    const p = logParts(fronted);
    expect(p.front).toBe(`﻿${task}`);
    expect(p.body).toBe("Five calls.\n");
    expect(whole(p)).toBe(fronted);
    const bare = `﻿Five calls.\n\n${log}`;
    const q = logParts(bare);
    expect(q.front).toBe("﻿");
    expect(q.body).toBe("Five calls.\n");
    expect(whole(q)).toBe(bare);
  });

  it("keeps a log with no entry yet out of the editor too", () => {
    const text = `${task}Five calls.\n\n## Log\n`;
    const p = logParts(text);
    expect(p.body).toBe("Five calls.\n");
    expect(p.log).toBe("\n## Log\n");
    expect(logOf(p.log)).toEqual([]);
    expect(whole(p)).toBe(text);
  });

  it("is all description when the file has no log heading", () => {
    const text = `${task}Five calls.\n\n## Notes\n- 2026-11-30 09:12  not a log\n`;
    const p = logParts(text);
    expect(p.log).toBe("");
    expect(p.body).toBe(text.slice(task.length));
    expect(whole(p)).toBe(text);
    /* A `## Log` with another section after it is the person's heading, and the description's. */
    const mid = `${task}## Log\n- a\n\n## Notes\nmore\n`;
    expect(logParts(mid)).toEqual({ front: task, body: mid.slice(task.length), log: "" });
  });

  it("is all log when the task has no description", () => {
    const text = `${task}${log}`;
    const p = logParts(text);
    expect(p.body).toBe("");
    expect(p.log).toBe(log);
    expect(whole(p)).toBe(text);
    const gap = `${task}\n\n${log}`;
    expect(logParts(gap)).toEqual({ front: task, body: "", log: `\n\n${log}` });
  });

  it("leaves a `## Log` inside a code fence in the description", () => {
    const text = `${task}\`\`\`md\n## Log\n\`\`\`\n\n${log}`;
    const p = logParts(text);
    expect(p.body).toBe("```md\n## Log\n```\n");
    expect(whole(p)).toBe(text);
  });
});

describe("the editor writes only the description", () => {
  it("writes the file back unchanged when nobody typed, over every shape above", () => {
    for (const text of [
      `${task}Five calls.\n\n- [ ] Pick five\n\n${log}`,
      `${task}Five calls.\r\n\r\n## Log\r\n- 2026-11-30 09:12  x\r\n`.replace(/^---\n/, "---\r\n"),
      `﻿${task}Five calls.\n\n${log}`,
      `${task}Five calls.\n## Log\n`,
      `${task}${log}`,
    ]) {
      const p = logParts(text);
      expect(p.front + joinLog(untouched(p.body), p.log, p.body)).toBe(text);
    }
  });

  it("leaves the frontmatter and the log as they were when the description is typed in", () => {
    const text = `${task}Five calls.\n\nSecond paragraph.\n\n${log}`;
    const p = logParts(text);
    const { blocks, loaded } = load(p.body);
    const l = settle(loaded, blocks);
    const typed = blocks.map((b, i) =>
      i === 0 ? { ...b, content: [{ type: "text" as const, text: "Six calls.", styles: {} }] } : b,
    );
    const out = p.front + joinLog(saved(l, typed).body, p.log, p.body);
    expect(out).toBe(`${task}Six calls.\n\nSecond paragraph.\n\n${log}`);
    expect(out.startsWith(task)).toBe(true);
    expect(out.endsWith(log)).toBe(true);
  });

  it("keeps the heading off a paragraph added at the end of the description", () => {
    /* A log that sits right under the description, with no blank line: a paragraph typed at the
       end is given one, so `## Log` stays a heading of its own. */
    expect(joinLog("Five calls.\nMore\n", "## Log\n- x\n", "Five calls.\n")).toBe("Five calls.\nMore\n\n## Log\n- x\n");
    expect(joinLog("Typed", "## Log\r\n- x\r\n", "")).toBe("Typed\r\n\r\n## Log\r\n- x\r\n");
    /* A blank line already there is not doubled. */
    expect(joinLog("More\n", "\n## Log\n", "Five\n")).toBe("More\n\n## Log\n");
    /* And a log alone is the log alone. */
    expect(joinLog("", "## Log\n- x\n", "Five\n")).toBe("## Log\n- x\n");
    expect(joinLog("Body\n", "", "x")).toBe("Body\n");
  });

  it("puts a line added to the log at the end of the file, under a description being typed", () => {
    const text = `${task}Five calls.\n\n${log}`;
    const theirs = withLogEntry(text, { at: "2026-12-04 08:00", text: "Third call booked." })!;
    const p = logParts(text);
    const mine = p.front + joinLog("Six calls.\n", p.log, p.body);
    const merged = merge3(text, mine, theirs)!;
    expect(merged).toBe(`${task}Six calls.\n\n${log}- 2026-12-04 08:00  Third call booked.\n`);
    expect(merged.trimEnd().split("\n").pop()).toBe("- 2026-12-04 08:00  Third call booked.");
  });
});

describe("whose line it is", () => {
  const t = (state: Task["state"], extra: Partial<Task> = {}): Task => ({ state, ...extra }) as Task;
  it("knows every line the app writes", () => {
    const lines = [
      ...taskLogWords(t("todo", { week: "2026-W49" }), t("in-progress", { week: "2026-W50", who: "claude-code" })),
      ...taskLogWords(t("todo", { who: "claude-code" }), t("todo", { week: "2026-W50" })),
      ...taskLogWords(t("todo", { week: "2026-W50" }), t("todo")),
      "Moved to Launch",
      "Moved out of Launch",
    ];
    expect(lines.length).toBeGreaterThan(5);
    for (const line of lines) expect(byApp(line), line).toBe(true);
  });

  it("draws what a person or an agent wrote as theirs", () => {
    for (const line of ["Two calls done. Both stopped at the CSV step.", "Todo to whatever", "Handed over the keys to Sam"])
      expect(byApp(line), line).toBe(false);
  });
});
