/**
 * What the note's editor and a board card's have in common: the menus a trigger opens, the row of
 * text styles, and the slash menu's *Board*. Each keeps the rest of its own menus and toolbar.
 */
import { BasicTextStyleButton, SuggestionMenuController, type DefaultReactSuggestionItem } from "@blocknote/react";
import { LayoutDashboard } from "lucide-react";

import { REF_TRIGGERS } from "./menus";
import { EMBED_TRIGGER } from "./refs";

type Items = (query: string) => Promise<DefaultReactSuggestionItem[]>;

/** The slash menu, `[[` and `@` for a link, `![` for an embed. */
export function Pickers({ pickers }: { pickers: { slash: Items; ref: Items; embed: Items } }) {
  return (
    <>
      <SuggestionMenuController triggerCharacter="/" getItems={pickers.slash} />
      {REF_TRIGGERS.map((trigger) => (
        <SuggestionMenuController key={trigger} triggerCharacter={trigger} getItems={pickers.ref} />
      ))}
      <SuggestionMenuController triggerCharacter={EMBED_TRIGGER} getItems={pickers.embed} />
    </>
  );
}

/** The styles a run of text can have in Markdown. */
export function TextStyleButtons() {
  return (
    <>
      <BasicTextStyleButton basicTextStyle="bold" />
      <BasicTextStyleButton basicTextStyle="italic" />
      <BasicTextStyleButton basicTextStyle="strike" />
      <BasicTextStyleButton basicTextStyle="code" />
    </>
  );
}

/** *Board* in the slash menu: the same picker `![` opens, so there is one way to choose what to embed. */
export const boardItem = (where: string, openPicker: () => void) => ({
  title: "Board",
  subtext: `Draw a board, a note or a table ${where}`,
  aliases: ["embed", "board", "note", "table"],
  group: "Embeds",
  icon: <LayoutDashboard size={18} />,
  onItemClick: openPicker,
});
