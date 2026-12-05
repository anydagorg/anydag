import { useSyncExternalStore } from "react";

import { lostWords, onServerLost, serverLost } from "@/auth/lost";
import { Said } from "@/files/Said";
import { pathSecret } from "@/vault/secret";

import { StateForm } from "./StateForm";

/**
 * The server no longer lets this page in (#402): `anydag serve` restarted, with another secret path,
 * under a page left open. Every write is refused from here on and the change feed has stopped, so the
 * page says so for as long as it is open — **as a page state, not a toast** (#665): the app lost its
 * server, nothing here is saved, and the way back is the address the server printed (or a reload in
 * the desktop app, which asks its own shell for the credential).
 *
 * It takes the page and keeps its tab, like a file that failed. The window around it — the sidebar,
 * the tabs — is still there, which is how a person reaches their other tabs. A write refused
 * meanwhile says, in its own toast, that it was not saved (`useBoard`).
 */
export function useServerLost(): boolean {
  return useSyncExternalStore(onServerLost, serverLost, serverLost);
}

export function ServerLostPage() {
  /* Read here rather than passed in: the page is the app's, and the sentence is the auth module's
     for the same reason the toast's was — `test/server-lost.test.ts` holds it without React. */
  const secret = pathSecret();
  const { short } = lostWords(secret);
  /* The heading names the state; the sentence is the toast's own line with its opening clause
     dropped, so the one sentence still says what happened and what to do without repeating it. */
  const sentence = short.replace(/^Lost the AnyDag server, so nothing/, "Nothing");
  const actions = secret ? [] : [{ label: "Reload the page", onClick: () => location.reload() }];
  return (
    <StateForm
      title="The app lost its server"
      sentence={<Said text={sentence} />}
      actions={actions}
      role="alert"
      data={{ "data-dag-server-lost": "" }}
    />
  );
}
