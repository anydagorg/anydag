import type { ShapeKind } from "../../dsl/ir";
import type { Blueprint } from "./types";

/**
 * The Shapes section: the `sketch` vocabulary, as things to drop.
 *
 * Every other family in the library is a *statement about a system* — a service, an entity, a lane
 * — and the panel's sections are named for what those statements are made of. These are shapes, and
 * a person reaching for a rectangle is not thinking about layers, which is why they come first and
 * why `categoryOf` sends the whole dialect to one section rather than spreading it across four.
 *
 * **The coordinates live in the composition, not in the atoms.** A shape dropped from the panel gets
 * no `x=`, so `layout/sketch.ts` puts it in the reading-order grid clear of everything already
 * placed — dropping a button on top of the button you dropped a second ago is the one outcome
 * nobody wants. The `Wireframe` starter says where each of its parts goes, because there the
 * arrangement *is* the thing being handed over.
 *
 * `${?at}` is one prop carrying a whole coordinate — `x=24 y=104 w=272` — rather than four holes
 * whose empty spellings would each have to be swallowed separately. It follows the `${?meta}` rule
 * the rest of the library uses: nothing when empty, a leading space when not.
 */

/** No `icon`: the tray draws a shape's tile from the statement it writes (`src/render/ShapePicture.tsx`). */
const shape = (
  id: string,
  name: string,
  description: string,
  source: string,
  props: Record<string, string>,
  slot: string,
): Blueprint => ({ id, layer: 0, type: "sketch", name, description, source, props, slot });

/**
 * The geometric shapes, right after Box — a person opening Shapes to draw a circle should
 * not scroll past a text input to find it. Each is one bare shape with a word in it, dropped where
 * nothing else is, and its handles resize the shape itself (`loneShape` in `src/edit/build.ts`).
 *
 * `[kind, name, what it is, the words it arrives with]`.
 */
const GEOMETRY: [ShapeKind, string, string, string][] = [
  ["circle", "Circle", "a circle. Given one side, it stays round.", "Circle"],
  ["ellipse", "Ellipse", "an oval, wider than it is tall.", "Ellipse"],
  ["triangle", "Triangle", "a triangle, point up; its words sit in the wide part.", "Triangle"],
  ["diamond", "Diamond", "a decision, in a flowchart's own shape.", "Decide?"],
  ["hexagon", "Hexagon", "pointed left and right, a preparation step.", "Prepare"],
  ["pentagon", "Pentagon", "a pentagon, point up.", "Pentagon"],
  ["octagon", "Octagon", "an octagon, usually a stop sign.", "Stop"],
  ["star", "Star", "a five-pointed star.", "Star"],
  ["parallelogram", "Parallelogram", "input or output, in a flowchart.", "Input"],
  ["trapezoid", "Trapezoid", "a manual operation, in a flowchart.", "Manual step"],
  ["cylinder", "Cylinder", "a store, a database drawn as a drum.", "Database"],
  ["document", "Document", "a page with a wavy foot.", "Report"],
  ["stadium", "Stadium", "an outlined pill, a start or an end.", "Start"],
  ["cloud", "Cloud", "the internet, or anything somebody else runs.", "Internet"],
  ["callout", "Speech bubble", "something somebody says.", "Something to say"],
  ["arrow", "Block arrow", "a fat arrow pointing right.", "Next"],
];

export const SKETCH_ATOMS: Blueprint[] = [
  shape(
    "part-sketch-box",
    "Box",
    "sketch · a plain rectangle.",
    /* A new box starts centred, and says so: a box with no `align=` reads left, as it always has (#1212). */
    'box ${self} "${title}"${?meta} align=center${?at}',
    {
      title: "Box",
      meta: "",
      at: "",
    },
    "box",
  ),
  ...GEOMETRY.map(([kind, name, description, title]) =>
    shape(`part-sketch-${kind}`, name, `sketch · ${description}`, `${kind} \${self} "\${title}"\${?at}`, { title, at: "" }, kind),
  ),
  shape(
    "part-sketch-text",
    "Text",
    "sketch · a line of text, no chrome.",
    'text ${self} "${title}"${?at}',
    {
      title: "A line of text",
      at: "",
    },
    "txt",
  ),
  shape(
    "part-sketch-button",
    "Button",
    "sketch · a filled pill.",
    'button ${self} "${title}"${?at}',
    {
      title: "Continue",
      at: "",
    },
    "btn",
  ),
  shape(
    "part-sketch-input",
    "Input",
    "sketch · a field, its title the placeholder.",
    'input ${self} "${title}"${?at}',
    {
      title: "you@example.com",
      at: "",
    },
    "field",
  ),
  shape(
    "part-sketch-img",
    "Image",
    "sketch · a picture that is not there yet.",
    'img ${self} "${title}" "${caption}"${?at}',
    {
      title: "Image",
      caption: "a picture goes here",
      at: "",
    },
    "img",
  ),
  shape(
    "part-sketch-sticky",
    "Sticky",
    "sketch · a square of paper. Ochre unless you say otherwise.",
    'sticky ${self} "${title}"${?at}',
    {
      title: "Something to remember",
      at: "",
    },
    "note",
  ),
];

export const SKETCH_MOLECULES: Blueprint[] = [
  {
    id: "part-sketch-frame",
    layer: 1,
    type: "sketch",
    name: "Frame",
    description: "sketch · a phone or a window, with its own box.",
    slot: "screen",
    source: 'group ${self} "${title}"${?at} {\n  ${children}\n}',
    props: { title: "Screen", at: "w=320 h=480" },
    parts: [{ use: "part-sketch-text", props: { id: "${parent}_t", title: "Title", at: "x=24 y=48 w=272" } }],
  },
];

export const SKETCH_DIAGRAMS: Blueprint[] = [
  {
    id: "diagram-sketch",
    layer: 3,
    type: "sketch",
    name: "Wireframe",
    description: "A phone frame with a heading, two fields and a button.",
    icon: "LayoutTemplate",
    parts: [
      {
        use: "part-sketch-frame",
        props: { id: "phone", title: "Sign in", at: "x=0 y=0 w=320 h=440" },
        parts: [
          { use: "part-sketch-text", props: { id: "welcome", title: "Welcome back", at: "x=24 y=56 w=272" } },
          { use: "part-sketch-input", props: { id: "email", title: "you@example.com", at: "x=24 y=112 w=272" } },
          { use: "part-sketch-input", props: { id: "pw", title: "Password", at: "x=24 y=168 w=272" } },
          { use: "part-sketch-button", props: { id: "go", title: "Continue", at: "x=24 y=240 w=272" } },
        ],
      },
    ],
  },
];

/** The starter a new `sketch` fence begins as. `TEMPLATE_BY_TYPE` in `index.ts` reads this. */
export const SKETCH_TEMPLATE_IDS = ["diagram-sketch"];
