import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Mark, VaultRefused, monogram, shortPath } from "@/ui/Vaults";

/**
 * The vault switcher tells vaults apart. A name's first letter did not: *vault*, *vault-two* and
 * *Vault (old)* were three V's on one colour, and a screen reader read the home directory before the
 * name. These hold the four pieces that answer it without a browser: the two-letter monogram, the
 * quiet tile it sits on, the shortened path, and the refusal's inline code.
 */

describe("a vault's mark", () => {
  it("keeps two letters, so names that start alike are still different", () => {
    expect(monogram("vault")).toBe("VA");
    expect(monogram("vault-two")).toBe("VT");
    expect(monogram("Vault (old)")).toBe("VO");
    expect(monogram("My notes")).toBe("MN");
    expect(monogram("  ")).toBe("·");
    expect(monogram("Vault one")).not.toBe(monogram("Vault two"));
  });

  it("draws the letters on a quiet tile, with no hue of its own", () => {
    const markup = renderToStaticMarkup(createElement(Mark, { name: "vault-two" }));
    expect(markup).toContain(">VT<");
    expect(markup).toContain('class="dag-vault__mark"');
    expect(markup).not.toContain("style=");
    expect(markup).not.toMatch(/#[0-9a-f]{3,8}/i);
  });
});

describe("a vault's path", () => {
  it("calls home ~ and keeps the folder's own name", () => {
    expect(shortPath("/home/me/code/anydag/boards/local", "/home/me")).toBe("~/…/local");
    expect(shortPath("/home/me/notes", "/home/me")).toBe("~/notes");
    expect(shortPath("/home/me", "/home/me")).toBe("~");
    expect(shortPath("/mnt/data/team/notes", "/home/me")).toBe("/…/notes");
  });

  it("does not take a folder next door for one under home", () => {
    expect(shortPath("/home/melanie", "/home/me")).toBe("/home/melanie");
    expect(shortPath("/home/melanie/notes", "/home/me")).toBe("/…/notes");
  });
});

describe("a vault's refusal", () => {
  const markup = renderToStaticMarkup(
    createElement(VaultRefused, {
      title: "Not opened",
      why: "`/tmp/nope` is not a folder, and `/tmp/other` is not empty",
      onRetry: () => undefined,
      onDismiss: () => undefined,
    }),
  );

  it("draws the server's backticks as inline code", () => {
    expect(markup).toContain('<code class="dag-said__code">/tmp/nope</code>');
    expect(markup).toContain('<code class="dag-said__code">/tmp/other</code>');
    expect(markup).not.toContain("`");
  });

  it("is the one state form, in the alert role, with Try again", () => {
    expect(markup).toMatch(/<section class="dag-state dag-vault__refused"[^>]*role="alert"/);
    expect(markup).toContain("Try again");
  });
});
