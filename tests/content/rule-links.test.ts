/**
 * Links to rule cards in lesson texts: `[[rule:u0.split-multiply]]`. They once
 * showed up, and were read aloud, as that raw code.
 */
import { describe, expect, it } from "vitest";
import * as curriculum from "@/content/curriculum";
import { RULE_LINK, ruleLinksToNames } from "@/content/rule-links";
import { getRule, RULES } from "@/content/rules";
import { richTextToSpeech } from "@/math/speech";

type Text = { nl: string; en: string };

function texts(v: unknown, seen = new Set<unknown>()): Text[] {
  if (!v || typeof v !== "object" || seen.has(v)) return [];
  seen.add(v);
  const o = v as Record<string, unknown>;
  if (typeof o.nl === "string" && typeof o.en === "string") return [o as Text];
  return Object.values(o).flatMap((x) => texts(x, seen));
}

const ALL = texts([Object.values(curriculum), RULES]);

describe("rule links", () => {
  it("are found in the texts and all point to a card that exists", () => {
    const ids = ALL.flatMap((t) => [t.nl, t.en]).flatMap((s) => [...s.matchAll(/\[\[([^\]]*)\]\]/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(100);
    expect(ids.filter((id) => !RULE_LINK.test(`[[${id}]]`) || !getRule(id.slice(5)))).toEqual([]);
  });

  it("are read aloud by their name", () => {
    const rule = RULES[0];
    expect(ruleLinksToNames(`Zie [[rule:${rule.id}]].`, "nl")).toBe(`Zie ${rule.name.nl}.`);
    const raw = ALL.flatMap((t) => [richTextToSpeech(t.nl, "nl"), richTextToSpeech(t.en, "en")]).filter((s) => /\[\[|\\/.test(s));
    expect(raw).toEqual([]);
  });
});
