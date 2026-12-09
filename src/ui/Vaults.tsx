import { Check, ChevronsUpDown, FolderOpen, FolderPlus, Power, Settings2, X } from "lucide-react";
import {
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { HUE_ORDER, type Hue } from "@/dsl/ir";
import { Said } from "@/files/Said";
import { type Vault, closeVault, createVault, currentOf, loadVaults, openVault, vaultsNow } from "@/vault/api";
import { switchVault } from "@/vault/current";
import { desktop } from "@/vault/desktop";
import { useHome, useVaults, useVaultsUnread } from "@/vault/useVaults";
import { Button, IconButton } from "@/ui/controls";
import { StateForm } from "@/ui/StateForm";

const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Two letters, and a path deeper than three parts, are what a narrow menu can show whole. */
const MARK_LETTERS = 2;
const PATH_PARTS = 3;

/**
 * The two letters a vault wears: the first letters of its first two words, or of its only one.
 * "vault-two" is VT and "Vault (old)" is VO — a name's first letter alone said nothing about which.
 */
export function monogram(name: string): string {
  const words = name
    .trim()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (words.length === 0) return "·";
  const letters = words.length === 1 ? Array.from(words[0]!) : words.slice(0, MARK_LETTERS).map((word) => Array.from(word)[0]!);
  return letters.slice(0, MARK_LETTERS).join("").toUpperCase();
}

/**
 * A hue for a vault, from its id. Two vaults whose names start alike are still different ids, so
 * their marks take different hues even when their monograms cannot tell them apart.
 */
export function vaultHue(id: string): Hue {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return HUE_ORDER[(hash >>> 0) % HUE_ORDER.length]!;
}

/**
 * A path as a person reads it: their home is `~`, and a path deeper than three parts keeps its
 * first and its last, so the folder's own name is never the part an ellipsis eats.
 */
export function shortPath(path: string, home: string): string {
  const root = home.replace(/[\\/]+$/, "");
  const under = root && (path === root || path.startsWith(`${root}/`) || path.startsWith(`${root}\\`));
  const shown = under ? `~${path.slice(root.length)}` : path;
  const parts = shown.split(/[\\/]/);
  if (parts.length <= PATH_PARTS) return shown;
  return `${parts[0]}/…/${parts[parts.length - 1]}`;
}

/**
 * The mark a vault wears: two letters on a tint of the hue its id picks out, ringed in that hue.
 * The two custom properties are the mark's own, like `--sidepanel-w` — a theme owns the hues, not
 * the distance from a letter to its tile.
 */
export function Mark({ id, name }: Pick<Vault, "id" | "name">) {
  const hue = vaultHue(id);
  return (
    <span
      className="dag-vault__mark"
      aria-hidden="true"
      style={
        {
          "--vault-h": `var(--dag-color-hues-${hue})`,
          "--vault-t": `var(--dag-tint-${hue})`,
        } as CSSProperties
      }
    >
      {monogram(name)}
    </span>
  );
}

/** Why a vault could not be taken off the list or closed, in a line of the list it was asked from. */
function VaultProblem({ text }: { text: string }) {
  return (
    <p className="dag-vault__problem" role="alert" data-dag-vault-problem="">
      <Said text={text} />
    </p>
  );
}

/**
 * An open or a create that did not land, said in the one form (#665) where it was asked for: what did
 * not happen, the server's words with its paths drawn as code, and *Try again*. Not a toast: the
 * sentence names whole paths, and a toast's one line would cut off the reason.
 */
export function VaultRefused({
  title,
  why,
  onRetry,
  onDismiss,
}: {
  title: "Not opened" | "Not made";
  why: string;
  onRetry(): void;
  onDismiss(): void;
}) {
  return (
    <StateForm
      heading="h2"
      role="alert"
      className="dag-vault__refused"
      title={title}
      sentence={<Said text={why} />}
      actions={[
        /* Secondary: a form's own submit stays the one filled action. */
        { label: "Try again", onClick: onRetry, variant: "secondary", data: { "data-dag-vault-retry": "" } },
        { label: "Dismiss", onClick: onDismiss },
      ]}
      data={{ "data-dag-vault-problem": "" }}
    />
  );
}

/** Opening with no form of its own (a recent row, the folder dialog): the refusal, kept with what to ask again. */
export function useOpening(): { run(open: () => Promise<void>): void; clear(): void; refused: ReactNode } {
  const [problem, setProblem] = useState<{ why: string; again(): void } | null>(null);
  const clear = useCallback(() => setProblem(null), []);
  const run = useCallback((open: () => Promise<void>) => {
    const again = () => {
      setProblem(null);
      open().catch((error) => setProblem({ why: sayOf(error), again }));
    };
    again();
  }, []);
  const refused = problem ? (
    <VaultRefused title="Not opened" why={problem.why} onRetry={problem.again} onDismiss={clear} />
  ) : null;
  return { run, clear, refused };
}

/**
 * One vault in a list: its mark, its name on a line and the shortened path under it. The name is
 * the accessible name and the path its description, so a screen reader says "vault-two" rather than
 * reading a home directory first.
 */
function VaultRow({
  vault,
  home,
  menu,
  current,
  onPick,
}: {
  vault: Vault;
  home: string;
  menu?: boolean;
  current?: boolean;
  onPick(): void;
}) {
  const pathId = useId();
  return (
    <button
      type="button"
      role={menu ? "menuitemradio" : undefined}
      aria-checked={menu ? Boolean(current) : undefined}
      className="dag-more__item dag-vault__item"
      data-dag-vault={vault.id}
      disabled={vault.missing}
      aria-label={vault.name}
      aria-describedby={pathId}
      onClick={onPick}
    >
      <Mark id={vault.id} name={vault.name} />
      <span className="dag-vault__text">
        <span className="dag-vault__title">{vault.name}</span>
        <span className="dag-vault__path" id={pathId} title={vault.path}>
          {shortPath(vault.path, home)}
        </span>
      </span>
      {vault.missing ? <span className="dag-vault__note">not found</span> : null}
      {menu && current ? <Check {...ICON} aria-hidden="true" className="dag-vault__tick" /> : null}
    </button>
  );
}

const sayOf = (error: unknown): string => (error instanceof Error ? error.message : "That did not work.");

/** Go to a vault from the recent list: open it first when it is only remembered. */
async function enterVault(v: Pick<Vault, "id" | "path" | "open">): Promise<void> {
  if (!v.open) await openVault(v.path);
  switchVault(v.id);
}

/** Open a folder the person named (typed, or picked) and go there. */
export async function enterPath(path: string): Promise<void> {
  const opened = await openVault(path);
  switchVault(opened.id);
}

/**
 * The folder dialog when the desktop shell provides one; a browser has none, and the caller shows a
 * field for a path instead. `undefined` means there is no dialog, `null` that it was cancelled.
 */
export async function pickFolder(): Promise<string | null | undefined> {
  const pick = desktop()?.pickFolder;
  return pick ? await pick() : undefined;
}

/**
 * A vault form's submit: busy while it is asked, and a refusal kept for under the form's actions,
 * with the fields as they are. *Try again* asks with what they hold then.
 */
function useVaultForm(title: "Not opened" | "Not made", ready: boolean, ask: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function send() {
    if (!ready) return;
    setBusy(true);
    setProblem(null);
    try {
      await ask();
    } catch (error) {
      setProblem(sayOf(error));
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send();
  };
  const refused = problem ? (
    <VaultRefused title={title} why={problem} onRetry={() => void send()} onDismiss={() => setProblem(null)} />
  ) : null;
  return { busy, submit, refused };
}

/** Typing the path of a folder to open — the browser's way, and the desktop shell's fallback. */
export function OpenFolderForm({ onCancel }: { onCancel?(): void }) {
  const [path, setPath] = useState("");
  const { busy, submit, refused } = useVaultForm("Not opened", Boolean(path.trim()), () => enterPath(path.trim()));
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);

  return (
    <form className="dag-vault__form" data-dag-vault-open-form="" onSubmit={submit} onKeyDown={(e) => stopKeys(e, onCancel)}>
      <label>
        <span>Folder to open</span>
        <input
          ref={box}
          className="dag-sidebar__name-input"
          data-dag-vault-open-path=""
          spellCheck={false}
          autoComplete="off"
          placeholder="/home/you/notes"
          disabled={busy}
          value={path}
          onChange={(e) => setPath(e.target.value)}
        />
      </label>
      <div className="dag-vault__form-acts">
        {onCancel ? (
          <Button onClick={onCancel} disabled={busy}>
            <span>Cancel</span>
          </Button>
        ) : null}
        <Button type="submit" variant="primary" data-dag-vault-open-go="" disabled={busy || !path.trim()}>
          <span>{busy ? "Opening…" : "Open"}</span>
        </Button>
      </div>
      {/* Under the actions, so a refusal does not push them from under the pointer. */}
      {refused}
    </form>
  );
}

/** A parent folder and a name: the new vault is `<parent>/<name>`. */
export function CreateVaultForm({ onCancel }: { onCancel?(): void }) {
  const home = useHome();
  const [parent, setParent] = useState("");
  const [name, setName] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  /* The home folder is the default parent, filled in once the list says where it is. */
  const where = parent || home;
  const browse = desktop()?.pickFolder;
  const { busy, submit, refused } = useVaultForm("Not made", Boolean(where.trim() && name.trim()), async () => {
    const made = await createVault(where.trim(), name.trim());
    switchVault(made.id);
  });

  return (
    <form className="dag-vault__form" data-dag-vault-create-form="" onSubmit={submit} onKeyDown={(e) => stopKeys(e, onCancel)}>
      <label>
        <span>Name</span>
        <input
          ref={box}
          className="dag-sidebar__name-input"
          data-dag-vault-create-name=""
          spellCheck={false}
          autoComplete="off"
          maxLength={80}
          placeholder="My notes"
          disabled={busy}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        <span>In the folder</span>
        <span className="dag-vault__field-row">
          <input
            className="dag-sidebar__name-input"
            data-dag-vault-create-parent=""
            spellCheck={false}
            autoComplete="off"
            disabled={busy}
            value={where}
            onChange={(e) => setParent(e.target.value)}
          />
          {browse ? (
            <Button data-dag-vault-create-browse="" disabled={busy} onClick={() => void browse().then((p) => p && setParent(p))}>
              <span>Browse…</span>
            </Button>
          ) : null}
        </span>
      </label>
      <div className="dag-vault__form-acts">
        {onCancel ? (
          <Button onClick={onCancel} disabled={busy}>
            <span>Cancel</span>
          </Button>
        ) : null}
        <Button type="submit" variant="primary" data-dag-vault-create-go="" disabled={busy || !name.trim() || !where.trim()}>
          <span>{busy ? "Creating…" : "Create"}</span>
        </Button>
      </div>
      {refused}
    </form>
  );
}

/** Keys typed in a form are the form's: the canvas's shortcuts must not hear them; Escape lets go. */
function stopKeys(e: ReactKeyboardEvent, cancel?: () => void) {
  e.stopPropagation();
  if (e.key === "Escape" && cancel) {
    e.preventDefault();
    cancel();
  }
}

/** The recent vaults as rows to go to — used by the picker when no vault is open. */
export function RecentVaults() {
  const all = useVaults();
  const home = useHome();
  const unread = useVaultsUnread();
  const [problem, setProblem] = useState<string | null>(null);
  const opening = useOpening();
  useEffect(() => void loadVaults(), []);
  const rows = all ?? [];
  if (all === null && unread)
    return (
      <StateForm
        heading="h2"
        role="alert"
        className="dag-vault__refused"
        title="Your vaults could not be listed"
        sentence="The server did not give the list of vaults opened before. Their folders are untouched."
        actions={[
          { label: "Try again", onClick: () => void loadVaults(), variant: "secondary", data: { "data-dag-vault-retry": "" } },
        ]}
        data={{ "data-dag-vault-unlisted": "" }}
      />
    );
  if (rows.length === 0) return null;
  return (
    <div className="dag-novault__recent" data-dag-vault-recent="">
      {rows.map((v) => (
        <div key={v.id} className="dag-vault__line">
          <VaultRow
            vault={v}
            home={home}
            onPick={() => {
              setProblem(null);
              opening.run(() => enterVault(v));
            }}
          />
          {!v.open ? (
            <IconButton
              className="dag-vault__forget"
              data-dag-vault-forget={v.id}
              aria-label={`Remove ${v.name} from the list`}
              tip="Remove from the list"
              onClick={() => void closeVault(v.id, true).catch((e) => setProblem(sayOf(e)))}
            >
              <X {...ICON} aria-hidden="true" />
            </IconButton>
          ) : null}
        </div>
      ))}
      {opening.refused}
      {problem ? <VaultProblem text={problem} /> : null}
    </div>
  );
}

/**
 * The vault this tab is in, and the way to another: the head of the sidebar (#995, decision 9.1). A
 * press opens a menu of the recent vaults, the one this tab is in ticked and a missing one greyed
 * with "not found"; below them opening a folder, making a vault, closing this one and its settings —
 * then **the rest of housekeeping**, which the column hands in as `housekeeping`: Settings, Trash,
 * Send feedback and sync's line. They are the menu's own rows, so the arrow keys walk them with the
 * rest, and each closes the menu (`close`) before it acts.
 *
 * **`menuSide`** drops the menu down from the switcher by default; `"up"` opens it above, for a
 * switcher with no room below it.
 *
 * **Switching is a page load** (`switchVault`), never state: every subscription, cache and preference
 * on the page belongs to the vault it was opened in, and starting again is the one way none of them
 * can be left behind. The list is asked for again whenever the menu opens — a vault opened from the
 * terminal is only seen by asking. **Nothing here removes a folder**: *Close vault* stops serving it
 * and *Remove from list* forgets it; the folder is the person's.
 *
 * Names grepped first: `dag-vault*` and `data-dag-vault*` were nobody's.
 */
export function VaultSwitcher({
  onSettings,
  menuSide = "down",
  housekeeping,
}: {
  onSettings(): void;
  menuSide?: "down" | "up";
  /** The menu's last rows, given the way to close it: the sidebar's housekeeping (#995). */
  housekeeping?(close: () => void): ReactNode;
}) {
  const all = useVaults();
  const home = useHome();
  const here = currentOf(all);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<"open" | "create" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const opening = useOpening();
  const wrap = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    void loadVaults();
    const down = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [open]);

  useEffect(() => {
    if (open && !asking)
      menu.current?.querySelector<HTMLElement>("[role=menuitemradio][aria-checked=true],[role=menuitem]")?.focus();
  }, [open, asking]);

  function close() {
    setOpen(false);
    setAsking(null);
    setProblem(null);
    opening.clear();
  }

  async function openFolder() {
    setProblem(null);
    opening.clear();
    const picked = await pickFolder();
    if (picked === undefined) return setAsking("open");
    if (picked === null) return;
    opening.run(() => enterPath(picked));
  }

  async function closeThis() {
    setProblem(null);
    try {
      await closeVault(here.id);
      const next = (vaultsNow() ?? (await loadVaults()) ?? []).find((v) => v.open && v.id !== here.id);
      switchVault(next?.id ?? "");
    } catch (error) {
      setProblem(sayOf(error));
    }
  }

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      if (!open) return;
      e.preventDefault();
      e.stopPropagation();
      if (asking) setAsking(null);
      else {
        close();
        button.current?.focus();
      }
      return;
    }
    if (!open || asking || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLElement>("[role=menuitem],[role=menuitemradio]:not(:disabled)") ?? [],
    );
    const i = items.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <div className="dag-vault" ref={wrap} onKeyDown={onKey}>
      {/* The switcher is a picker's trigger, drawn as the vault it names, not a button with words on
          it; the menu's own rows below are menu items (`dag-more__item`), moved by the arrow keys. */}
      <button
        ref={button}
        type="button"
        className="dag-vault__button"
        data-dag-vault-switcher={here.id}
        aria-haspopup="menu"
        aria-expanded={open}
        title={here.path ? `Vault: ${here.name} (${here.path})` : `Vault: ${here.name}`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Mark id={here.id} name={here.name} />
        <span className="dag-vault__name" data-dag-vault-current="">
          {here.name}
        </span>
        <ChevronsUpDown size={14} strokeWidth={2} aria-hidden="true" className="dag-vault__chev" />
      </button>

      {open ? (
        <div
          ref={menu}
          className="dag-sidebar__menu dag-vault__menu"
          role="menu"
          aria-label="Vaults"
          data-dag-vault-menu=""
          data-side={menuSide}
        >
          <p className="dag-sidebar__menu-who" aria-hidden="true">
            Vaults
          </p>
          {(all ?? [here]).map((v: Vault) => (
            <div key={v.id} className="dag-vault__line" role="none">
              <VaultRow
                vault={v}
                home={home}
                menu
                current={v.id === here.id}
                onPick={() => {
                  if (v.id === here.id) return close();
                  setProblem(null);
                  opening.run(() => enterVault(v));
                }}
              />
              {!v.open ? (
                <IconButton
                  role="menuitem"
                  className="dag-vault__forget"
                  data-dag-vault-forget={v.id}
                  aria-label={`Remove ${v.name} from the list`}
                  tip="Remove from the list"
                  onClick={() => void closeVault(v.id, true).catch((error) => setProblem(sayOf(error)))}
                >
                  <X {...ICON} aria-hidden="true" />
                </IconButton>
              ) : null}
            </div>
          ))}
          <hr className="dag-vault__rule" />
          {asking === "open" ? (
            <OpenFolderForm onCancel={() => setAsking(null)} />
          ) : (
            <button
              type="button"
              role="menuitem"
              className="dag-more__item"
              data-dag-vault-open=""
              onClick={() => void openFolder()}
            >
              <FolderOpen {...ICON} aria-hidden="true" />
              <span>Open folder…</span>
            </button>
          )}
          {asking === "create" ? (
            <CreateVaultForm onCancel={() => setAsking(null)} />
          ) : (
            <button
              type="button"
              role="menuitem"
              className="dag-more__item"
              data-dag-vault-create=""
              onClick={() => setAsking("create")}
            >
              <FolderPlus {...ICON} aria-hidden="true" />
              <span>Create vault…</span>
            </button>
          )}
          <hr className="dag-vault__rule" />
          <button
            type="button"
            role="menuitem"
            className="dag-more__item"
            data-dag-vault-close=""
            onClick={() => void closeThis()}
          >
            <Power {...ICON} aria-hidden="true" />
            <span>Close vault “{here.name}”</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="dag-more__item"
            data-dag-vault-settings=""
            onClick={() => {
              close();
              onSettings();
            }}
          >
            <Settings2 {...ICON} aria-hidden="true" />
            <span>Vault settings…</span>
          </button>
          {housekeeping ? (
            <>
              <hr className="dag-vault__rule" />
              {housekeeping(() => {
                close();
                button.current?.focus();
              })}
            </>
          ) : null}
          {opening.refused}
          {problem ? <VaultProblem text={problem} /> : null}
        </div>
      ) : null}
    </div>
  );
}
