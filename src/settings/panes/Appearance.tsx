import { useState, type CSSProperties } from "react";

import type { AccentPreset } from "@/theme/contract";
import { DEFAULT_THEME, THEMES } from "@/theme/useTheme";
import { Swatches } from "@/ui/Palette";
import { Switch } from "@/ui/controls";
import { DENSITIES, useDensity, writeDensity, type Density } from "@/ui/density";
import { PLACES, useAwayPlaces } from "@/ui/places";
import { TEXT_SIZE_STEPS, readTextSize, writeTextSize, type TextSize } from "@/ui/textSize";

import { ACCENT, DENSITY, PLACES_AWAY, TEXT_SIZE, THEME, resetPrefs, writePref } from "../prefs";
import { usePref } from "../usePref";

import { Field, Group, Reset } from "./common";

/** What a theme is called for a person; its folder name is what a link and a board say. */
const THEME_LABEL: Record<string, string> = {
  paper: "Light",
  "paper-dark": "Dark",
  neutral: "Neutral",
  "neutral-dark": "Neutral Dark",
};
const themeLabel = (t: string): string => THEME_LABEL[t] ?? t.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

const capital = (name: string): string => name.replace(/^./, (c) => c.toUpperCase());

/**
 * The accent (#1207): the presets of the theme that is drawn, so a swatch shows the colour it would
 * give here. The theme's own is the first and is kept as no key at all. An arrow chooses as it moves,
 * as a set of radios does. A theme with no presets draws no row: the two Neutrals, whose accent is ink.
 */
function AccentRow({ presets }: { presets: readonly AccentPreset[] }) {
  const own = presets[0]!.name;
  const stored = usePref(ACCENT);
  const choose = (name: string) => writePref(ACCENT, name === own ? null : name);
  return (
    <Field label="Accent" hint="An export keeps the theme's own." save={ACCENT} plain>
      <Swatches
        swatches={presets.map((p) => ({
          value: p.name,
          label: capital(p.name),
          style: { "--dag-h": p.accent } as CSSProperties,
        }))}
        value={presets.some((p) => p.name === stored) ? stored : own}
        fallback={own}
        label="Accent"
        hook="data-dag-setting-accent"
        onMove={choose}
        onPick={choose}
      />
    </Field>
  );
}

/**
 * How the app looks. **The person's, the same in every vault** (#191): it was the vault's, so opening
 * another vault changed the theme, which nobody expected of a preference about their own screen.
 *
 * **Text size** (#325) is the second row here, and it is one step for a note and the chrome together.
 * Its state lives in this component because nothing else re-renders when it changes: the write is an
 * attribute on `<html>` (`src/ui/textSize.ts`), and `chrome.css` does the rest. The diagram surface
 * is deliberately not in it — a board keeps its own zoom.
 */
export function AppearancePane({
  themes,
  themeName,
  onTheme,
}: {
  themes: string[];
  themeName: string;
  onTheme(name: string): void;
}) {
  const [textSize, setTextSize] = useState<TextSize>(readTextSize);
  const chooseTextSize = (size: TextSize) => {
    setTextSize(size);
    writeTextSize(size);
  };
  const density = useDensity();
  const [away, setAway] = useAwayPlaces();
  const presets = THEMES[themeName]?.accents;
  return (
    <>
      <Group>
        <Field label="Theme" save={THEME}>
          <select
            className="dag-select"
            data-dag-setting-theme=""
            aria-label="Theme"
            value={themeName}
            onChange={(e) => onTheme(e.target.value)}
          >
            {themes.map((t) => (
              <option key={t} value={t}>
                {themeLabel(t)}
              </option>
            ))}
          </select>
        </Field>
        {presets?.length ? <AccentRow presets={presets} /> : null}
        <Field label="Text size" hint="A board keeps its own zoom." save={TEXT_SIZE}>
          <select
            className="dag-select"
            data-dag-setting-text-size=""
            aria-label="Text size"
            value={textSize}
            onChange={(e) => chooseTextSize(e.target.value as TextSize)}
          >
            {TEXT_SIZE_STEPS.map((step) => (
              <option key={step.value} value={step.value}>
                {step.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Density" save={DENSITY}>
          <select
            className="dag-select"
            data-dag-setting-density=""
            aria-label="Density"
            value={density}
            onChange={(e) => writeDensity(e.target.value as Density)}
          >
            {DENSITIES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </Field>
      </Group>

      <Group title="Places in the sidebar">
        {PLACES.map(({ id, label }) => (
          <Field key={id} label={label} save={`${PLACES_AWAY}:${id}`}>
            <Switch data-dag-setting-place={id} checked={!away.has(id)} onChange={(e) => setAway(id, !e.target.checked)} />
          </Field>
        ))}
      </Group>

      <Reset
        what="Appearance"
        onReset={() => {
          /* The theme's and the text size's setters repaint, so Undo is the same calls with the values
             that were showing; the accent, the density and the places are heard as preferences. */
          const beforeTheme = themeName;
          const beforeSize = textSize;
          const undoRest = resetPrefs([ACCENT, DENSITY, PLACES_AWAY]);
          onTheme(DEFAULT_THEME);
          chooseTextSize("default");
          return () => {
            undoRest();
            onTheme(beforeTheme);
            chooseTextSize(beforeSize);
          };
        }}
      />
    </>
  );
}
