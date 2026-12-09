/**
 * Generators for the layout properties: for each of the fourteen diagram types, a source that
 * *reads* — a person or an agent wrote it carefully, so the parser has nothing to say against it —
 * and that is built to give the layout something to do: long and wide titles, several lines of meta,
 * groups in groups, lanes, loops, self-loops, labelled edges, rows with ports, dates that run
 * together, a branch that merges back. Nothing here is a half-typed line (that is `grammar.test.ts`).
 *
 * Words carry no quote, backtick, brace or `NaN`/`Infinity` (a path with those would hide a defect
 * behind a label), but they do carry Unicode, CJK and a very long title.
 */
import fc from "fast-check";

export const GRAPH_TYPES = [
  "flow",
  "activity",
  "erd",
  "state",
  "arch",
  "class",
  "usecase",
  "c4",
  "mindmap",
  "timeline",
  "gitgraph",
  "sketch",
] as const;
type GraphType = (typeof GRAPH_TYPES)[number];
export type Type = GraphType | "sequence" | "chart";

/** The one title that wraps past three lines. */
export const LONG = "A considerably longer title that has to wrap inside the card it is drawn on, twice or more";
const WORDS = [
  "Upload",
  "Store the raw file",
  "Any text found?",
  "Ünïcödé café",
  "日本語のタイトル",
  "🎉 launch",
  "ingest",
  "a",
  LONG,
  "pdf · docx · 20 MB",
  "x—y",
  "POST /attempt",
];
const word = fc.constantFrom(...WORDS);
/** One to three words, joined. */
const text = fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => w.join(" "));
const q = (s: string) => `"${s}"`;
const HUES = ["", " hue=teal", " hue=coral", " hue=indigo", " hue=ochre"];
const hue = fc.constantFrom(...HUES);
const small = (n: number) => fc.integer({ min: 1, max: n });
const pick = <T>(xs: readonly T[]) => fc.constantFrom(...xs);

/** `n0`…`n(k-1)`. */
const ids = (k: number) => Array.from({ length: k }, (_, i) => `n${i}`);

/** Edges between the ids: any pair, so loops, back edges and parallel edges all come up. */
const edgesOf = (k: number, arrows: readonly string[], max = 12) =>
  fc.array(
    fc.record({
      a: fc.integer({ min: 0, max: k - 1 }),
      b: fc.integer({ min: 0, max: k - 1 }),
      arrow: pick(arrows),
      label: fc.option(text, { nil: undefined }),
    }),
    { maxLength: max },
  );
type Edge = { a: number; b: number; arrow: string; label?: string | undefined };
const edgeLines = (es: Edge[], names: string[]) =>
  es.map((e) => `${names[e.a]} ${e.arrow} ${names[e.b]}${e.label ? ` ${q(e.label)}` : ""}`);

/** Where each of `k` things goes among `groups` containers, or loose (`-1`). */
const homes = (k: number, groups: number) => fc.array(fc.integer({ min: -1, max: groups - 1 }), { minLength: k, maxLength: k });

/* ---------------------------------------------------------------------------------- flow, activity */

/** The declarations, loose when there are no lanes, else each in the lane it is at home in (a loose one in the first). */
const inLanes = (names: string[], decl: (i: number) => string, lanes: number, home: number[], hues: string[]): string[] => {
  if (lanes === 0) return names.map((_, i) => decl(i));
  return Array.from({ length: lanes }, (_, l) => {
    const mine = names.map((_, i) => i).filter((i) => (home[i]! < 0 ? 0 : home[i]!) === l);
    return [`lane l${l} "Lane ${l}"${hues[l] ?? ""} {`, ...mine.map((i) => `  ${decl(i)}`), "}"];
  }).flat();
};

/** What flow and activity share: how many, in which lane, of which kind, titled, and joined by which edges. */
const laned = (maxK: number, maxLanes: number, kinds: string[]) =>
  fc.record({ k: small(maxK), lanes: fc.integer({ min: 0, max: maxLanes }) }).chain(({ k, lanes }) =>
    fc.record({
      k: fc.constant(k),
      lanes: fc.constant(lanes),
      home: homes(k, Math.max(1, lanes)),
      kinds: fc.array(pick(kinds), { minLength: k, maxLength: k }),
      title: fc.array(text, { minLength: k, maxLength: k }),
      edges: edgesOf(k, ["-->"]),
    }),
  );

