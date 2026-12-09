import { useContext, useEffect, useSyncExternalStore } from "react";

import { TabFrameContext } from "./keep";

/*
 * What a page that is not a file calls itself, for its tab: a chat's name (#1150). The bar over the
 * page said it until it went; a file's tab already says the file's title from the vault's listing,
 * but a chat is not in it, and its tab would say only *Assistant*. Kept by tab id, while the page is
 * drawn in it.
 */
const names = new Map<string, string>();
let version = 0;
const changed = new EventTarget();

const subscribe = (cb: () => void) => {
  changed.addEventListener("change", cb);
  return () => changed.removeEventListener("change", cb);
};

function say(tab: string, name: string | null): void {
  if ((names.get(tab) ?? null) === name) return;
  if (name === null) names.delete(tab);
  else names.set(tab, name);
  version++;
  changed.dispatchEvent(new Event("change"));
}

/** Name the tab this page is drawn in, or let it go back to its kind's word with `null`. */
export function useNameTab(name: string | null): void {
  const { id } = useContext(TabFrameContext);
  useEffect(() => {
    if (!id) return;
    say(id, name);
    return () => say(id, null);
  }, [id, name]);
}

/** The names pages gave their tabs, read where the tabs are drawn. */
export function useTabNames(): ReadonlyMap<string, string> {
  useSyncExternalStore(subscribe, () => version);
  return names;
}
