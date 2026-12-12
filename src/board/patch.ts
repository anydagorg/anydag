import { linkTextsOf, removeRefs, retextLinks } from "../dsl/restate";
import { serializeAttrs, str, type Attrs, type AttrValue } from "./attrs";
import { BOM, eolAt, eolOf, lf, withEol } from "./eol";
import { rewriteFenceAttrs, type RawFence } from "./fences";
import { withMeta } from "./meta";
import { locateItems, renderFence, type Located } from "./locate";
import { isItemType, isLinkType } from "./types";

/**
 * Changing a board file on someone's behalf, without touching anything they did not mean to change.
 *
 * **Browser-free**: the Vite plugin imports this, so the server rewrites exactly the bytes the
 * client is showing. Same reason `fences.ts` and `locate.ts` are shared.
 *
 * A board file is the durable document — a person opens it, Claude writes it, git tracks it. So an
 * edit made on the canvas has to come back as the smallest possible change to that document: one
 * fence line for a move, one body for a retype, one block gone for a delete, one block appended for
 * a paste. Anything larger and a drag would show up in a diff as a rewrite of the whole board.
 *
 * Four kinds of op, all addressed by the id `parseBoard` shows — which for an anonymous item is the
 * auto id, and `locateItems` is what makes those two agree. **Every id in a patch is read from the
 * text the patch was made against**: an auto id is a place, so an op that runs after another has
 * written follows the block it named (`Marks`), never the name again (#901).
 *
 * **The file's line endings and BOM are the file's** (`eol.ts`). A body in an op is read as LF
 * whatever it was sent as; what is written takes the line endings of the block it replaces, or the
 * file's for a new one, and a BOM stays at offset 0. A CRLF board edited here comes back as its LF
 * twin's edit in CRLF, and a mixed one keeps every line it was not asked to touch (#391, #392).
 */

/** Set attributes on an item's fence line (`null` removes one), replace its body, or both. */
export interface SetOp {
  id: string;
  /**
   * Change what kind of item this is — the fence's info word.
   *
   * Only one thing needs it, and it could not be done any other way: converting a Mermaid paste
   * moves the content into the dialect it was written for, and a `graph LR` pasted into an `arch`
   * fence is a `flow`. Remove-and-insert would do it at the cost of a new id, which loses the
   * selection, every link that named it, and the item's place in the file.
   */
  type?: string;
  /**
   * Unpinning is a real operation, not a curiosity: an item with no `x`/`y` is one the auto-flow
   * owns, and going back to that is how you undo a drag.
   */
  attrs?: Record<string, AttrValue | null>;
  /** The DSL, markdown or caption between the fences. */
  body?: string;
}

/**
 * Delete an item: its fence lines, its body, and the blank line that separated it — and every link
 * that named it, or a card inside it, out of every `edges` fence (see `dropLinks`).
 */
interface RemoveOp {
  id: string;
  remove: true;
}

/** A new item. Its id is the client's to choose, because the client holds the selection. */
export interface NewItem {
  type: string;
  attrs: Record<string, AttrValue>;
  body: string;
}

/** Append an item at the end of the file, or directly after another item. */
export interface InsertOp {
  insert: NewItem;
  after?: string;
}

/**
 * Set keys in the document's frontmatter; `null` removes one.
 *
 * The pages a board has are declared there and nowhere else, so adding, renaming or removing one
 * could not be expressed as an op at all — a page was something only a text editor could make. It
 * rides here rather than in a route of its own so that it goes through the same `base` check, the
 * same history entry and the same undo as every other edit; a page added and a card moved onto it
 * are one action, and one ctrl+Z should take back both.
 *
 * Keys the board does not know are preserved: this merges into what is there rather than replacing
 * it, and changes only the lines of the keys it sets (`meta.ts`, #648).
 */
export interface MetaOp {
  meta: Record<string, unknown>;
}