const flow = laned(8, 3, ["step", "step", "step", "decision"])
  .chain((b) =>
    fc.record({
      b: fc.constant(b),
      flags: fc.array(pick(["", "", "", " stop", " wait", " done", " async"]), { minLength: b.k, maxLength: b.k }),
      meta: fc.array(fc.option(text, { nil: undefined }), { minLength: b.k, maxLength: b.k }),
      hues: fc.array(hue, { minLength: 3, maxLength: 3 }),
    }),
  )
  .map(({ b, flags, meta, hues }) => {
    const names = ids(b.k);
    const decl = (i: number) =>
      `${b.kinds[i]} ${names[i]} ${q(b.title[i]!)}${meta[i] && b.kinds[i] === "step" ? ` ${q(meta[i]!)}` : ""}${flags[i]}`;
    return [...inLanes(names, decl, b.lanes, b.home, hues), ...edgeLines(b.edges, names)].join("\n");
  });

const activity = laned(7, 2, ["action", "action", "decision", "fork", "join"])
  .chain((b) => fc.record({ b: fc.constant(b), start: fc.boolean(), end: fc.boolean() }))
  .map(({ b, start, end }) => {
    const names = ids(b.k);
    const decl = (i: number) =>
      b.kinds[i] === "fork" || b.kinds[i] === "join"
        ? `${b.kinds[i]} ${names[i]}`
        : `${b.kinds[i]} ${names[i]} ${q(b.title[i]!)}`;
    const lines = edgeLines(b.edges, names);
    if (start) lines.push(`[*] --> ${names[0]}`);
    if (end) lines.push(`${names[b.k - 1]} --> [*]`);
    return [...inLanes(names, decl, b.lanes, b.home, []), ...lines].join("\n");
  });

/* --------------------------------------------------------------------------------------- erd */

const erd = fc
  .record({ k: small(7), groups: fc.integer({ min: 0, max: 2 }) })
  .chain(({ k, groups }) =>
    fc.record({
      k: fc.constant(k),
      groups: fc.constant(groups),
      home: homes(k, Math.max(1, groups)),
      rows: fc.array(fc.integer({ min: 0, max: 6 }), { minLength: k, maxLength: k }),
      more: fc.array(fc.option(small(30), { nil: undefined }), { minLength: k, maxLength: k }),
      edges: edgesOf(k, ["||--o{", "||--||", "}o--o{", "|o--o{"], 9),
    }),
  )
  .map(({ k, groups, home, rows, more, edges }) => {
    const names = ids(k);
    const ent = (i: number) => {
      const cols = [
        "id uuid pk",
        ...Array.from({ length: rows[i]! }, (_, r) => (r % 3 === 0 ? `ref${r}_id uuid fk` : `col${r} text`)),
      ];
      if (more[i]) cols.push(`+${more[i]}`);
      return `entity ${names[i]} { ${cols.join("; ")} }`;
    };
    const out: string[] = [];
    if (groups === 0) out.push(...names.map((_, i) => ent(i)));
    else
      for (let g = 0; g < groups; g++) {
        const mine = names.map((_, i) => i).filter((i) => (home[i]! < 0 ? 0 : home[i]!) === g);
        out.push(`group g${g} "Domain ${g}" {`, ...mine.map((i) => `  ${ent(i)}`), "}");
      }
    return [...out, ...edgeLines(edges, names)].join("\n");
  });

/* ------------------------------------------------------------------------------------- state */

