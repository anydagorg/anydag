import { CircleAlert, MessageSquare, Sparkles, Undo2, Reply } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";

import { listChats } from "@/assistant/api";
import { defaultChoice } from "@/assistant/Composer";
import { openChat } from "@/assistant/panelState";
import { useModels } from "@/assistant/useChat";
import { boardCall } from "@/board/useBoard";
import { ASSISTANT, cameBackIn, holderWords } from "@/note/handoff";
import { finished, type Task } from "@/note/task";
import { useAi } from "@/settings/useAi";
import { useSettings } from "@/settings/useSettings";

import { Button, TextField } from "./controls";
import { Dialog } from "./Dialog";
import { LineItem, LineWord, shutMenu } from "./FileLine";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";
import { Toast } from "./Toast";

/**
 * A task handed to an agent, on the page (#733, decisions T1.2 and T6.2): *Hand to*, a word on the
 * task's property line and a row in its menu, hands it to the app's Assistant; *Take back* ends it;
 * *Send back…* hands a task that came back, In review, to whoever had it, with a line. The writes are
 * the server's (`POST /__board/task/hand`, `/take`, `/back`); the file says the rest, and the page
 * draws it from there: the mark turns while an agent works the task (`worked`), and a task back In
 * review says *Waiting for you*.
 *
 * **With no model set up, *Hand to* says what is missing and writes nothing**: the Assistant turned
 * off in Settings, or no provider this machine can run, is said before any request, and the server
 * refuses the same with its own sentence (`no-model`) when the page could not tell.
 */

const ICON = { size: 14, strokeWidth: 2, "aria-hidden": true } as const;

/** What a hand-over answered: nothing refused, or the sentence that says why. */
type Said = string | null;

/** What the page can say of handing a task to the Assistant before it asks: nothing in the way, or what is missing. */
function useHandReady(): string | null {
  const ai = useAi();
  const models = useModels();
  if (!ai.assistant) return "The Assistant is turned off in Settings → AI. Turn it on to hand a task to it.";
  if (models && !models.some((m) => m.available)) {
    const why = models.find((m) => m.why)?.why;
    return `No model is set up${why ? `: ${why}` : ""}. Set one up in Settings → AI, and hand it over again.`;
  }
  return null;
}

/** The chat *Hand to* started for the task `name`, the newest, or `null`. */
async function chatOf(name: string): Promise<string | null> {
  const rows = await listChats().catch(() => []);
  return rows.find((r) => r.task === name)?.id ?? null;
}

/**
 * The hand-over's writes, with what the page knows of the model to run on. `base` is the sha1 the
 * page read the task at, when it holds one: a stale one is refused and nothing is written.
 */
export function useHand() {
  const ready = useHandReady();
  const models = useModels();
  const pref = useSettings().assistant;

  const hand = useCallback(
    async (name: string, o: { text?: string; base?: string | null } = {}): Promise<Said> => {
      if (ready) return ready;
      const choice = models ? defaultChoice(models, pref) : null;
      const got = await boardCall<{ chat?: { id: string } }>("task/hand", {
        name,
        ...(o.text ? { text: o.text } : {}),
        ...(o.base ? { base: o.base } : {}),
        ...(choice ? { provider: choice.provider, model: choice.model } : {}),
      });
      if (!got.ok) return got.error;
      if (got.data.chat?.id) openChat(got.data.chat.id);
      return null;
    },
    [ready, models, pref],
  );

  /** Taken back from whoever has it: In review, and the Assistant's turn on it stopped. */
  const takeBack = useCallback(async (name: string): Promise<Said> => {
    const got = await boardCall("task/back", { name });
    return got.ok ? null : got.error;
  }, []);

  /**
   * Sent back with a line to whoever it came back from — read off its log as it is now — or to the
   * Assistant when the log names nobody.
   */
  const sendBack = useCallback(
    async (name: string, line: string, o: { base?: string | null } = {}): Promise<Said> => {
      const r = await fetch(`/__board/get?name=${encodeURIComponent(name)}&kind=note`).catch(() => null);
      const read = r?.ok ? ((await r.json()) as { text: string; base: string }) : null;
      if (!read) return "The task could not be read. Try again.";
      const who = cameBackIn(read.text) ?? ASSISTANT;
      const base = o.base ?? read.base;
      if (who === ASSISTANT) return hand(name, { text: line, base });
      const got = await boardCall("task/take", { name, who, text: line, base });
      return got.ok ? null : got.error;
    },
    [hand],
  );

  /** The chat working the task, in the side panel; the sentence when there is none. */
  const showChat = useCallback(async (name: string): Promise<Said> => {
    const id = await chatOf(name);
    if (!id) return "This task has no chat here: it was handed over on another machine, or its chat was deleted.";
    openChat(id);
    return null;
  }, []);

  return { ready, hand, takeBack, sendBack, showChat };
}

