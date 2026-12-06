import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import { checkPlan, labelsOf, moveBullets, parseLedger, renderBody, renderComment, scrub } from "../scripts/qa-ledger.mjs";

/**
 * **Filing the QA ledger** (#829): the decisions of `scripts/qa-ledger.mjs` that must not vary from one
 * run to the next — what a bullet is, what is never written into an issue, the shape of the issue, and
 * what the ledger looks like afterwards. `gh` and `git` around them are not tested here.
 */

const LEDGER = `# QA ledger

## New

- The sidebar row jumps when I hover a file.
  ![[hover.png]]
- Hovering a file in the sidebar makes the row jump.
- The new-task button is the wrong blue.

## Filed

- #12 · An old flag.
`;

let vault: string;
beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-qa-ledger-test-"));
  fs.mkdirSync(path.join(vault, "attachments"));
  fs.writeFileSync(path.join(vault, "attachments", "hover.png"), "png");
});
afterEach(() => fs.rmSync(vault, { recursive: true, force: true }));

describe("parseLedger", () => {
  it("reads one bullet per flag, with the picture under it", () => {
    const p = parseLedger(LEDGER, { vault, ledgerDir: vault });
    const fresh = p.bullets.filter((b: { section: string }) => b.section === "new");
    expect(fresh.map((b: { first: string }) => b.first)).toEqual([
      "The sidebar row jumps when I hover a file.",
      "Hovering a file in the sidebar makes the row jump.",
      "The new-task button is the wrong blue.",
    ]);
    expect(fresh[0].images[0]).toMatchObject({
      ref: "hover.png",
      inVault: true,
      file: fs.realpathSync(path.join(vault, "attachments", "hover.png")),
    });
    expect(fresh[0].text).toBe("The sidebar row jumps when I hover a file.");
    expect(p.bullets.filter((b: { section: string }) => b.section === "filed")).toHaveLength(1);
  });

  it("gives the same id to the same words, so a flag typed twice is spotted, and keeps it when a flag is added above", () => {
    const twice = parseLedger("## New\n\n- Same words.\n- same   words.\n", { vault });
    expect(twice.bullets[0].id).toBe(twice.bullets[1].id);
    expect(twice.bullets[1].dupe).toBe(true);
    const a = parseLedger(LEDGER, { vault }).bullets[2].id;
    const b = parseLedger(LEDGER.replace("## New\n", "## New\n\n- A new one above.\n"), { vault }).bullets[3].id;
    expect(b).toBe(a);
  });

  it("does not read a bullet in a code fence, nor one under another heading", () => {
    const p = parseLedger("## New\n\n```\n- not a flag\n```\n\n## Ideas\n\n- not a flag either\n", { vault });
    expect(p.bullets).toHaveLength(0);
  });

  it("never offers a picture from outside the vault, or one that is not a picture", () => {
    const outside = path.join(os.tmpdir(), "anydag-qa-ledger-outside.png");
    fs.writeFileSync(outside, "png");
    fs.writeFileSync(path.join(vault, "notes.md"), "x");
    try {
      const p = parseLedger(
        `## New\n\n- A flag. ![](${outside}) ![](../../etc/passwd) ![[notes.md]] ![](https://example.com/a.png)\n`,
        { vault, ledgerDir: vault },
      );
      const imgs = p.bullets[0].images;
      expect(imgs.map((i: { file: string | null }) => i.file)).toEqual([null, null, null, null]);
      expect(imgs.map((i: { why: string }) => i.why)).toEqual([
        "outside the vault",
        "outside the vault",
        "not a picture",
        "a URL, not a file of the vault",
      ]);
    } finally {
      fs.rmSync(outside);
    }
  });

  it("does not follow a link out of the vault", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-qa-ledger-secret-"));
    fs.writeFileSync(path.join(outside, "x.png"), "png");
    fs.symlinkSync(outside, path.join(vault, "link"));
    try {
      const p = parseLedger("## New\n\n- A flag. ![](link/x.png)\n", { vault, ledgerDir: vault });
      expect(p.bullets[0].images[0]).toMatchObject({ file: null, inVault: false });
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});

describe("scrub", () => {
  const kinds = (text: string, v = vault) => scrub(text, { vault: v }).found.map((f: { kind: string }) => f.kind);

  it.each([
    ["a GitHub token", `use ghp_${"a1B2".repeat(6)} to push`],
    ["an API key", `key sk-ant-${"x9Y8".repeat(6)}`],
    ["an API key", `${["AK", "IA"].join("")}${"Q".repeat(16)}`],
    ["a private key", "-----BEGIN OPENSSH PRIVATE KEY-----"],
    ["a JSON web token", ["eyJ" + "h".repeat(10), "eyJ" + "s".repeat(10), "z".repeat(5)].join(".")],
    ["a bearer token", "Authorization header: Bearer abcdefghijklmnop1234"],
    ["a credential in a URL", "https://user:hunter2@example.com/x"],
    ["a token in a URL", `open http://127.0.0.1:3500/?${"tok" + "en"}=${"a".repeat(12)}`],
    ["the server's secret path", "page at http://127.0.0.1:3500/s/Ab3dE5gH7jK9mN1p/board"],
    ["a secret assigned a value", "password: correcthorse"],
    ["a long random string", `the id ${"aZ3k".repeat(10)} is shown`],
  ])("refuses %s", (kind, text) => {
    expect(kinds(text)).toContain(kind);
  });

  it.each([
    ["a home folder", "see ~/notes/a.md"],
    ["an absolute path outside the vault", "at /home/someone/code/anydag/boards/local/a.md"],
    ["an absolute path outside the vault", "in /tmp/x/screenshot.png"],
    ["a Windows path outside the vault", String.raw`in C:\Users\someone\Desktop\a.png`],
    ["a file: URL outside the vault", "file:///home/someone/a.png"],
    ["an environment path outside the vault", "$HOME/a.png"],
  ])("refuses a path: %s", (_k, text) => {
    expect(kinds(text).length).toBeGreaterThan(0);
  });

  it("names the line and the kind, never the value", () => {
    const { found } = scrub(`fine\npassword: correcthorse`, { vault });
    expect(found).toEqual([{ kind: "a secret assigned a value", line: 2 }]);
    expect(JSON.stringify(found)).not.toContain("correcthorse");
  });

  it("writes a path inside the vault the way the sidebar shows it", () => {
    const real = fs.realpathSync(vault);
    expect(scrub(`the picture ${vault}/attachments/hover.png, and ${real}/a.md.`, { vault })).toEqual({
      text: "the picture attachments/hover.png, and a.md.",
      found: [],
    });
  });

  it("lets a route, a repository path, a version and a hash through", () => {
    const ok =
      "GET /api/files answers 400; src/ui/Sidebar.tsx and docs/design-refresh/DECISIONS.md; commit 9ceaa75b3f2e1d0c; v1.2.3; the token gate; #826";
    expect(scrub(ok, { vault })).toEqual({ text: ok, found: [] });
  });
});

describe("the issue", () => {
  const e = {
    bullets: ["x"],
    title: "fix(design): a row moves",
    journey: "J-SHELL",
    severity: "cosmetic",
    area: "design",
    agent: "light",
    wrong: "The row moves.",
    where: "The sidebar at 1024 px.",
    expected: "It stays.",
    rule: { source: "DESIGN.md › A list row", text: "a state never moves a row." },
    acceptance: ["It does not move."],
  };

  it("has the shape of the findings, the labels of a finding, and screenshots only when there are some", () => {
    expect(labelsOf(e)).toEqual([
      "type: bug",
      "qa: baseline",
      "severity: cosmetic",
      "area: design",
      "agent: light",
      "status: triage",
    ]);
    const body = renderBody(e);
    expect(body.match(/^## .*$/gm)).toEqual([
      "## What is wrong",
      "## Where",
      "## Expected",
      "## The rule",
      "## Acceptance criteria",
    ]);
    expect(renderBody(e, { pictures: [{ name: "a.png", url: "https://x/a.png" }] })).toContain(
      "## Screenshots\n\n![a.png](https://x/a.png)",
    );
  });

  it("says so when no rule matches, and is filed anyway", () => {
    expect(renderBody({ ...e, rule: null })).toContain("No rule matches this flag");
    expect(renderComment({ ...e, rule: null })).toContain("none matches this flag");
  });
});

describe("checkPlan", () => {
  const ledger = () => parseLedger(LEDGER, { vault });
  const ids = () =>
    ledger()
      .bullets.filter((b: { section: string }) => b.section === "new")
      .map((b: { id: string }) => b.id);
  const entry = (bullets: string[]) => ({
    bullets,
    title: "fix(design): a row moves when hovered",
    journey: "J-SHELL",
    severity: "cosmetic",
    area: "design",
    agent: "light",
    wrong: "w",
    where: "w",
    expected: "e",
    rule: null,
    acceptance: ["a"],
  });

  it("accepts a plan that files every bullet once", () => {
    const [a, b, c] = ids();
    expect(checkPlan([entry([a, b]), entry([c])], ledger(), { areas: ["design"] })).toEqual([]);
  });

  it("refuses to leave a bullet out, to file one twice, or to name one that is not there", () => {
    const [a, b] = ids();
    expect(checkPlan([entry([a])], ledger()).join("\n")).toMatch(/is in no entry/);
    expect(checkPlan([entry([a, b]), entry([b])], ledger()).join("\n")).toMatch(/is in two entries/);
    expect(checkPlan([entry(["nope"])], ledger()).join("\n")).toMatch(/no bullet "nope"/);
  });

  it("asks for what the issue needs, and a comment needs none of it", () => {
    const [a, b, c] = ids();
    const bad = { ...entry([a, b]), title: "a row moves", severity: "huge", agent: "x", area: "nowhere", acceptance: [] };
    const problems = checkPlan([bad, entry([c])], ledger(), { areas: ["design"] }).join("\n");
    for (const w of ["title", "severity", "agent", "area", "acceptance"]) expect(problems).toContain(`entry 1.${w}`);
    const comment = {
      ...entry([a, b]),
      commentOn: 912,
      title: undefined,
      severity: undefined,
      agent: undefined,
      area: undefined,
      acceptance: undefined,
    };
    expect(checkPlan([comment, entry([c])], ledger(), { areas: ["design"] })).toEqual([]);
  });
});

describe("moveBullets", () => {
  it("moves each bullet to Filed with its issue number, keeping its picture, and nothing else", () => {
    const p = parseLedger(LEDGER, { vault });
    const [a, b, c] = p.bullets.filter((x: { section: string }) => x.section === "new").map((x: { id: string }) => x.id);
    expect(moveBullets(p, { [a]: { issue: 30 }, [b]: { issue: 30 }, [c]: { issue: 31 } })).toBe(`# QA ledger

## New

## Filed

- #12 · An old flag.
- #30 · The sidebar row jumps when I hover a file.
  ![[hover.png]]
- #30 · Hovering a file in the sidebar makes the row jump.
- #31 · The new-task button is the wrong blue.
`);
  });

  it("leaves a bullet that was not filed where it is, and says a comment is a comment", () => {
    const p = parseLedger(LEDGER, { vault });
    const [a, , c] = p.bullets.filter((x: { section: string }) => x.section === "new").map((x: { id: string }) => x.id);
    const out = moveBullets(p, { [a]: { issue: 912, comment: true } });
    expect(out).toContain(
      "## New\n\n- Hovering a file in the sidebar makes the row jump.\n- The new-task button is the wrong blue.\n\n## Filed",
    );
    expect(out).toContain("- #912 (comment) · The sidebar row jumps when I hover a file.");
    expect(out).not.toContain(`#${c}`);
  });

  it("makes the Filed section when there is none", () => {
    const p = parseLedger("# Ledger\n\n## New\n\n- A flag.\n", { vault });
    expect(moveBullets(p, { [p.bullets[0].id]: { issue: 7 } })).toBe("# Ledger\n\n## New\n\n## Filed\n\n- #7 · A flag.\n");
  });

  it("keeps the line endings and the BOM of a file Obsidian or Windows wrote", () => {
    const text = `\uFEFF${LEDGER.replace(/\n/g, "\r\n")}`;
    const p = parseLedger(text, { vault });
    const all = Object.fromEntries(
      p.bullets.filter((x: { section: string }) => x.section === "new").map((x: { id: string }) => [x.id, { issue: 5 }]),
    );
    const out = moveBullets(p, all);
    expect(out.startsWith("\uFEFF# QA ledger\r\n")).toBe(true);
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
    expect(out).toContain("- #5 · The new-task button is the wrong blue.");
  });
});