/**
 * Where a move sends an item: to the front or back of its page's stacking order, or beside a
 * named item.
 *
 * Stacking *is* fence order — the item written last in the file draws last, and so on top. "Front"
 * and "back" only make sense among items sharing a page, because nothing on a different page is
 * ever drawn in the same stack; `before`/`after` name an item directly and carry no such
 * restriction, the same way `InsertOp.after` does not.
 */
type MoveTarget = "front" | "back" | { before: string } | { after: string };

/** Cut an item's whole block out and paste it back in, front, back, or beside a named item. */
interface MoveOp {
  id: string;
  move: MoveTarget;
}

export type PatchOp = SetOp | RemoveOp | InsertOp | MetaOp | MoveOp;

export type PatchResult = { ok: true; text: string } | { ok: false; error: string };

const isInsert = (op: PatchOp): op is InsertOp => "insert" in op;
const isRemove = (op: PatchOp): op is RemoveOp => "remove" in op && op.remove === true;
const isMeta = (op: PatchOp): op is MetaOp => "meta" in op;
const isMove = (op: PatchOp): op is MoveOp => "move" in op;

/**
 * Between two blocks: exactly one blank line, which is how every board here is written, in the
 * line ending `eol`. A BOM alone on the left is the start of the file, not a block.
 */
function join(left: string, right: string, eol = "\n"): string {
  const a = left.replace(/(?:\r?\n)+$/, "");
  const b = right.replace(/^(?:\r?\n)+/, "");
  if (!a || a === BOM) return a + b;
  if (!b) return `${a}${eol}`;
  return `${a}${eol}${eol}${b}`;
}

/* Exported for `rename.ts`, which pins an id onto a fence exactly as a `SetOp` does when a drag
   pins an unnamed item — one implementation of "add or replace the id", not two. */
export function attrsOf(item: Located): Attrs {
  /* A copy, so an op that fails part-way has not mutated the located list. */
  return { map: { ...item.attrs.map }, order: [...item.attrs.order] };
}

function setAttrs(attrs: Attrs, patch: Record<string, AttrValue | null>): void {
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete attrs.map[key];
      attrs.order = attrs.order.filter((k) => k !== key);
      continue;
    }
    if (!(key in attrs.map)) attrs.order.push(key);
    attrs.map[key] = value;
  }
}

/** The id first, as `parseAttrs` orders it when written as `#id`. */
export function withId(attrs: Record<string, AttrValue>, id: string): Attrs {
  const rest = Object.entries(attrs).filter(([k]) => k !== "id");
  return { map: Object.fromEntries([["id", id], ...rest]), order: ["id", ...rest.map(([k]) => k)] };
}

/** Where an op writes, as an offset into the text it came in: an append writes past everything. */
function writesAt(op: PatchOp, byId: ReadonlyMap<string, Located>): number {
  if (!isInsert(op)) return byId.get((op as SetOp).id)!.start;
  return op.after === undefined ? Infinity : byId.get(op.after)!.end;
}

/**
 * Apply every op, or none.
 *
 * Ops are applied last-block-first. Each rewrite changes the length of the text it touches, which
 * moves every offset after it; going backwards means the offsets computed by the single
 * `locateItems` at the top stay valid for every op that has not run yet.
 */
/**
 * An unclosed fence with a new body: the text after the old body is the file's final line break or
 * nothing. A fence whose opener's break was the file's last had no body line, and keeps a final
 * break after its new one.
 */
function unclosedBody(out: string, fence: RawFence, written: string, eol: string): string {
  const empty = fence.bodyEnd === fence.bodyStart && fence.bodyStart === out.length;
  return out.slice(0, fence.bodyStart) + written + (empty && written ? eol : out.slice(fence.bodyEnd));
}

