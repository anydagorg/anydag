import { describe, expect, it } from "vitest";

// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import { kindOf, plan } from "../scripts/e2e-plan.mjs";

/**
 * **What a change asks of the browser suite** — the rule `.githooks/pre-push` and the `e2e`
 * workflow both read (`scripts/e2e-plan.mjs` says it in full). Held here because a wrong answer in
 * either direction is silent: too little and a push goes out untested, too much and the hook is the
 * thing people turn off.
 */
describe("kindOf", () => {
  it.each([
    ["README.md", "ignore"],
    ["docs/dsl/arch.md", "ignore"],
    ["CLAUDE.md", "ignore"],
    [".github/workflows/ci.yml", "ignore"],
    ["test/parity.test.ts", "ignore"],
    ["desktop/main.ts", "ignore"],
    ["scripts/check-theme.mjs", "ignore"],
    ["scripts/check-duplication.mjs", "ignore"],
    ["scripts/lib/change.mjs", "ignore"],
    ["scripts/complexity-baseline.json", "ignore"],
    [".jscpd.json", "ignore"],
    /* a `.md` under boards/ is a fixture the suite draws, not prose */
    ["boards/local/reference/erd.board.md", "pixels"],
    ["boards/local/demo.board.md", "pixels"],
    ["src/layout/size.ts", "pixels"],
    ["src/styles/chrome.css", "pixels"],
    ["src/styles/chrome/03-sidebar.css", "pixels"],
    ["icons/data/icons.json", "pixels"],
    ["themes/paper/theme.json", "pixels"],
    ["src/ui/Sidebar.tsx", "chrome"],
    ["src/settings/panes/About.tsx", "chrome"],
    ["src/note/markdown.ts", "app"],
    ["server/vault.ts", "app"],
    ["cli/main.ts", "app"],
    ["vite.config.ts", "app"],
    ["scripts/dev.sh", "app"],
    ["some/path/nobody/has/heard/of.ts", "app"],
    ["api/server/app.ts", "sync"],
    ["server/sync/engine.ts", "sync"],
    ["playwright.config.ts", "harness"],
    ["package-lock.json", "harness"],
    ["scripts/e2e-docker.sh", "harness"],
    [".github/workflows/e2e.yml", "harness"],
    ["e2e/notes.spec.ts", "spec"],
    ["e2e/keys.ts", "spec"],
    ["e2e/reference.spec.ts-snapshots/reference-erd-paper-linux.png", "snapshot"],
  ])("%s is %s", (file, kind) => {
    expect(kindOf(file)).toBe(kind);
  });
});

/** The alternatives of a plan's `--grep`, unescaped. */
const parts = (grep: string | null) => (grep ?? "").split("|").map((p) => p.replace(/\\/g, ""));

describe("plan", () => {
  it("runs nothing for prose, CI config and unit tests", () => {
    const p = plan(["README.md", "docs/PARITY.md", ".github/workflows/ci.yml", "test/x.test.ts"]);
    expect(p.run).toBe(false);
    expect(p.grep).toBeNull();
  });

  it("runs nothing for no change at all", () => {
    expect(plan([]).run).toBe(false);
  });

  it("runs the smoke tier and the specs of the journeys application code reaches (#828)", () => {
    const p = plan(
      ["src/quiz/parse.ts", "README.md"],
      () => [],
      () => true,
    );
    expect(p).toMatchObject({ run: true, journeys: ["J-QUIZZES"], qa: ["qa/props/save-model.test.ts"] });
    expect(p.grep).toBe(
      "@smoke|failure-states\\.spec\\.ts|quiz-builder\\.spec\\.ts|quiz-flashcards\\.spec\\.ts|quiz-generate\\.spec\\.ts|quiz-runs\\.spec\\.ts|quizzes\\.spec\\.ts",
    );
  });

  it("runs the whole suite, and every qa/ test, for application code the journey map does not know", () => {
    expect(plan(["server/routes/docs.ts", "README.md"])).toMatchObject({ run: true, grep: null, journeys: "all", qa: "all" });
  });

  it("adds the screenshots when a change can move pixels", () => {
    for (const file of ["src/layout/route.ts", "boards/local/reference/erd.board.md"]) {
      const p = plan([file]);
      expect(p.journeys).toEqual(["J-DIAGRAM"]);
      expect(parts(p.grep)).toEqual(expect.arrayContaining(["@smoke", "reference.spec.ts", "surfaces.spec.ts", "chart.spec.ts"]));
    }
  });

  it("adds every surface's light and dark pictures when the chrome changes", () => {
    expect(plan(["src/ui/Sidebar.tsx"]).journeys).toEqual(["J-SHELL"]);
    expect(parts(plan(["src/ui/Sidebar.tsx"]).grep)).toEqual(
      expect.arrayContaining(["@smoke", "surfaces.spec.ts", "sidebar.spec.ts"]),
    );
    expect(parts(plan(["src/settings/panes/About.tsx"]).grep)).toEqual(
      expect.arrayContaining(["@smoke", "surfaces.spec.ts", "settings.spec.ts"]),
    );
  });

  it("adds the sync spec for the sync server", () => {
    expect(plan(["api/server/routes/logs.ts"]).grep).toBe("@smoke|sync\\.spec\\.ts");
  });

  it("runs the specs a change under e2e/ reaches, and only those, when nothing else changed", () => {
    const traced = () => ["/repo/e2e/notes.spec.ts", "/repo/e2e/refs.spec.ts"];
    const p = plan(["e2e/notes.spec.ts"], traced);
    expect(p.grep).toBe("notes\\.spec\\.ts|refs\\.spec\\.ts");
    expect(p.run).toBe(true);
  });

  it("runs the whole suite when a change under e2e/ reaches no spec", () => {
    expect(plan(["e2e/global-setup.ts"], () => [])).toMatchObject({ run: true, grep: null });
  });

  it("owns a snapshot change to the spec its directory is named for", () => {
    expect(plan(["e2e/export.spec.ts-snapshots/architecture-item-linux.png"], () => []).grep).toBe("export\\.spec\\.ts");
  });

  it("is the union of everything the changes ask for", () => {
    const p = plan(["src/render/Math.tsx", "src/table/parse.ts", "e2e/math.spec.ts", "docs/x.md"], () => ["math.spec.ts"]);
    expect(p.journeys).toEqual(["J-DIAGRAM", "J-TABLES"]);
    expect(parts(p.grep)).toEqual(
      expect.arrayContaining([
        "@smoke",
        "math.spec.ts",
        "reference.spec.ts",
        "surfaces.spec.ts",
        "tables.spec.ts",
        "chart.spec.ts",
      ]),
    );
  });

  it("names a change's qa/ tests: its journeys', a changed test itself, all for a helper", () => {
    expect(
      plan(
        ["src/table/parse.ts"],
        () => [],
        () => true,
      ).qa,
    ).toEqual(["qa/props/save-model.test.ts", "qa/props/table-model.test.ts"]);
    expect(plan(["qa/props/turn.test.ts"]).qa).toEqual(["qa/props/turn.test.ts"]);
    expect(plan(["qa/props/gen.ts"]).qa).toBe("all");
    expect(plan(["docs/x.md", "test/a.test.ts"]).qa).toEqual([]);
  });

  it("leaves out a journey's qa/ test that has not landed yet", () => {
    expect(
      plan(
        ["src/quiz/parse.ts"],
        () => [],
        () => false,
      ).qa,
    ).toEqual([]);
  });

  it("proves the suite still runs when the way it is run changes", () => {
    expect(plan(["playwright.config.ts"]).grep).toBe("@smoke");
  });
});