const state = fc
  .record({ k: small(8) })
  .chain(({ k }) =>
    fc.record({
      k: fc.constant(k),
      title: fc.array(text, { minLength: k, maxLength: k }),
      meta: fc.array(fc.option(text, { nil: undefined }), { minLength: k, maxLength: k }),
      flags: fc.array(pick(["", "", " done", " muted"]), { minLength: k, maxLength: k }),
      edges: edgesOf(k, ["-->"], 14),
      start: fc.boolean(),
      end: fc.boolean(),
      fan: fc.boolean(),
    }),
  )
  .map(({ k, title, meta, flags, edges, start, end, fan }) => {
    const names = ids(k);
    const out = names.map((n, i) => `state ${n} ${q(title[i]!)}${meta[i] ? ` ${q(meta[i]!)}` : ""}${flags[i]}`);
    out.push(...edgeLines(edges, names));
    if (start) out.push(`[*] --> ${names[0]}`);
    if (end) out.push(`${names[k - 1]} --> [*]`);
    if (fan && k >= 3) out.push(`${names[0]} & ${names[1]} --> ${names[2]} "reject" quiet`);
    return out.join("\n");
  });

/* -------------------------------------------------------------------------------------- arch */

/** A line from a card or a group to a group, either way round, when there are groups to point at. */
const toGroupLines = (links: { end: number; group: number; back: boolean }[], names: string[], groups: number): string[] => {
  if (groups === 0) return [];
  const enders = [...names, ...Array.from({ length: groups }, (_, g) => `g${g}`)];
  return links.flatMap((t) => {
    const pair = [enders[t.end % enders.length]!, `g${t.group % groups}`];
    return pair[0] === pair[1] ? [] : [`${(t.back ? pair.reverse() : pair).join(" --> ")} "to the group"`];
  });
};

const archKinds = ["service", "store", "db", "client", "queue", "external", "person"];
const arch = fc
  .record({ k: small(8), groups: fc.integer({ min: 0, max: 3 }) })
  .chain(({ k, groups }) =>
    fc.record({
      k: fc.constant(k),
      groups: fc.constant(groups),
      nest: fc.boolean(),
      home: homes(k, Math.max(1, groups)),
      kinds: fc.array(pick(archKinds), { minLength: k, maxLength: k }),
      title: fc.array(text, { minLength: k, maxLength: k }),
      meta: fc.array(fc.option(text, { nil: undefined }), { minLength: k, maxLength: k }),
      rows: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: k, maxLength: k }),
      edges: edgesOf(k, ["-->", "-.->", "--"], 10),
      ports: fc.array(fc.tuple(fc.integer({ min: 0, max: k - 1 }), fc.integer({ min: 0, max: k - 1 })), { maxLength: 3 }),
      /* A card or a group to a group, either way round: its own group among them (`E_OWN_GROUP`). */
      toGroup: fc.array(fc.record({ end: fc.nat(10), group: fc.nat(2), back: fc.boolean() }), { maxLength: 2 }),
    }),
  )
  .map(({ k, groups, nest, home, kinds, title, meta, rows, edges, ports, toGroup }) => {
    const names = ids(k);
    const ind = (s: string, n: number) => " ".repeat(n * 2) + s;
    const node = (i: number, depth: number) => {
      const head = `${kinds[i]} ${names[i]} ${q(title[i]!)}${meta[i] ? ` ${q(meta[i]!)}` : ""}`;
      if (!rows[i]) return [ind(head, depth)];
      return [
        ind(`${head} {`, depth),
        ...Array.from({ length: rows[i]! }, (_, r) => ind(`r${r} ${q(WORDS[r]!)}`, depth + 1)),
        ind("}", depth),
      ];
    };
    const out: string[] = [];
    const loose = names.map((_, i) => i).filter((i) => home[i]! < 0 || groups === 0);
    for (const i of loose) out.push(...node(i, 0));
    for (let g = 0; g < groups; g++) {
      const mine = names.map((_, i) => i).filter((i) => groups > 0 && home[i]! === g);
      /* The last group sits inside the first, when asked: groups in groups. */
      if (nest && groups > 1 && g === groups - 1) continue;
      out.push(`group g${g} "Group ${g}" {`);
      for (const i of mine) out.push(...node(i, 1));
      if (nest && groups > 1 && g === 0) {
        out.push(`  group g${groups - 1} "Inner" {`);
        for (const i of names.map((_, j) => j).filter((j) => home[j]! === groups - 1)) out.push(...node(i, 2));
        out.push("  }");
      }
      out.push("}");
    }
    const lines = edgeLines(
      edges.filter((e) => e.a !== e.b),
      names,
    );
    for (const [a, b] of ports) if (a !== b && rows[a]) lines.push(`${names[a]}.r0 --> ${names[b]}`);
    return [...out, ...lines, ...toGroupLines(toGroup, names, groups)].join("\n");
  });

