import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ACCOUNT_PREF_KEYS, DENSITY, VAULT_PREF_KEYS } from "@/settings/prefs";
import { DENSITIES, applyDensity, readDensity, writeDensity } from "@/ui/density";

/** The density (#1208): the key it is kept under and the attribute `<html>` carries, stubbed as `text-size.test.ts` does. */
function stub(store: Record<string, string> = {}) {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    },
  });
  return store;
}
const url = (search: string) => Object.defineProperty(globalThis, "location", { configurable: true, value: { search } });
const applied = () => {
  const root = { dataset: {} as Record<string, string> };
  applyDensity(root as unknown as HTMLElement);
  return root.dataset.dagDensity;
};

beforeEach(() => {
  stub();
  url("?board=demo");
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
  Reflect.deleteProperty(globalThis, "location");
});

describe("the density", () => {
  it("offers today's rows first, and Compact", () => {
    expect(DENSITIES.map((d) => d.label)).toEqual(["Comfortable", "Compact"]);
  });

  it("is the person's, in every vault", () => {
    expect(ACCOUNT_PREF_KEYS as readonly string[]).toContain(DENSITY);
    expect(VAULT_PREF_KEYS as readonly string[]).not.toContain(DENSITY);
  });

  it("reads an absent or junk value as Comfortable, and keeps that as no key", () => {
    expect(readDensity()).toBe("comfortable");
    const store = stub({ [DENSITY]: "cosy" });
    expect(readDensity()).toBe("comfortable");
    writeDensity("compact");
    expect(store[DENSITY]).toBe("compact");
    expect(applied()).toBe("compact");
    writeDensity("comfortable");
    expect(store).not.toHaveProperty(DENSITY);
    expect(applied()).toBe("comfortable");
  });

  it("reads and writes none of it under a snapshot", () => {
    const store = stub({ [DENSITY]: "compact" });
    url("?snapshot=1");
    expect(applied()).toBe("comfortable");
    writeDensity("comfortable");
    expect(store[DENSITY]).toBe("compact");
  });
});