/**
 * The rows a task's menu holds for handing it over (#733): *Hand to the Assistant* for a task of the
 * person's that is not finished, and *Send back…* too when it is In review; *Open the chat* and *Take
 * back from …* for a task an agent holds. `came` is who it came back from, when the caller knows.
 */
export function handRows(
  task: Task,
  on: { ready: string | null; hand(): void; takeBack(): void; sendBack(): void; showChat(): void },
  came?: string,
): MenuRow[] {
  if (task.who)
    return [
      { kind: "rule", key: "hand" },
      ...(task.who === ASSISTANT
        ? [
            {
              key: "hand-chat",
              label: "Open the chat",
              icon: <MessageSquare {...ICON} />,
              data: { "data-dag-task-menu-hand": "chat" },
              onPick: on.showChat,
            } satisfies MenuRow,
          ]
        : []),
      {
        key: "hand-back",
        label: `Take back from ${holderWords(task.who)}`,
        icon: <Undo2 {...ICON} />,
        data: { "data-dag-task-menu-hand": "back" },
        onPick: on.takeBack,
      },
    ];
  if (finished(task.state)) return [];
  return [
    { kind: "rule", key: "hand" },
    {
      key: "hand-to",
      label: "Hand to the Assistant",
      icon: <Sparkles {...ICON} />,
      hint: on.ready ? "Not set up" : undefined,
      data: { "data-dag-task-menu-hand": "assistant" },
      onPick: on.hand,
    },
    ...(task.state === "in-review"
      ? [
          {
            key: "hand-send",
            label: came ? `Send back to ${holderWords(came)}…` : "Send back…",
            icon: <Reply {...ICON} />,
            data: { "data-dag-task-menu-hand": "send" },
            onPick: on.sendBack,
          } satisfies MenuRow,
        ]
      : []),
  ];
}

/**
 * *Send back*: a line saying what to change, then the task goes back to whoever had it, In progress,
 * the line first in its log. A dialog, because the line is the point: the person types it, and Enter
 * sends it. What the server refused is said under the field, and the words stay.
 */
