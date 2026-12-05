/**
 * The project routes (#719): read one with its progress and its tasks, change its lines, make one,
 * and rename one — which rewrites the `project:` line in each of its tasks. See *Projects* in
 * `docs/architecture/tasks-projects-calendar.md`, and `server/projects.ts` for the rules they share
 * with `/__board/retitle` and `/__board/rename`.
 */

import type { Hono } from "hono";

import { projectOf, projectText, withProject, type ProjectChange } from "../../src/note/project";
import { titleStem } from "../../src/note/task";
import { titleOf } from "../../src/refs/extract";
import type { Session } from "../context";
import { bodyAs, err, mustRead, recompute } from "../http";
import { leafOf } from "../names";
import { findProject, keepingMembers, projectAnswer, projectName, refuseClash } from "../projects";
import { relinking } from "../relink";
import { NewProjectBody, ProjectBody, RenameProjectBody } from "../schema/projects";
import { Refused } from "../vault";
import { retitleText, titled } from "./docs";

const str = (v: unknown): string => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));

/**
 * What a `POST /__board/project` body asks, each field read already (`ProjectBody`): one left out is
 * not in it. A state given to a plain note makes it a project, as a state makes a note a task; a
 * project made a note again loses its `kind:` line and nothing else.
 */
function changeOf(body: Record<string, unknown>): ProjectChange {
  const change: ProjectChange = {};
  for (const key of ["kind", "state", "target", "milestones"] as const)
    if (key in body) (change as Record<string, unknown>)[key] = body[key] ?? null;
  if (!Object.keys(change).length) throw err(400, "expected `kind`, `state`, `target` or `milestones`");
  if (change.state && !("kind" in change)) change.kind = "project";
  if (change.kind === null) for (const k of ["state", "target", "milestones"] as const) delete change[k];
  return change;
}

export function projectRoutes(app: Hono, s: Session): void {
  app.get("/__board/project", async (c) => {
    const asked = c.req.query("name") ?? "";
    const tree = await s.vault.tree();
    const name = findProject(tree, asked);
    if (!name) throw err(404, `no project \`${asked}\`: name its note or what it is called`);
    return c.json(projectAnswer(tree, name));
  });

  app.post("/__board/project", async (c) => {
    const body = await bodyAs(c, ProjectBody);
    const name = str(body.name);
    const change = changeOf(body);
    const tree = await s.vault.tree();
    /* A note becoming a project takes a name no other project has. */
    if (change.kind === "project" && !tree.projects[name]) {
      const was = await mustRead(s.vault, name, "note");
      refuseClash(tree, titleOf(was.text) ?? leafOf(name), name);
    }
    const text = await recompute(
      s.vault,
      name,
      "note",
      (t) => {
        if (!projectOf(t) && !change.kind && Object.values(change).some((v) => v !== null))
          throw err(400, `\`${name}\` is not a project: send \`kind: "project"\` or a \`state\` as well`);
        return withProject(t, change);
      },
      "the project",
    );
    return c.json({ name, project: projectOf(text) ?? null });
  });

  app.post("/__board/project/create", async (c) => {
    const body = await bodyAs(c, NewProjectBody);
    const title = body.title;
    const tree = await s.vault.tree();
    refuseClash(tree, title);
    const change: Omit<ProjectChange, "kind"> = {};
    for (const key of ["state", "target", "milestones"] as const)
      if (key in body && body[key] !== null) (change as Record<string, unknown>)[key] = body[key];
    const folder = typeof body.folder === "string" ? body.folder.replace(/^\/+|\/+$/g, "") : s.vault.tasksFolder();
    const stem = titleStem(title) || "project";
    const asked = titled(folder ? `${folder}/${stem}` : stem, projectText(title, change, str(body.goal)));
    const made = await s.vault.create(asked.name, "note", asked.text).catch((e: unknown) => {
      throw e instanceof Refused ? err(400, e.message) : e;
    });
    const { text } = await mustRead(s.vault, made, "note");
    return c.json({ name: made, id: await s.vault.peekId(made, "note"), project: projectOf(text)! });
  });

  app.post("/__board/project/rename", async (c) => {
    const body = await bodyAs(c, RenameProjectBody);
    const tree = await s.vault.tree();
    const name = findProject(tree, str(body.name));
    if (!name) throw err(404, `no project \`${str(body.name)}\`: name its note or what it is called`);
    const to = body.to;
    const from = projectName(tree, name);
    if (from !== to) refuseClash(tree, to, name);
    /* The title, and the file with it when the file is called it — the page's own retitle. */
    const { result, rejoined } = await keepingMembers(s, name, async () => {
      const got = await relinking(s, () => retitleText(s, name, "note", to, true));
      return got.result;
    });
    return c.json({ name: result.name, title: to, rejoined: rejoined ?? { from, to, files: [], missed: [] } });
  });
}
