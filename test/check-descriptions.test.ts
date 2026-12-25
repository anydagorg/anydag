import { describe, expect, it } from "vitest";

// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import { descriptions, overCount, tooLong } from "../scripts/lib/descriptions.mjs";

/**
 * **What counts as a description, and how long it is** (#1210): the reading `scripts/check-design.mjs`
 * holds to `scripts/chrome-descriptions.json`. Held here because a miss is silent: a line the reading
 * does not see is a line nobody has to answer for.
 */
const words = (source: string): number[] => descriptions("src/a.tsx", source).map((d: { words: number }) => d.words);

describe("descriptions", () => {
  it("reads a row's hint, a Hint, and an element whose class is a description's", () => {
    expect(words('<Field label="Text size" hint="A board keeps its own zoom." />')).toEqual([6]);
    expect(words("<Hint>One two three.</Hint>")).toEqual([3]);
    expect(words('<p className="dag-field__hint">One two.</p>')).toEqual([2]);
    expect(words('<p className="dag-panel__empty dag-voice-fact">Nothing matches.</p>')).toEqual([2]);
  });

  it("reads a hint kept in an object or a constant", () => {
    expect(words('const rows = [{ label: "A", hint: "One two three" }]')).toEqual([3]);
    expect(words('const AI_SWITCH_HINT = { prompts: "One two", chat: "One" }')).toEqual([2, 1]);
  });

  it("counts each branch of a choice, and nothing for the branch that draws nothing", () => {
    expect(words('<Field hint={on ? "One two three" : "One"} />')).toEqual([3, 1]);
    expect(words('<Field hint={on ? "One two" : undefined} />')).toEqual([2]);
    expect(words('<Hint>{on ? "One two three" : "One"}</Hint>')).toEqual([3, 1]);
  });

  it("counts an expression it cannot read as one word, and a line broken over two as one line", () => {
    expect(words("<Hint>Automatic uses {name}.</Hint>")).toEqual([3]);
    expect(words("<Field hint={`Automatic uses ${name}.`} />")).toEqual([3]);
    expect(words("<Hint>\n  One two\n  three four\n</Hint>")).toEqual([4]);
  });

  it("leaves out a refusal, a control and what is not a description", () => {
    expect(words('<p className="dag-field__hint" role="alert">That did not save.</p>')).toEqual([]);
    expect(words('<p className="dag-field__hint dag-field__hint--bad">That did not save.</p>')).toEqual([]);
    expect(words('<Field hint={bad ? <span role="alert">That did not save.</span> : "One two"} />')).toEqual([2]);
    expect(words("<Hint>One two <Button>Three four five</Button></Hint>")).toEqual([2]);
    expect(words('<p className="dag-note__body">One two three.</p>')).toEqual([]);
  });
});

describe("the count", () => {
  const long = "one two three four five six seven eight nine";
  const at = (file: string, hint: string) => ({ file, source: `<Field hint="${hint}" />` });

  it("holds nine words and lets eight pass, in Settings and elsewhere apart", () => {
    const over = tooLong([
      at("src/settings/panes/A.tsx", long),
      at("src/ui/B.tsx", long),
      at("src/ui/C.tsx", long.replace(" nine", "")),
    ]);
    expect(over.settings.map((d: { file: string }) => d.file)).toEqual(["src/settings/panes/A.tsx"]);
    expect(over.elsewhere.map((d: { file: string }) => d.file)).toEqual(["src/ui/B.tsx"]);
  });

  it("fails a count that went up, naming each one, and passes one that held or went down", () => {
    const over = tooLong([at("src/ui/B.tsx", long)]);
    expect(overCount({ settings: 0, elsewhere: 0 }, over)).toEqual([
      expect.stringContaining("elsewhere: 1 descriptions"),
      expect.stringContaining("src/ui/B.tsx:1 (9 words)"),
    ]);
    expect(overCount({ settings: 0, elsewhere: 1 }, over)).toEqual([]);
    expect(overCount({ settings: 0, elsewhere: 5 }, over)).toEqual([]);
  });
});
