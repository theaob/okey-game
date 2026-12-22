import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { COSMETICS, GIFTS } from "../core/economy";
import { HIDDEN_LABEL } from "./hiddenNames";
import { TR, lang, t, tMsg } from "./i18n";
import { settings } from "./settings";

const read = (dir: string, name: string) => readFileSync(new URL(`${dir}/${name}`, import.meta.url), "utf8");
const holes = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();

describe("Turkish text", () => {
  afterEach(() => (settings.lang = undefined));

  it("covers everything the game shows", () => {
    const missing = new Set<string>();
    for (const f of readdirSync(new URL(".", import.meta.url)).filter((n) => n.endsWith(".ts") && !n.includes("i18n")))
      for (const m of read(".", f).matchAll(/\b(?:t|tr)\(\s*"([^"]+)"/g)) if (!(m[1]! in TR)) missing.add(`${f}: ${m[1]}`);
    for (const x of [...COSMETICS, ...GIFTS]) if (!(x.name in TR)) missing.add(x.name);
    if (!(HIDDEN_LABEL in TR)) missing.add(HIDDEN_LABEL);
    expect([...missing]).toEqual([]);
  });

  it("keeps every {0} in place", () => {
    for (const [en, tr] of Object.entries(TR)) expect(holes(tr), en).toBe(holes(en));
  });

  it("follows the picked language and fills in values", () => {
    settings.lang = "tr";
    expect(lang()).toBe("tr");
    expect(t("Round {0}", 3)).toBe("El 3");
    expect(tMsg("room is full")).toBe("Oda dolu");
    settings.lang = "en";
    expect(t("Round {0}", 3)).toBe("Round 3");
    expect(tMsg("room is full")).toBe("Room is full");
  });
});