export function applyPatch(text: string, ops: PatchOp[]): PatchResult {
  const located = locateItems(text, isItemType);
  const byId = new Map<string, Located>();
  for (const it of located.items) byId.set(it.id, it);

  /* Two inserts naming one id would both land, and the board would then number the second — an
     item the caller cannot address by the name it gave it. */
  const inserting = new Set<string>();
  for (const op of ops) {
    if (isMeta(op)) continue;
    if (isInsert(op)) {
      const id = op.insert.attrs.id;
      if (typeof id !== "string" || !id) return { ok: false, error: "an inserted item needs an id" };
      if (byId.has(id)) return { ok: false, error: `an item \`${id}\` already exists` };
      if (inserting.has(id)) return { ok: false, error: `two inserts name the id \`${id}\`` };
      inserting.add(id);
      if (!isItemType(op.insert.type)) return { ok: false, error: `unknown item type \`${op.insert.type}\`` };
      if (op.after !== undefined && !byId.has(op.after)) return { ok: false, error: `no item \`${op.after}\`` };
      continue;
    }
    if (!byId.has(op.id)) return { ok: false, error: `no item \`${op.id}\`` };
    if (isMove(op) && typeof op.move !== "string") {
      const target = "before" in op.move ? op.move.before : op.move.after;
      if (!byId.has(target)) return { ok: false, error: `no item \`${target}\`` };
    }
    if (!isRemove(op) && !isMove(op) && op.type !== undefined && !isItemType(op.type))
      return { ok: false, error: `unknown item type \`${op.type}\`` };
  }

  /*
   * An append has no offset, so it cannot join the descending sort — it has to run after it.
   *
   * Scoring one `Infinity` looked like it said the same thing, and did until two arrived together:
   * `Infinity - Infinity` is `NaN`, the comparator fell through to its tie-break, and the appends
   * ran backwards. A three-item paste landed in the file as C, B, A — invisible on the canvas,
   * because a paste writes `x`/`y` on every item, and wrong in the document, the diff, and the
   * order the auto-flow would have used.
   */
  const isAppend = (op: PatchOp): boolean => isInsert(op) && op.after === undefined;
  const at = (op: PatchOp): number => writesAt(op, byId);
  /* `MoveOp` joins neither bucket: it touches two places, not one, so it cannot carry a single
     offset into this sort the way every other op here can — see `applyMove`. It runs in its own
     pass below, after everything with a single offset and before the frontmatter. */
  const ordered = [
    ...ops
      .filter((op) => !isAppend(op) && !isMeta(op) && !isMove(op))
      .map((op, i) => ({ op, i }))
      .sort((a, b) => at(b.op) - at(a.op) || b.i - a.i)
      .map(({ op }) => op),
    ...ops.filter(isAppend),
  ];

  const marks = markMoves(ops, byId);

  /* Line endings are read off the text as it came in: every offset below is into it, and an op
     only ever writes over its own block. */
  const fileEol = eolOf(text);
  let out = text;
  const follow = follower(marks);
  for (const op of ordered) {
    follow(out.length, at(op));
    if (isInsert(op)) {
      const { type, attrs, body } = op.insert;
      if (op.after === undefined) {
        const block = renderFence(type, serializeAttrs(withId(attrs, attrs.id as string)), body, fileEol);
        out = `${join(out, block, fileEol)}${fileEol}`;
      } else {
        const after = byId.get(op.after)!;
        const eol = eolAt(text, after.start);
        const block = renderFence(type, serializeAttrs(withId(attrs, attrs.id as string)), body, eol);
        out = join(join(out.slice(0, after.end), block, eol), out.slice(after.end), eol);
      }
      continue;
    }

    /* Never true — `ordered` excludes both by construction — but TS cannot see that through a
       plain `.filter()`, so this is what narrows `MetaOp` and `MoveOp` back out of the union for
       everything below, the same way the removed `isMeta` branch used to. */
    if (isMeta(op) || isMove(op)) continue;

    const item = byId.get(op.id)!;
    /* The item's own line ending, read off its first line: a CRLF card in a mixed file stays CRLF. */
    const eol = eolAt(text, item.start);

    if (isRemove(op)) {
      out = join(out.slice(0, item.start), out.slice(item.end), eol);
      continue;
    }

    const attrs = attrsOf(item);
    if (op.attrs) setAttrs(attrs, op.attrs);
    /* An item nobody named keeps the id it was parsed with, written down now: `locateItems` skips
       a written id when numbering, so the next anonymous item of the type still counts from where
       it did, and the client's selection still points at something. */
    if (op.attrs && !("id" in attrs.map)) {
      attrs.map.id = item.id;
      attrs.order.unshift("id");
    }
    /* LF, as `item.body` is: an agent's CRLF body is the same body, not a change to every line. */
    const sent = op.body === undefined ? undefined : lf(op.body);
    const body = sent ?? item.body;

    if (item.prose) {
      /* Loose prose has no fence line to carry an attribute, so setting one wraps it. */
      if (!op.attrs) {
        out = out.slice(0, item.start) + withEol(body.trim(), eol) + out.slice(item.end);
        continue;
      }
      out = out.slice(0, item.start) + renderFence("md", serializeAttrs(attrs), body, eol) + out.slice(item.end);
      continue;
    }

    const fence = item.fence!;
    const attrText = serializeAttrs(attrs);

    /* A retype is a rewrite of the whole block: the info word is on the opening fence line, which
       `rewriteFenceAttrs` deliberately does not touch — it rewrites only what is inside the braces. */
    if (op.type !== undefined && op.type !== item.type) {
      out = out.slice(0, fence.openStart) + renderFence(op.type, attrText, body, eol) + out.slice(fence.blockEnd);
      continue;
    }

    if (sent !== undefined && sent !== item.body) {
      /* A body that closes its own fence — a markdown item quoting a code sample — needs longer
         backticks than the fence has, and that is a rewrite of the block rather than of the body. */
      const ticks = /^[ \t]*(`+)/.exec(out.slice(fence.openStart, fence.openEnd))?.[1]?.length ?? 3;
      const needs = Math.max(3, ...[...sent.matchAll(/^[ \t]*(`{3,})[ \t]*$/gm)].map((m) => m[1]!.length + 1));
      if (needs > ticks) {
        out = out.slice(0, fence.openStart) + renderFence(item.type, attrText, sent, eol) + out.slice(fence.blockEnd);
        continue;
      }
      const written = withEol(sent, eol);
      const bodyStart = fence.bodyStart;
      if (!fence.closed) {
        /* An unclosed fence runs to the end of the file. What follows its body is the file's final
           line break, if it has one, and it stays (#645); when the open line is the last line, the
           body goes after its break, or after a new one. */
        out = bodyStart > fence.openEnd ? unclosedBody(out, fence, written, eol) : `${out}${eol}${written}`;
      } else {
        const closeStart = out.lastIndexOf("\n", fence.blockEnd - 1) + 1;
        /* Zero body lines and one empty body line both read back as `""`; only the offsets tell
           them apart, and the rewrite has to put back whichever shape it found. The last body
           line's break is outside `bodyEnd`, so it stays as it was written. */
        const lines = closeStart > bodyStart;
        if (sent === "") out = out.slice(0, bodyStart) + out.slice(closeStart);
        else if (lines) out = out.slice(0, bodyStart) + written + out.slice(fence.bodyEnd);
        else out = `${out.slice(0, bodyStart)}${written}${eol}${out.slice(bodyStart)}`;
      }
    }

    if (op.attrs) {
      const next = rewriteFenceAttrs(out, fence, attrText);
      if (next === null) return { ok: false, error: `item \`${op.id}\` is not on a fence line any more` };
      out = next;
    }
  }

  /* Moves, each against the board as the previous one left it — see `applyMove`. Frontmatter is
     last of all: it sits before every item, so writing it earlier would move every offset the
     moves above still had to read. */
  follow(out.length, Infinity);
  for (const op of ops) if (isMove(op)) out = applyMove(out, op, marks);
  for (const op of ops) if (isMeta(op)) out = withMeta(out, located, op.meta);

  const gone = new Set(ops.filter(isRemove).map((op) => op.id));
  return { ok: true, text: gone.size ? dropLinks(out, gone) : out };
}

