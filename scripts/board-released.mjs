#!/usr/bin/env node
/**
 * **Dev or Done** (#1007): puts every finished card of the project board in the column that says
 * whether its fix has reached a stable release.
 *
 *   node scripts/board-released.mjs [--tag vX.Y.Z] [--dry-run]
 *
 * The board ("AnyDag", project #1 of the organization that owns the repository) has a *Dev* column between *In Review* and *Done*:
 * `project-status.yml` puts an issue there when it closes as completed, and this script, which
 * `release.yml` runs after a stable release, moves it on to *Done* once its fix is in that release.
 * It looks at every card whose issue is closed as completed and whose status is *Dev* or *Done*, and
 * sets *Done* when the commit that closed it is in the tag, *Dev* when it is not — both ways, so the
 * same run backfills a board whose *Done* held unreleased work. A card closed by hand, with no
 * commit, or whose commit is in neither the tag nor `origin/develop` (this clone lacks it, or no
 * branch kept it), is judged by its close date against the tagged commit's. Every other card is
 * left where it is.
 *
 * `--tag` names the release; without it, the newest stable tag (`vX.Y.Z`, no pre-release word).
 * It needs the tag's history (`fetch-depth: 0` in a workflow), and a token that can write to the
 * project: `PROJECT_TOKEN` in CI, the maintainer's `gh` login by hand. `GITHUB_REPOSITORY`
 * is the repository whose cards it moves, else the one `gh` sees here. `PROJECT_OWNER` and
 * `PROJECT_NUMBER` name the board; without them it is project 1 of that repository's owner, so
 * renaming the organization needs no change here.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const DEV = "Dev";
export const DONE = "Done";

/** The newest stable tag: `vX.Y.Z` with no pre-release word, compared as numbers. */
export function newestStable(tags) {
  const parse = (t) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(t)?.slice(1).map(Number);
  const stable = tags.map((t) => [t, parse(t)]).filter(([, v]) => v);
  stable.sort(([, a], [, b]) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
  return stable[0]?.[0] ?? null;
}

/**
 * Where a card goes: *Done* if its fix is released, *Dev* if not, or `null` to leave it — a card
 * that is not a completed issue in *Dev* or *Done*, or is already in the right column.
 * `released(card)` answers for the card's commit or close date.
 */
export function target(card, released) {
  if (card.state !== "CLOSED" || card.stateReason !== "COMPLETED") return null;
  if (card.status !== DEV && card.status !== DONE) return null;
  const want = released(card) ? DONE : DEV;
  return want === card.status ? null : want;
}

/** A card from one item of the project query, or `null` for a pull request, a draft or another repository's issue. */
export function cardOf(node, repository) {
  const issue = node.content;
  if (!issue?.number || issue.repository?.nameWithOwner?.toLowerCase() !== repository.toLowerCase()) return null;
  const closer = issue.timelineItems?.nodes?.at(-1)?.closer;
  return {
    item: node.id,
    number: issue.number,
    status: node.status?.name ?? null,
    state: issue.state,
    stateReason: issue.stateReason,
    closedAt: issue.closedAt,
    commit: closer?.mergeCommit?.oid ?? closer?.oid ?? null,
  };
}

const PROJECT = `query ($owner: String!, $number: Int!, $endCursor: String) {
  organization(login: $owner) {
    projectV2(number: $number) {
      id
      field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name } } }
      items(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          status: fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
          content {
            ... on Issue {
              number state stateReason closedAt
              repository { nameWithOwner }
              timelineItems(itemTypes: [CLOSED_EVENT], last: 1) {
                nodes { ... on ClosedEvent { closer { ... on PullRequest { mergeCommit { oid } } ... on Commit { oid } } } }
              }
            }
          }
        }
      }
    }
  }
}`;

/** Who owns the board: `PROJECT_OWNER`, else the owner of `repository` (`owner/name`). */
export const boardOwner = (repository, given) => given || repository.split("/")[0];

const SET_STATUS = `mutation ($project: ID!, $item: ID!, $field: ID!, $option: String!) {
  updateProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field, value: { singleSelectOptionId: $option } }) {
    projectV2Item { id }
  }
}`;

const gh = (args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const git = (args) => execFileSync("git", args, { encoding: "utf8" }).trim();

function main(argv) {
  const dry = argv.includes("--dry-run");
  const at = argv.indexOf("--tag");
  const tag = at >= 0 ? argv[at + 1] : newestStable(git(["tag", "--list", "v*"]).split("\n"));
  if (!tag) throw new Error("no stable tag (vX.Y.Z) to measure against; pass --tag");
  const number = process.env.PROJECT_NUMBER || "1";
  const repository = process.env.GITHUB_REPOSITORY || JSON.parse(gh(["repo", "view", "--json", "nameWithOwner"])).nameWithOwner;
  const owner = boardOwner(repository, process.env.PROJECT_OWNER);
  const tagged = Date.parse(git(["log", "-1", "--format=%cI", `${tag}^{commit}`]));

  const pages = JSON.parse(
    gh(["api", "graphql", "--paginate", "--slurp", "-f", `query=${PROJECT}`, "-F", `owner=${owner}`, "-F", `number=${number}`]),
  );
  const project = pages[0].data.organization.projectV2;
  const option = Object.fromEntries(project.field.options.map((o) => [o.name, o.id]));
  if (!option[DEV] || !option[DONE]) throw new Error(`the board's Status field has no "${DEV}" or "${DONE}" option`);
  const cards = pages
    .flatMap((p) => p.data.organization.projectV2.items.nodes)
    .map((n) => cardOf(n, repository))
    .filter(Boolean);

  // 0: the commit is in the ref; 1: it is not; anything else: this clone does not know one of them.
  const within = (commit, ref) => spawnSync("git", ["merge-base", "--is-ancestor", commit, ref]).status;
  const released = (card) => {
    if (card.commit) {
      const inTag = within(card.commit, tag);
      if (inTag === 0) return true;
      // Out of the tag counts only for a commit `develop` holds: early history has merge commits
      // no branch kept (#13's, which closed #4), and those are judged by their date like the rest.
      if (inTag === 1 && within(card.commit, "origin/develop") === 0) return false;
    }
    return Date.parse(card.closedAt) <= tagged;
  };

  let moved = 0;
  for (const card of cards) {
    const to = target(card, released);
    if (!to) continue;
    moved++;
    console.log(`#${card.number}: ${card.status} -> ${to}`);
    if (dry) continue;
    gh([
      "api",
      "graphql",
      "--silent",
      "-f",
      `query=${SET_STATUS}`,
      "-f",
      `project=${project.id}`,
      "-f",
      `item=${card.item}`,
      "-f",
      `field=${project.field.id}`,
      "-f",
      `option=${option[to]}`,
    ]);
  }
  console.log(`${dry ? "Would move" : "Moved"} ${moved} of ${cards.length} cards against ${tag}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2));
