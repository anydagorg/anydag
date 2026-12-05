/**
 * A task's week and day (#720): `POST /__board/task/plan` sets and clears them, `GET /__board/week`
 * lists a week. The rules are `src/note/plan.ts`'s and `src/note/week.ts`'s, the page's own; this
 * reads the two things only the server knows here — the vault's time zone (`zoneOf`, *The time
 * zone*) for today, and the person's *Weeks start on* out of the app's preferences. A change of week,
 * and of a state sent with it, writes its line in the task's log (#717, `src/note/tasklog.ts`).
 */

import type { Hono } from "hono";

import { planChangeFor, todayIn, weekTasks, type PlanNow } from "../../src/note/plan";
import { withTask } from "../../src/note/task";
import { inTemplates } from "../../src/note/template";
import { weekDays, weekHolding, weekOf, weekStartOf } from "../../src/note/week";
import type { Session } from "../context";
import { bodyAs, err } from "../http";
import { PlanBody } from "../schema/week";
import { taskWrite, zoneOf } from "./docs";
import { readPrefs } from "./prefs";

/** `dag:week-start` (`src/settings/prefs.ts`): the person's, so the app's bundle, else the vault's. */
const WEEK_START = "dag:week-start";

/** Today in the vault's zone, and the day its weeks start on: what a plan is read against. */
export function planNow(s: Session, at: number = Date.now()): PlanNow {
  const raw = readPrefs(s, "app")?.[WEEK_START] ?? readPrefs(s, "vault")?.[WEEK_START];
  return { today: todayIn(zoneOf(s), at), weekStart: weekStartOf(raw) };
}

export function weekRoutes(app: Hono, s: Session): void {
  app.post("/__board/task/plan", async (c) => {
    const body = await bodyAs(c, PlanBody);
    const name = typeof body.name === "string" ? body.name : "";
    if (!name) throw err(400, "expected `name`");
    if (!("week" in body) && !("day" in body)) throw err(400, "expected `week` or `day`");
    const asked = {
      ...("week" in body ? { week: body.week ?? null } : {}),
      ...("day" in body ? { day: body.day ?? null } : {}),
    };
    const { weekStart } = planNow(s);
    return c.json(
      await taskWrite(s, name, (t, was) => {
        if (!was) throw err(400, `\`${name}\` is not a task: give it a state first`);
        try {
          /* A state sent with them is written with them: one write, and one answer in the log (#726). */
          return withTask(t, { ...planChangeFor(was, asked, weekStart), ...(body.state ? { state: body.state } : {}) });
        } catch (e) {
          throw err(400, (e as Error).message);
        }
      }),
    );
  });

  app.get("/__board/week", async (c) => {
    const now = planNow(s);
    const thisWeek = weekHolding(now.today, now.weekStart);
    const raw = c.req.query("week");
    const week = raw === undefined || raw === "" ? thisWeek : weekOf(raw);
    if (!week) throw err(400, `\`${raw}\` is not a week: write it like 2026-W49`);
    const tree = await s.vault.tree();
    const templates = s.vault.templatesFolder();
    const listed = weekTasks(tree.tasks, week, now, (name) => inTemplates(name, templates));
    return c.json({
      week,
      ...weekDays(week, now.weekStart),
      thisWeek,
      today: now.today,
      weekStart: now.weekStart,
      tasks: listed.map(({ name, task, plan }) => ({
        name,
        title: tree.titles[name] ?? name.slice(name.lastIndexOf("/") + 1),
        task,
        plan,
      })),
    });
  });
}