/* ------------------------------------------------------------------------------------- class */

const klass = fc
  .record({ k: small(7) })
  .chain(({ k }) =>
    fc.record({
      k: fc.constant(k),
      kinds: fc.array(pick(["class", "class", "interface", "abstract", "enum"]), { minLength: k, maxLength: k }),
      attrs: fc.array(fc.integer({ min: 0, max: 4 }), { minLength: k, maxLength: k }),
      methods: fc.array(fc.integer({ min: 0, max: 4 }), { minLength: k, maxLength: k }),
      edges: edgesOf(k, ["--|>", "..|>", "..>", "*--", "o--", "-->", "--"], 10),
      grouped: fc.boolean(),
    }),
  )
  .map(({ k, kinds, attrs, methods, edges, grouped }) => {
    const names = ids(k).map((n) => n.toUpperCase());
    const member = (i: number) => [
      ...Array.from({ length: attrs[i]! }, (_, r) => `+attr${r}: Text`),
      ...Array.from({ length: methods[i]! }, (_, r) => `-method${r}(arg) Result`),
    ];
    const decl = (i: number) => {
      const m = member(i);
      return m.length ? `${kinds[i]} ${names[i]} { ${m.join("; ")} }` : `${kinds[i]} ${names[i]}`;
    };
    const body = names.map((_, i) => decl(i));
    const lines = edgeLines(
      edges.filter((e) => e.a !== e.b),
      names,
    );
    return [
      ...(grouped
        ? [
            `group app "Application" {`,
            ...body.slice(0, Math.ceil(k / 2)).map((l) => `  ${l}`),
            "}",
            ...body.slice(Math.ceil(k / 2)),
          ]
        : body),
      ...lines,
    ].join("\n");
  });

/* ----------------------------------------------------------------------------------- usecase */

const usecase = fc
  .record({ actors: small(4), cases: small(6) })
  .chain(({ actors, cases }) =>
    fc.record({
      actors: fc.constant(actors),
      cases: fc.constant(cases),
      external: fc.array(fc.boolean(), { minLength: actors, maxLength: actors }),
      title: fc.array(text, { minLength: actors + cases, maxLength: actors + cases }),
      reach: fc.array(fc.tuple(fc.integer({ min: 0, max: actors - 1 }), fc.integer({ min: 0, max: cases - 1 })), {
        maxLength: 9,
      }),
      links: fc.array(
        fc.tuple(fc.integer({ min: 0, max: cases - 1 }), fc.integer({ min: 0, max: cases - 1 }), pick(["include", "extend"])),
        { maxLength: 3 },
      ),
    }),
  )
  .map(({ actors, cases, external, title, reach, links }) => {
    const a = Array.from({ length: actors }, (_, i) => `a${i}`);
    const c = Array.from({ length: cases }, (_, i) => `UC-${i}`);
    return [
      ...a.map((n, i) => `actor ${n} ${q(title[i]!)}${external[i] ? " external" : ""}`),
      `system sys "System" {`,
      ...c.map((n, i) => `  usecase ${n} ${q(title[actors + i]!)}`),
      "}",
      ...reach.map(([x, y]) => `${a[x]} --- ${c[y]}`),
      ...links.filter(([x, y]) => x !== y).map(([x, y, w]) => `${c[x]} -.-> ${c[y]} ${q(`«${w}»`)}`),
    ].join("\n");
  });

/* ---------------------------------------------------------------------------------------- c4 */

