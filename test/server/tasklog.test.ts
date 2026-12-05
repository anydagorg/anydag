/**
 * A task's log on the local server (#717, T2.3): the app's line on a change of state, owner and
 * project (its `project:` line, #719), `POST /__board/task/log` for a person's or an agent's, one line at the end of the file and
 * no other byte changed, two lines at the same moment both landing, and opening a vault writing none.
 */
import "./sqlite-shim";
import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { sha1 } from "../../server/vault";
import { withTask } from "../../src/note/task";
import { makeEnv, sweepTemps, write, type Env } from "./helpers";

let env: Env;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  env = makeEnv();
  app = createApp({ session: new Session(env.home, env.vault, "test"), token: "t", page: null });
});
afterEach(async () => {
  await env.cleanup();
  sweepTemps();
});

const headers = { "content-type": "application/json", "x-anydag-token": "t", host: "127.0.0.1" };
const url = (at: string) => `http://127.0.0.1${at}${at.includes("?") ? "&" : "?"}vault=${env.vault.id}`;
const post = (at: string, body: unknown) => app.request(url(at), { method: "POST", headers, body: JSON.stringify(body) });
const json = async (at: string, body: unknown) => {
  const res = await post(at, body);
  expect(res.status, await res.clone().text()).toBe(200);
  return res.json() as Promise<any>;
};

const file = (name: string) => path.join(env.root, `${name}.md`);
const bytes = (name: string) => fs.readFileSync(file(name), "utf8");
const STAMP = String.raw`\d{4}-\d{2}-\d{2} \d{2}:\d{2}`;
const TASK = "---\ntitle: Interview\nkind: task\nnumber: 3\nstate: todo\n---\nFive calls.\n\n- [ ] one\n";

/** Every file under the vault, with its bytes: what "writes nothing" is held to. */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = path.join(dir, e.name);
      if (e.isDirectory()) walk(at);
      else out[path.relative(root, at)] = fs.readFileSync(at, "base64");
    }
  };
  walk(root);
  return out;
}

describe("the app's line", () => {
  it("a change of state adds exactly one line at the end, and the rest of the file is the state's write", async () => {
    write(env.root, "Interview.md", TASK);
    await json("/__board/task", { name: "Interview", state: "in-progress" });
    const now = bytes("Interview");
    const changed = withTask(TASK, { state: "in-progress" });
    expect(now.startsWith(changed)).toBe(true);
    expect(now.slice(changed.length)).toMatch(new RegExp(`^\\n## Log\\n- ${STAMP} {2}Todo to In progress\\n$`));
    /* The second change is one line more, and nothing above it moves. */
    await json("/__board/task", { name: "Interview", state: "done" });
    const then = bytes("Interview");
    const again = withTask(now, { state: "done" });
    expect(then.startsWith(again)).toBe(true);
    expect(then.slice(again.length)).toMatch(new RegExp(`^- ${STAMP} {2}In progress to Done\\n$`));
  });

  it("says a change of owner, and nothing for a change it does not follow", async () => {
    write(env.root, "Interview.md", TASK);
    await json("/__board/task", { name: "Interview", who: "claude-code" });
    await json("/__board/task", { name: "Interview", priority: "high", due: "2026-12-09" });
    await json("/__board/task", { name: "Interview", state: "todo" });
    await json("/__board/task", { name: "Interview", who: null });
    const lines = bytes("Interview").split("## Log\n")[1]!.trim().split("\n");
    expect(lines.map((l) => l.replace(new RegExp(`^- ${STAMP} {2}`), ""))).toEqual([
      "Handed to claude-code",
      "Back from claude-code",
    ]);
  });

  it("writes nothing for a note made a task, or a task made a note", async () => {
    write(env.root, "Plain.md", "---\ntitle: Plain\n---\nText.\n");
    await json("/__board/task", { name: "Plain", state: "todo" });
    await json("/__board/task", { name: "Plain", kind: null });
    expect(bytes("Plain")).not.toContain("## Log");
  });

  /** The words of the log's entries, with their stamps taken off. */
  const entries = (name: string): string[] => {
    const log = bytes(name).split("## Log\n")[1];
    return log
      ? log
          .trim()
          .split("\n")
          .map((l) => l.replace(new RegExp(`^- ${STAMP} {2}`), ""))
      : [];
  };

  it("a change of the project line says so, once each; a milestone or a moved file does not (#719)", async () => {
    write(env.root, "launch/launch.md", "---\ntitle: Launch\nkind: project\nstate: active\nmilestones:\n  - Beta\n---\n");
    write(env.root, "elsewhere/site.md", "---\ntitle: Site\nkind: project\nstate: active\n---\n");
    write(env.root, "Tasks/Interview.md", TASK);
    await json("/__board/task", { name: "Tasks/Interview", project: "Launch" });
    await json("/__board/task", { name: "Tasks/Interview", project: "launch", milestone: "Beta" });
    /* The file moved into the other project's folder: a folder means nothing. */
    await json("/__board/rename", { name: "Tasks/Interview", kind: "note", to: "elsewhere/Interview" });
    await json("/__board/task", { name: "elsewhere/Interview", project: "Site" });
    await json("/__board/task", { name: "elsewhere/Interview", project: null });
    expect(bytes("elsewhere/Interview").startsWith(TASK)).toBe(true);
    expect(entries("elsewhere/Interview")).toEqual(["Moved to Launch", "Moved to Site", "Moved out of Site"]);
  });

  it("a project renamed is the same project: its tasks' lines are rewritten, and no log says a move", async () => {
    write(env.root, "launch.md", "---\ntitle: Launch\nkind: project\nstate: active\n---\n");
    write(env.root, "Interview.md", TASK);
    await json("/__board/task", { name: "Interview", project: "Launch" });
    expect(entries("Interview")).toEqual(["Moved to Launch"]);
    const renamed = await json("/__board/project/rename", { name: "launch", to: "Liftoff" });
    expect(renamed.rejoined.files.map((f: { name: string }) => f.name)).toEqual(["Interview"]);
    expect(bytes("Interview")).toContain("\nproject: Liftoff\n");
    expect(entries("Interview")).toEqual(["Moved to Launch"]);
  });

  it("a state and a project changed in one write give one line each, the state's first", async () => {
    write(env.root, "launch.md", "---\ntitle: Launch\nkind: project\n---\n");
    write(env.root, "Interview.md", TASK);
    await json("/__board/task", { name: "Interview", state: "in-progress", project: "Launch" });
    expect(entries("Interview")).toEqual(["Todo to In progress", "Moved to Launch"]);
  });
});

