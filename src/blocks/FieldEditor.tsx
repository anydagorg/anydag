/**
 * A board's `md` card as rich text, edited where it is drawn — loaded when a card is first opened,
 * beside the note editor in the same lazy chunk.
 *
 * **It takes Markdown and hands back Markdown, and BlockNote never reads or writes a byte of it.**
 * The card's text goes through `src/note/markdown.ts` both ways, the note's own span map: `load` on
 * open, `settle` once the editor holds the blocks, `saved` on every change. So the blocks a person did
 * not touch keep the bytes they were opened with, and a card opened and left hands back exactly
 * what it was given.
 *
 * It holds everything a note can: a card is free Markdown in a fence of its own, so nothing it says
 * can break the syntax around it.
 *
 * Which file the Markdown goes into is the caller's business: this knows blocks, as `BlockEditor` does.
 */
import "@blocknote/mantine/style.css";
import "@/styles/blocks.css";

import { BlockNoteSchema } from "@blocknote/core";
import { filterSuggestionItems, SuggestionMenu } from "@blocknote/core/extensions";
import { BlockNoteView } from "@blocknote/mantine";
import {
  BlockTypeSelect,
  CreateLinkButton,
  FormattingToolbar,
  FormattingToolbarController,
  blockTypeSelectItems,
  getDefaultReactSlashMenuItems,
  useCreateBlockNote,
} from "@blocknote/react";
import { Sigma } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { load, saved, settle, type NoteBlock } from "@/note/markdown";
import { noteBlockSpecs, noteSchema } from "@/note/schema";
import { readIndex } from "@/refs/useIndex";

import { codeBlock } from "./code";
import { EquationButton, equationBlock, insertEquation, mathInline, mathKeys } from "./math";
import { SLASH_KEYS } from "./menus";
import { markdownPaste } from "./paste";
import { EMBED_TRIGGER, embedBlock, embedFor, refFor, refInline, refItems } from "./refs";
import { boardItem, Pickers, TextStyleButtons } from "./shared";
import { syntaxColours } from "./syntax";

const inlineContentSpecs = { ...noteSchema.inlineContentSpecs, ref: refInline, math: mathInline };

const cardSchema = BlockNoteSchema.create({
  blockSpecs: { ...noteBlockSpecs(), codeBlock: codeBlock(), embed: embedBlock(), equation: equationBlock() },
  inlineContentSpecs,
  styleSpecs: noteSchema.styleSpecs,
});

export interface FieldEditorProps {
  /** The field's Markdown, read once when the editor is made: while it is open, the editor's document is the field. */
  md: string;
  /** The field's Markdown after a change a person made — only when it differs from what was handed back last. */
  onChange(md: string): void;
  /** Store a picture and say what the Markdown should call it. */
  upload(file: File): Promise<string>;
  /** What the Markdown calls a picture → a URL the browser can load. */
  resolve(src: string): string;
  scheme: "light" | "dark";
  label: string;
  /** Escape, with no menu open: the person is done with the field. */
  onDone?(): void;
  /**
   * Called once the editor holds the caret, with how to type into it: the host keeps the letters
   * typed while the field was opening, and any that reach no editor after, and puts them in here.
   */
  bind?(insert: (text: string) => void): void;
}

/** A suggestion menu is open: Enter and Escape are its own. */
const menuOpen = () => !!document.querySelector(".bn-suggestion-menu, [data-dag-math-field]");

