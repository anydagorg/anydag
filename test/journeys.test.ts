import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import { baseline, coverage, globRe, JOURNEYS, reachOf, select, smokeCoverage, workflowIds } from "../scripts/journeys.mjs";

/**
 * **The journey map** (#828, `scripts/journeys.mjs`): what a change reaches decides which specs and
 * `qa/` tests a pull request and the merge queue run. Its mistakes are quiet in one direction — a
 * test that runs for nobody — so the coverage check holds it to `qa/workflows.md`, every e2e spec
 * and every `qa/` test, and the rules below hold its safe side: a path it does not know reaches
 * every journey.
 */
describe("the coverage check", () => {
  it("finds the map covering every journey, every e2e spec and every qa/ test", () => {
    expect(coverage()).toEqual([]);
  });

  describe("on a tree of its own", () => {
    let root = "";
    afterEach(() => {
      if (root) fs.rmSync(root, { recursive: true, force: true });
      root = "";
    });

    const tree = (files: Record<string, string>) => {
      root = fs.mkdtempSync(path.join(os.tmpdir(), "journeys-"));
      for (const [f, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
        fs.writeFileSync(path.join(root, f), text);
      }
      return root;
    };
    const workflows = "| ID | Journey |\n|---|---|\n| J-ONE | one |\n";
    const map = { "J-ONE": { paths: ["src/one/**"], specs: ["one.spec.ts"], qa: ["qa/one.test.ts"], bar: {} } };

    it("passes a tree the map covers", () => {
      tree({ "qa/workflows.md": workflows, "e2e/one.spec.ts": "", "qa/one.test.ts": "", "src/one/a.ts": "" });
      expect(coverage(root, map)).toEqual([]);
    });

    it("fails on a qa/ test that maps to no journey", () => {
      tree({
        "qa/workflows.md": workflows,
        "e2e/one.spec.ts": "",
        "qa/one.test.ts": "",
        "qa/props/orphan.test.ts": "",
        "src/one/a.ts": "",
      });
      expect(coverage(root, map)).toEqual(["qa/props/orphan.test.ts belongs to no journey"]);
    });

    it("fails on a spec of no journey, a journey of no map, a stale name and a glob that matches nothing", () => {
      tree({
        "qa/workflows.md": `${workflows}| J-TWO | two |\n`,
        "e2e/one.spec.ts": "",
        "e2e/stray.spec.ts": "",
        "src/elsewhere.ts": "",
      });
      expect(coverage(root, map)).toEqual([
        "J-TWO is a journey in qa/workflows.md and not in the map",
        "e2e/stray.spec.ts belongs to no journey",
        "J-ONE names qa/one.test.ts, which does not exist",
        "J-ONE's path src/one/** matches no file",
      ]);
    });

    it("refuses a bar entry that is neither a pass nor an exception's issue", () => {
      tree({ "qa/workflows.md": workflows, "e2e/one.spec.ts": "", "qa/one.test.ts": "", "src/one/a.ts": "" });
      const bad = { "J-ONE": { ...map["J-ONE"], bar: { B1: true, B3: 912, B7: true, B5: "yes" } } };
      expect(coverage(root, bad)).toEqual([
        "J-ONE's bar names B7, which is not a check of The bar",
        'J-ONE\'s B5 is "yes": true, or the issue that holds its exception',
      ]);
    });
  });

  it("finds every phase-1 journey with a @smoke test tagged with its id (B1 of the bar)", () => {
    expect(smokeCoverage()).toEqual([]);
  });

  describe("the @smoke check, on a tree of its own", () => {
    let root = "";
    afterEach(() => {
      if (root) fs.rmSync(root, { recursive: true, force: true });
      root = "";
    });
    const specs = (files: Record<string, string>) => {
      root = fs.mkdtempSync(path.join(os.tmpdir(), "journeys-smoke-"));
      fs.mkdirSync(path.join(root, "e2e"));
      for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(root, "e2e", f), text);
      return root;
    };
    const map = {
      "J-ONE": { specs: ["one.spec.ts"], bar: { B1: true } },
      "J-TWO": { specs: ["two.spec.ts"], bar: {} },
      "J-SYNC": { phase: 2, specs: ["sync.spec.ts"], bar: {} },
    };

    it("passes a journey whose spec tags a smoke test with its id, and ignores phase 2", () => {
      specs({
        "one.spec.ts": 'test("a", { tag: ["@smoke", "@J-ONE"] }, async () => {});',
        "two.spec.ts": 'test("b", { tag: ["@smoke", "@J-TWO"] }, async () => {});',
      });
      expect(smokeCoverage(root, { ...map, "J-TWO": { ...map["J-TWO"], bar: { B1: true } } })).toEqual([]);
    });

    it("fails on a tag without @smoke, a tag in a spec the journey does not name, an unknown journey and a stale bar", () => {
      specs({
        "one.spec.ts": 'test("a", { tag: ["@J-ONE"] }, async () => {});',
        "two.spec.ts": 'test("b", { tag: ["@smoke", "@J-ONE", "@J-NOPE"] }, async () => {});',
      });
      expect(smokeCoverage(root, map)).toEqual([
        "e2e/two.spec.ts tags @J-ONE, and J-ONE does not name that spec",
        "e2e/two.spec.ts tags @J-NOPE, which is not a journey in the map",
        "J-ONE has no @smoke test tagged @J-ONE",
        "J-ONE's bar says B1: true and no @smoke test is tagged @J-ONE",
        "J-TWO has no @smoke test tagged @J-TWO",
      ]);
    });

    it("wants B1 in the bar of a journey that has its test", () => {
      specs({
        "one.spec.ts": 'test("a", { tag: ["@smoke", "@J-ONE"] }, async () => {});',
        "two.spec.ts": 'test("b", { tag: ["@smoke", "@J-TWO"] }, async () => {});',
      });
      expect(smokeCoverage(root, map)).toEqual(["J-TWO has a @smoke test, so its bar says B1: true"]);
    });
  });

  it("reads the journey ids from the tables of qa/workflows.md", () => {
    expect(workflowIds("| J-A | x |\n| ID | y |\n| J-B | z |\n| J-A | again |\nJ-C in prose\n")).toEqual(["J-A", "J-B"]);
  });
});

