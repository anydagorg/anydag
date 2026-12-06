/**
 * What a generated file reads as, for the properties that compare readings (PR12): the spec's runner
 * projection of each kind (`test/spec-model.ts`), and the reading with line endings and the mark taken out.
 */
import { type Json, readBoard, readNote, readQuiz, readTable } from "../../test/spec-model";

export const READ = { note: readNote, board: readBoard, quiz: readQuiz, table: readTable } as const;

/** A reading with every line break LF and the mark out: what the same file reads as once it is written. */
export function plain(j: Json, top = true): Json {
  if (typeof j === "string") return j.replace(/\r\n/g, "\n");
  if (Array.isArray(j)) return j.map((x) => plain(x, false));
  if (j && typeof j === "object") {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(j)) if (!(top && k === "bom")) out[k] = plain(v, false);
    return out;
  }
  return j;
}