/**
 * `text` with every link naming a removed item taken out of every `edges` fence, on every page.
 *
 * **A delete takes its links with it**. A link whose end is not on the board is
 * `EB_LINK_UNKNOWN_ITEM`, an error: a card copied, linked to, then deleted left a board reporting
 * a problem about something nobody could see any more, on a fence the person never touched. So it is
 * the same promise `removeNode` makes one level down — a delete never leaves a board that does not
 * parse — kept here rather than in the page's gesture, so a delete from the CLI or over MCP keeps it
 * too. The statement goes by `removeNode`'s rules: a bus loses a source, a chain is split and never
 * collapsed into a link nobody drew.
 *
 * Only what *this* patch removed. A link that already named nothing is somebody's typing, and a write
 * that tidied it would be a change the caller did not ask for. An empty fence stays, as it does when
 * its last link is deleted by hand.
 *
 * **And what a link carried goes with it, or comes off it** (#1170). The text card on a line is the
 * line's, so a link this patch took away takes its `text=` card too, and anything linked to that
 * card in turn. A card removed by itself leaves the line, without the `text=` that named it.
 *
 * `arch1.db` is a card inside item `arch1` unless an item is called `arch1.db` — `parseBoard`'s
 * resolver, which tries the whole string first; `renameItemId` reads a reference the same way.
 */
