/**
 * A watched vault in a process of its own, for `overflow.test.ts` to stop with `SIGSTOP` (#1067): the
 * test bundles it, runs it on a folder and an app home, and reads what it prints, a JSON line each.
 *
 * - `{"ready": n}` once it watches and has listed `n` documents, so its listing is kept;
 * - `{"said": "missed"}` when the change feed says the watcher may have missed changes, and
 *   `{"said": "raw"}` when the raw channel, sync's, does;
 * - `{"notes": n, "walks": w}` for each `list` line it is sent: the notes a listing finds, and how
 *   many listings have walked the folder.
 */
import readline from "node:readline";

import { Home } from "../../server/home";
import { Vault } from "../../server/vault";

const [root, homeDir] = process.argv.slice(2) as [string, string];
const home = new Home(homeDir);
const vault = new Vault(root, home);
const say = (o: unknown) => process.stdout.write(`${JSON.stringify(o)}\n`);

await vault.watch();
await vault.subscribe((c) => {
  if (c.type === "missed") say({ said: "missed" });
});
await vault.subscribeRaw(
  () => {},
  () => say({ said: "raw" }),
);
say({ ready: (await vault.tree()).notes.length });

for await (const line of readline.createInterface({ input: process.stdin })) {
  if (line === "list") say({ notes: (await vault.tree()).notes.length, walks: vault.walks });
}
await vault.close();
home.close();
