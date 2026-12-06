/**
 * Parse a source on a thread of its own, with a time limit and a memory limit — for a source that may
 * never come back. A parser that loops on a stray character cannot be a test's plain call: it would
 * take the worker, and with it every file that shares it, down. The two parsers are bundled with
 * esbuild (they import nothing but `src/dsl/`) and run in a `node:worker_threads` worker that is
 * killed at the limit, so a hang is an answer: `"hung"`.
 */
import { Worker } from "node:worker_threads";

import { build } from "esbuild";

const ENTRY = `
import { parentPort } from "node:worker_threads";
import { parseChart } from "./src/dsl/chart";
import { parseSequence } from "./src/dsl/sequence";
parentPort.on("message", ({ type, src }) => {
  const m = type === "chart" ? parseChart(src) : parseSequence(src);
  parentPort.postMessage({ diagnostics: m.diagnostics.length });
});
`;

let bundle: Promise<string> | undefined;
const code = (): Promise<string> =>
  (bundle ??= build({
    stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: "ts" },
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    logLevel: "silent",
  }).then((r) => r.outputFiles[0]!.text));

/** `"done"` when the parser answers inside `ms`, `"hung"` when it runs past it or runs out of memory. */
export async function parsing(type: "chart" | "sequence", src: string, ms = 3_000): Promise<"done" | "hung"> {
  const worker = new Worker(await code(), { eval: true, resourceLimits: { maxOldGenerationSizeMb: 96 } });
  try {
    return await new Promise<"done" | "hung">((resolve) => {
      const timer = setTimeout(() => resolve("hung"), ms);
      const end = (v: "done" | "hung") => {
        clearTimeout(timer);
        resolve(v);
      };
      worker.on("message", () => end("done"));
      worker.on("error", () => end("hung"));
      worker.postMessage({ type, src });
    });
  } finally {
    await worker.terminate();
  }
}
