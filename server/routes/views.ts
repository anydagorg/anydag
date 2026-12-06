/**
 * The kept view routes (#731). `GET /__board/views` is the vault's kept views; `GET
 * /__board/views/tasks` is one view's tasks, read with the page's own rules (`drawnGroups`,
 * `src/note/keptview.ts`) against today in the vault's zone. The three writes are `/keep`, `/rename`
 * and `/remove`, **each under the `base` the views were read with** (`writeViews`): a stale one is a
 * 409 with the file as it is, and nothing is written. See *Kept views* in
 * `docs/architecture/tasks-projects-calendar.md`.
 */

import type { Hono } from "hono";

import {
  drawnGroups,
  findView,
  missingProject,
  projectNamesFor,
  putView,
  renameViewIn,
  viewAt,
  viewCalled,
  viewFields,
  type KeptView,
  type ViewTaskRow,
} from "../../src/note/keptview";
import { folderOf, memberOf, projectNames } from "../../src/note/project";
import type { Task } from "../../src/note/task";
import type { Session } from "../context";
import { bodyAs, err } from "../http";
import { mint } from "../ids";
import { KeepViewBody, RemoveViewBody, RenameViewBody } from "../schema/views";
import { Unreadable } from "../tags";
import { readViews, writeViews } from "../views";
import { byKind, type Tree } from "../vault";
import { planNow } from "./week";

/** A view as the wire says it: its fields as the file holds them. */
const sent = ({ id, name, view }: KeptView) => ({ id, name, view: viewFields(view) });

const listed = (s: Session) => {
  const got = readViews(s.vault);
  return { ...got, views: got.views.map(sent) };
};

/** Change the views under `base`, say so on the change feed, and answer `id` as it is — or as it was. */
function changed(s: Session, base: string, edit: (raw: Record<string, unknown>) => KeptView) {
  let view: KeptView | undefined;
  try {
    const wrote = writeViews(s.vault, base, (raw) => {
      const before = JSON.stringify(raw);
      view = edit(raw);
      return JSON.stringify(raw) !== before;
    });
    if (wrote) s.vault.emit({ type: "views" });
  } catch (e) {
    if (e instanceof Unreadable) throw err(409, e.message);
    throw e;
  }
  return { view: sent(view!), ...listed(s) };
}

const none = (ref: string) => err(404, `no kept view \`${ref}\``);

function there(raw: Record<string, unknown>, id: string): KeptView {
  const view = viewAt(raw, id);
  if (!view) throw none(id);
  return view;
}

function free(raw: Record<string, unknown>, name: string, id: string): void {
  if (viewCalled(raw, name, id)) throw err(409, `a view is already called \`${name}\``, { code: "view-name-taken" });
}

type Row = ViewTaskRow & { task: Task; tags: readonly string[] };

/** The vault's tasks as a view reads them. */
function rowsOf(tree: Tree, owners: ReadonlyMap<string, readonly string[]>): Row[] {
  const notes = new Set(byKind(tree).note);
  const leaf = (name: string) => name.slice(name.lastIndexOf("/") + 1);
  return Object.entries(tree.tasks)
    .filter(([name]) => notes.has(name))
    .map(([name, task]) => {
      const owner = memberOf(tree.joins[name], owners);
      return {
        name,
        task,
        title: tree.titles[name] ?? leaf(name),
        folder: folderOf(name),
        tags: tree.tags[name] ?? [],
        project: owner && tree.projects[owner] ? { name: owner, title: tree.titles[owner] ?? leaf(owner) } : undefined,
      };
    });
}

export function viewRoutes(app: Hono, s: Session): void {
  app.get("/__board/views", (c) => c.json(listed(s)));

  app.get("/__board/views/tasks", async (c) => {
    const ref = c.req.query("view") ?? "";
    if (!ref) throw err(400, "expected `view`: a kept view's id or name");
    const view = findView(readViews(s.vault).views, ref);
    if (!view) throw none(ref);
    const tree = await s.vault.tree();
    const owners = projectNames(tree.projects, tree.titles);
    const project = projectNamesFor(view.view.filters.project, owners);
    const { today } = planNow(s);
    const groups = drawnGroups({ ...view.view, filters: { ...view.view.filters, project } }, rowsOf(tree, owners), today);
    return c.json({
      view: sent(view),
      today,
      tasks: groups.flatMap((g) =>
        g.rows.map((r) => ({
          name: r.name,
          title: r.title,
          group: { key: g.key, label: g.label },
          task: r.task,
          project: r.project ?? null,
          tags: r.tags,
        })),
      ),
      missingProjects: project.flatMap((p) => missingProject(p) ?? []),
    });
  });

  app.post("/__board/views/keep", async (c) => {
    const body = await bodyAs(c, KeepViewBody);
    const asked = typeof body.id === "string" && body.id ? body.id : null;
    return c.json(
      changed(s, body.base, (raw) => {
        const was = asked ? viewAt(raw, asked) : undefined;
        if (asked && !was && (body.restore !== true || Object.hasOwn(raw, asked))) throw none(asked);
        const id = asked ?? mint((x) => Object.hasOwn(raw, x));
        const name = body.name ?? was?.name;
        if (!name) throw err(400, "expected `name`: what the view is called");
        free(raw, name, id);
        putView(raw, id, name, body.view);
        return there(raw, id);
      }),
    );
  });

  app.post("/__board/views/rename", async (c) => {
    const { base, id, name } = await bodyAs(c, RenameViewBody);
    return c.json(
      changed(s, base, (raw) => {
        there(raw, id);
        free(raw, name, id);
        renameViewIn(raw, id, name);
        return there(raw, id);
      }),
    );
  });

  app.post("/__board/views/remove", async (c) => {
    const { base, id } = await bodyAs(c, RemoveViewBody);
    return c.json(
      changed(s, base, (raw) => {
        const view = there(raw, id);
        delete raw[id];
        return view;
      }),
    );
  });
}
