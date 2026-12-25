import { describe, expect, it } from "vitest";

import { parseBoard } from "@/board/parseBoard";
import { linkEndChoices, linksWithin } from "@/edit/linkEnds";

const BOARD = [
  "```usecase {#who x=0 y=0}",
  'actor person "Someone"',
  "```",
  "",
  '```arch {#stack x=600 y=0 title="Stack" group=back}',
  'service api "API"',
  'store db "Database"',
  "```",
  "",
  "```md {#note x=0 y=400}",
  "hello",
  "```",
  "",
  "```edges {#links}",
  "who --> stack.db",
  "```",
  "",
].join("\n");

describe("linkEndChoices", () => {
  const board = parseBoard("t", BOARD);
  const page = board.items[0]!.page;
  const choices = linkEndChoices(board.items, page);
  const all = choices.flatMap(([, ids]) => ids);

  it("offers the items on the page, the cards inside each diagram, and the groups", () => {
    expect(choices[0]).toEqual(["Items", ["who", "stack", "note"]]);
    expect(choices.find(([label]) => label === "In Stack")?.[1]).toEqual(["stack.api", "stack.db"]);
    expect(choices.find(([label]) => label === "Groups")?.[1]).toEqual(["back"]);
  });

  it("never offers the links fence itself", () => {
    expect(all).not.toContain("links");
  });

  it("offers only what the board then resolves", () => {
    for (const id of all.filter((x) => x !== "who")) {
      const next = BOARD.replace("who --> stack.db", `who --> ${id}`);
      expect(parseBoard("t", next).links, id).toHaveLength(1);
    }
  });
});

describe("linksWithin: the lines an export of some items brings", () => {
  const md = (id: string, attrs = "") => ["```md {#" + id + " x=0 y=0" + attrs + "}", id, "```", ""];
  const board = parseBoard(
    "t",
    [
      ...md("a"),
      ...md("b"),
      ...md("c"),
      ...md("g1", " group=pair"),
      ...md("g2", " group=pair"),
      "```edges {#l}",
      "a --> b",
      "b --> c",
      "a --> pair",
      "a --> ghost",
      "```",
      "",
    ].join("\n"),
  );
  const within = (...ids: string[]) => linksWithin(board.links, board.items, ids).map((l) => `${l.from.item} ${l.to.item}`);

  it("keeps a line with both ends in, and drops one that leaves", () => {
    expect(within("a", "b")).toEqual(["a b"]);
    expect(within("a", "c")).toEqual([]);
  });
  it("counts a group as in only with every member", () => {
    expect(within("a", "g1")).toEqual([]);
    expect(within("a", "g1", "g2")).toEqual(["a pair"]);
  });
});
