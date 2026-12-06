import { ArrowLeft, ArrowRight, Plus, PanelRight, Sparkles } from "lucide-react";
import { useMemo, useState, type ComponentProps } from "react";

import { toggleAssistant, usePanel } from "@/assistant/panelState";
import { useAi } from "@/settings/useAi";
import type { Kinds } from "@/ui/filter";
import { useViewsOfPlaces } from "@/ui/keptStore";
import { chordName } from "@/ui/appKeys";
import { Button, IconButton } from "@/ui/controls";
import { useDetails } from "@/ui/details";
import { useHistoryControls, historyChords } from "@/ui/history";
import { useSidebar } from "@/ui/Shell";
import { TasksMenu, under, type MenuRow } from "@/ui/TasksMenu";
import { Tooltip } from "@/ui/Tooltip";

import { DocTabs, TabMark } from "./DocTabs";
import { tabLabel } from "./model";

type Props = Omit<ComponentProps<typeof DocTabs>, "kinds"> & Kinds;

const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * The window row: the first of the two rows above every page (#667, decisions 3.0 and 3.2).
 *
 * **It holds only the window's things**, always in this order: Back and Forward, the tabs, then at
 * its end the two side-panel buttons, *Details* and *Assistant*, which never move. What belongs to
 * the page — where it is, its views, its actions — is the page header under it (`Toolbar`).
 * It is drawn on every page at any number of tabs, so nothing moves when a second tab opens, and it
 * is 40px (`ui.row.bar`), as the header is.
 *
 * **It is the desktop app's title bar on macOS** (`desktop.md`): with the sidebar away it is the
 * window's top-left corner, keeps the sidebar toggle's slot and the traffic lights' room
 * (`--window-inset`), and the window is dragged by it — every control is cut out of the drag region.
 *
 * **Under 720px the tabs fold into the title of the tab in front and a count**: one button that
 * lists the tabs in a menu. The panel buttons drop their words and keep their marks.
 */
export function WindowRow({ tasks, projects, events, ...props }: Props) {
  const { tabs, active, titles, onSwitch, onNew } = props;
  /* What a file's tab is told by, the sidebar's own: the listing's tasks, projects and events (#862). */
  const kinds = useMemo<Kinds>(() => ({ tasks, projects, events }), [tasks, projects, events]);
  const sidebar = useSidebar();
  const away = sidebar ? !sidebar.docked : false;
  return (
    /* A landmark, as the tab strip was: the window's own navigation — its history, its documents, and
       the panels beside the page. */
    <nav className="dag-windowrow" aria-label="Window" data-dag-windowrow="" data-dag-windowrow-edge={away ? "" : undefined}>
      {/* The sidebar's toggle is drawn over the window's top-left corner; while the column is away
          this row is that corner, and keeps the toggle's place. */}
      {away ? <span className="dag-sidebar-toggle-slot" aria-hidden="true" /> : null}
      <History />
      <DocTabs {...props} kinds={kinds} />
      <TabsFold tabs={tabs} kinds={kinds} active={active} titles={titles} onSwitch={onSwitch} onNew={onNew} />
      <span className="dag-windowrow__room" />
      <div className="dag-windowrow__panels" role="group" aria-label="Side panels">
        <DetailsButton />
        <AssistantButton />
      </div>
    </nav>
  );
}

/* The documents this window visited, across its tabs. Disabled at either end, so the two arrows say
   where in the history the window is without a menu or a count. */
function History() {
  const history = useHistoryControls();
  const chords = historyChords();
  return (
    <div className="dag-windowrow__history" role="group" aria-label="History">
      <IconButton
        data-dag-history-back=""
        aria-label="Back"
        tip="Back: the document you were on before"
        shortcut={chords.back}
        disabled={!history.canBack}
        onClick={history.back}
      >
        <ArrowLeft {...ICON} aria-hidden="true" />
      </IconButton>
      <IconButton
        data-dag-history-forward=""
        aria-label="Forward"
        tip="Forward: the document you went back from"
        shortcut={chords.forward}
        disabled={!history.canForward}
        onClick={history.forward}
      >
        <ArrowRight {...ICON} aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/**
 * The tabs folded, under 720px: the tab in front's mark and title, and how many tabs there are ("3 tabs", never a bare "3 open", which beside
 * a page's title reads as a count of that page, #825). A press
 * lists them, the one in front ticked, with *New tab* under them. Above 720px it is not drawn
 * (`display: none`), and the strip is.
 */
function TabsFold({
  tabs,
  kinds,
  active,
  titles,
  onSwitch,
  onNew,
}: Pick<Props, "tabs" | "active" | "titles" | "onSwitch" | "onNew"> & { kinds: Kinds }) {
  const [at, setAt] = useState<{ x: number; y: number; from: HTMLElement } | null>(null);
  const views = useViewsOfPlaces(tabs.list.map((t) => t.place));
  const front = tabs.list.find((t) => t.id === active) ?? tabs.list[0];
  if (!front) return null;
  const label = tabLabel(front.place, titles, views);
  const count = tabs.list.length;
  /* What it counts, said: beside a page's title a bare "3 open" reads as a count of that page (#825). */
  const counted = `${count} ${count === 1 ? "tab" : "tabs"}`;
  const rows: MenuRow[] = [
    ...tabs.list.map(
      (t): MenuRow => ({
        key: t.id,
        label: tabLabel(t.place, titles, views),
        icon: <TabMark place={t.place} kinds={kinds} />,
        checked: t.id === active,
        data: { "data-dag-doctabs-fold-item": t.id },
        onPick: () => onSwitch(t.id),
      }),
    ),
    { kind: "rule", key: "rule" },
    {
      key: "new",
      label: "New tab",
      icon: <Plus size={14} strokeWidth={2} aria-hidden="true" />,
      data: { "data-dag-doctabs-fold-item": "new" },
      onPick: onNew,
    },
  ];
  return (
    <>
      <button
        type="button"
        className="dag-windowrow__fold"
        data-dag-doctabs-fold=""
        aria-haspopup="menu"
        aria-expanded={at !== null}
        aria-label={`${label}: ${counted}`}
        onClick={(e) => {
          const from = e.currentTarget;
          setAt(at ? null : { ...under(from), from });
        }}
      >
        <TabMark place={front.place} kinds={kinds} />
        <span className="dag-windowrow__fold-title">{label}</span>
        <span className="dag-windowrow__fold-count dag-voice-fact">{counted}</span>
      </button>
      {at ? (
        <TasksMenu
          at={at}
          label="Open documents"
          data={{ "data-dag-doctabs-fold-menu": "" }}
          rows={rows}
          onClose={() => {
            const back = at.from;
            setAt(null);
            if (back.isConnected) back.focus();
          }}
        />
      ) : null}
    </>
  );
}

/**
 * *Details*: the page in front's Details — a board's panel on the selected item, a task's properties —
 * in the side panel (`ui/SidePanel.tsx`, #669). Drawn on every page so it never moves, and refused,
 * with the reason as its tooltip, where there is nothing to open it on. Pressed while the Assistant
 * holds the side panel, it swaps the tenant (`ui/sidePanelRule.ts`); pressed while Details is open, it
 * closes the panel.
 */
function DetailsButton() {
  const details = useDetails();
  const why = details?.toggle ? undefined : (details?.why ?? "Nothing on this page has details yet");
  return (
    <Tooltip name={why ?? "Details"} shortcut={why ? undefined : chordName("details")}>
      <Button
        variant="quiet"
        size="sm"
        className="dag-windowrow__panel"
        data-dag-details-toggle=""
        {...details?.hook}
        aria-label="Details"
        aria-pressed={details?.open ?? false}
        disabled={!details?.toggle}
        onClick={details?.toggle}
      >
        <PanelRight {...ICON} aria-hidden="true" />
        <span className="dag-windowrow__word">Details</span>
      </Button>
    </Tooltip>
  );
}

/**
 * *Assistant*: the chat beside the page, the side panel's other tenant (#669): pressed while Details
 * is open it swaps the tenant, pressed while it is open it closes the panel. Not drawn when the
 * Assistant is switched off in Settings.
 */
function AssistantButton() {
  const { open } = usePanel();
  const on = useAi().assistant;
  if (!on) return null;
  return (
    <Tooltip name="Assistant" shortcut={chordName("assistant")}>
      <Button
        variant="quiet"
        size="sm"
        className="dag-windowrow__panel"
        data-dag-assistant-toggle=""
        aria-label="Assistant"
        aria-pressed={open}
        onClick={toggleAssistant}
      >
        <Sparkles {...ICON} aria-hidden="true" />
        <span className="dag-windowrow__word">Assistant</span>
      </Button>
    </Tooltip>
  );
}