function dropLinks(text: string, gone: ReadonlySet<string>): string {
  const located = locateItems(text, isItemType);
  const live = new Set(located.items.map((it) => it.id));
  const named = (word: string): boolean => {
    if (gone.has(word)) return true;
    if (live.has(word)) return false;
    const dot = word.lastIndexOf(".");
    return dot > 0 && gone.has(word.slice(0, dot));
  };
  const ops: PatchOp[] = [];
  const bare = new Map([...gone].map((id) => [id, null]));
  const before = new Set<string>();
  const after = new Set<string>();
  for (const it of located.items) {
    if (!isLinkType(it.type)) continue;
    const body = removeRefs(retextLinks(it.body, bare), named);
    for (const id of linkTextsOf(it.body)) before.add(id);
    for (const id of linkTextsOf(body)) after.add(id);
    if (body !== it.body) ops.push({ id: it.id, body });
  }
  if (ops.length === 0) return text;
  for (const it of located.items) {
    if ((it.type === "md" || it.type === "note") && before.has(it.id) && !after.has(it.id)) ops.push({ id: it.id, remove: true });
  }
  /* The bodies go back through the one writer that knows how a fence's body is spliced. It comes
     back here only for the cards removed with their lines, and each time there are fewer. */
  const done = applyPatch(text, ops);
  return done.ok ? done.text : text;
}

/**
 * Where each block a move names starts, in the text as it now stands. `md-2` is "the second `md`
 * without a name", so after any write it may be another card: a move follows the block's offset
 * through the writes instead. A block this patch removes has no mark.
 */
type Marks = Map<string, number>;

function markMoves(ops: PatchOp[], byId: ReadonlyMap<string, Located>): Marks {
  const named = ops
    .filter(isMove)
    .flatMap((op) => [op.id, ...(typeof op.move === "string" ? [] : ["before" in op.move ? op.move.before : op.move.after])]);
  const marks: Marks = new Map(named.map((id) => [id, byId.get(id)!.start]));
  for (const op of ops.filter(isRemove)) marks.delete(op.id);
  return marks;
}

