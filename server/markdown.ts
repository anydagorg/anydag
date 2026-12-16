/**
 * A note's Markdown read by the Rust core (#1183) for the two whole-vault questions that parse every
 * note — `/index`'s references and `/corpus`'s blocks — and **sent to remark instead wherever the two
 * could disagree**. See *The Markdown slice* in `docs/architecture/core.md`.
 *
 * micromark is about nine tenths of a cold index and of a cold corpus; comrak reads the same note in
 * about a hundredth of the time. It is not micromark, so the bar is: the same answer on every real
 * vault and every example of the CommonMark and GFM specs (`test/server/core-markdown.test.ts`),
 * comrak patched where the two disagreed on text people write (`core/vendor/comrak/PATCHES.md`), and
 * a guard below for every class of text where they still do, found by fuzzing
 * (`qa/props/markdown-core.test.ts`). What is read here is derived data, rebuilt from the files and
 * never written back, which is what lets a guard be a regular expression rather than a proof.
 *
 * A guard is true for every text of its class, and for some that are not, which then go to remark
 * for nothing. Each is tested on the text around what the core read as code: two parsers that agree
 * up to a point can only part where a construct opens in what both read as prose, so a `$`, a `~` or
 * a list marker inside agreed code cannot be where they part — and once no guard holds, all of the
 * code is agreed. That is what keeps a `[^…]` in a regular expression, an `ES_*` or a `$HOME` in
 * backticks, or a fence of shell from sending a technical note to remark. There are two kinds:
 *
 * - **`PLACED`**, about where code, math, tables and blocks are: tested with the code as backticks,
 *   so a `$` against a code span still shows, and the math as it is, since math is what they contest.
 * - **`PROSE`**, about emphasis, links, footnotes and HTML: tested with the code and the math blanked.
 *
 * The core also declines a text itself where only its tree can tell (`markdown.rs`' `declines`).
 * The rules applied to what comes back stay in TypeScript: `refsOfCandidates` (wikilinks, `dag:`
 * URLs, tasks) and `anchorsIn` (anchors) are the functions remark's answer goes through.
 *
 * Plain Node and pure `src/` imports only: it is bundled into the grammar's worker.
 */

import type { CandidatesOf, RefCandidate } from "../src/refs/extract";
import type { NoteRead, NotesOf } from "../src/search/corpus";
import { core, FAILED, type Native } from "./core";

type Guard = (md: string) => boolean;

/** A delimiter row: the text may hold a table. */
const TABLE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*\|/m;

/** Where GFM's link literals start: a scheme, `www.`, or an email's `@`. */
const LINK_LITERAL = /https?:\/\/|www\.|[\w.+-]@/i;

