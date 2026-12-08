import fs from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * A new test file that opens a harness and forgets `bootDatabaseFirst()` passes until it is the first
 * of its worker on a busy runner, where its first test pays for `initdb` and times out (#1078).
 */

const FOLDERS = ["./", "../../test/server/"].map((rel) => fileURLToPath(new URL(rel, import.meta.url)));
const OPENS = /import \{[^}]*\bharness\b[^}]*\} from "(?:\.\/|\.\.\/\.\.\/api\/test\/)helpers"/;

describe("a test file that opens a harness", () => {
  it("makes the worker's database before its first test", () => {
    const opening = FOLDERS.flatMap((dir) =>
      fs
        .readdirSync(dir)
        .filter((name) => name.endsWith(".test.ts"))
        .map((name) => ({ name, text: fs.readFileSync(dir + name, "utf8") })),
    ).filter((f) => OPENS.test(f.text));
    expect(opening.map((f) => f.name)).toContain("service.test.ts");
    expect(opening.filter((f) => !/^bootDatabaseFirst\(\);$/m.test(f.text)).map((f) => f.name)).toEqual([]);
  });
});
