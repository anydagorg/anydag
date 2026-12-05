/**
 * What the design refresh's capture scripts share (#652): the three windows, a day counted from
 * today, and one picture of the running app. `01-audit/capture.js` and
 * `calendar/01-brief/capture.js` are the two that use it.
 */
import path from "node:path";

export const BASE = process.env.ANYDAG_URL ?? "http://127.0.0.1:3500";

export const WIDE = { width: 1440, height: 900 };
export const LAPTOP = { width: 1024, height: 700 };
export const PHONE = { width: 390, height: 844 };

/** Today, and days from it, as the frontmatter writes a day. */
export const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Returns `shot(name, options)`, one picture saved as `<out>/<name>.png`: a fresh context at
 * `size`, a query in `vaultId` (`home` unless it says otherwise), then `act` on the page.
 * `sidebar` false starts with the column put away, as the e2e suite does. `only` is the list of
 * names asked for, empty for all; `shots` collects the names taken.
 */
export function shooter({ browser, api, out, only, home, shots }) {
  return async function shot(name, { size = WIDE, query = "", vaultId = home, sidebar = true, logs = false, act } = {}) {
    if (only.length && !only.includes(name)) return;
    /* The window's tabs are kept in the app's home by vault, so each picture would open on the last
       one's: forgotten first, and a picture that is about the tabs opens its own. */
    await api.request.put(`/api/tabs?vault=${vaultId}`, { data: { tabs: null } });
    const ctx = await browser.newContext({ baseURL: BASE, viewport: size, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    /* The logs question is asked once per install; only the first-run picture is asked it. */
    const said = (route) => route.fulfill({ json: { consent: logs ? null : false, destination: logs ? "logs.anydag.com" : "" } });
    await page.route("**/api/telemetry", said);
    await page.route("**/api/telemetry?**", said);
    /* Preferences sync to the app's home, so a library left open by one picture would be open in the
       next: off, as `e2e/global-setup.ts` has it, and every picture starts from the defaults. */
    await page.addInitScript((away) => {
      localStorage.setItem("dag:sync", "off");
      if (away) localStorage.setItem("dag:sidebar", "0");
    }, !sidebar);
    try {
      await page.goto(`/?${query}${query ? "&" : ""}vault=${vaultId}`);
      await page.locator("html[data-theme]").waitFor({ timeout: 30_000 });
      await page.waitForTimeout(900);
      if (act) await act(page);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
      shots.push(name);
      console.log("ok  ", name);
    } catch (e) {
      console.log("FAIL", name, String(e).split("\n")[0]);
      await page.screenshot({ path: path.join(out, `${name}.FAILED.png`) }).catch(() => undefined);
    }
    await ctx.close();
  };
}
