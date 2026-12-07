/**
 * What the person sees while the server is slow to start (#999): the chrome's one form for a state
 * (`DESIGN.md`, *States*) — a heading and one sentence, no spinner — as a page of its own, because the
 * built page cannot be loaded before there is a server behind it. Its colours and sizes are the two
 * Paper themes', following the system: the person's own choice is read by the page, which is not up.
 */

import dark from "../themes/paper-dark/theme.json";
import light from "../themes/paper/theme.json";

const colours = ({ color }: typeof light): string => `--paper:${color.paper};--ink:${color.ink};--slate:${color.slate}`;

export function startingPage({ restart, translated }: { restart: boolean; translated: boolean }): string {
  const { text, leading, weight } = light.ui;
  const title = restart ? "Restarting AnyDag" : "Starting AnyDag";
  const sentence = translated
    ? "This computer is translating AnyDag for its processor, so this can take a few minutes."
    : "This is taking longer than usual. AnyDag opens as soon as it is ready.";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>AnyDag</title><style>
:root{color-scheme:light dark;${colours(light)}}
@media (prefers-color-scheme:dark){:root{${colours(dark)}}}
body{margin:0;padding:64px 24px;background:var(--paper);color:var(--slate);font:${text.lg}px/${leading.lg}px system-ui,sans-serif}
main{max-width:640px;margin:0 auto}
h1{margin:0 0 8px;color:var(--ink);font-size:${text.title}px;line-height:${leading.title}px;font-weight:${weight.strong}}
p{margin:0}
</style></head><body><main role="status"><h1>${title}</h1><p>${sentence}</p></main></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
