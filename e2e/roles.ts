import { expect, type Locator, type Page } from "@playwright/test";

/**
 * What the colour specs read a surface against (`task-colours.spec.ts`, `calendar-colours.spec.ts`):
 * a theme's own `--dag-color-*` as the page computes it, so a surface is compared with its role and
 * not with a value, and the same assertions hold in all four themes.
 */

export const THEMES = ["paper", "paper-dark", "neutral", "neutral-dark"] as const;

/** A theme token as the page computes it. */
export async function token(page: Page, name: string): Promise<string> {
  return page.evaluate((variable) => {
    const probe = document.createElement("span");
    probe.style.color = `var(--dag-color-${variable})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, name);
}

export const css = (at: Locator, property: string): Promise<string> =>
  at.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);

/** Every element the locator finds reads `role` for `property`. */
export async function wears(page: Page, at: Locator, property: string, role: string): Promise<void> {
  await expect(at.first()).toBeVisible();
  const want = await token(page, role);
  for (const el of await at.all()) await expect.poll(() => css(el, property), { message: `${property} is ${role}` }).toBe(want);
}

export const heavy = async (at: Locator) => expect(Number(await css(at, "font-weight"))).toBeGreaterThanOrEqual(600);

/**
 * Which hued roles are drawn anywhere under `root`: a word's colour, a fill, a border that has a
 * width, a mark's paint. The one strong button of a page is left out, and a tag's dot, which is the
 * tag's own colour (DESIGN.md), and a task's state mark and priority bars, whose roles are their own
 * (#1152) and some theme's equal a status colour (`marksWear` and `barsWear` hold those). In the two Neutrals the accent is ink, so only the two Papers can tell
 * an accent from a word.
 */
export async function huesUnder(page: Page, root: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const roles = ["accent", "accentSoft", "danger", "dangerText", "warning", "warningText", "success", "successText"];
    const probe = document.createElement("span");
    document.body.append(probe);
    const value = new Map<string, string>();
    for (const role of roles) {
      probe.style.color = `var(--dag-color-${role})`;
      value.set(getComputedStyle(probe).color, role);
    }
    probe.remove();
    const drawn = (el: Element) =>
      !el.closest(".dag-tag__dot, .dag-button--primary, .dag-task-glyph, .dag-task-priority") &&
      el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== "hidden";
    const paintsOf = (el: Element): string[] => {
      const s = getComputedStyle(el);
      const paints = [s.backgroundColor];
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) paints.push(s.color);
      for (const side of ["Top", "Bottom", "Left"] as const)
        if (parseFloat(s[`border${side}Width`])) paints.push(s[`border${side}Color`]);
      if (el instanceof SVGGraphicsElement) paints.push(s.fill, s.stroke);
      return paints;
    };
    const named = (el: Element) =>
      `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""} ${el.textContent?.trim().slice(0, 30)}`;
    const found = [...document.querySelectorAll(`${selector}, ${selector} *`)]
      .filter(drawn)
      .flatMap((el) => paintsOf(el).flatMap((paint) => (value.has(paint) ? [`${value.get(paint)}: ${named(el)}`] : [])));
    return [...new Set(found)];
  }, root);
}

/** The hue each state's mark reads (#1152): the theme's own role, as `DESIGN.md`'s *The task screens* names it. */
export const STATE_ROLE: Record<string, string> = {
  inbox: "stateInbox",
  backlog: "stateBacklog",
  todo: "stateTodo",
  "in-progress": "stateInProgress",
  "in-review": "stateInReview",
  done: "stateDone",
  cancelled: "stateCancelled",
};

/** Every state mark under `at` reads its own state's role, so a hue is told by the state and nothing else. */
export async function marksWear(page: Page, at: Locator): Promise<void> {
  await expect(at.first()).toBeVisible();
  for (const mark of await at.all()) {
    const state = (await mark.getAttribute("data-status")) ?? "";
    const role = STATE_ROLE[state];
    expect(role, `a mark with the state ${state}`).toBeTruthy();
    const want = await token(page, role);
    await expect.poll(() => css(mark, "color"), { message: `a ${state} mark is ${role}` }).toBe(want);
  }
}

/** The bars a priority fills read its role: Urgent and High their hues, Medium and Low `slate`. */
export async function barsWear(page: Page, at: Locator): Promise<void> {
  await expect(at.first()).toBeVisible();
  const roles: Record<string, string> = { urgent: "priorityUrgent", high: "priorityHigh", medium: "slate", low: "slate" };
  for (const mark of await at.all()) {
    const priority = (await mark.getAttribute("data-priority")) ?? "";
    const role = roles[priority];
    if (!role) continue;
    const want = await token(page, role);
    const filled = mark.locator("rect[data-on]");
    for (const bar of await filled.all())
      await expect.poll(() => css(bar, "fill"), { message: `a ${priority} bar is ${role}` }).toBe(want);
  }
}