describe("POST /__board/task/log", () => {
  it("adds the line as the file's last, and every other byte is as it was", async () => {
    write(env.root, "Interview.md", TASK);
    const got = await json("/__board/task/log", { name: "Interview", text: "Two calls done." });
    expect(got.entry.at).toMatch(new RegExp(`^${STAMP}$`));
    expect(bytes("Interview")).toBe(`${TASK}\n## Log\n- ${got.entry.at}  Two calls done.\n`);
    const second = await json("/__board/task/log", { name: "Interview", text: "Both stopped at the\nCSV step." });
    expect(bytes("Interview")).toBe(
      `${TASK}\n## Log\n- ${got.entry.at}  Two calls done.\n- ${second.entry.at}  Both stopped at the CSV step.\n`,
    );
  });

  it("refuses no text, a note that is not a task, and a note that is not there", async () => {
    write(env.root, "Interview.md", TASK);
    write(env.root, "Plain.md", "Text.\n");
    expect((await post("/__board/task/log", { name: "Interview", text: "  " })).status).toBe(400);
    expect((await post("/__board/task/log", { name: "Interview" })).status).toBe(400);
    expect((await post("/__board/task/log", { name: "Plain", text: "x" })).status).toBe(400);
    expect((await post("/__board/task/log", { name: "Gone", text: "x" })).status).toBe(404);
    expect(bytes("Interview")).toBe(TASK);
    expect(bytes("Plain")).toBe("Text.\n");
  });

  it("moves the file's sha1, so a save from the text before it is a 409 with the text that won", async () => {
    write(env.root, "Interview.md", TASK);
    await json("/__board/task/log", { name: "Interview", text: "x" });
    const res = await post("/__board/put?kind=note&name=Interview", { text: `${TASK}More.\n`, base: sha1(TASK) });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { base: string; text: string };
    expect(body.text).toBe(bytes("Interview"));
    expect(body.base).toBe(sha1(bytes("Interview")));
  });
});

describe("two lines at the same moment", () => {
  /** The next write the store is asked for finds `person`'s line written first, by its own put. */
  function personWritesFirst(line: string): void {
    const vault = env.vault;
    const real = vault.write.bind(vault);
    let once = true;
    vault.write = async (name, kind, text, base) => {
      if (once) {
        once = false;
        const now = await vault.read(name, kind);
        await real(name, kind, `${now!.text}${line}`, now!.base);
      }
      return real(name, kind, text, base);
    };
  }

  it("a person's line and the app's line both land: the app's is recomputed over the person's", async () => {
    write(env.root, "Interview.md", `${TASK}\n## Log\n- 2026-12-01 09:00  Inbox to Todo\n`);
    personWritesFirst("- 2026-12-02 10:05  Called the first two.\n");
    await json("/__board/task", { name: "Interview", state: "in-progress" });
    const lines = bytes("Interview").split("## Log\n")[1]!.trimEnd().split("\n");
    expect(lines[0]).toBe("- 2026-12-01 09:00  Inbox to Todo");
    expect(lines[1]).toBe("- 2026-12-02 10:05  Called the first two.");
    expect(lines[2]).toMatch(new RegExp(`^- ${STAMP} {2}Todo to In progress$`));
    expect(lines).toHaveLength(3);
    expect(bytes("Interview")).toContain("\nstate: in-progress\n");
  });

  it("an agent's line through the route lands after the person's too", async () => {
    write(env.root, "Interview.md", TASK);
    personWritesFirst("\n## Log\n- 2026-12-02 10:05  Mine.\n");
    const got = await json("/__board/task/log", { name: "Interview", text: "The agent's." });
    expect(bytes("Interview")).toBe(`${TASK}\n## Log\n- 2026-12-02 10:05  Mine.\n- ${got.entry.at}  The agent's.\n`);
  });
});

describe("opening a vault", () => {
  it("writes no byte of it, also of a task with a log", async () => {
    write(env.root, "Interview.md", `${TASK}\n## Log\n- 2026-12-01 09:00  Inbox to Todo\n`);
    write(env.root, "Plain.md", "Text.\n");
    const before = snapshot(env.root);
    for (const at of ["/__board/list", "/__board/index", "/__board/get?kind=note&name=Interview"])
      expect((await app.request(url(at), { headers })).status).toBe(200);
    expect(snapshot(env.root)).toEqual(before);
  });
});
