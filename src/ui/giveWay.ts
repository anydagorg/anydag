/**
 * What gives way when the window narrows (#671, decision 3.4): **the page has a floor of 560px**.
 *
 * The window is the sidebar, the page and the side panel, side by side. When it cannot give the page
 * its floor, the regions give way in a fixed order and come back in the reverse order when there is
 * room again:
 *
 * 1. **the sidebar steps aside** — it is still the person's to show, from its toggle or a hover, over
 *    the page — under 1192px at the working sizes (272 + 560 + 360) while the panel is open;
 * 2. **then the side panel becomes a drawer** over the page, under 920px (560 + 360);
 * 3. **last, under 720px, both are sheets** over the whole window, the tabs fold into the title and a
 *    count, and the controls grow to 44px (the stylesheet's `(max-width: 719px)`, as before).
 *
 * The thresholds are not constants: they come from the floor and **the regions' own widths as they
 * are drawn**, so a sidebar or a panel somebody dragged wider moves them, and is honoured.
 *
 * Pure arithmetic with no window in it, so the rule is tested by sweeping every width
 * (`test/give-way.test.ts`); `Shell` hands it the window's width and only reads the answer. Stepping
 * aside is **not** the person closing anything: the sidebar's `dag:sidebar` and the panel's tenant are
 * left as they were, which is why each comes back by itself when the window widens.
 */

/** The narrowest the page is ever drawn beside a docked region. */
export const PAGE_FLOOR = 560;

/** Under this the window is a phone: no region docks, and each is a sheet over the whole window. */
export const PHONE_UNDER = 720;

/** `.dag-sidebar`'s floor for a width the person never chose (`--sidebar-cap`'s `max(232px, …)`). */
const SIDEBAR_CAP_FLOOR = 232;

/** What is asked of the window, as the shell knows it at one render. */
export interface Asked {
  /** The window's width, in CSS pixels. */
  windowW: number;
  /** The person keeps the sidebar docked (`dag:sidebar`): not put away. */
  sidebar: boolean;
  /** The sidebar's width as somebody set it (`dag:sidebar-w`), before the window caps it. */
  sidebarW: number;
  /** That width is one somebody dragged, not the default, so it may take up to half the window. */
  sidebarSized: boolean;
  /** A tenant holds the side panel (`ui/sidePanelRule.ts`). */
  panel: boolean;
  /** The side panel's width (`ui/sidePanelWidth.ts`), before the window caps it. */
  panelW: number;
}

/**
 * Where the sidebar is: beside the page; **aside**, wanted but stepped aside for the page (or a phone,
 * where it never docks) and shown over the page on request; or away, put away by the person.
 */
type SidebarAt = "docked" | "aside" | "away";

/** Where the side panel is: beside the page, a drawer over it, a sheet over the window, or shut. */
export type PanelAt = "docked" | "drawer" | "sheet" | "shut";

export interface Room {
  /** Under 720px: everything is a sheet, and the controls are a finger's. */
  phone: boolean;
  sidebar: SidebarAt;
  panel: PanelAt;
  /** How wide the page is drawn: what the docked regions leave of the window. */
  page: number;
  /** The sidebar's width as drawn when it docks, and the panel's: what the steps were measured with. */
  sidebarW: number;
  panelW: number;
}

/**
 * How wide the docked sidebar is drawn on a window this wide — `.dag-sidebar`'s
 * `min(var(--sidebar-w), var(--sidebar-cap))`, in arithmetic: the default gives way to a quarter of
 * the window and never under 232px; a width somebody dragged is theirs up to half the window.
 */
export function sidebarDrawn(width: number, sized: boolean, windowW: number): number {
  return Math.min(width, Math.max(SIDEBAR_CAP_FLOOR, windowW * (sized ? 0.5 : 0.25)));
}

/** How wide the side panel is drawn on a window this wide — `.dag-sidepanel`'s `max-width: 50vw`. */
export function panelDrawn(width: number, windowW: number): number {
  return Math.min(width, windowW / 2);
}

/** The answer: which regions dock, which give way, and how wide that leaves the page. */
export function giveWay(asked: Asked): Room {
  const w = asked.windowW;
  const sidebarW = sidebarDrawn(asked.sidebarW, asked.sidebarSized, w);
  const panelW = panelDrawn(asked.panelW, w);
  const room = (sidebar: SidebarAt, panel: PanelAt): Room => ({
    phone: w < PHONE_UNDER,
    sidebar,
    panel,
    page: w - (sidebar === "docked" ? sidebarW : 0) - (panel === "docked" ? panelW : 0),
    sidebarW,
    panelW,
  });
  const wanted: SidebarAt = asked.sidebar ? "docked" : "away";
  const open: PanelAt = asked.panel ? "docked" : "shut";

  if (w < PHONE_UNDER) return room(asked.sidebar ? "aside" : "away", asked.panel ? "sheet" : "shut");
  /* Everything that was asked for, docked, when the page keeps its floor beside it. */
  const all = room(wanted, open);
  if (all.page >= PAGE_FLOOR) return all;
  /* First the sidebar steps aside. */
  const aside = room(asked.sidebar ? "aside" : "away", open);
  if (aside.page >= PAGE_FLOOR) return aside;
  /* Then the panel becomes a drawer over the page, which then has the whole window. */
  return room(asked.sidebar ? "aside" : "away", "drawer");
}

/**
 * The widest a drag may make one docked region while the other takes `beside`: the page keeps its
 * floor, so letting go of a grip never makes something step aside. Never under `min`, the region's
 * own narrowest, which a docked region already has room for.
 */
export function dragRoom(windowW: number, beside: number, min: number): number {
  return Math.max(min, Math.floor(windowW - PAGE_FLOOR - beside));
}