describe("what a path reaches", () => {
  it.each([
    ["src/quiz/parse.ts", ["J-QUIZZES"]],
    ["src/ui/quiz/Runner.tsx", ["J-QUIZZES"]],
    ["src/table/ops.ts", ["J-TABLES"]],
    ["src/note/series.ts", ["J-NOTES", "J-EVENTS"]],
    ["src/ui/TaskBoard.tsx", ["J-TASKS"]],
    ["server/routes/turn.ts", ["J-CONVERT"]],
    ["api/server/app.ts", ["J-SYNC"]],
  ])("%s reaches %j", (file, ids) => {
    expect(reachOf(file).journeys).toEqual(ids);
  });

  it.each([
    "server/routes/docs.ts",
    "server/vault.ts",
    "src/ui/Toast.tsx",
    "some/path/nobody/has/heard/of.ts",
    "package-lock.json",
    "src/App.tsx",
  ])("%s, unknown to the map or under everything, reaches every journey", (file) => {
    expect(reachOf(file).journeys).toBe("all");
  });

  it.each([
    "README.md",
    "docs/dsl/arch.md",
    "test/parity.test.ts",
    ".github/workflows/ci.yml",
    "scripts/release-report.mjs",
    "e2e/notes.spec.ts",
  ])("%s reaches none", (file) => {
    expect(reachOf(file).journeys).toEqual([]);
  });

  it("treats qa/: a test reaches itself, a helper every test, a list or a browser script none", () => {
    expect(reachOf("qa/props/turn.test.ts")).toMatchObject({ journeys: [], qa: ["qa/props/turn.test.ts"] });
    expect(reachOf("qa/props/gen.ts").qa).toBe("all");
    expect(reachOf("vitest.config.ts").qa).toBe("all");
    expect(reachOf("qa/workflows.md").qa).toEqual([]);
    expect(reachOf("qa/browser/survey.mjs").qa).toEqual([]);
  });

  it("selects J-QUIZZES' specs and tests for a change to src/quiz/ only", () => {
    expect(select(["src/quiz/parse.ts"], () => true)).toEqual({
      journeys: ["J-QUIZZES"],
      specs: [
        "failure-states.spec.ts",
        "quiz-builder.spec.ts",
        "quiz-flashcards.spec.ts",
        "quiz-generate.spec.ts",
        "quiz-runs.spec.ts",
        "quizzes.spec.ts",
      ],
      qa: ["qa/props/save-model.test.ts"],
      unknown: [],
    });
  });

  it("selects everything when one path is unknown, and says which", () => {
    expect(select(["src/quiz/parse.ts", "server/vault.ts"])).toEqual({
      journeys: "all",
      specs: "all",
      qa: "all",
      unknown: ["server/vault.ts"],
    });
  });

  it("reads a glob as the map means it", () => {
    expect(globRe("src/ui/{Task,task}*").test("src/ui/TaskBoard.tsx")).toBe(true);
    expect(globRe("src/ui/{Task,task}*").test("src/ui/tabs/Task.tsx")).toBe(false);
    expect(globRe("src/quiz/**").test("src/quiz/a/b.ts")).toBe(true);
    expect(globRe("core/**").test("core/Cargo.toml")).toBe(true);
    expect(globRe("src/styles/{base,chrome}.css").test("src/styles/basexcss")).toBe(false);
  });
});

describe("the baseline", () => {
  it("counts the journeys of phase 1, and the checks each one is missing", () => {
    const b = baseline({
      "J-A": { bar: { B1: true, B2: true, B3: 912, B4: true, B5: true, B6: true } },
      "J-B": { bar: { B1: true } },
      "J-S": { phase: 2, bar: {} },
    });
    expect(b).toEqual({
      baselined: 1,
      total: 2,
      journeys: {
        "J-A": { missing: [], exceptions: { B3: 912 } },
        "J-B": { missing: ["B2", "B3", "B4", "B5", "B6"], exceptions: {} },
      },
    });
  });

  it("is the twenty-six journeys of phase 1 today", () => {
    expect(baseline().total).toBe(26);
    expect(Object.keys(JOURNEYS)).toHaveLength(27);
  });
});
