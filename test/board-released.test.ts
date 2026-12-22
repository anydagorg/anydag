import { describe, expect, it } from "vitest";

// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import { boardOwner, cardOf, DEV, DONE, newestStable, target } from "../scripts/board-released.mjs";

/**
 * **Dev or Done** (#1007): which column a finished card belongs in. The GitHub and git calls around
 * these are not tested here; these are the parts whose mistakes are silent — a killed issue sent to
 * Done, a nightly taken for a release, an unreleased fix shown as shipped.
 */
describe("newestStable", () => {
  it("compares the numbers, not the strings, and skips every pre-release", () => {
    expect(newestStable(["v0.9.0", "v0.10.0-nightly.202612071142", "v0.10.0-beta.1", "v0.8.0", "v0.10.0-rc"])).toBe("v0.9.0");
    expect(newestStable(["v0.9.0", "v0.10.0", "v0.2.11"])).toBe("v0.10.0");
  });

  it("says null when there is no stable tag", () => {
    expect(newestStable(["v1.0.0-beta.1", ""])).toBeNull();
  });
});

describe("boardOwner", () => {
  it("is the repository's owner, whatever the organization is called, unless one is given", () => {
    expect(boardOwner("anydagorg/anydag", undefined)).toBe("anydagorg");
    expect(boardOwner("renamed/anydag", "")).toBe("renamed");
    expect(boardOwner("someone/anydag", "anydagorg")).toBe("anydagorg");
  });
});

describe("target", () => {
  const card = (over: Record<string, unknown> = {}) => ({ state: "CLOSED", stateReason: "COMPLETED", status: DONE, ...over });
  const yes = () => true;
  const no = () => false;

  it("moves a fix that is in the release to Done, and one that is not back to Dev", () => {
    expect(target(card({ status: DEV }), yes)).toBe(DONE);
    expect(target(card({ status: DONE }), no)).toBe(DEV);
  });

  it("leaves a card that is already right", () => {
    expect(target(card({ status: DONE }), yes)).toBeNull();
    expect(target(card({ status: DEV }), no)).toBeNull();
  });

  it("never touches an open issue, a killed one, or a card outside Dev and Done", () => {
    expect(target(card({ state: "OPEN", stateReason: null }), yes)).toBeNull();
    expect(target(card({ stateReason: "NOT_PLANNED", status: "Killed" }), yes)).toBeNull();
    expect(target(card({ stateReason: "DUPLICATE", status: DEV }), yes)).toBeNull();
    expect(target(card({ status: "In Review" }), yes)).toBeNull();
    expect(target(card({ status: null }), yes)).toBeNull();
  });
});

describe("cardOf", () => {
  const node = (content: Record<string, unknown> | null, status = DONE) => ({ id: "PVTI_1", status: { name: status }, content });
  const issue = (closer: Record<string, unknown> | null, nameWithOwner = "anydagorg/anydag") => ({
    number: 925,
    state: "CLOSED",
    stateReason: "COMPLETED",
    closedAt: "2026-12-01T10:00:00Z",
    repository: { nameWithOwner },
    timelineItems: { nodes: closer ? [{ closer }] : [] },
  });

  it("reads the closing pull request's merge commit, or the closing commit", () => {
    expect(cardOf(node(issue({ mergeCommit: { oid: "abc" } })), "anydagorg/anydag")).toMatchObject({
      item: "PVTI_1",
      number: 925,
      status: DONE,
      commit: "abc",
    });
    expect(cardOf(node(issue({ oid: "def" })), "AnydagOrg/AnyDag")?.commit).toBe("def");
  });

  it("has no commit for an issue closed by hand", () => {
    expect(cardOf(node(issue(null)), "anydagorg/anydag")?.commit).toBeNull();
  });

  it("skips a pull request, a draft and another repository's issue", () => {
    expect(cardOf(node({}), "anydagorg/anydag")).toBeNull();
    expect(cardOf(node(null), "anydagorg/anydag")).toBeNull();
    expect(cardOf(node(issue(null, "anydagorg/gymquery")), "anydagorg/anydag")).toBeNull();
  });
});