/** Move every mark at or past `from` by `by` characters. */
function shift(marks: Marks, from: number, by: number): void {
  for (const [id, at] of marks) if (at >= from) marks.set(id, at + by);
}

/**
 * Told the text's length and where each op writes, before it does: what the op before wrote moved
 * every mark past the place it wrote at.
 */
function follower(marks: Marks): (length: number, at: number) => void {
  let last = { length: 0, at: Infinity };
  return (length, at) => {
    shift(marks, last.at + 1, length - last.length);
    last = { length, at };
  };
}

const pageOf = (it: Located): string => str(it.attrs, "page") ?? "page-1";

/**
 * Where a move's item is going: the target item, and which side of it. `null` means there is nothing
 * to reorder against: a solo item on its page, a target that is the mover, or one this patch removed.
 */
function moveTarget(
  move: MoveTarget,
  mover: Located,
  items: Located[],
  holding: (id: string) => Located | undefined,
): { item: Located; side: "before" | "after" } | null {
  if (typeof move === "string") {
    const onPage = items.filter((it) => it !== mover && pageOf(it) === pageOf(mover));
    if (onPage.length === 0) return null;
    return move === "front" ? { item: onPage[onPage.length - 1]!, side: "after" } : { item: onPage[0]!, side: "before" };
  }
  const item = holding("before" in move ? move.before : move.after);
  return item && item !== mover ? { item, side: "before" in move ? "before" : "after" } : null;
}

/**
 * The block as it is written in its new place. An item nobody named — or one named by its place
 * because its `#id` was taken — has the id it was asked for written down, the same rule `SetOp`
 * follows when a drag pins an unnamed item: reordering the file changes which anonymous item is met
 * first, and without this the mover and its neighbour could trade identities.
 */
function movedBlock(text: string, mover: Located, id: string, eol: string): string {
  if (mover.prose) return renderFence("md", serializeAttrs(withId({}, id)), mover.body, eol);
  if (str(mover.attrs, "id") === id) return text.slice(mover.start, mover.end);
  const attrs = attrsOf(mover);
  attrs.map.id = id;
  if (!attrs.order.includes("id")) attrs.order.unshift("id");
  return renderFence(mover.type, serializeAttrs(attrs), mover.body, eol);
}

/**
 * Cut one item's whole block out and paste it back in — front, back, or beside a named item.
 *
 * Every other writer in this file earns its "descending offset" sort because it touches exactly one
 * place; a move touches two, on either side of each other. Both are found in the text as it stands,
 * **before anything is cut** — looking for the target afterwards named it by a place the cut had
 * just changed (#901) — and the later of the two is written first, so the earlier offset still
 * holds.
 */
function applyMove(text: string, op: MoveOp, marks: Marks): string {
  const { items } = locateItems(text, isItemType);
  const holding = (id: string): Located | undefined => {
    const at = marks.get(id);
    return at === undefined ? undefined : items.find((it) => it.start <= at && at < it.end);
  };
  const mover = holding(op.id);
  const target = mover && moveTarget(op.move, mover, items, holding);
  if (!mover || !target) return text;

  const eol = eolAt(text, mover.start);
  const block = movedBlock(text, mover, op.id, eol);
  const at = target.side === "after" ? target.item.end : target.item.start;
  let out = text;
  let landed = 0;
  const cut = (): void => {
    const next = join(out.slice(0, mover.start), out.slice(mover.end), eol);
    shift(marks, mover.start + 1, next.length - out.length);
    if (landed > mover.start) landed += next.length - out.length;
    out = next;
  };
  const paste = (): void => {
    const head = join(out.slice(0, at), block, eol);
    const next = join(head, out.slice(at), eol);
    shift(marks, at, next.length - out.length);
    landed = head.length - block.length;
    out = next;
  };
  if (at >= mover.end) {
    paste();
    cut();
  } else {
    cut();
    paste();
  }
  marks.set(op.id, landed);
  return out;
}
