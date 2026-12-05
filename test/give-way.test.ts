import { describe, expect, it } from "vitest";

import { PAGE_FLOOR, PHONE_UNDER, dragRoom, giveWay, panelDrawn, sidebarDrawn, type Asked } from "@/ui/giveWay";

/**
 * What gives way when the window narrows (#671, decision 3.4), held as arithmetic with no browser:
 * the page keeps 560px or the whole window, at every width from 320 to 1920px and with every
 * combination of sidebar and side panel, and the regions step aside in one order.
 */

const at = (windowW: number, over: Partial<Asked> = {}) =>
  giveWay({ windowW, sidebar: true, sidebarW: 272, sidebarSized: false, panel: true, panelW: 360, ...over });

/** Every width the shell is asked about, and the widths a person can drag each region to. */
const WIDTHS = Array.from({ length: 1920 - 320 + 1 }, (_, i) => 320 + i);
const SIDEBARS = [
  { sidebarW: 272, sidebarSized: false },
  { sidebarW: 200, sidebarSized: true },
  { sidebarW: 400, sidebarSized: true },
  { sidebarW: 640, sidebarSized: true },
];
const PANELS = [320, 360, 500, 720];

function* everything(): Generator<Asked> {
  for (const windowW of WIDTHS)
    for (const sidebar of [false, true])
      for (const panel of [false, true])
        for (const s of SIDEBARS) for (const panelW of PANELS) yield { windowW, sidebar, panel, panelW, ...s };
}

describe("the page is protected", () => {
  it("keeps 560px or the window's whole width, at every width and every combination", () => {
    let checked = 0;
    for (const asked of everything()) {
      const room = giveWay(asked);
      const ok = room.page >= PAGE_FLOOR || room.page === asked.windowW;
      if (!ok) throw new Error(`${JSON.stringify(asked)} leaves the page ${room.page}px`);
      checked += 1;
    }
    expect(checked).toBe(WIDTHS.length * 2 * 2 * SIDEBARS.length * PANELS.length);
  });

  it("closes nothing: what was asked for is drawn somewhere, and what was not is not", () => {
    for (const asked of everything()) {
      const room = giveWay(asked);
      expect(room.sidebar === "away").toBe(!asked.sidebar);
      expect(room.panel === "shut").toBe(!asked.panel);
    }
  });

  it("gives way in one order: the sidebar, then the panel; and under 720px both are sheets", () => {
    for (const asked of everything()) {
      const room = giveWay(asked);
      expect(room.phone).toBe(asked.windowW < PHONE_UNDER);
      if (room.phone) {
        expect(room.sidebar).not.toBe("docked");
        expect(room.panel === "sheet" || room.panel === "shut").toBe(true);
        continue;
      }
      expect(room.panel).not.toBe("sheet");
      /* A drawer only once the sidebar has stepped aside. */
      if (room.panel === "drawer") expect(room.sidebar).not.toBe("docked");
      /* Nothing gives way that did not have to: had it stayed, the page would be under its floor. */
      if (asked.sidebar && room.sidebar === "aside" && room.panel !== "drawer") {
        expect(room.page - room.sidebarW).toBeLessThan(PAGE_FLOOR);
      }
      if (room.panel === "drawer") expect(asked.windowW - room.panelW).toBeLessThan(PAGE_FLOOR);
    }
  });

  it("comes back as the window widens: a step taken at one width is never taken at a wider one", () => {
    const rank = { docked: 0, aside: 1, away: 1, drawer: 1, sheet: 2, shut: 0 } as const;
    for (const sidebar of [false, true])
      for (const panel of [false, true])
        for (const s of SIDEBARS)
          for (const panelW of PANELS) {
            let was = giveWay({ windowW: 320, sidebar, panel, panelW, ...s });
            for (const windowW of WIDTHS.slice(1)) {
              const now = giveWay({ windowW, sidebar, panel, panelW, ...s });
              expect(rank[now.sidebar]).toBeLessThanOrEqual(rank[was.sidebar]);
              expect(rank[now.panel]).toBeLessThanOrEqual(rank[was.panel]);
              was = now;
            }
          }
  });

  it("draws the design's figures: 808 at 1440, 568 at 1200, 664 with the sidebar aside at 1024, a drawer at 800, sheets at 390", () => {
    expect(at(1440)).toMatchObject({ sidebar: "docked", panel: "docked", page: 808 });
    expect(at(1200)).toMatchObject({ sidebar: "docked", panel: "docked", page: 568 });
    expect(at(1024)).toMatchObject({ sidebar: "aside", panel: "docked", page: 664 });
    expect(at(800)).toMatchObject({ sidebar: "aside", panel: "drawer", page: 800 });
    expect(at(390)).toMatchObject({ phone: true, sidebar: "aside", panel: "sheet", page: 390 });
  });

  it("steps at 1192 and 920 at the working sizes, and at 720 for the phone", () => {
    expect(at(1192).sidebar).toBe("docked");
    expect(at(1191).sidebar).toBe("aside");
    expect(at(920, { sidebar: false }).panel).toBe("docked");
    expect(at(919, { sidebar: false }).panel).toBe("drawer");
    expect(at(920).panel).toBe("docked");
    expect(at(919).panel).toBe("drawer");
    expect(at(720).phone).toBe(false);
    expect(at(719).phone).toBe(true);
    /* The sidebar alone, at a quarter of the window and never under 232px, docks while that leaves
       560: at 929px it is 232.25 wide, as the stylesheet draws it, and it steps aside under 792. */
    expect(at(929, { panel: false })).toMatchObject({ sidebar: "docked", page: 696.75 });
    expect(at(792, { panel: false }).sidebar).toBe("docked");
    expect(at(791, { panel: false }).sidebar).toBe("aside");
  });

  it("honours a region somebody dragged wider: the steps move with its width", () => {
    /* 400 + 360 + 560 = 1320. */
    expect(at(1320, { sidebarW: 400, sidebarSized: true }).sidebar).toBe("docked");
    expect(at(1319, { sidebarW: 400, sidebarSized: true }).sidebar).toBe("aside");
    /* 500 + 560 = 1060. */
    expect(at(1060, { sidebar: false, panelW: 500 }).panel).toBe("docked");
    expect(at(1059, { sidebar: false, panelW: 500 }).panel).toBe("drawer");
  });

  it("measures each region as the stylesheet draws it", () => {
    expect(sidebarDrawn(272, false, 1440)).toBe(272);
    expect(sidebarDrawn(272, false, 1024)).toBe(256);
    expect(sidebarDrawn(272, false, 800)).toBe(232);
    expect(sidebarDrawn(600, true, 1000)).toBe(500);
    expect(panelDrawn(720, 1000)).toBe(500);
    expect(panelDrawn(360, 1000)).toBe(360);
  });

  it("stops a drag where the page keeps its floor beside the other region", () => {
    expect(dragRoom(1440, 360, 200)).toBe(520);
    expect(dragRoom(926, 0, 200)).toBe(366);
    /* Never under the region's own narrowest. */
    expect(dragRoom(700, 0, 200)).toBe(200);
  });
});
