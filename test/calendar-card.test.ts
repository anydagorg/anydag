import { describe, expect, test } from "vitest";

import { placeCard, startOfText } from "@/calendar/card";

const view = { width: 1440, height: 900 };
const size = { width: 320, height: 240 };
const room = { gap: 8, edge: 12 };
const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

/** Whether two boxes share any of the glass. */
const covers = (at: ReturnType<typeof placeCard>, anchor: ReturnType<typeof box>) => {
  const height = Math.min(size.height, at.maxHeight);
  return at.left < anchor.right && at.left + size.width > anchor.left && at.top < anchor.bottom && at.top + height > anchor.top;
};

describe("where a card goes", () => {
  test("beside the thing, at its top, when there is room at the right", () => {
    expect(placeCard(box(200, 100, 150, 20), size, view, room)).toMatchObject({ side: "right", left: 358, top: 100 });
  });

  test("at the left of a thing near the right edge", () => {
    expect(placeCard(box(1200, 100, 150, 20), size, view, room)).toMatchObject({ side: "left", left: 872, top: 100 });
  });

  test("kept inside the window beside a thing near the foot", () => {
    expect(placeCard(box(200, 860, 150, 20), size, view, room)).toMatchObject({ side: "right", top: 648 });
  });

  test("under a row as wide as a phone, and over it when under has no room", () => {
    const phone = { width: 390, height: 800 };
    expect(placeCard(box(16, 100, 358, 44), size, phone, room)).toMatchObject({ side: "below", top: 152 });
    expect(placeCard(box(16, 700, 358, 44), size, phone, room)).toMatchObject({ side: "above", top: 452 });
  });

  test("never over the thing, wherever it is, and scrolls where no side holds all of it", () => {
    for (const w of [390, 1024, 1440])
      for (let top = 0; top < 460; top += 37)
        for (let left = 0; left < w - 100; left += 53) {
          const anchor = box(left, top, 100, 30);
          const at = placeCard(anchor, size, { width: w, height: 480 }, room);
          expect(covers(at, anchor), `${w} ${left} ${top}`).toBe(false);
        }
  });
});

describe("the start of a note's text", () => {
  test("leaves out the frontmatter, the title and marks, and says links as their words", () => {
    const text =
      "---\nstart: 2026-12-04\n---\n\n# Dentist\n\n- [ ] Bring the **X-rays** to [[people/amina|Amina]].\n> See [the form](https://x.test).\n\n```\ncode\n```\n";
    expect(startOfText(text)).toBe("Bring the X-rays to Amina. See the form.");
  });

  test("cuts a long text at a word", () => {
    const got = startOfText(`# T\n\n${"word ".repeat(100)}`);
    expect(got.endsWith("word…")).toBe(true);
    expect(got.length).toBeLessThanOrEqual(201);
  });

  test("is nothing for a note with only its title", () => {
    expect(startOfText("﻿# Standup\r\n\r\n")).toBe("");
  });
});
