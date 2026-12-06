/** What the two browser scripts share: the app's address, and where they write. */
import fs from "node:fs";
import path from "node:path";

export const BASE = process.env.BASE ?? "http://127.0.0.1:3591";
export const OUT = path.resolve("qa/report");
fs.mkdirSync(path.join(OUT, "shots"), { recursive: true });