export default function FieldEditor(props: FieldEditorProps) {
  /* Read once: while the field is open, the editor's document is the field. */
  const [start] = useState(() => load(props.md));
  const loaded = useRef(start.loaded);
  const last = useRef(props.md);
  const latest = useRef(props);
  latest.current = props;

  const editor = useCreateBlockNote(
    {
      schema: cardSchema,
      extensions: [mathKeys, syntaxColours],
      initialContent: (start.blocks.length ? start.blocks : undefined) as never,
      uploadFile: (file: File) => latest.current.upload(file),
      resolveFileUrl: async (url: string) => latest.current.resolve(url),
      pasteHandler: markdownPaste,
    },
    [],
  );

  /* The map measured against the blocks as the editor holds them, then the caret at the end: a
     field is opened by a click or a key on it, and the person goes on from where its words stop. */
  useEffect(() => {
    loaded.current = settle(loaded.current, editor.document as unknown as NoteBlock[]);
    const lastBlock = editor.document[editor.document.length - 1];
    if (lastBlock) editor.setTextCursorPosition(lastBlock, "end");
    editor.focus();
    latest.current.bind?.((text) => {
      editor.focus();
      editor.insertInlineContent(text);
    });
  }, [editor]);

  const pickers = useMemo(
    () => ({
      ref: async (query: string) =>
        refItems((await readIndex()).docs, query, null, (d) => editor.insertInlineContent([refFor(d)] as never)),
      embed: async (query: string) =>
        refItems((await readIndex()).docs, query, null, (d) => {
          const at = editor.getTextCursorPosition().block;
          const empty = at.type === "paragraph" && Array.isArray(at.content) && at.content.length === 0;
          if (empty) editor.replaceBlocks([at], [embedFor(d)] as never);
          else editor.insertBlocks([embedFor(d)] as never, at, "after");
        }),
      slash: async (query: string) => {
        const allowed = new Set<string>(SLASH_KEYS);
        const items = getDefaultReactSlashMenuItems(editor).filter((i) => allowed.has((i as { key?: string }).key ?? ""));
        const ours: typeof items = [
          {
            title: "Equation",
            subtext: "A formula on a line of its own, in TeX",
            aliases: ["math", "latex", "tex", "formula", "katex"],
            group: "Basic blocks",
            icon: <Sigma size={18} />,
            onItemClick: () => insertEquation(editor as never),
          },
          boardItem("here", () =>
            editor.getExtension(SuggestionMenu)?.openSuggestionMenu(EMBED_TRIGGER, { deleteTriggerCharacter: true }),
          ),
        ];
        /* Each after the last of its own group: the menu heads a group wherever it starts, so one
           appended after another group would head "Basic blocks" twice, under one React key. */
        for (const item of ours) {
          const at = items.map((i) => i.group).lastIndexOf(item.group);
          items.splice(at < 0 ? items.length : at + 1, 0, item);
        }
        return filterSuggestionItems(items, query);
      },
    }),
    [editor],
  );

  const typeItems = useMemo(() => blockTypeSelectItems(editor).filter((i) => !i.props?.isToggleable), [editor]);

  const onChange = () => {
    const out = saved(loaded.current, editor.document as unknown as NoteBlock[]);
    loaded.current = out.loaded;
    const md = out.body.replace(/\n+$/, "");
    if (md === last.current) return;
    last.current = md;
    latest.current.onChange(md);
  };

  const onKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape" && !menuOpen()) {
      latest.current.onDone?.();
    }
  };

  return (
    /* Not `dag-field`: the panel's labels have that name, and its 12px would land on this editor. */
    <div className="dag-rich-field dag-rich-field--card" onKeyDownCapture={onKeyDownCapture}>
      <BlockNoteView
        editor={editor}
        className="dag-blocks dag-blocks--field"
        theme={props.scheme}
        onChange={onChange}
        slashMenu={false}
        formattingToolbar={false}
        sideMenu={false}
        emojiPicker={false}
        aria-label={props.label}
        data-dag-field-editor="card"
      >
        <Pickers pickers={pickers} />
        <FormattingToolbarController
          formattingToolbar={() => (
            <FormattingToolbar>
              <BlockTypeSelect key="type" items={typeItems} />
              <TextStyleButtons key="styles" />
              <EquationButton key="equation" />
              <CreateLinkButton key="link" />
            </FormattingToolbar>
          )}
        />
      </BlockNoteView>
    </div>
  );
}
