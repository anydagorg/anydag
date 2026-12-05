import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TextField } from "@/ui/controls";

/**
 * The field's refused state (#666). A value the app will not take says why under the box, in the
 * words its hint would have used, and the input carries `aria-invalid` plus `aria-describedby`
 * pointing at that sentence. The heavier ink border is the stylesheet's; what is held here is the
 * contract a screen reader and a test lean on.
 */

const render = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el);
const tag = (markup: string, name: "input" | "span") => markup.match(new RegExp(`<${name}[^>]*>`))?.[0] ?? "";

describe("TextField", () => {
  it("is a field with its unit inside, and no refusal by default", () => {
    const markup = render(createElement(TextField, { suffix: "px", wide: true }, null));
    const box = tag(markup, "span");
    expect(box).toContain('class="dag-textfield dag-textfield--wide"');
    expect(markup).toContain("dag-textfield__suffix");
    expect(markup).not.toContain("aria-invalid");
    expect(markup).not.toContain("aria-describedby");
    expect(markup).not.toContain("data-dag-textfield-problem");
  });

  it("says why under the box, and points the input at the sentence", () => {
    const markup = render(createElement(TextField, { problem: "At least 8 characters." }, null));
    const input = tag(markup, "input");
    const id = /aria-describedby="([^"]+)"/.exec(input)?.[1];
    expect(input).toContain('aria-invalid="true"');
    expect(id).toBeTruthy();
    expect(markup).toContain('class="dag-textfield-wrap"');
    expect(markup).toContain('class="dag-textfield dag-textfield--refused"');
    expect(markup).toContain(`id="${id}"`);
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('data-dag-textfield-problem=""');
    expect(markup).toContain("At least 8 characters.");
  });

  it("keeps the description a row already gave it, and adds the reason", () => {
    const markup = render(
      createElement(TextField, { "aria-describedby": "row-hint", problem: "That folder is outside the vault." }, null),
    );
    const input = tag(markup, "input");
    const described = /aria-describedby="([^"]+)"/.exec(input)?.[1] ?? "";
    const [hint, reason] = described.split(" ");
    expect(hint).toBe("row-hint");
    expect(reason).toBeTruthy();
    expect(markup).toContain(`id="${reason}"`);
    expect(markup).toContain("That folder is outside the vault.");
  });

  it("keeps a caller's own refusal and unit untouched", () => {
    const markup = render(
      createElement(TextField, { "aria-invalid": "true", suffix: "px", problem: "A number is needed." }, null),
    );
    expect(tag(markup, "input")).toContain('aria-invalid="true"');
    expect(markup).toContain("dag-textfield__suffix");
  });
});
