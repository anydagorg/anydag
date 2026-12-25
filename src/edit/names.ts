import { ATOMS } from "@/board/library/atoms";
import { SKETCH_ATOMS } from "@/board/library/sketch";
import { itemName, type BoardItem } from "@/board/types";
import type { Node } from "@/dsl/ir";

/**
 * What the panel calls the thing it is about (#1217): **Box**, **Ellipse**, **Text**, never the word of
 * the fence it is written in, and never an id.
 *
 * The name is the library's, read off the atom that drops the shape, so the heading over a box says what
 * the tile it came from said. The key is the dialect and the statement's first word, as the atom writes it.
 */
const NAMES = new Map<string, string>();
for (const { type, source, name } of [...SKETCH_ATOMS, ...ATOMS]) {
  const word = /^([a-z][\w-]*) /.exec(source ?? "")?.[1];
  const key = `${type} ${word}`;
  if (word && !NAMES.has(key)) NAMES.set(key, name);
}

/** The words no atom drops, where the word itself is not what a person would say. */
const SPOKEN: Record<string, string> = {
  figure: "Picture",
  ink: "Pen stroke",
  db: "Database",
  extsystem: "External system",
  abstract: "Abstract class",
};

/** A card's or a shape's name, from its dialect and its kind word. */
export const shapeName = (type: string, kind: string): string =>
  NAMES.get(`${type} ${kind}`) ?? SPOKEN[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1);

/** What an item is called at the head of its panel: its one shape's name, or the kind of item it is. */
export const panelName = (item: Pick<BoardItem, "type">, lone: { node: Node; kind: string } | null): string =>
  lone ? shapeName(item.type, lone.kind) : itemName(item.type);
