/**
 * A string written as a YAML value that every reader takes back as the same string: the tags
 * writer's entries and a task's `who:` (#716) — one rule, so the two never disagree about `yes`.
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { parse as parseYaml } from "yaml";

import { QUIET } from "./quiet";

/** A word YAML 1.1 or 1.2 reads as something other than a string, written in quotes. */
const WORDS = new Set(["true", "false", "null", "yes", "no", "on", "off", "y", "n", "~"]);

/** `s` bare when every YAML reads it as itself, double-quoted (a JSON string) otherwise. */
export function scalarOf(s: string): string {
  if (WORDS.has(s.toLowerCase())) return JSON.stringify(s);
  let read: unknown;
  try {
    read = parseYaml(s, QUIET);
  } catch {
    return JSON.stringify(s);
  }
  /* A YAML 1.1 integer may hold `_` (`1_000`), which a 1.2 reader takes for a word. */
  return read === s && !/^[-+]?[\d_]+$/.test(s) ? s : JSON.stringify(s);
}