/** Tested with the code as backticks and the math as it is: where code, math, tables and blocks are. */
const PLACED: Record<string, Guard> = {
  /* `$$` that opens a math block with more after it on its line; or dollar runs of more than one length. */
  mathFence: (md) => md.includes("$$") && /^[ \t>*+\-\d.)]*\${2,}[^\S\n]*[^\s$][^$\n]*$/m.test(md),
  mathRuns: (md) => md.includes("$$") && (/(?<!\$)\$(?!\$)/.test(md) || md.includes("$$$") || md.includes("\\$")),
  /* A `$` against a backtick: which of math and code opens first is read differently. */
  mathTick: (md) => md.includes("$`") || md.includes("`$"),
  /* Emphasis against a dollar: which of math and emphasis closes first is read differently. */
  dollarEmphasis: (md) => md.includes("$") && /\$[*_]|[*_]\$/.test(md),
  /* A tilde against emphasis or a dollar, or tilde runs of two lengths: which closes first is read
     differently. */
  tilde: (md) => md.includes("~") && (/~[*_$]|[*_$]~/.test(md) || (md.includes("~~") && /(?<!~)~(?!~)/.test(md))),
  /* A link literal running into code or math: which of the two takes the mark is read differently. */
  autolinkCode: (md) => LINK_LITERAL.test(md) && /(?<!`)(?:https?:\/\/|www\.|[\w.+-]@)[^\s<`$]*[`$]/iu.test(md),
  /* A delimiter row a line or two under a line shaped like one: where the table starts is read
     differently. */
  tableTwice: (md) =>
    md.includes("-") && /^[ \t]*\|?[ \t]*:?-+:?[ \t]*\|[^\n]*\n(?:[^\n]*\n)?[ \t]*\|?[ \t]*:?-+:?[ \t]*\|/m.test(md),
  /* A wikilink with a `|` in a text that may hold a table, where the `|` may be a cell's end. */
  tableWikiBar: (md) => md.includes("[[") && /\[\[[^\]\n]*\|/.test(md) && TABLE.test(md),
  /* An indented line that is not a list item, then (blank lines apart) a numbered item: micromark
     opens no list there after indented code. */
  codeThenNumber: (md) =>
    /^(?: {4}|[ ]{0,3}\t)(?![ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$))[^\n]*\n(?:[ \t]*\n)*[ \t]*\d{1,9}[.)]/m.test(md),
  /* A line that is only list markers: the two disagree on when it opens an empty item. */
  bareMarker: (md) => /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*(?:[-*+]|\d{1,9}[.)])[ \t]*$/m.test(md),
  /* A link reference definition: what may follow one on the next line is read differently. */
  definition: (md) => md.includes("]:") && /^[ \t>]*\[[^\]\n]+\]:/m.test(md),
};

/** Tested with the code and the math blanked: emphasis, links, footnotes and HTML. */
const PROSE: Record<string, Guard> = {
  footnote: (md) => md.includes("[^"),
  /* A link literal followed, with no space between, by something that ends it or makes a reference;
     an email ends at a `#` whatever is before it, where a URL's is its fragment. */
  autolink: (md) =>
    LINK_LITERAL.test(md) &&
    (/(?:https?:\/\/|www\.|[\w.+-]@)[^\s<]*?(?:[[\]$&\\`<*~]|(?<![\p{L}\p{N}_&#/\\])#\d)/iu.test(md) ||
      /[\w.+-]@[^\s<]*?#/.test(md)),
  /* An email starting with `_`: micromark takes the `_` into the address, comrak may open emphasis. */
  emailUnderscore: (md) => md.includes("@") && /(?<![\w.+-])_[\w.+-]*@/.test(md),
  /* An escaped character before an emphasis mark: micromark reads what is before the mark differently. */
  escapeEmphasis: (md) => md.includes("\\") && /\\[!-/:-@[-`{-~][*_~]/.test(md),
  /* An underscore against an asterisk: micromark does not read the `_` as other punctuation. */
  underscoreStar: (md) => md.includes("_*") || md.includes("*_"),
  /* A line that opens an HTML block: when it may interrupt a paragraph, or a list item, differs. */
  html: (md) => md.includes("<") && /^[ \t>]*<(?:\/?[A-Za-z][A-Za-z0-9-]*(?:[\s/>]|$)|[!?])/m.test(md),
  /* A comment, a declaration or an instruction anywhere: where each ends is read differently. */
  htmlOther: (md) => md.includes("<!") || md.includes("<?"),
  /* A tab, then two spaces, at a line's end: micromark makes no hard break of it. */
  tabBreak: (md) => md.includes("\t") && /\t[ \t]* {2}\r?\n/.test(md),
};

const PLACED_TESTS = Object.values(PLACED);
const PROSE_TESTS = Object.values(PROSE);

/** A range's kind (`code_kind` in the binding). */
const SPAN = 0;
const BLOCK = 1;
const MATH = 2;

/**
 * `md` with the core's ranges of code and math — `count` of them from `code[3 * from]` on: UTF-16
 * start, end and kind — blanked, line ends and each line's leading indent and `>`s kept: for `PLACED`, the code as backticks and the math as
 * it is; for `PROSE`, both as spaces. **A code span or an equation across lines is never blanked**:
 * blocks are read before what is inside them, so a line in one can end the paragraph it is in —
 * a `$$` or an HTML line that one parser lets interrupt it and the other does not — and the span is
 * then no span at all. `md` whole when a range is not where code can start (a backtick, a `$` or a
 * `~`, or the first character after an indent, an indented block's), which would be the core's
 * position gone wrong: the guards see more, never less.
 */
function blank(md: string, code: ArrayLike<number>, from: number, count: number, view: "placed" | "prose"): string {
  let out = "";
  let at = 0;
  for (let i = from; i < from + count; i++) {
    const start = code[3 * i]!;
    const end = code[3 * i + 1]!;
    const kind = code[3 * i + 2]!;
    if (start < at || end < start || end > md.length || !opensCode(md, start)) return md;
    const text = md.slice(start, end);
    if ((kind === SPAN || kind === MATH) && text.includes("\n")) continue;
    if (view === "placed" && kind !== SPAN && kind !== BLOCK) continue;
    const fill = view === "placed" ? "`" : " ";
    /* Each line's indent and `>`s kept: a block's later lines are inside its range (#1183). */
    out +=
      md.slice(at, start) +
      text.replace(/([ \t>]*)([^\n]*)/g, (_, lead: string, rest: string) => lead + fill.repeat(rest.length));
    at = end;
  }
  return out + md.slice(at);
}

const opensCode = (md: string, at: number): boolean =>
  /[`$~]/.test(md[at] ?? "") || /^[ \t>]*[ \t]$/.test(md.slice(md.lastIndexOf("\n", at - 1) + 1, at));

/** Whether a guard holds, given the text's two blanked views. */
const guardedViews = (placed: string, prose: string): boolean =>
  PLACED_TESTS.some((t) => t(placed)) || PROSE_TESTS.some((t) => t(prose));

/** Whether a guard holds on the text as it is — what it would be if nothing said where its code is. */
export const guarded = (md: string): boolean => guardedViews(md, md);

/** `markdown_blocks`' kind codes, in order: `corpus.ts`' names for them. */
const BLOCK_KINDS = ["heading", "paragraph", "list", "quote", "code", "table", "equation"] as const;

let failed = false;

type Reader = Native & Required<Pick<Native, "markdownRefs" | "markdownBlocks">>;

/** The binding, when it has the Markdown slice and has not failed in this process. */
function native(): Reader | null {
  const n = failed ? null : core();
  return n?.markdownRefs && n.markdownBlocks ? (n as Reader) : null;
}

/** What the core made of one text, and how many ranges of code and math it found there. */
interface Read<T> {
  value: T;
  code: number;
}

/**
 * The texts read by the core in one call, each one's answer kept unless the core declined it or a
 * guard holds on it; `null` for the rest, which remark reads.
 */
function batch<T>(mds: string[], read: (sent: string[]) => { reads: (Read<T> | null)[]; code: Uint32Array }): (T | null)[] {
  const out = new Array<T | null>(mds.length).fill(null);
  if (!mds.length) return out;
  try {
    const { reads, code } = read(mds);
    let range = 0;
    reads.forEach((r, i) => {
      const md = mds[i]!;
      if (r && !guardedViews(blank(md, code, range, r.code, "placed"), blank(md, code, range, r.code, "prose"))) out[i] = r.value;
      range += r?.code ?? 0;
    });
  } catch (e) {
    console.warn(`anydag: the Rust core failed to read Markdown, remark reads it from now on: ${(e as Error)?.message ?? e}`);
    failed = true;
    out.fill(null);
  }
  return out;
}

/** `indexTexts`' reader of references, or `undefined` for remark's. */
export function candidatesOf(): CandidatesOf | undefined {
  const n = native();
  if (!n) return undefined;
  return (mds) =>
    batch(mds, (sent) => {
      const { counts, kinds, a, b, codeCounts, code } = n.markdownRefs(sent);
      const reads: (Read<RefCandidate[]> | null)[] = [];
      let at = 0;
      counts.forEach((count, i) => {
        if (count === FAILED) {
          reads.push(null);
          return;
        }
        const value: RefCandidate[] = [];
        for (const end = at + count; at < end; at++)
          value.push(
            kinds[at] === 0
              ? { type: "link", url: a[at]!, children: [{ type: "text", value: b[at]! }] }
              : kinds[at] === 1
                ? { type: "image", url: a[at]!, alt: b[at]! }
                : { type: "text", value: a[at]! },
          );
        reads.push({ value, code: codeCounts[i]! });
      });
      return { reads, code };
    });
}

/** `corpusTexts`' reader of note bodies, or `undefined` for remark's. */
export function notesOf(): NotesOf | undefined {
  const n = native();
  if (!n) return undefined;
  return (bodies) =>
    batch(bodies, (sent) => {
      const r = n.markdownBlocks(sent);
      const reads: (Read<NoteRead> | null)[] = [];
      let block = 0;
      let carrier = 0;
      r.blockCounts.forEach((count, i) => {
        const carriers = r.carrierCounts[i]!;
        if (count === FAILED) {
          reads.push(null);
          return;
        }
        const value: NoteRead = { blocks: [], carriers: [] };
        for (const end = block + count; block < end; block++)
          value.blocks.push({
            what: BLOCK_KINDS[r.kinds[block]!]!,
            line: r.lines[block]!,
            start: r.starts[block]!,
            end: r.ends[block]!,
            plain: r.plains[block]!,
          });
        for (const end = carrier + carriers; carrier < end; carrier++)
          value.carriers.push({
            start: r.carriers[3 * carrier]!,
            end: r.carriers[3 * carrier + 1]!,
            line: r.carriers[3 * carrier + 2]!,
          });
        reads.push({ value, code: r.codeCounts[i]! });
      });
      return { reads, code: r.code };
    });
}