export function SendBack({
  title,
  to,
  onSend,
  onClose,
}: {
  title: string;
  /** Who it goes back to, when the caller knows: the Assistant, or an agent's name. */
  to?: string;
  onSend(line: string): Promise<Said>;
  onClose(): void;
}) {
  const [line, setLine] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!line.trim() || busy) return;
    setBusy(true);
    const said = await onSend(line.trim());
    setBusy(false);
    if (said) setProblem(said);
    else onClose();
  };
  return (
    <Dialog
      scrim={{ "data-dag-sendback": "" }}
      onClose={busy ? undefined : onClose}
      className="dag-settings dag-sendback"
      aria-label={`Send back “${title}”`}
    >
      <div className="dag-settings__head">
        <h2>Send back “{title}”</h2>
      </div>
      <p className="dag-sendback__what">
        {to ? `It goes back to ${holderWords(to)}` : "It goes back to whoever had it"}, In progress, with this line first in its
        log.
      </p>
      <form
        className="dag-sendback__form"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <TextField
          wide
          autoFocus
          data-dag-sendback-line=""
          aria-label="What to change"
          placeholder="What should change?"
          value={line}
          problem={problem ?? undefined}
          onChange={(e) => {
            setLine(e.target.value);
            setProblem(null);
          }}
        />
        <div className="dag-settings__foot">
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" busy={busy} disabled={!line.trim()} data-dag-sendback-send="">
            Send back
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** A refusal said at the foot of the window, until it is dismissed or goes. */
export function HandNotice({ text, onDone }: { text: string; onDone(): void }) {
  return (
    <Toast
      icon={CircleAlert}
      tone="danger"
      timeout={8000}
      renew={text}
      onTimeout={onDone}
      onDismiss={onDone}
      title={text}
      data-dag-hand-notice=""
    >
      {text}
    </Toast>
  );
}

/** What the task's property line needs to hand it over from its own page. */
export interface HandLine {
  name: string;
  title: string;
  /** The task's log as the page holds it, to say who it came back from. */
  log: string;
  /** Flush what is waiting to be saved, and give the sha1 the page now holds. */
  prepare(): Promise<string | null>;
}

/**
 * The property line's *who* word (#733): *Hand to*, quiet, on a task of the person's that is not
 * finished; *With the Assistant* (or the agent's name) while one has it; *Back from the Assistant*
 * on a task that came back. Pressed, it opens the menu the row's `⋯` holds for the same.
 */
export function HandWord({ task, line, editable }: { task: Task; line: HandLine; editable: boolean }) {
  const actions = useHand();
  const [menu, setMenu] = useState<{ opener: HTMLElement } | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const word = useRef<HTMLButtonElement>(null);
  const came = task.who ? undefined : cameBackIn(line.log);
  if (!task.who && finished(task.state) && !came) return null;

  const tell = (said: Said) => setNotice(said);
  const run = async (fn: () => Promise<Said>) => tell(await fn());
  const rows = handRows(
    task,
    {
      ready: actions.ready,
      hand: () => void run(async () => actions.ready ?? actions.hand(line.name, { base: await line.prepare() })),
      takeBack: () => void run(() => actions.takeBack(line.name)),
      sendBack: () => setSending(true),
      showChat: () => void run(() => actions.showChat(line.name)),
    },
    came,
  ).filter((r) => r.kind !== "rule");

  const words: ReactNode = task.who ? `With ${holderWords(task.who)}` : came ? `Back from ${holderWords(came)}` : "Hand to";
  return (
    <LineItem hook="who">
      <LineWord
        ref={word}
        data-dag-fileline-who={task.who ?? ""}
        aria-label={task.who ? `Handed to ${holderWords(task.who)}` : came ? `Came back from ${holderWords(came)}` : "Hand to"}
        aria-expanded={menu !== null}
        disabled={!editable || !rows.length}
        unset={!task.who && !came}
        onClick={(e) => {
          const opener = e.currentTarget;
          setMenu((was) => (was ? null : { opener }));
        }}
      >
        {words}
      </LineWord>
      {menu ? (
        <TasksMenu
          at={under(menu.opener)}
          rows={rows}
          label={`${line.title}: hand to`}
          opener={menu.opener}
          footer={actions.ready && !task.who ? <span data-dag-hand-missing="">{actions.ready}</span> : undefined}
          data={{ "data-dag-hand-menu": "" }}
          onClose={() => shutMenu(menu.opener, () => setMenu(null))}
        />
      ) : null}
      {sending ? (
        <SendBack
          title={line.title}
          to={came}
          onSend={async (text) => actions.sendBack(line.name, text, { base: await line.prepare() })}
          onClose={() => {
            setSending(false);
            word.current?.focus();
          }}
        />
      ) : null}
      {notice ? <HandNotice text={notice} onDone={() => setNotice(null)} /> : null}
    </LineItem>
  );
}
