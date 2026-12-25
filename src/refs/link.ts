import { currentVault, withVault } from "@/vault/current";
import { desktop } from "@/vault/desktop";

/**
 * The link to a file in the app, by its permanent id: `?ref=<id>`, which the page resolves
 * to whatever the file is called now — so it survives a rename and a move, as a reference in a note
 * does. In the desktop app it is the deep link `anydag://open?vault=<id>&ref=<id>`, which the OS
 * hands to the app from anywhere it is pasted; on `anydag serve` it is this page's own address.
 *
 * `part` is a place inside it — a board's item — in the hash, where the page that opens looks for it
 * (`target.ts`).
 */
export function appLink(id: string, part?: string): string {
  const hash = part ? `#${encodeURIComponent(part)}` : "";
  if (desktop()) {
    const vault = currentVault();
    return `anydag://open?${vault ? `vault=${encodeURIComponent(vault)}&` : ""}ref=${encodeURIComponent(id)}${hash}`;
  }
  return new URL(withVault(`/?ref=${encodeURIComponent(id)}`) + hash, location.origin).href;
}