const c4 = fc
  .record({ people: small(2), containers: small(5), ext: fc.integer({ min: 0, max: 2 }) })
  .chain(({ people, containers, ext }) =>
    fc.record({
      people: fc.constant(people),
      containers: fc.constant(containers),
      ext: fc.constant(ext),
      title: fc.array(text, { minLength: 12, maxLength: 12 }),
      tech: fc.array(text, { minLength: 8, maxLength: 8 }),
      db: fc.array(fc.boolean(), { minLength: containers, maxLength: containers }),
      edges: fc.array(
        fc.tuple(
          fc.integer({ min: 0, max: people + containers + ext - 1 }),
          fc.integer({ min: 0, max: people + containers + ext - 1 }),
        ),
        { maxLength: 9 },
      ),
    }),
  )
  .map(({ people, containers, ext, title, tech, db, edges }) => {
    const names = [
      ...Array.from({ length: people }, (_, i) => `p${i}`),
      ...Array.from({ length: containers }, (_, i) => `c${i}`),
      ...Array.from({ length: ext }, (_, i) => `e${i}`),
    ];
    return [
      ...Array.from({ length: people }, (_, i) => `person p${i} ${q(title[i]!)} ${q(title[i + 4]!)}`),
      `system sys "System" {`,
      ...Array.from(
        { length: containers },
        (_, i) => `  ${db[i] ? "db" : "container"} c${i} ${q(title[i]!)} ${q(tech[i]!)} ${q(title[i + 6]!)}`,
      ),
      "}",
      ...Array.from({ length: ext }, (_, i) => `extsystem e${i} ${q(title[i + 2]!)} ${q(title[i + 8]!)}`),
      ...edges.filter(([a, b]) => a !== b).map(([a, b]) => `${names[a]} --> ${names[b]} "Uses" ${q(tech[(a + b) % 8]!)}`),
    ].join("\n");
  });

/* ----------------------------------------------------------------------------------- mindmap */

const mindmap = fc
  .array(fc.record({ depth: fc.integer({ min: 1, max: 3 }), title: text }), { minLength: 1, maxLength: 14 })
  .map((topics) => {
    /* A topic is at most one level deeper than the one before it, as an indented outline must be. */
    let prev = 0;
    const lines = topics.map((t) => {
      const depth = Math.min(t.depth, prev + 1);
      prev = depth;
      return `${"  ".repeat(depth)}${t.title}`;
    });
    return ["root Root of it all", ...lines].join("\n");
  });

/* ---------------------------------------------------------------------------------- timeline */

const day = fc.integer({ min: 0, max: 900 });
const dateOf = (n: number) => new Date(Date.UTC(2025, 0, 1) + n * 86_400_000).toISOString().slice(0, 10);
const timeline = fc
  .array(
    fc.record({
      sect: fc.boolean(),
      from: day,
      len: fc.integer({ min: 0, max: 120 }),
      range: fc.boolean(),
      title: text,
      flag: pick(["", "", " done", " wait"]),
    }),
    { minLength: 1, maxLength: 12 },
  )
  .map((rows) =>
    rows
      .flatMap((r, i) => [
        ...(r.sect ? [`section ${q(`Section ${i}`)}`] : []),
        r.range && r.len > 0
          ? `${dateOf(r.from)} .. ${dateOf(r.from + r.len)} ${q(r.title)}${r.flag}`
          : `${dateOf(r.from)} ${q(r.title)}${r.flag}`,
      ])
      .join("\n"),
  );

/* ---------------------------------------------------------------------------------- gitgraph */

const gitgraph = fc
  .array(
    fc.record({ verb: pick(["commit", "commit", "commit", "branch", "checkout", "merge", "tag"]), at: fc.nat(9), title: text }),
    { minLength: 1, maxLength: 16 },
  )
  .map((steps) => {
    const branches = ["main"];
    let cur = "main";
    const out: string[] = [];
    for (const s of steps) {
      if (s.verb === "commit") out.push(`commit ${q(s.title)}`);
      else if (s.verb === "tag") out.push(`tag ${q(s.title)}`);
      else if (s.verb === "branch") {
        const name = `b${branches.length}`;
        branches.push(name);
        cur = name;
        out.push(`branch ${name}`);
      } else if (s.verb === "checkout") {
        cur = branches[s.at % branches.length]!;
        out.push(`checkout ${cur}`);
      } else {
        const other = branches.filter((b) => b !== cur);
        if (other.length) out.push(`merge ${other[s.at % other.length]!}`);
      }
    }
    return out.join("\n");
  });

