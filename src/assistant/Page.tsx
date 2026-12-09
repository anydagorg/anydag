import { MessageSquarePlus, MessagesSquare, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/ui/controls";
import { Dialog } from "@/ui/Dialog";
import { ListPopover } from "@/ui/HeaderPopover";
import { ListRow } from "@/ui/ListRow";
import type { MoreItem } from "@/ui/PageMore";
import { StateForm } from "@/ui/StateForm";
import { useNameTab } from "@/ui/tabs/named";
import { Toolbar } from "@/ui/Toolbar";
import { currentVault } from "@/vault/current";
import { useVaults } from "@/vault/useVaults";

import { deleteChat, renameChat } from "./api";
import { ChatSurface } from "./Surface";
import type { ChatRow } from "./types";
import { useChat, useChats } from "./useChat";
import { dayLabel } from "./words";

const ICON = { size: 14, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** What `?chat=` says: a chat's id, `new` for a blank one, or `1` for the newest the vault has. */
export const NEW_CHAT = "new";

/**
 * The Assistant page (`?chat=`): the page header over the chat in the reading column, the field at
 * its foot (#680, decisions 2.4 and 5.0). The header says the conversation's name and has **Chats**
 * — the past ones, grouped by day — and **New chat**, its main action; *Rename* and *Delete the chat*
 * are in More. What the chat changed is the page's Details, in the side panel. The same chat the
 * panel shows, in the room a long conversation wants — opening the page from the panel keeps it.
 *
 * With no chat yet the column says one sentence about what can be asked, over the same field. The
 * first message makes the chat, and the field stays where it was.
 */
export function AssistantView({
  raw,
  onChat,
  onOpen,
  onBoards,
}: {
  raw: string | null;
  onChat(id: string | null): void;
  onOpen(kind: "board" | "note" | "quiz" | "table", name: string): void;
  /** A press on the header's title: the search, as on every page. */
  onBoards(): void;
}) {
  const chats = useChats();
  /* `1` is "wherever I was": the newest, or a blank one while the list is empty. It waits for the
     list rather than guessing, so a page opened on `?chat=1` does not flash a blank chat first. */
  const id = raw === NEW_CHAT ? null : raw === "1" || raw === null ? (chats.rows[0]?.id ?? null) : raw;
  const chat = useChat(id);
  const row = chats.rows.find((r) => r.id === id);
  const waiting = (raw === "1" || raw === null) && !chats.loaded;
  /* A chat deleted while this page is on it — here or in another tab — leaves for New chat, not a
     stale shell. */
  useEffect(() => {
    if (chat.gone) onChat(NEW_CHAT);
  }, [chat.gone, onChat]);
  /* A chat made from the greeting by something other than a message — a grant from the scope menu —
     keeps the greeting, and the header its own name, until its first message. */
  const [fresh, setFresh] = useState<string | null>(null);
  const greeting = (id === null || id === fresh) && chat.turns.length === 0 && !chat.live;

  return (
    <>
      <ChatHeader
        /* Keyed on the chat, so a title being typed or a question being asked never moves to another. */
        key={id ?? NEW_CHAT}
        id={greeting || chat.missing ? null : id}
        title={chat.meta?.title ?? row?.title ?? ""}
        running={chat.live !== null}
        rows={chats.rows}
        loaded={chats.loaded}
        current={id}
        onPick={onChat}
        onBoards={onBoards}
      />
      <div className="dag-assistant" data-dag-assistant-page="">
        {waiting || chat.gone ? null : chat.missing ? (
          <StateForm
            title="This chat is not here"
            sentence="There is no chat with this id in this vault. It may have been deleted, or it may be in a vault that is not open."
            data={{ "data-dag-chat-missing": "" }}
          />
        ) : (
          <ChatSurface
            id={id}
            chat={chat}
            onId={(made) => {
              if (id === null) setFresh(made);
              onChat(made);
            }}
            onOpen={onOpen}
            page
            autofocus
            welcome={greeting}
          />
        )}
      </div>
    </>
  );
}

/** The page header: the chat's name, the past chats, a new one, and in More what is done to this one. */
function ChatHeader({
  id,
  title,
  running,
  rows,
  loaded,
  current,
  onPick,
  onBoards,
}: {
  /** The chat the header is about; `null` while there is none yet, or none with this id. */
  id: string | null;
  title: string;
  running: boolean;
  rows: ChatRow[];
  loaded: boolean;
  current: string | null;
  onPick(id: string): void;
  onBoards(): void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  /* The chat's name is its tab's, now that no bar over the page says it (#1150). */
  useNameTab(id ? title || "Untitled chat" : null);
  /* The question before a delete, and where the focus goes back to if the answer is to keep it. */
  const [asking, setAsking] = useState(false);
  const from = useRef<HTMLElement | null>(null);
  const keep = () => {
    setAsking(false);
    from.current?.focus();
  };
  const rename = (next: string) => {
    const said = next.replace(/\s+/g, " ").trim();
    if (id && said) void renameChat(id, said).catch((e: Error) => setProblem(e.message));
  };
  const more: MoreItem[] = id
    ? [
        {
          key: "delete-chat",
          label: "Delete the chat",
          icon: Trash2,
          hook: "data-dag-chat-delete",
          title: running ? "Stop it first" : undefined,
          disabled: running,
          onSelect: (anchor) => {
            from.current = anchor ?? null;
            setAsking(true);
          },
        },
      ]
    : [];
  return (
    <>
      <Toolbar
        boardName={null}
        title={id ? title || "Untitled chat" : "Assistant"}
        onBoards={onBoards}
        onRename={id ? rename : undefined}
        more={more}
        action={{
          label: "New chat",
          verb: "New",
          render: (words) => (
            <Button variant="primary" size="sm" data-dag-chat-new="" onClick={() => onPick(NEW_CHAT)}>
              <MessageSquarePlus {...ICON} aria-hidden="true" />
              {words}
            </Button>
          ),
        }}
      >
        {problem ? (
          <span className="dag-assistant__problem" role="alert">
            {problem}
          </span>
        ) : null}
        <ListPopover label="Chats" icon={MessagesSquare} hook={{ button: "data-dag-chat-chats" }}>
          {(close) => (
            <Chats
              rows={rows}
              loaded={loaded}
              current={current}
              onPick={(picked) => {
                close();
                onPick(picked);
              }}
            />
          )}
        </ListPopover>
      </Toolbar>
      {asking && id ? (
        <Dialog
          scrim={{ "data-dag-chat-delete-sure": "" }}
          onClose={keep}
          className="dag-chat-sure"
          aria-label="Delete this chat?"
        >
          <h2 className="dag-voice-title">Delete this chat?</h2>
          <p className="dag-voice-row">
            What it changed in the vault stays as it is; the chat's Undo for those changes goes with it.
          </p>
          <div className="dag-chat-sure__acts">
            <Button variant="quiet" data-dag-chat-delete-keep="" onClick={keep}>
              Keep it
            </Button>
            <Button
              variant="danger"
              data-dag-chat-delete-confirm=""
              onClick={() => {
                setAsking(false);
                void deleteChat(id).then(
                  () => onPick(NEW_CHAT),
                  (e: Error) => setProblem(e.message),
                );
              }}
            >
              Delete
            </Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

/** The chats, a day at a time, newest first; the open one marked; a running one says so. */
function Chats({
  rows,
  loaded,
  current,
  onPick,
}: {
  rows: ChatRow[];
  loaded: boolean;
  current: string | null;
  onPick(id: string): void;
}) {
  const vaults = useVaults();
  /* This tab's vault: a row from another open vault says so. */
  const here = currentVault();
  const groups = useMemo(() => {
    const out: { label: string; rows: ChatRow[] }[] = [];
    for (const r of rows) {
      const label = dayLabel(r.updated);
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(r);
      else out.push({ label, rows: [r] });
    }
    return out;
  }, [rows]);
  return (
    <nav className="dag-assistant__history" aria-label="Chats" data-dag-chat-history="">
      {groups.map((g) => (
        <section key={g.label} data-dag-chat-day={g.label}>
          <h2 className="dag-assistant__day dag-voice-label">{g.label}</h2>
          <ul className="dag-assistant__rows">
            {g.rows.map((r) => (
              <ListRow
                key={r.id}
                as="li"
                className="dag-assistant__row"
                current={r.id === current}
                data-dag-chat-row={r.id}
                name={
                  <button
                    type="button"
                    className="dag-assistant__open dag-listrow__main"
                    title={r.title}
                    onClick={() => onPick(r.id)}
                  >
                    {r.title}
                  </button>
                }
                facts={
                  r.vault !== here ? (
                    <span className="dag-assistant__rowvault" data-dag-chat-row-vault={r.vault}>
                      {vaults?.find((v) => v.id === r.vault)?.name ?? "Another vault"}
                    </span>
                  ) : undefined
                }
                end={
                  r.running ? (
                    <span className="dag-assistant__live" role="img" aria-label="answering" data-dag-chat-row-running="" />
                  ) : undefined
                }
              />
            ))}
          </ul>
        </section>
      ))}
      {loaded && !rows.length ? (
        <p className="dag-assistant__none" data-dag-chat-history-none="">
          No chats yet.
        </p>
      ) : null}
    </nav>
  );
}
