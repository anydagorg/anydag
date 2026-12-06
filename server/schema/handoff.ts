/**
 * The schemas and rows of a task handed over (#733, `server/routes/handoff.ts`): taken by an agent,
 * handed back to the person, and handed to the app's own Assistant. See *A task handed to the
 * Assistant* in `docs/architecture/tasks-projects-calendar.md`.
 */

import { z } from "zod";

import { ASSISTANT } from "../../src/note/handoff";
import { logText } from "../../src/note/log";
import { err } from "../http";
import { Chat, providerField, Turn } from "./chat";
import { body, field, json, kept } from "./fields";
import { route } from "./row";
import { Task } from "./shapes";

const TAG = "documents";

const name = kept(z.string(), "The task's note's name.");
const base = field(
  z.string(),
  "The sha1 of the text the writer read: a stale one is a 409 with the text that replaced it, and nothing is written. Left out, the write is recomputed over whatever beat it.",
  (raw) => {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== "string" || !raw) throw err(400, "`base` is the sha1 the file was read at");
    return raw;
  },
  "skip",
);
const line = (what: string) =>
  field(
    z.string(),
    `${what} Line breaks are folded into spaces; blank is none.`,
    (raw) => {
      if (raw === undefined || raw === null) return undefined;
      if (typeof raw !== "string") throw err(400, "`text` is a line of words");
      return logText(raw) || undefined;
    },
    "skip",
  );

export const TaskTakeBody = body(
  "TaskTakeBody",
  "An agent takes a task: it is In progress, its `who:` names the agent, and its log says so.",
  {
    name,
    who: field(
      z.string(),
      `The agent's name, as the person would know it (\`claude-code\`, \`codex\`). \`${ASSISTANT}\` is the app's own Assistant, which is handed a task through \`POST /__board/task/hand\`.`,
      (raw) => {
        const who = typeof raw === "string" ? raw.trim() : "";
        if (!who) throw err(400, "expected a non-empty `who`: the agent's name");
        if (who.toLowerCase() === ASSISTANT)
          throw err(400, `\`${ASSISTANT}\` is the app's own Assistant: take the task under your own name`, { code: "assistant" });
        return who;
      },
      "read",
    ),
    text: line("A line for the log before the app's own: what the task is sent back for."),
    base,
  },
  ["name", "who"],
);

export const TaskBackBody = body(
  "TaskBackBody",
  "A task handed back to the person: In review, its `who:` gone, and its log saying what was done.",
  { name, text: line("What was done, for the log, before the app's own lines."), base },
  ["name"],
);

export const TaskHandBody = body(
  "TaskHandBody",
  "Hand a task to the app's own Assistant: it is In progress with `who: assistant`, and a turn starts in the chat tied to it with the task's text as the brief.",
  {
    name,
    text: line("A line sending the task back: written to the log, and the chat's next message."),
    base,
    provider: providerField("The harness to run on; left out, the tied chat's, else the first one set up."),
    model: kept(z.string(), "The model; left out, the tied chat's, else the provider's default."),
    effort: kept(z.string().nullable(), "How hard it thinks; `null` for the model's own; left out, the tied chat's."),
  },
  ["name"],
);

const HANDED = json("The task as it is now.", z.object({ name: z.string(), task: Task.nullable() }));
const NOT_A_TASK = "No `name`, or a note that is not a task.";

export const HANDOFF_ROUTES = [
  route({
    method: "post",
    path: "/__board/task/take",
    operationId: "taskTake",
    summary: "An agent takes a task",
    description:
      "The task is In progress and its `who:` names the agent; the log says `… to In progress` and `Handed to <who>`, after the line sent with it. The agent reports with `POST /__board/task/log` and hands the task back with `POST /__board/task/back`.",
    tag: TAG,
    body: { schema: TaskTakeBody },
    answers: { 200: HANDED },
    refuses: {
      400: `${NOT_A_TASK} No \`who\`, or \`who\` is \`${ASSISTANT}\` (\`{code: "assistant"}\`).`,
      404: "No such note.",
      409: 'A stale `base` (the text that won), another agent holds the task (`{code: "held"}`), or the note kept changing.',
    },
    conflict: true,
  }),
  route({
    method: "post",
    path: "/__board/task/back",
    operationId: "taskBack",
    summary: "Hand a task back to the person",
    description:
      "The task is In review and its `who:` goes; the log says the line sent with it, then `In progress to In review` and `Back from <who>`. A task finished meanwhile stays finished. The person taking a task back from the app's Assistant stops the turn working it.",
    tag: TAG,
    body: { schema: TaskBackBody },
    answers: { 200: HANDED },
    refuses: {
      400: NOT_A_TASK,
      404: "No such note.",
      409: 'A stale `base` (the text that won), a task nobody holds (`{code: "not-handed"}`), or the note kept changing.',
    },
    conflict: true,
  }),
  route({
    method: "post",
    path: "/__board/task/hand",
    operationId: "taskHand",
    summary: "Hand a task to the Assistant",
    description:
      "Checks that a model is set up, then writes the task over to the Assistant (`who: assistant`, In progress) and starts a turn in the chat tied to the task — made the first time, with the task as its subject — whose message is the task's text. The turn's end writes what it did to the task's log and hands it back In review; a turn that stops or fails hands it back saying why. Nothing is written when no model is set up.",
    tag: TAG,
    body: { schema: TaskHandBody },
    answers: {
      200: json(
        "The task as it is now, the chat tied to it, and the turn that started.",
        z.object({ name: z.string(), task: Task.nullable(), chat: Chat, turn: Turn }),
      ),
    },
    refuses: {
      400: `${NOT_A_TASK} A provider that is not one.`,
      404: "No such note.",
      409: 'A stale `base` (the text that won); no model set up (`{code: "no-model"}`, saying what is missing); no app server to run in (`{code: "no-server"}`); the Assistant working on it already (`{code: "running"}`); or another agent holds it (`{code: "held"}`).',
    },
    conflict: true,
  }),
];