/* ------------------------------------------------------------------------------------ sketch */

/**
 * A sketch's coordinates are the author's, so two parts overlap when the author put them there.
 * These are on a lattice with a part narrower than its cell: any overlap is the layout's.
 */
const SKETCH_KINDS = ["box", "text", "button", "input", "sticky", "img"];
const sketch = fc
  .array(
    fc.record({
      kind: pick(SKETCH_KINDS),
      col: fc.integer({ min: 0, max: 4 }),
      row: fc.integer({ min: 0, max: 4 }),
      w: pick([64, 96, 120, 160, 176]),
      h: pick([32, 48, 64, 96]),
      title: text,
    }),
    { minLength: 1, maxLength: 10 },
  )
  .chain((parts) => {
    const taken = new Set<string>();
    const kept = parts.filter((p) => !taken.has(`${p.col},${p.row}`) && !!taken.add(`${p.col},${p.row}`));
    return fc.record({ kept: fc.constant(kept), links: fc.array(fc.tuple(fc.nat(9), fc.nat(9)), { maxLength: 4 }) });
  })
  .map(({ kept, links }) => {
    const names = kept.map((_, i) => `s${i}`);
    const part = (p: (typeof kept)[number], i: number) =>
      `${p.kind} ${names[i]} ${q(p.title)}${p.kind === "img" ? ` ${q("caption")}` : ""} x=${p.col * 200} y=${p.row * 128} w=${p.w} h=${p.h}`;
    return [
      ...kept.map(part),
      ...links
        .map(([a, b]) => [a % kept.length, b % kept.length] as const)
        .filter(([a, b]) => a !== b)
        .map(([a, b]) => `${names[a]} --- ${names[b]}`),
    ].join("\n");
  });

/* ---------------------------------------------------------------------------------- sequence */

interface Step {
  what: string;
  from: number;
  to: number;
  arrow: string;
  frag: string;
  title: string;
}

/** What one step writes, given the fragments still open (which it opens or closes); nothing, when it has nothing to close. */
function stepLines(s: Step, open: string[], names: string[]): string[] {
  const pad = "  ".repeat(open.length);
  switch (s.what) {
    case "msg":
      return [`${pad}${names[s.from]} ${s.arrow} ${names[s.to]} : ${q(s.title)}`];
    case "frag":
      open.push(s.frag);
      return [`${pad}${s.frag} ${q(s.title)}`];
    case "else":
      return open.length ? [`${pad.slice(2)}${open[open.length - 1] === "par" ? "and" : "else"} ${q(s.title)}`] : [];
    case "end":
      return open.length ? (open.pop(), [`${"  ".repeat(open.length)}end`]) : [];
    case "note":
      return [`${pad}note over ${names[s.from]}${s.from === s.to ? "" : `, ${names[s.to]}`} : ${q(s.title)}`];
    case "act":
      return [`${pad}activate ${names[s.from]}`];
    default:
      return [`${pad}deactivate ${names[s.from]}`];
  }
}

const sequence = fc
  .record({ k: fc.integer({ min: 1, max: 5 }), steps: fc.integer({ min: 0, max: 14 }) })
  .chain(({ k, steps }) =>
    fc.record({
      k: fc.constant(k),
      kinds: fc.array(pick(["", " kind=person", " kind=db", " kind=store", " kind=client", " kind=external"]), {
        minLength: k,
        maxLength: k,
      }),
      title: fc.array(text, { minLength: k, maxLength: k }),
      meta: fc.array(fc.option(text, { nil: undefined }), { minLength: k, maxLength: k }),
      steps: fc.array(
        fc.record({
          what: pick(["msg", "msg", "msg", "msg", "frag", "else", "end", "note", "act", "deact"]),
          from: fc.integer({ min: 0, max: k - 1 }),
          to: fc.integer({ min: 0, max: k - 1 }),
          arrow: pick(["->>", "-->>", "->", "-)"]),
          frag: pick(["alt", "opt", "loop", "par"]),
          title: text,
        }),
        { maxLength: steps },
      ),
    }),
  )
  .map(({ k, kinds, title, meta, steps }) => {
    const names = ids(k);
    const out = names.map((n, i) => `participant ${n} ${q(title[i]!)}${meta[i] ? ` ${q(meta[i]!)}` : ""}${kinds[i]}`);
    const open: string[] = [];
    for (const s of steps) out.push(...stepLines(s, open, names));
    while (open.length) {
      open.pop();
      out.push(`${"  ".repeat(open.length)}end`);
    }
    return out.join("\n");
  });

