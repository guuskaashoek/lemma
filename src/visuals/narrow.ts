"use client";
/**
 * Is this a phone-sized window? A picture drawn 700 units wide and squeezed
 * into a phone has letters of 5 pixels, so pictures draw themselves narrower
 * there, with letters of the same size. False on the server.
 */
import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 639px)";

function subscribe(onChange: () => void): () => void {
  const list = window.matchMedia(QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}

/** Every how many ticks a number line prints a number, so numbers never touch. */
export function labelEvery(pixelsPerTick: number, labelWidth = 24): number {
  return [1, 2, 5, 10, 20, 50].find((n) => n * pixelsPerTick >= labelWidth) ?? 100;
}
