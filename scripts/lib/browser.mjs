/** A Chromium: the one named in `ANYDAG_CHROMIUM`, Playwright's own, or a managed image's. */
export async function launch(chromium) {
  const candidates = [process.env.ANYDAG_CHROMIUM, undefined, "/opt/pw-browsers/chromium"].filter(
    (c, i, a) => a.indexOf(c) === i,
  );
  let last;
  for (const executablePath of candidates) {
    try {
      return await chromium.launch(executablePath ? { executablePath } : {});
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
