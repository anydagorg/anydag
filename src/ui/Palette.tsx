import { useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent } from "react";

import { HUE_ORDER, type Hue } from "@/dsl/ir";
import { hueVars } from "@/render/hue";

/** A hue as a person reads it: `Indigo`. */
export const hueLabel = (hue: Hue): string => hue.charAt(0).toUpperCase() + hue.slice(1);

/** One swatch: what choosing it means, what it is called, and `--dag-h` bound to the colour it shows. */
export interface Swatch<T extends string> {
  value: T;
  label: string;
  style: CSSProperties;
}

/**
 * A strip of swatches, one of them chosen: **every colour choice in the chrome is this one control** —
 * the ten hues ({@link Palette}) and the accents in Settings (#1207). `dag-swatch` is the board
 * panel's, so this is `dag-palette` (#327).
 *
 * Each swatch is a 24px hit box round a 16px dot, with no overlap between two, and a 44px one under
 * 720px, where a long strip wraps to rows of five: the targets the audit asked for. The strip is a
 * `radiogroup` with a roving tabindex — one Tab stop, the arrows between swatches — so it is one
 * control to the keyboard, as a set of radios is. The chosen one wears a ring of ink, not a hue.
 *
 * `onMove` is the arrows choosing without committing (the create strip, where Enter creates), and
 * `onPick` a press or Enter committing. Without `onMove` the arrows only move the focus.
 */
export function Swatches<T extends string>({
  swatches,
  value,
  fallback,
  label,
  hook,
  onMove,
  onPick,
  onEscape,
}: {
  swatches: readonly Swatch<T>[];
  /** The one chosen, ringed; `null` for none. */
  value: T | null;
  /** The default, said in its swatch's name: *Ochre, default*. */
  fallback?: T;
  /** The group's accessible name: *Colour of meeting*. */
  label: string;
  /** A second attribute each swatch carries, with its value: an older check's handle. */
  hook?: string;
  onMove?(value: T): void;
  onPick(value: T): void;
  onEscape?(): void;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const order = swatches.map((s) => s.value);
  const [at, setAt] = useState<T>(value ?? fallback ?? order[0]!);
  /* The Tab stop: the chosen swatch, or where the arrows last were. */
  const stop = onMove ? (value ?? at) : at;

  const onKey = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === "Escape" && onEscape) {
      e.preventDefault();
      e.stopPropagation();
      return onEscape();
    }
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (e.key === "Home" || e.key === "End" || step) {
      e.preventDefault();
      const focused = (document.activeElement as HTMLElement | null)?.dataset.dagPaletteHue as T | undefined;
      const from = order.indexOf(focused ?? stop);
      const next =
        e.key === "Home"
          ? order[0]!
          : e.key === "End"
            ? order[order.length - 1]!
            : order[(from + step + order.length) % order.length]!;
      setAt(next);
      onMove?.(next);
      box.current?.querySelector<HTMLElement>(`[data-dag-palette-hue="${next}"]`)?.focus();
    }
  };

  return (
    <span ref={box} className="dag-palette" role="radiogroup" aria-label={label} data-dag-palette="" onKeyDown={onKey}>
      {swatches.map((s) => (
        <button
          key={s.value}
          type="button"
          role="radio"
          aria-checked={value === s.value}
          aria-label={s.value === fallback ? `${s.label}, default` : s.label}
          tabIndex={s.value === stop ? 0 : -1}
          className="dag-palette__hue"
          data-dag-palette-hue={s.value}
          {...(hook ? { [hook]: s.value } : {})}
          style={s.style}
          onClick={() => onPick(s.value)}
        />
      ))}
    </span>
  );
}

const HUES: readonly Swatch<Hue>[] = HUE_ORDER.map((h) => ({ value: h, label: hueLabel(h), style: hueVars(h) }));

/**
 * The ten hues as swatches: a tag's, and the strip under *Create tag*. A project has no colour to
 * choose (T7.2).
 */
export function Palette(props: Omit<ComponentProps<typeof Swatches<Hue>>, "swatches">) {
  return <Swatches swatches={HUES} {...props} />;
}
