/**
 * The chrome's descriptions, and which of them are longer than the rule allows (#1210).
 *
 * `DESIGN.md`'s *One line or nothing*: a label that explains itself has no description, and one that
 * does not has one line of at most `MOST_WORDS` words. `check-design.mjs` counts the ones over it
 * against `scripts/chrome-descriptions.json`; this file is what a description is.
 *
 * - the `hint=` of a row (`Field` and whatever else takes one), and what a `Hint` holds;
 * - what an element draws whose class ends in one of `PART`, which is what the chrome calls the quiet
 *   line under a label or in an empty place (`dag-settings__desc`, `dag-field__hint`, `dag-panel__empty`);
 * - a `hint:` in an object, and every string of a constant named `…HINT…`, which a row reads later.
 *
 * A refusal is not one: an element with `role="alert"`, or whose class says it is a problem, is left
 * out, for a failure says what did not happen and what to do in as many words as it takes.
 *
 * The text is read from the source, not from a page: an expression this cannot read counts as one
 * word, a choice is each of its branches, and a button inside a line is a control, not its words.
 */
import ts from "typescript";

export const MOST_WORDS = 8;

const PART = /(?:^|\s)dag-[a-z0-9-]+__(?:hint|desc|scope|prose|none|empty|lede)(?=\s|$)/;
const PROBLEM = /--bad|problem|refused/;
const CONTROL = /^(?:button|Button|IconButton|select|details)$/;
/** What stands for an expression's text. One word, and glued to whatever it touches. */
const UNKNOWN = "x";

export const wordCount = (text) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

const longest = (all) => all.reduce((a, b) => (wordCount(b) > wordCount(a) ? b : a), "");

/** JSX's own rule for a line break in a text: the space around it goes, and one space joins the lines. */
const jsxText = (text) =>
  text
    .split("\n")
    .map((line, i, all) => {
      const from = i ? line.trimStart() : line;
      return i < all.length - 1 ? from.trimEnd() : from;
    })
    .filter(Boolean)
    .join(" ");

/** What `a && b`, `a || b`, `a ?? b` and `a + b` can draw. */
function operated({ left, right, operatorToken }) {
  switch (operatorToken.kind) {
    case ts.SyntaxKind.AmpersandAmpersandToken:
      return texts(right);
    case ts.SyntaxKind.BarBarToken:
    case ts.SyntaxKind.QuestionQuestionToken:
      return [...texts(left), ...texts(right)];
    case ts.SyntaxKind.PlusToken:
      return joined([texts(left), texts(right)]);
    default:
      return [UNKNOWN];
  }
}

/** What draws nothing: an element with no children, and the values React skips. */
const isNothing = (node) =>
  ts.isJsxSelfClosingElement(node) ||
  node.kind === ts.SyntaxKind.NullKeyword ||
  node.kind === ts.SyntaxKind.FalseKeyword ||
  (ts.isIdentifier(node) && node.text === "undefined");

/** Every text a node can draw. A run of several parts takes the longest of each, so it is one text. */
function texts(node) {
  if (!node || isNothing(node)) return [""];
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isJsxText(node)) return [jsxText(node.text)];
  if (ts.isTemplateExpression(node))
    return joined([[node.head.text], ...node.templateSpans.flatMap((s) => [texts(s.expression), [s.literal.text]])]);
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
    return texts(node.expression);
  if (ts.isJsxExpression(node)) return texts(node.expression);
  if (ts.isConditionalExpression(node)) return [...texts(node.whenTrue), ...texts(node.whenFalse)];
  if (ts.isBinaryExpression(node)) return operated(node);
  if (ts.isJsxFragment(node)) return joined(node.children.map(texts));
  if (ts.isJsxElement(node)) return exempt(node.openingElement) ? [""] : joined(node.children.map(texts));
  return [UNKNOWN];
}

function joined(parts) {
  const said = parts.filter((all) => all.some((t) => t.trim()));
  if (said.length === 1) return said[0];
  return [parts.map(longest).join("")];
}

const attribute = (opening, name) =>
  opening.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name)?.initializer;

const className = (opening) => {
  const value = attribute(opening, "className");
  return value ? texts(value).join(" ") : "";
};

function exempt(opening) {
  if (CONTROL.test(opening.tagName.getText())) return true;
  const role = attribute(opening, "role");
  return (role ? texts(role).includes("alert") : false) || PROBLEM.test(className(opening));
}

const isDescription = (opening) => opening.tagName.getText() === "Hint" || PART.test(className(opening));

/** Every description in one source file, with its line and how many words it draws. */
export function descriptions(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out = [];
  const add = (node, all) => {
    const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    for (const text of all) {
      const words = wordCount(text);
      if (words) out.push({ file, line, words, text: text.replace(/\s+/g, " ").trim() });
    }
  };
  /* Inside a description everything is its words already, so the walk stops there. */
  const visit = (node) => {
    if (ts.isJsxElement(node) && isDescription(node.openingElement)) {
      if (!exempt(node.openingElement)) add(node, joined(node.children.map(texts)));
      return;
    }
    if (ts.isJsxAttribute(node) && node.name.getText() === "hint") return add(node, texts(node.initializer));
    if (ts.isPropertyAssignment(node) && node.name.getText() === "hint") return add(node, texts(node.initializer));
    if (ts.isVariableDeclaration(node) && /(?:^|_)HINTS?(?:_|$)/.test(node.name.getText()) && node.initializer)
      return strings(node.initializer);
    ts.forEachChild(node, visit);
  };
  const strings = (node) => {
    if (ts.isStringLiteral(node) || ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node))
      return add(node, texts(node));
    ts.forEachChild(node, strings);
  };
  visit(tree);
  return out;
}

/** The two numbers the count file holds: Settings, whose aim is none, and everywhere else. */
export const areaOf = (file) => (file.startsWith("src/settings/") ? "settings" : "elsewhere");

/** The descriptions over the rule, grouped by area. */
export function tooLong(files) {
  const over = { settings: [], elsewhere: [] };
  for (const { file, source } of files)
    for (const d of descriptions(file, source)) if (d.words > MOST_WORDS) over[areaOf(file)].push(d);
  return over;
}

/** What is wrong between the counts held and the descriptions found: only a number that went up. */
export function overCount(held, over) {
  const problems = [];
  for (const [area, list] of Object.entries(over)) {
    const most = held[area] ?? 0;
    if (list.length <= most) continue;
    problems.push(
      `${area}: ${list.length} descriptions are longer than ${MOST_WORDS} words, and scripts/chrome-descriptions.json allows ${most}`,
      ...list.map((d) => `  ${d.file}:${d.line} (${d.words} words) ${d.text}`),
    );
  }
  return problems;
}
