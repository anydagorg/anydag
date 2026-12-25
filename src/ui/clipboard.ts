/**
 * Put text on the clipboard, and say whether it went. There is no clipboard API outside a secure
 * context — a board served over plain HTTP on the LAN — so that case copies through a selection.
 *
 * Its own module rather than `Share.tsx`'s, where it was written: a code block's copy button is on
 * every read-only page, and a viewer must not fetch the share card to reach it.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* Falls through to the selection, below. */
  }
  const box = document.createElement("textarea");
  box.value = text;
  box.setAttribute("readonly", "");
  box.className = "dag-offscreen";
  document.body.append(box);
  box.select();
  try {
    return document.execCommand("copy");
  } finally {
    box.remove();
  }
}

/**
 * What the clipboard holds, for a control that pastes: a picture, and its text. Throws where the
 * browser will not say — no secure context, or a person who refused — which is the caller's to tell.
 * A key press needs none of this: the browser hands its paste event the clipboard.
 */
export async function readClipboard(): Promise<{ image: Blob | null; text: string }> {
  let image: Blob | null = null;
  let text = "";
  for (const item of await navigator.clipboard.read()) {
    const picture = item.types.find((t) => t.startsWith("image/"));
    if (picture) image ??= await item.getType(picture);
    if (item.types.includes("text/plain")) text ||= await (await item.getType("text/plain")).text();
  }
  return { image, text };
}