/* -------------------------------------------------------------------------------------- chart */

const chart = fc
  .record({
    form: pick(["bar", "line", "pie", "donut"]),
    cats: fc.integer({ min: 1, max: 8 }),
    n: fc.integer({ min: 1, max: 5 }),
  })
  .chain(({ form, cats, n }) =>
    fc.record({
      form: fc.constant(form),
      cats: fc.constant(cats),
      flags: pick(["", " stacked", " horizontal", " stacked horizontal"]),
      hero: fc.boolean(),
      values: fc.array(
        fc.array(fc.option(fc.integer({ min: -500, max: 9000 }), { nil: undefined }), { minLength: cats, maxLength: cats }),
        { minLength: n, maxLength: n },
      ),
      title: fc.array(text, { minLength: n, maxLength: n }),
      opts: fc.record({
        values: fc.boolean(),
        unit: fc.option(pick(["k", "k€", "%"]), { nil: undefined }),
        legend: fc.option(pick(["none", "right", "bottom"]), { nil: undefined }),
        min: fc.option(fc.integer({ min: -1000, max: 0 }), { nil: undefined }),
        max: fc.option(fc.integer({ min: 9000, max: 20000 }), { nil: undefined }),
      }),
      /* Not narrower than its legend: below about 160 px the plot is squeezed to a few pixels (see the PR). */
      box: fc.record({ w: fc.integer({ min: 240, max: 900 }), h: fc.integer({ min: 160, max: 600 }) }),
    }),
  )
  .map(({ form, cats, flags, hero, values, title, opts, box }) => {
    const pie = form === "pie" || form === "donut";
    const out = [form === "bar" ? `bar${flags}` : form === "donut" && hero ? `donut "1.2M" "users"` : form];
    if (!pie) out.push(`x ${Array.from({ length: cats }, (_, i) => `Q${i + 1}`).join(" ")}`);
    values.forEach((vals, i) => {
      if (pie) out.push(`slice s${i} ${q(title[i]!)} ${vals[0] ?? 0}`);
      else out.push(`series s${i} ${q(title[i]!)} ${vals.map((v) => v ?? "-").join(" ")}`);
    });
    if (opts.values) out.push("values");
    if (opts.unit) out.push(`unit ${q(opts.unit)}`);
    if (opts.legend) out.push(`legend ${opts.legend}`);
    if (!pie && opts.min !== undefined) out.push(`min ${opts.min}`);
    if (!pie && opts.max !== undefined) out.push(`max ${opts.max}`);
    return { src: out.join("\n"), box };
  });

const BODIES: Record<Exclude<Type, "chart">, fc.Arbitrary<string>> = {
  flow,
  activity,
  erd,
  state,
  arch,
  class: klass,
  usecase,
  c4,
  mindmap,
  timeline,
  gitgraph,
  sketch,
  sequence,
};

export interface Case {
  src: string;
  /** The direction a graph is parsed with (`dir=` on the fence), or none. */
  dir: "LR" | "TB" | undefined;
  /** The box a chart is drawn in. */
  box: { w: number; h: number };
}

/** A source of this type that reads, and the direction and box the layout is asked for. */
export const source = (type: Type): fc.Arbitrary<Case> => {
  if (type === "chart") return chart.map(({ src, box }) => ({ src, box, dir: undefined }));
  return fc.record({
    src: BODIES[type],
    dir: fc.option(pick(["LR", "TB"] as const), { nil: undefined }),
    box: fc.constant({ w: 480, h: 320 }),
  });
};
