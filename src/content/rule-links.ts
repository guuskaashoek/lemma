/** Links to rule cards in a text: `[[rule:u0.split-multiply]]`. */
import type { Locale } from "@/i18n/locale";
import { getRule } from "./rules";

export const RULE_LINK = /\[\[rule:([\w.-]+)\]\]/;

/** The text with the name of the rule in place of each link, for reading aloud. */
export function ruleLinksToNames(text: string, locale: Locale): string {
  return text.replace(new RegExp(RULE_LINK, "g"), (_, id: string) => getRule(id)?.name[locale] ?? "");
}
