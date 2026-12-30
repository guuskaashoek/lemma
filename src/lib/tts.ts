/**
 * Read-aloud with the browser's Web Speech API (no external service).
 *
 * Text is prepared with `richTextToSpeech`, which turns formulas into spoken
 * maths ("x kwadraat plus twee x"). On macOS the best Dutch voices are
 * "Xander" and "Claire"; we prefer an enhanced/premium voice when present.
 */
import type { Locale } from "@/i18n/locale";

const LANG: Record<Locale, string> = { nl: "nl-NL", en: "en-GB" };

export function ttsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Picks the best available voice for a locale, or null. */
export function pickVoice(locale: Locale): SpeechSynthesisVoice | null {
  if (!ttsSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  const prefix = locale === "nl" ? "nl" : "en";
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  const exact = matching.filter((v) => v.lang === LANG[locale] || (locale === "nl" && v.lang === "nl-BE"));
  const pool = exact.length ? exact : matching;
  return (
    pool.find((v) => /premium|enhanced|verbeterd/i.test(v.name)) ??
    pool.find((v) => v.localService) ??
    pool[0] ??
    null
  );
}

/**
 * Whether there is a voice for a locale. Browsers load the list in the
 * background, so an empty one only counts after a second.
 */
export async function hasVoice(locale: Locale): Promise<boolean> {
  if (!ttsSupported()) return false;
  const synth = window.speechSynthesis;
  if (!synth.getVoices().length) {
    await new Promise<void>((resolve) => {
      synth.addEventListener("voiceschanged", () => resolve(), { once: true });
      setTimeout(resolve, 1000);
    });
  }
  return !!pickVoice(locale);
}

/**
 * What is being read now. Browsers report a stopped text late, or never, so the
 * button that started it is told here. Keeping the utterance also stops Chrome
 * from throwing it away halfway, after which its end is never reported.
 */
let current: { utterance: SpeechSynthesisUtterance; onEnd?: () => void } | null = null;

/** Speaks a text. Calls `onEnd` once, when finished or stopped. */
export function speak(text: string, locale: Locale, rate: number, onEnd?: () => void): void {
  if (!ttsSupported()) return;
  stopSpeaking();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LANG[locale];
  u.rate = rate;
  const voice = pickVoice(locale);
  if (voice) u.voice = voice;
  const mine = { utterance: u, onEnd };
  const ended = () => {
    if (current !== mine) return;
    current = null;
    onEnd?.();
  };
  u.onend = ended;
  u.onerror = ended;
  current = mine;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking(): void {
  if (!ttsSupported()) return;
  const stopped = current;
  current = null;
  window.speechSynthesis.cancel();
  stopped?.onEnd?.();
}
