# The Rust core

> `core/`: the engine in Rust — what it owns, what it must not know, the binding, the fallback, the Markdown slice, and the order of the slices.

## The Rust core

`core/` is a Cargo workspace (#640): **`anydag-core`**, a library in plain Rust, and
**`anydag-core-node`**, its binding for Node through napi-rs, which the local server loads. The aim is
one engine for every place AnyDag runs — the desktop server today, the phones (UniFFI), the sync
server and WASM later — doing the work that grows with the whole vault: the walk, the index, search,
watching the folder, and later sync. The React page and the shared parsers (`src/board/`,
`src/note/`, `src/dsl/`, `src/quiz/`, `src/table/`) stay TypeScript.

**The first slice is the vault's walk and listing** (`server/listing.ts`, `server/list-worker.ts`):
the walk, each folder's scan, the name rules, the stat of every document and the read of every text
whose stat moved. Nobody sees anything change: `/__board/list` and `/__board/index` answer the same
bytes either way, and a machine without the binding lists in TypeScript as it always has.

| Where | Owns | Must not know |
|---|---|---|
| `core/anydag-core/` | the walk (`walk.rs`), the name rules (`names.rs`: `classify`, `ignored`, `refusal`), a stat as Node makes one (`stat.rs`), the listing and its stamps (`listing.rs`), whether a text opens with a frontmatter block (`front.rs`), what a JavaScript string comparison means (`js.rs`) | Node, a JavaScript value, the binding; what a frontmatter *says* (YAML is the TypeScript's: `frontOf`); the index, ids, the watcher, a route, the wire |
| `core/anydag-core/src/markdown.rs` | a note's Markdown read by a patched comrak (`core/vendor/comrak/`): the reference candidates, the blocks and anchor carriers, where the code and math are, and the texts it declines (*The Markdown slice*) | what a reference, an anchor or a block's name is |
| `core/anydag-core-node/` | the crate's answers as columns a server reads cheaply, and the `Lister` class | what any of it means: it converts |
| `server/core.ts` | finding the binding, loading it once, `ANYDAG_CORE`, falling back | the walk's rules |
| `server/listing.ts` | the listing either way: the core's answer turned into the same `Listing`, and `frontOf` over each text | — |
| `server/markdown.ts` | which texts the core's Markdown is used for (the guards), and its answer turned into what `indexTexts` and `corpusTexts` take | what a reference or a unit is |
| `scripts/core.mjs` | building the binding (`cargo build --release`) and putting it beside a bundle (`shipCore`) | — |

### Equal to the byte

The two listings are held to each other by `test/server/core-listing.test.ts`: the walk from the
root and from a folder, every folder's scan, two rounds of the listing with the vault changed in
between, a stamp the core kept that the TypeScript lister holds nothing for, the listing on the
worker thread, and `/__board/list` and `/__board/index` — over fixtures with CRLF, a byte-order
mark, mixed-case suffixes, hidden and refused names, links in and out, names that sort differently
in UTF-16 and UTF-8, a name and a text that are not UTF-8, and a file and a folder nobody may read.
CI's `core` job runs it on Linux with `ANYDAG_CORE=on` (macOS too once it ships again, #1021), where a missing binding fails
rather than skips, and on Linux runs the store's whole suite with every listing the core's.

**The core is also held to the file-format spec**, not only to the TypeScript (#703).
`anydag-core/tests/spec.rs` reads the spec's own case files, as any second implementation would, in
`cargo test`:
- `vault/paths.json` with `classify`;
- `vault/names.json` with `refused`;
- and every note, quiz and table read case that has a frontmatter, with `opens_with_block`: a block
  the core missed would hand the listing `""` and lose the document's title, task and tags.

`core-listing.test.ts` catches the core and the TypeScript disagreeing on its fixtures. `spec.rs`
catches the core disagreeing with the format on the spec's cases, which a fixture never thought of. A
rule the core takes over from the TypeScript brings its spec cases into `spec.rs` in the same change.

What makes the two listings equal, each a place a port goes wrong without failing anywhere else:

- **A JavaScript string is UTF-16.** `a < b` compares code units, so `😀` sorts before `～`, where
  Rust's byte order puts it after; `.length` and `.slice` count code units; `toLowerCase` lowers a
  final sigma to `ς`. `js.rs` does each as JavaScript does, and the walk sorts with it.
- **A stat is libuv's.** The server compares a stamp the core made, `${mtimeMs}:${size}:${ino}`, with
  one its own `fs.lstatSync` makes (`Vault.reread`), so the numbers must be the same doubles. Node
  makes a time in ms as `sec * 1e3 + nsec / 1e6`; on Linux libuv asks `statx` for the birth time and
  reports 0 where the file system keeps none, and without `statx` (an old kernel, a seccomp filter)
  calls the change time the birth time. Rust's `Metadata::created()` does neither, so `stat.rs` calls
  `statx` itself, as libuv does. The core hands the numbers over and the TypeScript writes the
  stamp, so the string is JavaScript's too.
- **A name or a text Node cannot read as UTF-8 is read with U+FFFD**, and the path joined from that
  name names no file, so its stat fails on both sides. A byte-order mark is kept: Node's
  `readFileSync(…, "utf8")` keeps one. Two names that both read as U+FFFD keep libuv's `strcmp`
  order, which a stable sort leaves them in.
- **The marks are an object, and an object puts integer-like keys first** (`2024`, `10`). The core
  hands them over in the walk's order and the TypeScript builds the object the same way, so the
  order JSON writes is the same.
- **What a frontmatter says is never read in Rust.** The core hands each stale text over, and
  `frontOf` reads it, so a title, a task, a tag or a quiz's question ids are the same field
  whichever side listed it. The one thing the core decides is that a text that is not a quiz and
  does not open with a frontmatter *block* (`front.rs`, the pattern `src/note/front.ts` starts
  from) has nothing for any reader, and then hands `""` instead of the text.

### The binding

napi-rs 3, built as a `cdylib` and copied to `anydag-core.<platform>-<arch>.node`. Every answer is
columns — a byte per document for its kind, four doubles for its numbers, one array of strings —
rather than an object per document, and the TypeScript builds the objects it already built.
Synchronous on purpose: the listing already runs on a worker thread of its own, and `Vault.walk` and
`Vault.reread` call `walk` and `scanDir` on the server's thread for an answer they need now. The
binding is loaded on that worker thread and on the server's, which napi-rs allows.

**The stale texts cross in batches** the TypeScript names, one after another (`Lister.read(files,
kinds)`, `READ_BATCH` = 256 in `server/listing.ts`): the first version handed a listing's every
changed text over in one array, which held all of them at once on both sides, and the worker's V8
heap kept the size it grew to — the server peaked at 401 MB on 10,000 files against 323 MB in
TypeScript (*Memory a V8 heap grew into stays with the process* in `things-that-will-bite.md`).
Each batch is parsed and dropped before the next crosses, as the TypeScript reads one text at a
time. Inside a batch, and for the stats, the core reads side by side on up to eight threads.

**Each side keeps its own stamps.** The core's `Lister` keeps each text's stamp as of its last read,
keyed by a 64-bit hash of its path rather than the path (a second copy of every path was most of
what the core added to the process), and says `Kept` while it holds; the TypeScript `Lister` keeps
the frontmatter. A text that turns out unreadable loses its stamp, so it is stale again next time.
When the core keeps a text the TypeScript holds nothing for at that stamp — a hash that collides,
a lister made again — `readFound` reads it itself, so the two can never disagree about what is
current. The frontmatter the TypeScript keeps is also kept in the home (`fronts.sqlite`, #656), the
core's stamps are not: after a restart the core reads every text once more (0.34 s at 50,000), and
`frontOf` runs only for those whose stamp moved. Handing the core the kept stamps would spare those
reads too; it is left for a later slice.

### The switch and the fallback

`ANYDAG_CORE`: **unset** loads the binding when it is beside the bundle (`server/dist/`,
`cli/dist/`); **`off`** never loads it; **`on`** also looks in the checkout's `core/dist/`, which is
how the unit suite, run from source, is pointed at it, and says so when there is none. From source
and unset, it is not looked for, so a test that means the TypeScript gets the TypeScript.

A binding that does not load (a missing file, another libc, a Node too old for its N-API) is one
warning and the TypeScript listing. A call into it that throws is one warning, and the TypeScript
for the rest of the process (`coreFailed`). **Windows is not built yet**: its file index and times
come from different calls, and nothing has held its stamps to Node's there; `scripts/core.mjs` skips
it and `server/core.ts` never looks.

### Building it

`npm run core:build` (`scripts/core.mjs`) runs `cargo build --release -p anydag-core-node` and
writes `core/dist/anydag-core.<platform>-<arch>.node`. **No Rust toolchain is not a failure**: the
script says the TypeScript listing runs and exits 0, so `npm ci && npm run checks` and the app work
on a machine without `cargo`. `node server/build.mjs` (so `npm run dev`, `npm run serve` and
`desktop:build`) builds it first when it can; `server/build.mjs` and `cli/build.mjs` then copy every
binding in `core/dist/` beside their bundle, and none there means the bundle lists in TypeScript.
`npm ci` builds nothing: every CI job would compile Rust for nothing. `npm run core:check` is
`cargo fmt --check`, `cargo clippy -D warnings` and `cargo test`, the `core` job's first three steps.

The desktop package carries it through `server/dist/` and `cli/dist/`, which are already unpacked
from the asar for the server child (`desktop.md`). `desktop-build.yml` builds it with `--require` on
Linux and macOS, so a package never goes out without it unnoticed, and on macOS builds the second
architecture's too (`--target x86_64-apple-darwin`), since one job packages both. **Linux only for now
(#1021)**: AnyDag ships for Linux alone, so no workflow builds the macOS legs; the steps and the
cross-build stay, and `macos-latest` back in `desktop-build.yml`'s default `os` and `checks.yml`'s
`core` matrix turns them on again (*Linux only, for now* in `docs/RELEASING.md`).

### Where a cold listing's time goes

Measured in one process on a generated vault of 50,000 files (the bench's generator, `limits.md`):
the walk is 0.15 s in TypeScript and 0.08 s in the core, and the core's stats and reads of every
text 0.34 s — and `frontOf` over the same texts was 5.4–9 s on its own, parsing each frontmatter's
YAML about five times. So the slice that made a cold listing fast was the frontmatter's, not the
walk's: each block is now parsed once (`readFront`, #655) and what it says is kept in the home across
restarts (#656). Reading it in Rust would need a YAML reading equal to the `yaml` package's on what a
vault holds — a parser port this slice left out.

A cold `/__board/index` is the grammar's worker parsing every text (`server.md`); the listing is
done before it starts, so no listing slice moves it. It is parsed across helper processes (#657),
and its Markdown by the core (*The Markdown slice*).

### The Markdown slice

**The second slice is a note's Markdown** (#1183), for the two whole-vault questions that parse
every note: `/index`'s references (`refsInMarkdown`, through `indexTexts`) and `/corpus`'s blocks
(`noteCorpus`, through `corpusTexts`). remark with GFM and math — micromark — was about nine tenths
of both, cold: some 1.8 ms a 300-word note, half of it GFM's link literals trying an email at every
letter. comrak reads the same note in about a hundredth of that. Nothing else moves: the note editor,
the read-only view, a board's `md` items, quizzes' and tables' words and every write still read
Markdown through remark (`notes.md`).

**The core answers only what the TypeScript needs from the tree, and the TypeScript keeps every
rule.** `markdown_refs` gives each text's candidates — its inline links (URL and words), images (URL
and alt), and the runs of text outside a link holding a `[[` or a `#` — and `refsOfCandidates` runs
`wikilinkTree` and `refsInMarkdown`'s walk over them as over the mdast. `markdown_blocks` gives each
body's top-level blocks (a list's items one by one: kind, line, UTF-16 span, `plain`'s words) and the
paragraphs and headings that can end in an anchor, which `anchorsIn` reads as `anchorsOf` does. Both
also give where the text's code and math are. The PARSE functions on the grammar's worker and its
helpers pass them in (`server/parsing.ts`); with no binding, they are `undefined` and remark reads.

**comrak is not micromark, so the bar is the derived data's, agreed on #1183**: what is read here is
rebuilt from the files and never written back, so it must be equal on real content, but a guard may
send a whole class of text to remark rather than prove the two agree on it. Three things hold it:

- **comrak is vendored and patched** where the two disagreed on text people write — excess and short
  table rows, the backtick cache (a bug upstream too), numeric references, punctuation past U+FFFF,
  line endings in a code span, and the rule of 3 counted on what is left of a run:
  `core/vendor/comrak/PATCHES.md`, each with a test in `anydag-core/tests/markdown.rs` that fails on
  comrak as published.
- **The guards** (`server/markdown.ts`): a regular expression per class of text where the two still
  part — math against code or emphasis, tildes of two lengths, a link literal running into
  something, tables starting oddly, indented code then a numbered item, bare list markers,
  definitions, footnotes, `_*`, an email starting with `_`, an escape before emphasis, HTML. Each is tested **around what the core
  read as code**: two parsers that agree up to a point can only part where a construct opens in what
  both read as prose, so once no guard holds, the core's code is micromark's, and a `[^…]`, an
  `ES_*` or a `$HOME` in backticks sends nothing to remark. Where only the tree can tell — a code span
  or equation across a line indented past its containers, whose whitespace mdast keeps — the core
  declines the text itself.
- **Two tests**: `test/server/core-markdown.test.ts` holds the two answers equal on the repository's
  own Markdown, generated notes and the text each patch and guard is for;
  `qa/props/markdown-core.test.ts` (PR25) fuzzes Markdown's delimiters half-closed and run together,
  which is how every guard was found. A counterexample is a new guard or a new patch, never a looser
  comparison. Every example of the CommonMark and GFM specs was compared while the guards were made;
  the spec files are not in the repository, being CC BY-SA.

Measured in one process, in batches of 500 as the parse farm sends them: on the bench's 10,000-file
vault `indexTexts` went from 14.5 s to 0.83 s and `corpusTexts` from 27–30 s to 1.6 s, about 17×
each, none of its notes guarded; on the repository's own Markdown, technical writing with a few very
large generated references, 20 of 797 files still go to remark and both run about 2.5× faster. The
binding grew from 0.7 MB to 1.7 MB on Linux.

**To update comrak**, follow `PATCHES.md`: copy the release's `src/` over, carry each `// anydag:`
change across, and run `cargo test` and both tests above with `ANYDAG_CORE=on`.

### The next slices, in order

Each slice moves one hot path behind the same switch, with a contract test that runs both sides.

1. **The search index**: the corpus's words and the FTS5 index in `parse.sqlite` (`search.md`),
   built and asked in Rust — the corpus's Markdown is the core's already (*The Markdown slice*).
2. **The watcher**: the folder watched from Rust, in place of `@parcel/watcher`, feeding the kept
   listing's re-reads (`kept.ts`) without a JavaScript event per file.
3. **Sync**: the sync engine and its cryptography (`server/sync/`, `api/protocol/`), so the phones
   and the sync server share one implementation.
4. **Mobile and WASM**: UniFFI bindings for the phones, a WASM build for the web, over the crate
   the server already runs.

Windows, with its stamps held to Node's, can join at any slice.
